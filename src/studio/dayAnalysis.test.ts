// Análisis de jornada: plan deduplicado, carriles, reintentos, límites, cancelación y parciales (todo simulado).
import { describe, expect, it, vi } from 'vitest';
import { RealApiError } from '../realApi';
import { CALLS_PER_SCAN, classify, competitionSeasonsFor, planDay, runDay, splitDay, summarize, withHistories, type DayFixture } from './dayAnalysis';
import { competitionSeasons } from './prematch';

const fx = (id: number, leagueId: number, status = 'NS', season = 2026): DayFixture => ({ id, leagueId, season, status });
const noWait = { sleep: async () => undefined, gaps: { history: 0, scan: 0, odds: 0 } };

describe('plan de la jornada', () => {
  it('liga = actual + anterior; copa = actual + 4 anteriores', () => {
    expect(competitionSeasonsFor(2026, 'league')).toEqual([2026, 2025]);
    expect(competitionSeasonsFor(2026, 'cup')).toEqual([2026, 2025, 2024, 2023, 2022]);
    expect(competitionSeasons(2026, 'cup')).toHaveLength(5);
  });
  it('deduplica temporadas de competición, analiza todos los partidos jugables y pide cuotas solo de los no iniciados', () => {
    const plan = planDay([fx(1, 140), fx(2, 140), fx(3, 143), fx(4, 39, 'FT'), fx(5, 39, 'CANC'), fx(6, 39, '1H')], id => (id === 143 ? 'cup' : 'league'));
    expect(plan.fixtures.map(f => f.id)).toEqual([1, 2, 3, 4, 6]);
    expect(plan.histories.filter(h => h.leagueId === 140)).toHaveLength(2); // dos partidos, una sola carga por temporada
    expect(plan.histories.filter(h => h.leagueId === 143)).toHaveLength(5);
    expect(plan.scans).toEqual([1, 2, 3, 4, 6]);
    expect(plan.odds).toEqual([1, 2, 3]);
  });
});

describe('protección de lo guardado', () => {
  const now = 1000;
  const all = planDay([{ ...fx(1, 140), t: 2000 }, { ...fx(2, 140), t: 2000 }, { ...fx(3, 143), t: 500 }, { ...fx(4, 39, 'FT'), t: 1 }], () => 'league');
  const saved = { scans: new Map([[1, true], [4, false]]), odds: new Map([[1, true]]), histories: new Map([['140:2026', true], ['140:2025', false]]) };
  it('separa lo que falta, las cuotas y lo vencido; un análisis guardado nunca entra en «lo que falta»', () => {
    const s = splitDay(all, saved, now);
    expect(s.missing.plan.scans).toEqual([2, 3]);
    expect(s.missing.plan.odds).toEqual([2]); // el 3 ya empezó
    expect(s.missing.plan.histories.some(h => h.leagueId === 140)).toBe(false);
    expect(s.odds.plan).toMatchObject({ scans: [], histories: [], odds: [1, 2] });
    expect(s.recalc.plan).toMatchObject({ scans: [1], odds: [], histories: [{ leagueId: 140, season: 2026 }] });
    expect(s.missing.calls).toBe(2 * CALLS_PER_SCAN + s.missing.plan.histories.length + 1);
    expect(s.recalc.calls).toBe(CALLS_PER_SCAN + 1);
    const more = withHistories(s.missing, all, s.recalc.plan.histories);
    expect(more.calls).toBe(s.missing.calls + 1);
    expect(more.plan.scans).toEqual([2, 3]);
  });
  it('con todo guardado no hay nada que completar', () => {
    const full = { scans: new Map(all.scans.map(i => [i, true])), odds: new Map(all.odds.map(i => [i, false])), histories: new Map(all.histories.map(h => [`${h.leagueId}:${h.season}`, false])) };
    const s = splitDay(all, full, now);
    expect([s.missing.calls, s.odds.calls]).toEqual([0, 0]);
  });
});

describe('ejecución', () => {
  const deps = () => ({
    loadHistory: vi.fn(async () => ({})),
    loadScanner: vi.fn(async (id: number) => ({ data_status: id === 2 ? 'partial' : 'available' })),
    loadOdds: vi.fn(async (id: number) => ({ bookmakers: id === 1 ? [{}] : [] })),
    ...noWait,
  });
  it('procesa la jornada completa, una consulta por trabajo único, y marca parciales y sin cuotas', async () => {
    const d = deps();
    const plan = planDay([fx(1, 140), fx(2, 140), fx(3, 39, 'FT')], () => 'league');
    const updates: number[] = [];
    const p = await runDay(plan, d, new AbortController().signal, u => updates.push(u.done));
    expect(d.loadHistory).toHaveBeenCalledTimes(4);
    expect(d.loadScanner).toHaveBeenCalledTimes(3);
    expect(d.loadOdds).toHaveBeenCalledTimes(2);
    const s = summarize(p);
    expect([s.total, s.done, s.pending, s.scanOk, s.scanPartial, s.oddsOk, s.oddsEmpty]).toEqual([3, 3, 0, 3, 1, 1, 1]);
    expect(p.running).toBe(false);
    expect(Math.max(...updates)).toBe(3);
  });
  it('reintenta el límite corto por segundo/minuto y luego sigue', async () => {
    const d = deps();
    let n = 0;
    d.loadScanner.mockImplementation(async () => { if (n++ === 0) throw new RealApiError('límite', 'rate_limit', 2); return { data_status: 'available' }; });
    const p = await runDay(planDay([fx(1, 140)], () => 'league'), d, new AbortController().signal, () => undefined);
    expect(d.loadScanner).toHaveBeenCalledTimes(2);
    expect(p.scan.get(1)).toBe('ok');
    expect(p.errors).toEqual([]);
  });
  it('se detiene ante un límite largo del proveedor sin seguir consumiendo', async () => {
    const d = deps();
    d.loadScanner.mockImplementation(async () => { throw new RealApiError('cupo diario', 'rate_limit', 3600); });
    const plan = planDay([fx(1, 140), fx(2, 140), fx(3, 140)], () => 'league');
    const p = await runDay(plan, d, new AbortController().signal, () => undefined);
    // dos análisis en paralelo como máximo: el que ya estaba en curso termina, no se inicia ninguno más
    expect(d.loadScanner.mock.calls.length).toBeLessThanOrEqual(2);
    expect(p.stopped).toMatch(/Límite del proveedor/);
  });
  it('un error definitivo marca solo ese partido; la sesión no autorizada detiene todo', async () => {
    const d = deps();
    d.loadScanner.mockImplementation(async (id: number) => { if (id === 1) throw new RealApiError('x', 'provider'); return { data_status: 'available' }; });
    const p = await runDay(planDay([fx(1, 140), fx(2, 140)], () => 'league'), d, new AbortController().signal, () => undefined);
    expect([p.scan.get(1), p.scan.get(2)]).toEqual(['error', 'ok']);
    expect(classify(new RealApiError('x', 'unauthorized')).action).toBe('stop');
    expect(classify(new RealApiError('x', 'connection')).action).toBe('retry');
  });
  it('cancelar (p. ej. al cambiar de fecha) corta la cola y conserva lo hecho', async () => {
    const d = deps();
    const ctrl = new AbortController();
    d.loadScanner.mockImplementation(async (id: number) => { if (id === 2) ctrl.abort(); return { data_status: 'available' }; });
    const plan = planDay([1, 2, 3, 4, 5].map(i => fx(i, 140, 'FT')), () => 'league');
    const p = await runDay(plan, d, ctrl.signal, () => undefined);
    expect(d.loadScanner.mock.calls.length).toBeLessThan(5);
    expect(p.scan.get(1)).toBe('ok');
    expect(p.stopped).toMatch(/cancelado/);
  });
  it('sin partidos jugables no hay trabajo ni consultas', async () => {
    const d = deps();
    const p = await runDay(planDay([fx(1, 140, 'CANC')], () => 'league'), d, new AbortController().signal, () => undefined);
    expect([p.total, d.loadScanner.mock.calls.length, d.loadHistory.mock.calls.length]).toEqual([0, 0, 0]);
  });
});

describe('caché', () => {
  it('lo ya guardado no espera turno entre consultas', async () => {
    const waits: number[] = [];
    const d = {
      loadHistory: vi.fn(async () => ({})), loadScanner: vi.fn(async () => ({ data_status: 'available' })), loadOdds: vi.fn(async () => ({ bookmakers: [] })),
      sleep: async (ms: number) => { waits.push(ms); }, gaps: { history: 1000, scan: 1000, odds: 1000 },
      isCached: () => true,
    };
    await runDay(planDay([fx(1, 140), fx(2, 140), fx(3, 140)], () => 'league'), d, new AbortController().signal, () => undefined);
    expect(waits).toEqual([]);
  });
});
