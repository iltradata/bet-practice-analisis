// Históricos completados con lo ya guardado y aviso de racha incompleta. Sin red: todo son datos en memoria.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RealAnalysis } from '../realApi';
import { Evidence, INCOMPLETE_STREAK, analysisGap, completeHistory, scannerMissing, scannerUnverified, streakGap, verifyHt, type HistoryReview } from './completeHistory';
import type { LeagueHistory, StudioFixture } from './data';
import { DEFAULT_PROFILE, buildLeagueIndexes, leagueIndex, type HistMatch } from './engine';
import { passes, type FilterState } from './filters';
import { STANDARD_CRITERIA, STREAK_BY_ID, htOverLastN, streakInCompetition } from './prematch';
import { computeRow } from './pages/PrePartido';
import { DEFAULT_USER_PROFILE } from './store';
import { rowsFromAnalysis } from '../tendencias/model';

const DAY = 86_400_000; const H = 3_600_000;
const KICK = Date.parse('2026-12-19T13:00:00Z');
const NOW = KICK - 6 * H;
const LEAGUE = 496; const A = 20110; const B = 6155; const X = 900;
const NAME: Record<number, string> = { [A]: 'Equipo A', [B]: 'Equipo B', [X]: 'Rival X' };
const iso = (t: number) => new Date(t).toISOString();
const day = (t: number) => iso(t - 5 * H).slice(0, 10);
type Ht = [number, number] | null;
const team = (id: number) => ({ id, name: NAME[id] ?? `Equipo ${id}`, logo: null });
const hm = (id: number, t: number, home: number, away: number, ht: Ht, ft: [number, number] = [4, 4], extra: Partial<HistMatch> = {}): HistMatch => ({
  id, date: iso(t), t, status: 'FT', home: team(home), away: team(away), ft: { home: ft[0], away: ft[1] }, ht: ht && { home: ht[0], away: ht[1] }, leagueId: LEAGUE, season: 2026, ...extra,
});
const hist = (matches: HistMatch[], savedAt: number, extra: Partial<LeagueHistory> = {}): LeagueHistory => ({
  leagueId: LEAGUE, season: 2026, name: 'Liga', country: 'X', logo: null, flag: null, closed: false, savedAt: iso(savedAt), expiresAt: null, fromCache: true, matches, ...extra,
});
const li = (id: number, t: number, home: number, away: number, ht: Ht, ft: [number, number] | null = [4, 4], status = 'FT', league = LEAGUE, season = 2026) => ({
  id, date: iso(t), round: 'J1', competition: 'Liga', league_id: league, league_season: season, status: { short: status, elapsed: null }, goals: { home: ft?.[0] ?? null, away: ft?.[1] ?? null },
  halftime: { home: ht?.[0] ?? null, away: ht?.[1] ?? null }, home_team: team(home), away_team: team(away),
}) as unknown as StudioFixture;
type AuditIn = { id: number; t: number; home: number; away: number; ht: Ht; status?: string; ft?: [number, number] };
const scan = (fixture: number, at: number, rows: AuditIn[], sides: [number, number] = [A, B]): RealAnalysis => ({
  fixture_id: fixture, updated_at: iso(at), requested_season: 2026, descriptive_average: 80,
  indicators: [{ key: 'home_last_20', used_matches: rows.filter(r => r.ft).map(r => ({ fixture_id: r.id, date: iso(r.t), home_team: NAME[r.home], away_team: NAME[r.away], fulltime_home: r.ft![0], fulltime_away: r.ft![1], halftime_home: r.ht?.[0] ?? null, halftime_away: r.ht?.[1] ?? null })) }],
  audit: rows.flatMap(r => (['home', 'away'] as const).flatMap((scope, i) => (r.home === sides[i] || r.away === sides[i] ? [{
    scope, fixture_id: r.id, date: iso(r.t), team_id: sides[i], opponent: NAME[r.home === sides[i] ? r.away : r.home], venue: r.home === sides[i] ? 'home' : 'away', league_id: LEAGUE, league_name: 'Liga', league_type: 'League',
    league_season: 2026, status: r.status ?? 'FT', halftime_home: r.ht?.[0] ?? null, halftime_away: r.ht?.[1] ?? null, had_goal: null, included: true, reason: null, indicators: [],
  }] : []))),
}) as unknown as RealAnalysis;
/** Listas de todos los días entre el guardado y el partido, para que no falte cobertura. */
const cover = (ev: Evidence, from: number, items: StudioFixture[] = []) => { for (let t = from; day(t) <= day(KICK); t += DAY) ev.addList(day(t), items.filter(f => day(Date.parse(f.date)) === day(t)), NOW); return ev; };
const under = STREAK_BY_ID.get('ht_under0.5')!; const over = STREAK_BY_ID.get('ht_over0.5')!;
const fixture = (id = 1) => li(id, KICK, A, B, null, null, 'NS');
const rowOf = (h: LeagueHistory, review?: HistoryReview, universe: 'profile' | 'competition' = 'profile') => computeRow(fixture(), {
  index: leagueIndex(buildLeagueIndexes(h.matches), LEAGUE), status: new Map([[`${LEAGUE}:2026`, 'ready'], [`${LEAGUE}:2025`, 'error']]), profile: DEFAULT_PROFILE, user: DEFAULT_USER_PROFILE, kind: 'league', universe,
  critSet: STANDARD_CRITERIA, reviews: review && new Map([[`${LEAGUE}:2026`, review]]),
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('completar el histórico con lo guardado', () => {
  const last = KICK - 4 * DAY; const save = last + 102 * 60_000;
  const old = hist([hm(10, KICK - 20 * DAY, B, X, [1, 0]), hm(11, KICK - 12 * DAY, X, B, [0, 1])], save);

  it('1 · guardado con el partido en juego: el partido terminado se incorpora desde la lista', () => {
    const { history, review } = completeHistory(old, cover(new Evidence(), save, [li(12, last, B, X, [0, 0], [0, 1])]), NOW);
    expect(history.matches.map(m => m.id)).toEqual([10, 11, 12]);
    expect([review.added, review.gaps.length]).toEqual([1, 0]);
    expect(old.matches).toHaveLength(2); // la copia guardada no se toca
  });
  it('2 · lista que todavía lo muestra en juego: no se inventa nada y la racha queda incompleta', () => {
    const ev = new Evidence(); ev.addList(day(last), [li(12, last, B, X, [0, 0], [0, 0], '2H')], save);
    const { history, review } = completeHistory(old, cover2(ev, save), NOW);
    expect(history.matches).toHaveLength(2);
    expect(review.gaps).toMatchObject([{ id: 12, reason: 'sin_resultado' }]);
    const r = rowOf(history, review);
    expect(r.streaks.get('ht_over0.5')!.away.incomplete).toMatchObject({ lastValid: iso(KICK - 12 * DAY), unresolved: [{ id: 12 }] });
    expect(r.streaks.get('ht_over0.5')!.home.incomplete).toBeUndefined();
  });
  it('3 · se incorpora por fixture ID y por IDs de equipo, competición y temporada, nunca por nombre', () => {
    const same = li(12, last, B, X, [0, 0]);
    const otherLeague = li(13, last, B, X, [0, 0], [4, 4], 'FT', 999); const otherSeason = li(14, last, B, X, [0, 0], [4, 4], 'FT', LEAGUE, 2025);
    const homonym = { ...li(15, last, 777, 778, [0, 0]), home_team: { id: 777, name: NAME[B], logo: null } } as unknown as StudioFixture;
    const { history } = completeHistory(old, cover(new Evidence(), save, [same, otherLeague, otherSeason, homonym]), NOW);
    expect(history.matches.map(m => m.id)).toEqual([10, 11, 12, 15]);
    expect(leagueIndex(buildLeagueIndexes(history.matches), LEAGUE).get(B)!.map(m => m.id)).toEqual([10, 11, 12]); // el homónimo no es el mismo equipo
  });
  it('3b · solo con análisis del ESCÁNER: hacen falta los dos equipos con su ID; con uno solo queda pendiente', () => {
    const row = { id: 12, t: last, home: B, away: X, ht: [0, 0] as Ht, ft: [0, 1] as [number, number] };
    const one = new Evidence(); one.addScan(scan(1, NOW, [row]));
    expect(completeHistory(old, one, NOW).review).toMatchObject({ added: 0, gaps: [{ id: 12, teams: [B], reason: 'sin_marcador' }] });
    one.addScan(scan(2, NOW, [row], [X, 5]));
    const done = completeHistory(old, one, NOW);
    expect(done.history.matches.at(-1)).toMatchObject({ id: 12, home: { id: B, name: NAME[B] }, away: { id: X, name: NAME[X] }, ht: { home: 0, away: 0 }, ft: { home: 0, away: 1 } });
  });
  it('4 · sin duplicados, aunque esté en la lista, en el ESCÁNER y en el propio histórico', () => {
    const ev = cover(new Evidence(), save, [li(12, last, B, X, [0, 0], [0, 1])]);
    ev.addScan(scan(1, NOW, [{ id: 12, t: last, home: B, away: X, ht: [0, 0], ft: [0, 1] }]));
    const twice = { ...old, matches: [...old.matches, old.matches[0]] };
    const once = completeHistory(twice, ev, NOW).history;
    expect(once.matches.map(m => m.id)).toEqual([10, 11, 12]);
    expect(completeHistory(once, ev, NOW).history).toBe(once); // repetirlo no cambia nada
  });
  it('5 · orden cronológico: un partido recuperado del medio queda en su lugar', () => {
    const ev = cover(new Evidence(), save); ev.addList(day(KICK - 15 * DAY), [li(12, KICK - 15 * DAY, B, X, [0, 0])], NOW);
    expect(completeHistory(old, ev, NOW).history.matches.map(m => m.id)).toEqual([10, 12, 11]);
  });
  it('6 · el partido analizado y los posteriores no cuentan', () => {
    const list = [li(1, KICK, A, B, [0, 0], [0, 0]), li(20, KICK + DAY, A, B, [0, 0], [0, 0])];
    const ev = new Evidence(); for (const f of list) ev.addList(day(Date.parse(f.date)), [f], KICK + 3 * DAY);
    const { history } = completeHistory({ ...old, closed: true }, ev, KICK + 3 * DAY);
    expect(history.matches).toHaveLength(4);
    const ix = leagueIndex(buildLeagueIndexes(history.matches), LEAGUE);
    expect(streakInCompetition(ix, B, [2026, 2025], KICK, over)).toMatchObject({ current: 2, n: 2 });
    expect(streakGap(ix.get(A) ?? [], A, KICK, [])).toBeNull();
  });
  it('aplazados y cancelados no son partidos que falten', () => {
    const ev = cover(new Evidence(), save, [li(12, last, B, X, null, null, 'PST'), li(13, last, B, X, null, null, 'CANC')]);
    expect(completeHistory(old, ev, NOW).review.gaps).toEqual([]);
  });
  it('días sin ninguna lista guardada después de la copia: la racha no se da por actual', () => {
    const { history, review } = completeHistory(old, new Evidence(), NOW);
    expect(rowOf(history, review).streaks.get('ht_over0.5')!.away.incomplete).toMatchObject({ uncovered: day(save), unresolved: [] });
    expect(rowOf({ ...history, closed: true }, completeHistory({ ...old, closed: true }, new Evidence(), NOW).review).streaks.get('ht_over0.5')!.away.incomplete).toBeUndefined();
  });
});
function cover2(ev: Evidence, from: number) { for (let t = from + DAY; day(t) <= day(KICK); t += DAY) ev.addList(day(t), [], NOW); return ev; }

describe('marcador al descanso verificable', () => {
  const t1 = KICK - 4 * DAY; const t0 = KICK - 11 * DAY; const save = t1 + DAY;
  const base = (ht: Ht, ft: [number, number] = [4, 4]) => hist([hm(10, t0, B, X, [1, 0]), hm(12, t1, B, X, ht, ft)], save);
  it('7 · HT ausente no es 0-0 ni se deduce del final 0-0', () => {
    const { history, review } = completeHistory(base(null, [0, 0]), cover(new Evidence(), save), NOW);
    expect(history.matches[1].ht).toBeNull();
    expect(rowOf(history, review).streaks.get('ht_over0.5')!.away).toMatchObject({ n: 1, incomplete: { lastValid: iso(t0), unresolved: [{ id: 12 }] } });
  });
  it('8 · dos fuentes que discrepan: no se elige ninguna y se identifica el conflicto', () => {
    const ev = cover(new Evidence(), save); ev.addList(day(t1), [li(12, t1, B, X, [0, 0])], NOW);
    const { history, review } = completeHistory(base([0, 1]), ev, NOW);
    expect(review.conflicts).toEqual([12]);
    expect(history.matches[1]).toMatchObject({ ht: null, htIssue: 'conflict' });
    expect(rowOf(history, review).streaks.get('ht_under0.5')!.away.incomplete?.unresolved[0].id).toBe(12);
  });
  it('9 · HT publicado después: se incorpora; y una misma fuente vale por su copia más reciente', () => {
    const ev = cover(new Evidence(), save); ev.addList(day(t1), [li(12, t1, B, X, [0, 0])], NOW);
    const { history, review } = completeHistory(base(null), ev, NOW);
    expect([history.matches[1].ht, review.filled]).toEqual([{ home: 0, away: 0 }, 1]);
    const late = new Evidence();
    late.addList('2026-12-15', [li(12, t1, B, X, null)], NOW - H); late.addList('2026-12-15', [li(12, t1, B, X, [1, 0])], NOW);
    late.addList('2026-12-15', [li(12, t1, B, X, [3, 3])], NOW - 2 * H); // una copia más vieja no pisa a la nueva
    expect(late.known.get(12)!.readings).toEqual([{ source: 'lista', at: NOW, home: 1, away: 0 }]);
  });
  it('10 · HT mayor que el final de cualquiera de los dos equipos: no se usa', () => {
    expect(verifyHt([{ source: 'historico', at: 1, home: 0, away: 1 }], { home: 2, away: 0 })).toEqual({ ht: null, issue: 'over_ft' });
    const { history, review } = completeHistory(base([0, 1], [2, 0]), cover(new Evidence(), save), NOW);
    expect([review.overFt, history.matches[1].ht]).toEqual([[12], null]);
  });
  it('un HT sin verificar anterior al corte de la racha no la vuelve incompleta', () => {
    const list = [hm(9, t0 - DAY, B, X, null), hm(10, t0, B, X, [1, 0]), hm(12, t1, B, X, [0, 0])];
    expect(streakGap(list, B, KICK, [])).toBeNull();
    expect(streakGap(list.map(m => (m.id === 10 ? { ...m, ht: null } : m)), B, KICK, [])?.unresolved).toHaveLength(2);
    expect(streakGap(list.map(m => ({ ...m, ht: null })), B, KICK, [])).toBeNull(); // liga sin HT: no hay racha que aclarar
  });
});

describe('rachas, frecuencias y coherencia entre pantallas', () => {
  // Del más reciente al más antiguo: 0 = sin gol HT, 1 = con gol HT.
  const seq = '0011101111' + '0111011110'; const t = (i: number) => KICK - (i + 4) * DAY;
  const all = [...seq].map((c, i) => hm(100 + i, t(i), A, X, c === '1' ? [1, 0] : [0, 0])).reverse();
  const missing = li(100, t(0), A, X, [0, 0]);
  const stale = hist(all.filter(m => m.id !== 100), t(0) + H);
  const { history, review } = completeHistory(stale, cover(new Evidence(), t(0) + H, [missing]), NOW);
  const ix = leagueIndex(buildLeagueIndexes(history.matches), LEAGUE);
  it('11 · rachas actuales con y sin gol', () => {
    expect(streakInCompetition(ix, A, [2026, 2025], KICK, under)).toEqual({ current: 2, max: 2, n: 20 });
    expect(streakInCompetition(ix, A, [2026, 2025], KICK, over)).toEqual({ current: 0, max: 4, n: 20 });
  });
  it('12 · frecuencias en ventanas de 5, 10 y 20', () => {
    const last = (n: number) => ix.get(A)!.slice(-n).filter(m => m.ht!.home + m.ht!.away > 0).length;
    expect([last(5), last(10), last(20)]).toEqual([3, 7, 14]);
    expect(htOverLastN(ix, A, [2026, 2025], KICK)).toEqual({ hits: 7, n: 10 });
  });
  it('13 · tarjeta, MISMA COMP., SNIPER y ESCÁNER parten de los mismos partidos', () => {
    for (const u of ['profile', 'competition'] as const) {
      const r = rowOf(history, review, u);
      expect(r.streaks.get('ht_under0.5')!.home).toEqual({ current: 2, max: 2, n: 20 });
      expect(r.crit!.items.flatMap(c => c.matches).some(m => m.id === 100)).toBe(true);
      const f: FilterState = { active: ['k:ht_under0.5:any'], ranges: { 'k:ht_under0.5:any': { min: 2, max: null } }, allCriteria: false, atMax: {} };
      const as = (x: typeof r) => ({ ready: true, fair: null, book: null, value: null, htN: x.htN, stats: x.stats, crit: x.crit, scan: null, streaks: x.streaks });
      expect(passes(as(r), f)).toBe(true);
      const bad = completeHistory(stale, new Evidence(), NOW); // sin la lista: incompleta, no cumple ningún límite
      expect(passes(as(rowOf(bad.history, bad.review, u)), { ...f, ranges: { 'k:ht_under0.5:any': { min: 1, max: null } } })).toBe(false); // la copia vieja daba 1
    }
    const ev = new Evidence(); ev.addList(day(t(0)), [missing], NOW);
    const audit = all.filter(m => m.id !== 100).map(m => ({ id: m.id, t: m.t, home: A, away: X, ht: [0, 0] as Ht }));
    expect(scannerMissing(ev, scan(1, t(0), audit), [A, B], KICK, NOW).map(m => m.id)).toEqual([100]);
    expect(scannerMissing(ev, scan(1, NOW, [...audit, { id: 100, t: t(0), home: A, away: X, ht: [0, 0] }]), [A, B], KICK, NOW)).toEqual([]);
  });
  it('el aviso usa el texto exacto pedido', () => { expect(INCOMPLETE_STREAK).toBe('RACHA INCOMPLETA — HISTÓRICO PENDIENTE DE ACTUALIZACIÓN'); });
});

describe('14 · caso 1621904 / 1621905', () => {
  const T0 = Date.parse('2026-12-15T17:00:00Z'); const SAVED = Date.parse('2026-12-15T18:42:16Z'); const ARRABA = 1; const NAZ = 2;
  // Últimos partidos conocidos: Bnei Jatt venía de seis seguidos con gol HT; Tamra terminó 0-0 al descanso en los dos últimos.
  const jatt = Array.from({ length: 6 }, (_, i) => hm(200 + i, T0 - (i + 1) * 7 * DAY, B, 50 + i, [1, 0]));
  const tamra = [hm(1621417, T0 - 4 * DAY, ARRABA, A, [0, 0], [0, 0]), hm(301, T0 - 11 * DAY, A, 60, [0, 0]), hm(302, T0 - 18 * DAY, 61, A, [0, 1])];
  const stored = hist([...jatt, hm(206, T0 - 60 * DAY, B, 70, [0, 0]), ...tamra].sort((a, b) => a.t - b.t), SAVED);
  it('Bnei Jatt pasa de 6 con gol a 1 sin gol; Tamra 2 sin gol', () => {
    const before = rowOf(stored);
    expect(before.streaks.get('ht_over0.5')!.away).toMatchObject({ current: 6 });
    const ev = cover(new Evidence(), SAVED, [li(1621904, T0, B, NAZ, [0, 0], [0, 1])]);
    const { history, review } = completeHistory(stored, ev, NOW);
    for (const u of ['profile', 'competition'] as const) {
      const r = rowOf(history, review, u);
      expect(r.streaks.get('ht_over0.5')).toMatchObject({ home: { current: 0 }, away: { current: 0, max: 6 } });
      expect(r.streaks.get('ht_under0.5')).toMatchObject({ home: { current: 2 }, away: { current: 1 } });
      expect(r.streaks.get('ht_under0.5')!.away.incomplete).toBeUndefined();
    }
  });
});

describe('ESCÁNER y TENDENCIAS «Todas»: avisan lo que el análisis guardado no puede confirmar', () => {
  const rows = [0, 1, 2].map(i => ({ id: 700 + i, t: KICK - (5 + i * 7) * DAY, home: A, away: X, ht: [i === 2 ? 1 : 0, 0] as Ht, ft: [2, 1] as [number, number] }));
  it('análisis al día: sin aviso', () => {
    const ev = new Evidence(); const a = scan(1, NOW, rows); ev.addScan(a);
    expect(analysisGap(ev, a, 'home', A, KICK, NOW)).toBeNull();
    expect(scannerUnverified(ev, a)).toEqual([]);
  });
  it('partido jugado después del análisis: racha incompleta', () => {
    const late = KICK - 2 * DAY; const ev = cover(new Evidence(), late - DAY, [li(750, late, A, X, [1, 0])]); const a = scan(1, late - H, rows); ev.addScan(a);
    expect(analysisGap(ev, a, 'home', A, KICK, NOW)?.unresolved.map(m => m.id)).toEqual([750]);
  });
  it('HT en conflicto: no entra en la racha, se avisa y el análisis no cambia', () => {
    const ev = new Evidence(); const a = scan(1, NOW, rows); const copy = JSON.stringify(a); ev.addScan(a); ev.addList(day(rows[0].t), [li(700, rows[0].t, A, X, [1, 0], [2, 1])], NOW);
    expect(scannerUnverified(ev, a).map(m => m.id)).toEqual([700]);
    expect(analysisGap(ev, a, 'home', A, KICK, NOW)?.unresolved.map(m => m.id)).toEqual([700]);
    expect(rowsFromAnalysis(a, 'home', NAME[A], id => ev.unverified(id)).all.find(r => r.id === 700)?.ht).toBe('missing');
    expect(JSON.stringify(a)).toBe(copy);
  });
  it('lo que un histórico marca como no verificable vale también para el ESCÁNER', () => {
    const ev = new Evidence(); const a = scan(1, NOW, rows); ev.addScan(a);
    completeHistory(hist([hm(700, rows[0].t, A, X, [1, 0], [2, 1])], NOW), ev, NOW);
    expect(scannerUnverified(ev, a).map(m => m.id)).toEqual([700]);
  });
});
