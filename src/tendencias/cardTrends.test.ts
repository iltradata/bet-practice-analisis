// Aviso de tendencia alineada en las tarjetas de PARTIDOS: reglas del motor existente con los mercados de la tarjeta.
import { describe, expect, it } from 'vitest';
import type { HistMatch } from '../studio/engine';
import type { LeagueHistory, StudioFixture } from '../studio/data';
import { CARD_COMBOS, CARD_SHOWN, COMBOS, buildPool, cardLabel, cardOrder, coincidences, fixtureCoincidences, sides, type Score } from './ranking';

const DAY = 86_400_000, REF = Date.UTC(2026, 11, 17, 5);
let id = 1;
const team = (n: number) => ({ id: n, name: `Equipo ${n}`, logo: null });
const m = (daysAgo: number, h: number, a: number, gh: number, ga: number): HistMatch => {
  const t = REF - daysAgo * DAY;
  return { id: id++, t, date: new Date(t).toISOString(), round: null, status: 'FT', home: team(h), away: team(a), ft: { home: gh, away: ga }, ht: null, leagueId: 1, season: 2026 } as HistMatch;
};
const league = (matches: HistMatch[]): LeagueHistory => ({ leagueId: 1, season: 2026, name: 'Liga', country: 'Spain', logo: null, flag: null, closed: false, savedAt: '', expiresAt: null, fromCache: true, matches });
const fixture = (fid: number, h: number, a: number, inHours = 10) => ({ id: fid, date: new Date(REF + inHours * 3_600_000).toISOString(), status: { short: 'NS', long: '', elapsed: null }, competition: 'Liga', country: 'Spain', league_id: 1, league_season: 2026, home_team: team(h), away_team: team(a), goals: { home: null, away: null } }) as unknown as StudioFixture;
const rep = (n: number, s: Score): Score[] => Array.from({ length: n }, () => ({ ...s }));
const ids = (l: ReturnType<typeof coincidences>) => l.filter(c => c.status === 'aligned').map(c => `${c.id}${c.main}`).sort();

describe('aviso de tendencia alineada en las tarjetas', () => {
  it('el filtro y la vista de análisis siguen con sus cinco coincidencias; la tarjeta suma tres mercados', () => {
    expect(COMBOS.map(c => c.id)).toEqual(['win', 'score2', 'over25', 'btts', 'under25']);
    expect(CARD_COMBOS.map(c => c.id)).toEqual(['win', 'score2', 'over25', 'btts', 'under25', 'over15', 'over35', 'bttsno']);
  });
  it('7 de 10 en los dos alcanza; 6 de 10 en uno no, aunque el otro tenga 10 de 10', () => {
    const seven = [...rep(7, { gf: 2, ga: 1 }), ...rep(3, { gf: 0, ga: 0 })], six = [...rep(6, { gf: 2, ga: 1 }), ...rep(4, { gf: 0, ga: 0 })], ten = rep(10, { gf: 2, ga: 1 });
    expect(ids(coincidences(seven, seven, 10, 70, CARD_COMBOS))).toContain('over250');
    expect(ids(coincidences(six, ten, 10, 70, CARD_COMBOS))).not.toContain('over250');
  });
  it('muestra incompleta de cualquiera de los dos: no hay aviso', () => {
    const l = coincidences(rep(9, { gf: 3, ga: 1 }), rep(10, { gf: 3, ga: 1 }), 10, 70, CARD_COMBOS);
    expect(l.every(c => c.status === 'short')).toBe(true);
    expect(coincidences([], rep(10, { gf: 3, ga: 1 }), 10, 70, CARD_COMBOS).every(c => c.status === 'short')).toBe(true);
  });
  it('goles totales del partido, no goles de un equipo: 1-2 es más de 2,5 aunque ninguno marque 3', () => {
    const got = ids(coincidences(rep(10, { gf: 1, ga: 2 }), rep(10, { gf: 2, ga: 1 }), 10, 70, CARD_COMBOS));
    expect(got).toEqual(['btts0', 'over150', 'over250', 'score21', 'win1']);
    expect(got).not.toContain('over350');
  });
  it('ambos marcan SÍ y NO son distintos y nunca salen juntos', () => {
    expect(ids(coincidences(rep(10, { gf: 1, ga: 0 }), rep(10, { gf: 0, ga: 0 }), 10, 70, CARD_COMBOS))).toEqual(['bttsno0', 'under250']);
    expect(ids(coincidences(rep(10, { gf: 1, ga: 1 }), rep(10, { gf: 2, ga: 2 }), 10, 70, CARD_COMBOS))).toEqual(['btts0', 'over150']);
  });
  it('complementaria: al local se le mira ganar y al visitante perder, con la muestra de cada uno en su lado', () => {
    const wins = rep(10, { gf: 2, ga: 0 }), losses = [...rep(8, { gf: 0, ga: 2 }), ...rep(2, { gf: 1, ga: 1 })];
    const c = coincidences(wins, losses, 10, 70, CARD_COMBOS).filter(x => x.status === 'aligned');
    const win = c.find(x => x.id === 'win')!;
    expect([win.main, cardLabel(win), sides(win)]).toEqual([0, 'Victoria del local / derrota del visitante', [{ hits: 10, n: 10 }, { hits: 8, n: 10 }]]);
    const back = coincidences(losses, wins, 10, 70, CARD_COMBOS).find(x => x.id === 'win' && x.status === 'aligned')!;
    expect([back.main, cardLabel(back), sides(back)]).toEqual([1, 'Victoria del visitante / derrota del local', [{ hits: 8, n: 10 }, { hits: 10, n: 10 }]]);
    const s2 = c.find(x => x.id === 'score2')!;
    expect(cardLabel(s2)).toBe('Local marca 2+ / visitante recibe 2+');
  });
  it('orden: la más exigente antes que la que repite, después el porcentaje menor de los dos', () => {
    const a = [...rep(9, { gf: 3, ga: 1 }), { gf: 1, ga: 1 }], b = [...rep(8, { gf: 3, ga: 1 }), ...rep(2, { gf: 1, ga: 1 })];
    const list = cardOrder(fixtureLike(a, b)), at = (x: string) => list.findIndex(c => c.id === x);
    expect(at('over35')).toBeGreaterThanOrEqual(0);
    expect(at('over35')).toBeLessThan(at('over25')); // «más de 2,5» y «más de 1,5» quedan implícitas: van al final
    expect(list.slice(-2).map(c => c.id).sort()).toEqual(['over15', 'over25']);
    const head = list.slice(0, -2), low = (c: (typeof list)[number]) => Math.min(c.own.hits, c.rival.hits);
    head.forEach((c, i) => { if (i) expect(low(head[i - 1])).toBeGreaterThanOrEqual(low(c)); });
    expect(CARD_SHOWN).toBe(2);
  });
  it('solo partidos anteriores al día: el resultado del propio partido y lo jugado ese día no cuentan', () => {
    const hist = [...Array.from({ length: 10 }, (_, i) => m(i + 1, 1, 100 + i, 3, 1)), ...Array.from({ length: 10 }, (_, i) => m(i + 1, 200 + i, 2, 1, 3))];
    const own = m(-0.4, 1, 2, 0, 0); // el propio partido ya jugado (mismo día, después del inicio de la referencia)
    const pool = buildPool([league([...hist, own])], [fixture(50, 1, 2)], REF);
    const got = fixtureCoincidences(pool, 50, CARD_COMBOS);
    expect(got.map(c => c.id)).toContain('over35');
    expect(sides(got.find(c => c.id === 'over35')!)).toEqual([{ hits: 10, n: 10 }, { hits: 10, n: 10 }]);
    // Si el 0-0 hubiera entrado, ya no serían 10 de 10.
    expect(pool.entries.get('1:1')!.games.some(g => g.id === own.id)).toBe(false);
  });
  it('partido sin historial guardado de un equipo: sin aviso', () => {
    const hist = Array.from({ length: 10 }, (_, i) => m(i + 1, 1, 300 + i, 3, 1));
    expect(fixtureCoincidences(buildPool([league(hist)], [fixture(51, 1, 999)], REF), 51, CARD_COMBOS)).toEqual([]);
  });
});

function fixtureLike(a: Score[], b: Score[]) { return coincidences(a, b, 10, 70, CARD_COMBOS).filter(c => c.status === 'aligned'); }
