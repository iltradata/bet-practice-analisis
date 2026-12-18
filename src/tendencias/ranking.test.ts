import { describe, expect, it } from 'vitest';
import type { HistMatch } from '../studio/engine';
import type { LeagueHistory, StudioFixture } from '../studio/data';
import { COMBOS, FAMILIES, LINES, buildPool, coincidences, entryKey, fixtureCoincidences, hitsIn, leagueAverage, rankTeams, reaches, statusOf, trendOf, type Filters, type Score } from './ranking';

const DAY = 86_400_000, REF = Date.UTC(2026, 11, 17, 12);
let nextId = 1;
const team = (id: number) => ({ id, name: `Equipo ${id}`, logo: null });
const match = (daysAgo: number, home: number, away: number, h: number, a: number, extra: Partial<HistMatch> = {}): HistMatch => {
  const t = REF - daysAgo * DAY;
  return { id: nextId++, t, date: new Date(t).toISOString(), round: null, status: 'FT', home: team(home), away: team(away), ft: { home: h, away: a }, ht: null, leagueId: 1, season: 2026, ...extra } as HistMatch;
};
const league = (matches: HistMatch[], leagueId = 1, season = 2026, name = 'Liga'): LeagueHistory => ({ leagueId, season, name, country: 'Spain', logo: null, flag: null, closed: false, savedAt: '', expiresAt: null, fromCache: true, matches });
const fixture = (id: number, inDays: number, home: number, away: number, status = 'NS', leagueId = 1) => ({ id, date: new Date(REF + inDays * DAY).toISOString(), status: { short: status, long: '', elapsed: null }, competition: 'Liga', country: 'Spain', league_id: leagueId, league_season: 2026, home_team: team(home), away_team: team(away), goals: { home: null, away: null } }) as unknown as StudioFixture;
/** `n` partidos de un equipo contra rivales de relleno distintos; gana 3-1 en los `wins` más recientes y pierde 0-1 en el resto. */
const run = (id: number, n: number, wins: number, from = 1) => Array.from({ length: n }, (_, i) => (i < wins ? match(from + i, id, 1000 + id * 50 + i, 3, 1) : match(from + i, 1000 + id * 50 + i, id, 1, 0)));
const F: Filters = { size: 10, min: 70, full: true, aligned: false, league: null };
const O25 = trendOf('goals', 2.5, 'over'), WIN = trendOf('result', 0.5, 'over');

describe('tendencias', () => {
  it('más y menos de cada línea son complementos exactos en todos los marcadores', () => {
    for (const { id } of FAMILIES) if (id !== 'result') for (const line of LINES) {
      const over = trendOf(id, line, 'over'), under = trendOf(id, line, 'under');
      for (let gf = 0; gf < 7; gf++) for (let ga = 0; ga < 7; ga++) expect(over.test({ gf, ga })).toBe(!under.test({ gf, ga }));
    }
  });
  it('la contraparte del rival describe el mismo partido visto desde el otro lado', () => {
    for (const { id } of FAMILIES) for (const line of LINES) for (const dir of ['over', 'under'] as const) {
      const t = trendOf(id, line, dir);
      for (let gf = 0; gf < 7; gf++) for (let ga = 0; ga < 7; ga++) expect(t.rivalTest({ gf: ga, ga: gf })).toBe(t.test({ gf, ga }));
    }
  });
  it('valores conocidos', () => {
    const at = (f: Parameters<typeof trendOf>[0], l: 0.5 | 1.5 | 2.5 | 3.5, d: 'over' | 'under', gf: number, ga: number) => trendOf(f, l, d).test({ gf, ga });
    expect([at('goals', 2.5, 'over', 2, 1), at('goals', 2.5, 'over', 1, 1), at('goals', 3.5, 'under', 2, 1), at('goals', 0.5, 'under', 0, 0)]).toEqual([true, false, true, true]);
    expect([at('for', 1.5, 'over', 2, 0), at('for', 1.5, 'over', 1, 5), at('against', 1.5, 'over', 0, 2), at('against', 0.5, 'under', 4, 0)]).toEqual([true, false, true, true]);
    expect([at('btts', 0.5, 'over', 1, 1), at('btts', 0.5, 'over', 3, 0), at('btts', 0.5, 'under', 0, 0)]).toEqual([true, false, true]);
    expect([at('result', 0.5, 'over', 1, 0), at('result', 0.5, 'over', 1, 1), at('result', 0.5, 'under', 1, 1), at('result', 0.5, 'under', 0, 1)]).toEqual([true, false, false, true]);
  });
  it('los nombres dicen lo que se mide', () => {
    const t = (f: Parameters<typeof trendOf>[0], l: 0.5 | 1.5, d: 'over' | 'under') => { const x = trendOf(f, l, d); return [x.label, x.rivalLabel, x.kind]; };
    expect(t('for', 1.5, 'over')).toEqual(['Marca 2 o más', 'Recibe 2 o más', 'mirror']);
    expect(t('for', 0.5, 'under')).toEqual(['No marca', 'No recibe goles', 'mirror']);
    expect(t('against', 1.5, 'under')).toEqual(['Recibe 1 o menos', 'Marca 1 o menos', 'mirror']);
    expect(t('result', 0.5, 'over')).toEqual(['Gana', 'Pierde', 'mirror']);
    expect(t('goals', 1.5, 'over')).toEqual(['Más de 1,5 goles', 'Más de 1,5 goles', 'shared']);
  });
});

describe('porcentajes y alineación', () => {
  it('compara con enteros y una muestra vacía nunca cumple', () => {
    expect(reaches({ hits: 7, n: 10 }, 70)).toBe(true);
    expect(reaches({ hits: 6, n: 9 }, 67)).toBe(false); // 66,7% se muestra como 67%, pero no llega
    expect(reaches({ hits: 0, n: 0 }, 0)).toBe(false);
  });
  it('exige ventana completa a los dos y el mínimo a cada uno por separado', () => {
    const ok = { hits: 8, n: 10 };
    expect(statusOf(ok, null, 10, 70)).toBe('none');
    expect(statusOf(ok, { hits: 9, n: 9 }, 10, 70)).toBe('short');
    expect(statusOf({ hits: 6, n: 6 }, ok, 10, 70)).toBe('short');
    expect(statusOf({ hits: 10, n: 10 }, { hits: 6, n: 10 }, 10, 70)).toBe('not'); // 80% de promedio no alcanza
    expect(statusOf(ok, { hits: 7, n: 10 }, 10, 70)).toBe('aligned');
    expect(statusOf(ok, { hits: 7, n: 10 }, 10, 80)).toBe('not');
  });
  it('las combinaciones complementarias se miran en los dos sentidos y las compartidas una vez', () => {
    const wins: Score[] = Array(10).fill({ gf: 2, ga: 0 }), losses: Score[] = Array(10).fill({ gf: 0, ga: 2 });
    const c = coincidences(losses, wins);
    expect(c).toHaveLength(7);
    expect(c.filter(x => x.status === 'aligned').map(x => [x.id, x.main])).toEqual([['win', 1], ['score2', 1], ['under25', 0]]);
    expect(new Set(COMBOS.map(x => x.id)).size).toBe(5);
  });
});

describe('base de datos del ranking', () => {
  it('no usa nada de la fecha de referencia en adelante', () => {
    const list = run(1, 10, 10);
    const pool = buildPool([league([...list, match(0, 1, 2, 0, 0), match(-1, 1, 2, 0, 0)])], [], REF);
    const games = pool.entries.get(entryKey(1, 1))!.games;
    expect(games.every(g => g.t < REF)).toBe(true);
    expect(hitsIn(games, 10, WIN.test)).toEqual({ hits: 10, n: 10 });
    expect(pool.entries.has(entryKey(1, 2))).toBe(false);
  });
  it('ordena del más reciente al más antiguo, guarda hasta 20 y no repite un partido', () => {
    const list = run(1, 25, 3);
    const g = buildPool([league([...list].reverse()), league(list, 1, 2025)], [], REF).entries.get(entryKey(1, 1))!.games;
    expect(g).toHaveLength(20);
    expect(g.map(x => x.t)).toEqual([...g.map(x => x.t)].sort((a, b) => b - a));
    expect(new Set(g.map(x => x.id)).size).toBe(20);
    expect([5, 10, 20].map(n => hitsIn(g, n, WIN.test))).toEqual([{ hits: 3, n: 5 }, { hits: 3, n: 10 }, { hits: 3, n: 20 }]);
  });
  it('elige el próximo partido más cercano de la misma competición y descarta los aplazados', () => {
    const hist = [league([...run(1, 10, 8), ...run(2, 10, 1), ...run(3, 10, 1)]), league([...run(1, 10, 0)].map(m => ({ ...m, leagueId: 9 })), 9)];
    const next = (list: StudioFixture[]) => buildPool(hist, list, REF).entries.get(entryKey(1, 1))!.next?.fixture.id ?? null;
    expect(next([fixture(50, 5, 1, 3), fixture(51, 2, 2, 1), fixture(52, 1, 1, 3, 'PST'), fixture(53, -1, 1, 3), fixture(54, 1, 1, 3, 'NS', 9)])).toBe(51);
    expect(next([fixture(52, 1, 1, 3, 'PST')])).toBe(null);
  });
  it('deja afuera a quien ya no está en la competición y a los amistosos', () => {
    const old = run(1, 10, 10).map(m => ({ ...m, season: 2025 })), now = run(2, 10, 10);
    const pool = buildPool([league(old, 1, 2025), league(now), league(run(3, 10, 10).map(m => ({ ...m, leagueId: 10 })), 10, 2026, 'Friendlies Clubs')], [], REF);
    expect([pool.entries.has(entryKey(1, 1)), pool.entries.has(entryKey(1, 2)), pool.leagues.has(10)]).toEqual([false, true, false]);
    expect(buildPool([league(old, 1, 2025), league(now)], [fixture(1, 1, 1, 2)], REF).entries.has(entryKey(1, 1))).toBe(true);
  });
  it('promedio de la competición: cada partido desde los dos lados, y nada con menos de 30', () => {
    const of = (n: number) => buildPool([league(run(1, n, n))], [], REF).leagues.get(1);
    expect(leagueAverage(of(30), WIN.test)).toEqual({ hits: 30, n: 60 });
    expect(leagueAverage(of(30), O25.test)).toEqual({ hits: 60, n: 60 });
    expect(leagueAverage(of(29), WIN.test)).toBe(null);
  });
});

describe('clasificación y filtros', () => {
  // 1: 10/10 · 2: 2/10 (pierde 8) · 3: 8/10 sin próximo · 4: 9/10 · 5: 1/8 (pierde 7 de 8) · 6: 6 de 6
  const pool = buildPool([league([...run(1, 12, 12), ...run(2, 12, 2), ...run(3, 12, 8), ...run(4, 12, 9), ...run(5, 8, 1), ...run(6, 6, 6)])], [fixture(60, 1, 1, 2), fixture(61, 2, 5, 4), fixture(62, 3, 6, 77)], REF);
  const rows = (f: Partial<Filters> = {}, t = WIN) => rankTeams(pool, t, { ...F, ...f }).filter(r => r.entry.teamId < 10);
  it('ordena por porcentaje e informa la condición del rival', () => {
    expect(rows().map(r => [r.place, r.entry.teamId, r.own.hits, r.own.n, r.status])).toEqual([[1, 1, 10, 10, 'aligned'], [2, 4, 9, 10, 'short'], [3, 3, 8, 10, 'none']]);
    expect(rows()[0].rivalFreq).toEqual({ hits: 8, n: 10 });
    expect(rows()[1].rivalFreq).toEqual({ hits: 7, n: 8 });
  });
  it('«solo alineado» saca a quien no tiene próximo partido o cuyo rival no alcanza', () => expect(rows({ aligned: true }).map(r => r.entry.teamId)).toEqual([1]));
  it('el mínimo también se le exige al rival, nunca menos de 70', () => {
    expect(rows({ min: 80, aligned: true })).toHaveLength(1);
    expect(rows({ min: 90, aligned: true })).toHaveLength(0);
    expect(rows({ min: 0 }).find(r => r.entry.teamId === 2)?.status).toBe('not');
  });
  it('una muestra parcial solo aparece si se acepta, con su tamaño real y nunca alineada', () => {
    expect(rows().some(r => r.entry.teamId === 6)).toBe(false);
    const six = rows({ full: false }).find(r => r.entry.teamId === 6)!;
    expect([six.own, six.status, six.rivalFreq]).toEqual([{ hits: 6, n: 6 }, 'short', { hits: 0, n: 0 }]);
    expect(rows({ full: false }).map(r => r.entry.teamId).slice(0, 2)).toEqual([1, 6]); // a igual porcentaje, primero la muestra mayor
  });
  it('combinar filtros nunca cambia el cálculo de una fila, solo cuáles se ven', () => {
    const base = new Map(rankTeams(pool, WIN, { ...F, min: 0, full: false }).map(r => [r.entry.key, r]));
    for (const size of [10] as const) for (const min of [0, 50, 70, 80, 100]) for (const full of [true, false]) for (const aligned of [true, false]) for (const league of [null, 1]) {
      const got = rankTeams(pool, WIN, { size, min, full, aligned, league });
      got.forEach((r, i) => { expect(r.place).toBe(i + 1); expect(r.own).toEqual(base.get(r.entry.key)!.own); expect(r.rivalFreq).toEqual(base.get(r.entry.key)!.rivalFreq); });
      expect(got.length).toBe([...base.values()].filter(r => reaches(r.own, min) && (!full || r.own.n === 10) && (!aligned || statusOf(r.own, r.rivalFreq, 10, Math.max(70, min)) === 'aligned')).length);
    }
    expect(rankTeams(pool, WIN, { ...F, league: 99 })).toEqual([]);
  });
  it('coincidencias de un partido de la lista', () => {
    expect(fixtureCoincidences(pool, 60).map(c => c.id)).toContain('win');
    expect(fixtureCoincidences(pool, 61)).toEqual([]); // al local le faltan partidos
    expect(fixtureCoincidences(pool, 999)).toEqual([]);
  });
});
