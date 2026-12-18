import { describe, expect, it } from 'vitest';
import { buildTeamIndex, type HistMatch } from '../studio/engine';
import type { RealAnalysis } from '../realApi';
import { AVERAGE, MARKET, MARKETS, MIN_LEAGUE, avg, byVenue, first, freq, gaps, leagueFreq, leagueMean, leagueRows, makeRow, mean, ranking, rate, rolling, rowsFromAnalysis, rowsFromHistory, second, streak, strengths, total, venueOf, type Row } from './model';

const DAY = 86_400_000, T0 = Date.parse('2026-01-01T00:00:00Z');
const match = (id: number, day: number, home: number, away: number, ft: [number, number], ht: [number, number] | null): HistMatch => ({
  id, t: T0 + day * DAY, date: new Date(T0 + day * DAY).toISOString(), status: 'FT', leagueId: 1, season: 2026,
  home: { id: home, name: `E${home}`, logo: null }, away: { id: away, name: `E${away}`, logo: null },
  ft: { home: ft[0], away: ft[1] }, ht: ht && { home: ht[0], away: ht[1] } });
const row = (gf: number, ga: number, hf: number | null = 0, ha: number | null = 0, t = 0, home = true): Row =>
  ({ ...makeRow({ id: t, t, date: '', competition: null }, true, 'X', { home: gf, away: ga }, { home: hf, away: ha }), home });

describe('partido visto desde un equipo', () => {
  it('invierte los goles del visitante, también al descanso', () => {
    const r = makeRow({ id: 1, t: 0, date: '', competition: null }, false, 'X', { home: 1, away: 3 }, { home: 1, away: 0 });
    expect([r.gf, r.ga, r.hf, r.ha]).toEqual([3, 1, 0, 1]);
    expect([total(r), first(r), second(r)]).toEqual([4, 1, 3]);
  });
  it('sin resultado al descanso no inventa un 0-0, y lo contradictorio no se usa', () => {
    const none = row(2, 1, null, null), bad = row(1, 0, 2, 0);
    expect([none.ht, bad.ht, first(none), second(bad)]).toEqual(['missing', 'bad', null, null]);
    const rows = [none, bad, row(1, 1, 1, 0)];
    expect(freq(rows, MARKET.get('ht05')!.test)).toEqual({ hits: 1, n: 1 });
    expect(freq(rows, MARKET.get('o15')!.test)).toEqual({ hits: 2, n: 3 }); // el resultado final sí cuenta
    expect(gaps(rows)).toEqual({ missing: 1, bad: 1 });
  });
});

describe('muestras', () => {
  const ms = [match(1, 1, 10, 20, [1, 0], [0, 0]), match(2, 2, 20, 10, [2, 2], [1, 1]), match(3, 3, 10, 30, [0, 3], null), match(4, 9, 10, 20, [5, 0], [2, 0])];
  const index = buildTeamIndex(ms);
  it('ordena del más reciente al más antiguo y nunca usa partidos iguales o posteriores al corte', () => {
    expect(rowsFromHistory(index, 10, T0 + 9 * DAY).map(r => r.id)).toEqual([3, 2, 1]);
  });
  it('separa local y visitante, y «según el partido» usa la condición de cada equipo', () => {
    const rows = rowsFromHistory(index, 10, Infinity);
    expect(byVenue(rows, 'home').map(r => r.id)).toEqual([4, 3, 1]);
    expect(byVenue(rows, 'away').map(r => r.id)).toEqual([2]);
    expect([venueOf('fixture', 'home'), venueOf('fixture', 'away'), venueOf('all', 'away'), venueOf('home', 'away')]).toEqual(['home', 'away', 'all', 'home']);
  });
  it('sin partidos informa vacío, no cero por ciento', () => {
    expect(rowsFromHistory(index, 99, Infinity)).toEqual([]);
    expect([rate(freq([], () => true)), avg(mean([], total))]).toEqual([null, null]);
  });
});

describe('mercados', () => {
  it('cada definición con marcadores límite', () => {
    const t = (id: string, r: Row) => MARKET.get(id)!.test(r);
    expect([t('o15', row(1, 0)), t('o15', row(1, 1)), t('o25', row(1, 1)), t('o25', row(2, 1)), t('o35', row(2, 1)), t('o35', row(4, 0)), t('u25', row(2, 0)), t('u25', row(2, 1))]).toEqual([false, true, false, true, false, true, true, false]);
    expect([t('btts', row(1, 1)), t('btts', row(3, 0)), t('clean', row(0, 0)), t('clean', row(0, 1)), t('for15', row(1, 5)), t('ag15', row(1, 2)), t('win', row(1, 0)), t('draw', row(0, 0)), t('nolose', row(0, 1))]).toEqual([true, false, true, false, false, true, true, true, false]);
    expect([t('ht15', row(2, 0, 1, 0)), t('ht15', row(2, 0, 2, 0)), t('st05', row(2, 0, 2, 0)), t('st15', row(3, 0, 1, 0))]).toEqual([false, true, false, true]);
  });
  it('más y menos de 2,5 son complementarios', () => {
    const rows = [0, 1, 2, 3, 4].map(g => row(g, 0));
    expect(freq(rows, MARKET.get('o25')!.test).hits + freq(rows, MARKET.get('u25')!.test).hits).toBe(5);
    expect(new Set(MARKETS.map(m => m.id)).size).toBe(MARKETS.length);
  });
});

describe('promedio de la competición', () => {
  const many = Array.from({ length: MIN_LEAGUE }, (_, i) => match(i + 1, i, 1 + (i % 5), 10 + (i % 5), [2, 0], [1, 0]));
  it('cuenta cada partido una vez y compara en la misma condición', () => {
    const l = leagueRows([...many, many[0]], Infinity); // repetido: no duplica
    expect(l.matches).toBe(30);
    expect(leagueFreq(l, MARKET.get('o15')!, 'all')).toEqual({ hits: 30, n: 30 });
    expect(leagueFreq(l, MARKET.get('for05')!, 'all')).toEqual({ hits: 30, n: 60 });
    expect(leagueFreq(l, MARKET.get('for05')!, 'home')).toEqual({ hits: 30, n: 30 });
    expect(leagueFreq(l, MARKET.get('for05')!, 'away')).toEqual({ hits: 0, n: 30 });
    expect(avg(leagueMean(l, AVERAGE.get('gf')!, 'away')!)).toBe(0);
  });
  it('sin cobertura suficiente no muestra promedio', () => {
    const l = leagueRows(many, T0 + 10 * DAY);
    expect(l.matches).toBe(10);
    expect(MARKETS.every(m => leagueFreq(l, m, 'all') === null && leagueFreq(l, m, 'home') === null)).toBe(true);
    expect(leagueFreq(null, MARKETS[0], 'all')).toBeNull();
  });
});

describe('fortalezas y debilidades', () => {
  const team = (gf: number, n = 10) => Array.from({ length: n }, (_, i) => row(gf, 1, 0, 0, i));
  it('ordena, y los empates comparten puesto sin inventar una fortaleza', () => {
    const teams = new Map([[1, team(5)], [2, team(4)], [3, team(3)], [4, team(2)], [5, team(2)], [6, team(0)]]);
    const of = (id: number) => ranking(teams, id).find(r => r.id === 'gf')!;
    expect([of(1).place, of(4).place, of(5).place, of(6).place, of(1).teams]).toEqual([1, 4, 4, 6, 6]);
    expect(strengths(ranking(teams, 1)).strong.map(r => r.id)).toContain('gf');
    expect(strengths(ranking(teams, 6)).weak.map(r => r.id)).toContain('gf');
    expect(strengths(ranking(teams, 1)).strong.map(r => r.id)).not.toContain('ga'); // todos reciben lo mismo
    expect(strengths(ranking(teams, 1)).weak.map(r => r.id)).not.toContain('ga');
  });
  it('no compara con pocos equipos o pocos partidos', () => {
    expect(ranking(new Map([1, 2, 3, 4, 5].map(i => [i, team(i)])), 1)).toEqual([]);
    expect(ranking(new Map([1, 2, 3, 4, 5, 6, 7].map(i => [i, team(i, i === 1 ? 7 : 10)])), 1)).toEqual([]);
  });
});

describe('rachas y evolución', () => {
  const yes = (r: Row) => r.gf > 0;
  it('racha actual, máxima y si llega al límite de lo guardado', () => {
    const rows = [1, 1, 0, 1, 1, 1].map((g, i) => row(g, 0, 0, 0, 10 - i));
    expect(streak(rows, yes)).toEqual({ on: true, current: 2, best: 3, n: 6, open: false });
    expect(streak(rows.slice(2), yes)).toEqual({ on: false, current: 1, best: 3, n: 4, open: false });
    expect(streak(rows.slice(0, 2), yes)).toEqual({ on: true, current: 2, best: 2, n: 2, open: true });
    expect(streak([], yes).n).toBe(0);
  });
  it('un partido sin dato no corta la racha', () => {
    expect(streak([row(1, 0, 1, 0), row(2, 0, null, null), row(1, 0, 1, 0)], MARKET.get('ht05')!.test)).toMatchObject({ current: 2, n: 2 });
  });
  it('promedio móvil de 5, del más antiguo al más reciente', () => {
    const rows = [6, 5, 4, 3, 2, 1].map((g, i) => row(g, 0, 0, 0, 10 - i));
    expect(rolling(rows, r => r.gf, 20).map(p => p.value)).toEqual([3, 4]);
    expect(rolling(rows, r => r.gf, 1).map(p => p.value)).toEqual([4]);
    expect(rolling(rows.slice(0, 4), r => r.gf, 20)).toEqual([]);
  });
});

describe('todas las competiciones (análisis guardado)', () => {
  const used = (id: number, home: string, away: string, league = 'Liga', ft: number | null = 2) => ({ fixture_id: id, date: new Date(T0 + id * DAY).toISOString(), home_team: home, away_team: away, halftime_home: 1, halftime_away: 0, fulltime_home: ft, fulltime_away: ft == null ? null : 1, had_goal: true, league_name: league });
  const a = { indicators: [
    { key: 'home_last_20', used_matches: [used(9, 'A', 'B'), used(8, 'C', 'A'), used(7, 'A', 'D', 'Friendlies Clubs'), used(6, 'A', 'E', 'Liga', null)] },
    { key: 'home_last_10_home', used_matches: [used(9, 'A', 'B'), used(3, 'A', 'F')] },
  ], audit: [] } as unknown as RealAnalysis;
  it('los 10 de su condición completan esa condición, pero no «General»; sin amistosos ni partidos sin final', () => {
    const r = rowsFromAnalysis(a, 'home', 'A');
    expect([r.all.map(x => x.id), r.home.map(x => x.id), r.away.map(x => x.id)]).toEqual([[9, 8], [9, 3], [8]]);
    expect([r.away[0].gf, r.away[0].ga]).toEqual([1, 2]);
  });
  it('sin análisis guardado queda vacío', () => expect(rowsFromAnalysis(null, 'away', 'A')).toEqual({ all: [], home: [], away: [] }));
});
