// ANALIZAR solo los partidos de la vista: alcance, costo, vencidos, protección del resto y resumen (todo simulado, sin consultas).
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { RealApiError } from '../realApi';
import { CALLS_PER_SCAN, joinWork, planDay, runDay, splitDay, type DayFixture, type DayWork, type SavedState } from './dayAnalysis';
import { AnalyzeDialog, SelectionOption, SelectionSummary, type SelectionAsk } from './pages/PrePartido';
import { DEFAULT_RESERVE, MAX_CALLS, planSelection, reserveGuard, selectionBlock, selectionCost, selectionResult, usedBetween } from './selection';

const NOW = Date.parse('2026-12-20T12:00:00Z');
const league = () => 'league' as const;
type F = DayFixture & { country: string };
/** Jornada: 60 partidos en 6 países, 2 ligas por país, 5 partidos por liga. Los impares ya terminaron. */
const COUNTRIES = ['Inglaterra', 'Portugal', 'Israel', 'España', 'Italia', 'Brasil'];
const day: F[] = COUNTRIES.flatMap((country, c) => [0, 1].flatMap(l => Array.from({ length: 5 }, (_, i): F => {
  const id = c * 100 + l * 10 + i + 1, done = i % 2 === 1;
  return { id, leagueId: (c + 1) * 10 + l, season: 2026, status: done ? 'FT' : 'NS', t: NOW + (done ? -5 : 5) * 3_600_000, country };
})));
const saved = (p: Partial<SavedState> = {}): SavedState => ({ scans: new Map(), odds: new Map(), histories: new Map(), ...p });
const pick = (items: F[], state = saved()) => planSelection(planDay(items, league, undefined, NOW), items.length, state, NOW);
const of = (...cs: string[]) => day.filter(f => cs.includes(f.country));
const noWait = { sleep: async () => undefined, gaps: { history: 0, scan: 0, odds: 0 } };
const deps = () => ({
  loadHistory: vi.fn(async (_l: number, _s: number) => ({})), loadScanner: vi.fn(async (_id: number) => ({ data_status: 'available' })), loadOdds: vi.fn(async (_id: number) => ({ bookmakers: [{}] })), ...noWait,
});
const run = (w: DayWork, d = deps()) => runDay(w.plan, d, new AbortController().signal, () => undefined);

describe('alcance: solo los fixture IDs de la vista', () => {
  it('POR JUGAR con 35 partidos analiza esos 35', () => {
    const items = day.filter(f => f.status === 'NS').slice(0, 35), s = pick(items);
    expect(items).toHaveLength(35);
    expect(s.total).toBe(35);
    expect(s.missing.plan.scans).toEqual(items.map(f => f.id));
  });
  it.each([[['Inglaterra', 'Portugal', 'Israel'], 30, 6], [['Israel'], 10, 2]] as const)('países %j', (cs, n, leagues) => {
    const s = pick(of(...cs));
    expect([s.total, s.leagues, s.missing.plan.scans.length, s.missing.plan.histories.length]).toEqual([n, leagues, n, leagues * 2]);
    expect(s.missing.plan.scans.every(id => cs.includes(day.find(f => f.id === id)!.country as never))).toBe(true);
  });
  it('una liga puntual no arrastra la otra liga del mismo país', () => {
    const s = pick(day.filter(f => f.leagueId === 10));
    expect(s.missing.plan.histories).toEqual([{ leagueId: 10, season: 2026 }, { leagueId: 10, season: 2025 }]);
  });
  it('TODOS con dos países: incluye terminados, sin pedir cuotas de los que ya empezaron', () => {
    const items = of('España', 'Italia'), s = pick(items);
    expect(s.missing.plan.scans).toHaveLength(20);
    expect(s.missing.plan.odds).toEqual(items.filter(f => f.status === 'NS').map(f => f.id));
  });
  it('los cancelados se informan y no se analizan', () => {
    const s = pick([{ ...day[0], status: 'CANC' }, day[2]]);
    expect([s.total, s.unplayable, s.missing.plan.scans]).toEqual([2, 1, [day[2].id]]);
  });
  it('copa: sus cinco temporadas, una sola vez', () => {
    const items = day.filter(f => f.leagueId === 10);
    expect(planSelection(planDay(items, () => 'cup', undefined, NOW), 5, saved(), NOW).missing.plan.histories).toHaveLength(5);
  });
});

describe('solo lo necesario', () => {
  const items = day.filter(f => f.leagueId === 10);
  const ids = items.map(f => f.id);
  const full = saved({ scans: new Map(ids.map(i => [i, false])), histories: new Map([['10:2026', false], ['10:2025', false]]) });
  it('todo vigente: nada que consultar y no se puede ejecutar', () => {
    const s = pick(items, full);
    expect([s.missing.calls, s.withExpired.calls]).toEqual([0, 0]);
    expect(s.items.every(i => i.scan === 'valid' && i.comp === 'valid')).toBe(true);
    expect(selectionBlock(s.missing, 7000)).toContain('No hay nada');
  });
  it('faltan dos análisis: solo esos dos, sin volver a pedir las temporadas', () => {
    const s = pick(items, { ...full, scans: new Map(ids.slice(2).map(i => [i, false])) });
    expect(s.missing.plan).toMatchObject({ scans: ids.slice(0, 2), histories: [] });
  });
  it('falta una temporada compartida por cinco partidos: se pide una vez', async () => {
    const s = pick(items, { ...full, histories: new Map([['10:2026', false]]) }), d = deps();
    expect(s.items.map(i => i.comp)).toEqual(Array(5).fill('missing'));
    const p = await run(s.missing, d);
    expect(d.loadHistory.mock.calls).toEqual([[10, 2025]]);
    expect(d.loadScanner).not.toHaveBeenCalled();
    expect(selectionResult(s, s.missing, p, 1)).toMatchObject({ analyzed: 5, already: 0, seasons: 1, withoutInfo: 0 });
  });
});

describe('datos vencidos', () => {
  const items = of('Inglaterra');
  const ids = items.map(f => f.id);
  const histories = new Map([['10:2026', true], ['10:2025', false], ['11:2026', false], ['11:2025', false], ['20:2026', true]]);
  const s = pick(items, saved({ scans: new Map(ids.slice(1).map((id, i) => [id, i < 3])), histories }));
  it('casilla desactivada: no toca nada vencido', () => {
    expect(s.missing.plan).toMatchObject({ scans: [ids[0]], histories: [] });
    expect(s.seasons).toEqual({ missing: 0, expired: 1 });
  });
  it('casilla activada: solo lo vencido de la selección, sin ligas ajenas ni repetidos', () => {
    expect(s.withExpired.plan.scans).toEqual(ids.slice(0, 4));
    expect(s.withExpired.plan.histories).toEqual([{ leagueId: 10, season: 2026 }]);
    expect(joinWork(planDay(items, league, undefined, NOW), s.withExpired, s.withExpired).calls).toBe(s.withExpired.calls);
  });
  it('el resumen dice qué quedó vencido', async () => {
    const r = selectionResult(s, s.missing, await run(s.missing), 7);
    expect(r).toMatchObject({ total: 10, analyzed: 1, untouched: 4, already: 5, expiredLeft: 5 });
    const all = selectionResult(s, s.withExpired, await run(s.withExpired), 29);
    expect(all).toMatchObject({ analyzed: 5, untouched: 0, already: 5, expiredLeft: 0 });
  });
});

describe('los demás partidos no se tocan', () => {
  it('ninguna llamada sale de la selección, ni con vencidos', async () => {
    const items = of('Inglaterra', 'Portugal', 'Israel');
    const everything = saved({ scans: new Map(day.map(f => [f.id, true])), histories: new Map(day.flatMap(f => [[`${f.leagueId}:2026`, true], [`${f.leagueId}:2025`, true]] as [string, boolean][])) });
    for (const state of [saved(), everything]) {
      const s = pick(items, state), d = deps();
      await run(s.withExpired, d);
      const ids = new Set(items.map(f => f.id)), leagues = new Set(items.map(f => f.leagueId));
      expect(d.loadScanner.mock.calls.length).toBe(30);
      expect(d.loadScanner.mock.calls.every(([id]) => ids.has(id))).toBe(true);
      expect(d.loadOdds.mock.calls.every(([id]) => ids.has(id))).toBe(true);
      expect(d.loadHistory.mock.calls.every(([l]) => leagues.has(l))).toBe(true);
      expect(d.loadHistory).toHaveBeenCalledTimes(12);
    }
  });
  it('no cambia el trabajo de las opciones globales', () => {
    const plan = planDay(day, league, undefined, NOW), before = JSON.stringify(splitDay(plan, saved(), NOW));
    pick(of('Israel'));
    expect(JSON.stringify(splitDay(plan, saved(), NOW))).toBe(before);
    expect(splitDay(plan, saved(), NOW).missing.plan.scans).toHaveLength(60);
  });
});

describe('consumo', () => {
  it('lo estimado sale de las dependencias: una por temporada y por cuota, varias por análisis', async () => {
    const s = pick(of('Israel')), c = selectionCost(s.missing), d = deps();
    expect(c).toEqual({ exact: 4 + 6, scans: 10, scanCalls: 10 * CALLS_PER_SCAN, total: 10 + 10 * CALLS_PER_SCAN });
    await run(s.missing, d);
    expect(d.loadHistory.mock.calls.length + d.loadOdds.mock.calls.length).toBe(c.exact);
  });
  it('no entra en la cuota, cuota sin leer o ilegible: no se puede ejecutar', () => {
    const w = pick(of('Israel')).missing;
    expect(selectionBlock(w, w.calls)).toBeNull();
    expect(selectionBlock(w, w.calls - 1)).toContain('No entra en la cuota');
    expect(selectionBlock(w, null)).toContain('Leyendo');
    expect(selectionBlock(w, null, true)).toContain('No se pudo leer');
  });
  it('lo consumido es la diferencia del contador; si no es comparable, no se inventa', () => {
    const u = (used: number, source = 'provider') => ({ used, source });
    expect(usedBetween(u(38), u(150))).toBe(112);
    expect(usedBetween(u(7000), u(3))).toBeNull();
    expect(usedBetween(u(38), u(150, 'local'))).toBeNull();
    expect(usedBetween(null, u(1))).toBeNull();
  });
});

describe('reserva durante el análisis', () => {
  /** Cuenta simulada: cada solicitud gasta `cost` recién al salir; `min` es lo menos que llegó a quedar. */
  const account = (remaining: number, scanCost = 7) => {
    const a = { remaining, min: remaining, reads: 0, fail: false };
    const spend = (n: number) => { a.remaining -= n; a.min = Math.min(a.min, a.remaining); };
    const ctrl = new AbortController();
    const guard = reserveGuard({ reserve: DEFAULT_RESERVE, read: async () => { a.reads++; return a.fail ? null : { remaining: a.remaining }; }, signal: ctrl.signal, sleep: async () => undefined });
    const base = deps();
    const slow = async <T,>(n: number, v: T) => { await new Promise(r => setTimeout(r, 1)); spend(n); return v; };
    const d = { ...base,
      loadHistory: vi.fn((_l: number, _s: number) => guard.run(MAX_CALLS.history, () => slow(1, {}))),
      loadScanner: vi.fn((_id: number) => guard.run(MAX_CALLS.scan, () => slow(scanCost, { data_status: 'available' }))),
      loadOdds: vi.fn((_id: number) => guard.run(MAX_CALLS.odds, () => slow(1, { bookmakers: [{}] }))) };
    return { a, d, ctrl, guard };
  };
  const s = pick(of('Inglaterra', 'Portugal', 'Israel'));
  it('con cuota de sobra procesa todo y la estimación coincide', async () => {
    const { a, d, guard } = account(7000);
    const r = selectionResult(s, s.missing, await run(s.missing, d), null);
    expect([r.analyzed, guard.stopped(), 7000 - a.remaining]).toEqual([30, null, s.missing.calls]);
  });
  it('nunca queda por debajo de 2.000, aun si los análisis cuestan el máximo o se parte de cualquier saldo', async () => {
    for (const cost of [7, 20, MAX_CALLS.scan]) for (const start of [1990, 2000, 2005, 2012, 2053, 2055, 2100, 2240]) {
      const { a, d, guard } = account(start, cost);
      const p = await run(s.missing, d);
      const r = selectionResult(s, s.missing, { ...p, stopped: guard.stopped() ?? p.stopped }, null);
      if (start > DEFAULT_RESERVE) expect(a.min).toBeGreaterThan(DEFAULT_RESERVE); else expect(a.min).toBe(start);
      expect(r.stopped).toContain('reserva de 2.000');
      // Lo que no terminó no figura como analizado y los grupos siguen sumando el total.
      expect(r.unprocessed).toBeGreaterThan(0);
      expect(r.analyzed).toBe(s.items.filter(i => p.scan.get(i.id) === 'ok' && i.seasons.every(k => p.history.get(k) === 'ok')).length);
      expect(r.analyzed + r.already + r.untouched + r.noData + r.errors + r.unprocessed).toBe(30);
    }
  });
  it('si otra función consume mientras tanto, también se detiene', async () => {
    const { a, guard } = account(2300);
    let t = 0; const g = reserveGuard({ reserve: 2000, read: async () => ({ remaining: a.remaining }), signal: new AbortController().signal, now: () => t });
    await g.run(1, async () => 1);
    a.remaining = 2005; t = 16_000;
    const task = vi.fn(async () => 1);
    await expect(g.run(1, task)).rejects.toThrow('reserva');
    expect(task).not.toHaveBeenCalled();
    expect(guard.stopped()).toBeNull();
  });
  it('si no puede leer el contador, no consulta', async () => {
    const { a, d, guard } = account(7000); a.fail = true;
    const r = selectionResult(s, s.missing, await run(s.missing, d), null);
    expect([r.analyzed, a.remaining, a.reads]).toEqual([0, 7000, 3]);
    expect(guard.stopped()).toContain('no se pudo leer la cuota');
  });
  it('tras cancelar no sale ninguna solicitud en espera', async () => {
    const { a, ctrl, guard } = account(7000); ctrl.abort();
    await expect(guard.run(1, async () => { a.remaining--; })).rejects.toThrow('cancelado');
    expect(a.remaining).toBe(7000);
  });
});

describe('resumen', () => {
  const items = day.filter(f => f.leagueId === 10), ids = items.map(f => f.id);
  it('un partido con error, sin datos o sin terminar no figura como analizado', async () => {
    const s = pick(items), d = deps();
    d.loadScanner.mockImplementation(async id => {
      if (id === ids[0]) throw new RealApiError('falló', 'provider');
      return { data_status: id === ids[1] ? 'unavailable' : id === ids[2] ? 'partial' : 'available' };
    });
    const r = selectionResult(s, s.missing, await run(s.missing, d), 30);
    expect(r).toMatchObject({ total: 5, analyzed: 3, partial: 1, errors: 1, noData: 1, unprocessed: 0, withoutInfo: 2, seasons: 2 });
    expect(r.messages).toHaveLength(1);
  });
  it('si falla la temporada compartida, ninguno de sus partidos cuenta como analizado', async () => {
    const s = pick(items), d = deps();
    d.loadHistory.mockImplementation(async () => { throw new RealApiError('x', 'provider'); });
    expect(selectionResult(s, s.missing, await run(s.missing, d), 5)).toMatchObject({ analyzed: 0, errors: 5, withoutInfo: 5, seasons: 0 });
  });
  it('detenido por límite: lo pendiente queda sin procesar y los grupos suman el total', async () => {
    const s = pick(items), d = deps();
    d.loadScanner.mockImplementation(async () => { throw new RealApiError('cupo', 'rate_limit', 3600); });
    const r = selectionResult(s, s.missing, await run(s.missing, d), null);
    expect(r.stopped).toMatch(/Límite/);
    expect(r.analyzed).toBe(0);
    expect(r.analyzed + r.already + r.untouched + r.noData + r.errors + r.unprocessed).toBe(5);
    const html = renderToStaticMarkup(<SelectionSummary r={r} onClose={() => {}} />);
    expect(html).toContain('DETENIDO');
    expect(html).toContain('no se pudo medir');
  });
});

describe('ventana ANALIZAR', () => {
  const s = pick(of('Israel'), saved({ scans: new Map([[201, true], [202, false]]), histories: new Map([['30:2026', true]]) }));
  const ask: SelectionAsk = { s, scope: '20/12/26 · Por jugar · Israel', hidden: null, reserve: null, failed: false };
  const fail = () => { throw new Error('no debe ejecutarse al dibujar'); };
  const option = (a: Partial<SelectionAsk>, remaining: number | null, expired = false) => renderToStaticMarkup(<SelectionOption a={{ ...ask, ...a }} remaining={remaining} onRun={fail} startExpired={expired} />);
  it('muestra conteos, costo seguro e incierto, y la casilla desactivada', () => {
    const html = option({}, 7000);
    for (const t of ['20/12/26 · Por jugar · Israel', 'Partidos de la vista', 'Temporadas compartidas', 'Seguras:', 'Inciertas:', 'ANALIZAR ESTA SELECCIÓN', 'Incluir también datos vencidos de esta selección']) expect(html).toContain(t);
    expect(html).not.toContain('checked');
    expect(html).not.toMatch(/<button[^>]*disabled/);
    expect(option({}, 7000, true)).toContain(`≈ ${s.withExpired.calls}`);
    expect(s.withExpired.calls).toBe(s.missing.calls + CALLS_PER_SCAN + 1);
  });
  it('sin cuota suficiente o sin leerla, el botón queda bloqueado con el motivo', () => {
    for (const html of [option({}, 5), option({}, null), option({ failed: true }, null)]) expect(html).toMatch(/<button[^>]*disabled/);
    expect(option({}, 5)).toContain('No entra en la cuota');
  });
  it('no deja invadir la reserva establecida, ni ejecutar sin conocerla', () => {
    const c = s.missing.calls;
    for (const html of [option({ reserve: 2000 }, 2000 + c), option({ reserve: 'reading' }, 7000), option({ reserve: 'failed' }, 7000)]) expect(html).toMatch(/<button[^>]*disabled/);
    expect(option({ reserve: 2000 }, 2000 + c)).toContain('No entra en la reserva establecida');
    expect(option({ reserve: 2000 }, 2001 + c)).not.toMatch(/<button[^>]*disabled/);
  });
  it('dice qué partidos dejan fuera los filtros aplicados', () => {
    expect(option({ hidden: { n: 8, noData: 6 } }, 7000)).toContain('8 partidos; a 6 todavía les faltan datos');
  });
  it('las dos opciones globales siguen iguales con y sin la nueva', () => {
    const plan = planDay(day, league, undefined, NOW);
    const split = splitDay(plan, saved({ scans: new Map([[1, true]]), histories: new Map([['10:2026', true]]) }), NOW);
    const render = (selection?: SelectionAsk) => renderToStaticMarkup(<AnalyzeDialog o={{ ...split, all: plan, saved: 1, remaining: 7000, selection }} listCall={1} onRun={fail} onRunSelection={fail} onClose={() => {}} />);
    const old = render(), now = render(ask);
    expect(old).not.toContain('esta vista');
    const body = (h: string) => h.slice(h.indexOf('<b>1</b> análisis ya están'));
    expect(body(now)).toBe(body(old));
    for (const t of ['Completar lo que falta (≈', 'Recalcular lo vencido… (≈', 'Renovar también 1 temporada']) expect(now).toContain(t);
    expect(now.indexOf('ANALIZAR ESTA SELECCIÓN')).toBeLessThan(now.indexOf('Completar lo que falta'));
  });
});
