// PARTIDOS DEL DÍA: solo los partidos de esa fecha, corte a las 00:00 de Colombia, cada partido una vez, alineados primero.
import { describe, expect, it } from 'vitest';
import type { HistMatch } from '../studio/engine';
import type { LeagueHistory, StudioFixture } from '../studio/data';
import { bogotaDay, buildPool, dayFixtures, otherAligned, pairOf, rankDay, rankTeams, trendOf, type DayFilters } from './ranking';

const DATE = '2026-12-17', CUT = Date.parse(`${DATE}T00:00:00-05:00`), DAY = 86_400_000;
let nid = 1;
const team = (id: number) => ({ id, name: id >= 900 ? `Relleno ${id}` : `Equipo ${id}`, logo: null });
const m = (t: number, h: number, a: number, gh: number, ga: number, leagueId = 1): HistMatch =>
  ({ id: nid++, t, date: new Date(t).toISOString(), round: null, status: 'FT', home: team(h), away: team(a), ft: { home: gh, away: ga }, ht: null, leagueId, season: 2026 }) as HistMatch;
/** `n` partidos antes del corte: los `overs` más recientes con 3-1 y el resto 1-0. Rivales de relleno distintos. */
const run = (id: number, n: number, overs: number, leagueId = 1) =>
  Array.from({ length: n }, (_, i) => m(CUT - (i + 1) * DAY, id, 900 + id * 30 + i, i < overs ? 3 : 1, i < overs ? 1 : 0, leagueId));
const league = (matches: HistMatch[], leagueId = 1, name = 'Liga'): LeagueHistory => ({ leagueId, season: 2026, name, country: 'Spain', logo: null, flag: null, closed: false, savedAt: '', expiresAt: null, fromCache: true, matches });
/** `at`: hora de Colombia del inicio. */
const fx = (id: number, h: number, a: number, at = `${DATE}T15:00:00-05:00`, status = 'NS', leagueId = 1) =>
  ({ id, date: new Date(Date.parse(at)).toISOString(), status: { short: status, long: '', elapsed: null }, competition: 'Liga', country: 'Spain', league_id: leagueId, league_season: 2026, home_team: team(h), away_team: team(a), goals: { home: null, away: null } }) as unknown as StudioFixture;
const O25 = trendOf('goals', 2.5, 'over'), WIN = trendOf('result', 0.5, 'over');
const F: DayFilters = { size: 10, min: 70, full: true, league: null };

describe('partidos del día', () => {
  it('fecha real de Colombia: un partido a las 20:00 del 17 es del 17 aunque en UTC ya sea el 18', () => {
    expect(bogotaDay('2026-12-18T01:00:00.000Z')).toBe('2026-12-17');
    expect(bogotaDay('2026-12-17T04:59:00.000Z')).toBe('2026-12-16');
    expect(bogotaDay('2026-12-17T05:00:00.000Z')).toBe('2026-12-17');
  });
  it('solo los partidos de esa fecha, cada uno una vez y sin aplazados ni cancelados', () => {
    const items = [fx(1, 1, 2), fx(1, 1, 2), fx(2, 3, 4, `${DATE}T20:00:00-05:00`), fx(3, 5, 6, '2026-12-18T10:00:00-05:00'), fx(4, 7, 8, `${DATE}T12:00:00-05:00`, 'PST'), fx(5, 9, 10, '2026-12-16T23:30:00-05:00')];
    const d = dayFixtures(items, DATE);
    expect(d.list.map(f => f.id)).toEqual([1, 2]);
    expect(d).toMatchObject({ moved: 2, off: 1 });
  });
  it('no muestra equipos que juegan otro día ni equipos sin partido', () => {
    const hist = [league([...run(1, 10, 9), ...run(2, 10, 9), ...run(3, 10, 10), ...run(4, 10, 10), ...run(5, 10, 10)])];
    const today = fx(10, 1, 2), tomorrow = fx(11, 3, 4, '2026-12-18T15:00:00-05:00');
    const pool = buildPool(hist, [today, tomorrow], CUT);
    const { rows } = rankDay(pool, dayFixtures([today, tomorrow], DATE).list, O25, F);
    expect(rows.map(r => r.fixture.id)).toEqual([10]);
    // El ranking general sí los muestra: los equipos 3, 4 y 5 con 100% aparecen aunque no jueguen ese día.
    const general = rankTeams(pool, O25, { ...F, aligned: false });
    expect(general.map(r => r.entry.teamId).slice(0, 3).sort()).toEqual([3, 4, 5]);
  });
  it('corte a las 00:00: los partidos jugados ese mismo día (antes del inicio) y después no entran', () => {
    const before = run(1, 10, 7), later = [m(CUT + 2 * 3600_000, 1, 990, 0, 0), m(CUT + 2 * DAY, 1, 991, 0, 0)];
    const hist = [league([...before, ...later, ...run(2, 10, 10)])];
    const f = fx(20, 1, 2, `${DATE}T19:00:00-05:00`);
    const pool = buildPool(hist, [f], CUT);
    const [row] = rankDay(pool, [f], O25, F).rows;
    expect(row.sides[0].own).toEqual({ hits: 7, n: 10 });
    expect(row.sides[0].entry.games.every(g => g.t < CUT)).toBe(true);
    // Mismo corte para todos: un partido a las 23:00 usa exactamente los mismos datos.
    const late = fx(21, 1, 2, `${DATE}T23:00:00-05:00`);
    expect(rankDay(buildPool(hist, [late], CUT), [late], O25, F).rows[0].sides[0].own).toEqual({ hits: 7, n: 10 });
  });
  it('70% exacto cumple y 60% no; con «muestra completa» hacen falta los 10', () => {
    const hist = [league([...run(1, 10, 7), ...run(2, 10, 6), ...run(3, 8, 8), ...run(4, 10, 0)])];
    const a = fx(30, 1, 2), b = fx(31, 3, 4);
    const pool = buildPool(hist, [a, b], CUT);
    const r = rankDay(pool, [a, b], O25, F);
    expect(r.rows.map(x => x.fixture.id)).toEqual([30]);
    expect(r.rows[0].sides.map(s => s.trend)).toEqual([true, false]);
    expect(r.coverage).toEqual({ scheduled: 2, history: 2, full: 1, individual: 1, aligned: 0 });
    // Sin muestra completa, 8 de 8 cuenta (mínimo 5 partidos).
    expect(rankDay(pool, [a, b], O25, { ...F, full: false }).rows.map(x => x.fixture.id).sort()).toEqual([30, 31]);
  });
  it('alineados primero; dentro de cada grupo manda el porcentaje más bajo de los dos', () => {
    const hist = [league([...run(1, 10, 8), ...run(2, 10, 8), ...run(3, 10, 10), ...run(4, 10, 7), ...run(5, 10, 10), ...run(6, 10, 2), ...run(7, 10, 9), ...run(8, 10, 5)])];
    const list = [fx(40, 5, 6), fx(41, 1, 2), fx(42, 3, 4), fx(43, 7, 8)];
    const pool = buildPool(hist, list, CUT);
    const { rows, coverage } = rankDay(pool, list, O25, F);
    // 41: 80/80 alineado · 42: 100/70 alineado (más bajo 70) · 43: 90/50 individual · 40: 100/20 individual.
    expect(rows.map(r => [r.fixture.id, r.aligned])).toEqual([[41, true], [42, true], [43, false], [40, false]]);
    expect(rows.map(r => r.place)).toEqual([1, 2, 3, 4]);
    expect(coverage).toMatchObject({ scheduled: 4, individual: 4, aligned: 2 });
    expect(pairOf(rows[1].best)).toEqual([{ hits: 10, n: 10 }, { hits: 7, n: 10 }]);
  });
  it('una muestra parcial queda detrás de los partidos con las dos muestras completas', () => {
    const hist = [league([...run(1, 3, 3), ...run(2, 10, 8), ...run(3, 10, 9), ...run(4, 10, 6)])];
    const list = [fx(45, 1, 2), fx(46, 3, 4)];
    const { rows } = rankDay(buildPool(hist, list, CUT), list, O25, F);
    // 45: local 3 de 3 (parcial) y visitante 8/10 · 46: 90/60 con las dos completas.
    expect(rows.map(r => [r.fixture.id, r.aligned, r.sides.map(s => s.trend)])).toEqual([[46, false, [true, false]], [45, false, [false, true]]]);
  });
  it('complementaria: el visitante gana y el local pierde, en el sentido correcto', () => {
    const wins = (id: number, n: number, k: number) => Array.from({ length: n }, (_, i) => m(CUT - (i + 1) * DAY, id, 950 + id * 20 + i, i < k ? 2 : 0, i < k ? 0 : 1));
    const loses = (id: number, n: number, k: number) => Array.from({ length: n }, (_, i) => m(CUT - (i + 1) * DAY, id, 960 + id * 20 + i, i < k ? 0 : 2, i < k ? 1 : 0));
    const hist = [league([...loses(1, 10, 8), ...wins(2, 10, 9)])];
    const f = fx(50, 1, 2);
    const [row] = rankDay(buildPool(hist, [f], CUT), [f], WIN, F).rows;
    expect(row.aligned).toBe(true);
    expect(row.best.main).toBe(1);
    expect(pairOf(row.best)).toEqual([{ hits: 8, n: 10 }, { hits: 9, n: 10 }]);
  });
  it('equipos con el mismo nombre en competiciones distintas no se mezclan', () => {
    const a = run(1, 10, 10, 1), b = run(1, 10, 0, 2);
    const hist = [league([...a, ...run(2, 10, 10, 1)], 1, 'Liga A'), league([...b, ...run(2, 10, 0, 2)], 2, 'Liga B')];
    const f1 = fx(60, 1, 2, `${DATE}T15:00:00-05:00`, 'NS', 1), f2 = fx(61, 1, 2, `${DATE}T16:00:00-05:00`, 'NS', 2);
    const pool = buildPool(hist, [f1, f2], CUT);
    const r = rankDay(pool, [f1, f2], O25, F);
    expect(r.rows.map(x => x.fixture.id)).toEqual([60]);
    expect(rankDay(pool, [f1, f2], O25, { ...F, league: 2 }).coverage).toMatchObject({ scheduled: 1, history: 1, individual: 0 });
  });
  it('sin histórico de un equipo, el partido cuenta como programado pero no se clasifica', () => {
    const hist = [league(run(1, 10, 10))];
    const f = fx(70, 1, 555);
    const r = rankDay(buildPool(hist, [f], CUT), [f], O25, F);
    expect(r).toMatchObject({ rows: [], coverage: { scheduled: 1, history: 0, full: 0, individual: 0, aligned: 0 } });
  });
  it('«también alineado» no repite el mercado elegido', () => {
    const hist = [league([...run(1, 10, 10), ...run(2, 10, 10)])];
    const f = fx(80, 1, 2);
    const [row] = rankDay(buildPool(hist, [f], CUT), [f], O25, F).rows;
    const ids = otherAligned(row, O25).map(c => c.id);
    expect(ids).not.toContain('over25');
    expect(ids).toContain('over15');
  });
});
