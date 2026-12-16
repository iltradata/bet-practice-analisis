import { describe, expect, it } from 'vitest';
import {
  MARKET_BY_ID, bookOddsFor, buildTeamIndex, currentStreak, estimate, headToHead, orient, ppg, runBacktest,
  scoreDistribution, standings, teamSample, valuePct, EMPTY_FILTERS, type BacktestSystem, type HistMatch,
} from './engine';

let seq = 0;
function m(date: string, home: number, away: number, ft: [number, number], ht: [number, number] | null, season = 2025, leagueId = 39): HistMatch {
  seq++;
  return {
    id: seq, date, t: Date.parse(date), status: 'FT', leagueId, season,
    home: { id: home, name: `T${home}`, logo: null }, away: { id: away, name: `T${away}`, logo: null },
    ft: { home: ft[0], away: ft[1] }, ht: ht ? { home: ht[0], away: ht[1] } : null,
  };
}

const matches: HistMatch[] = [
  m('2025-08-01T18:00:00Z', 1, 2, [2, 1], [1, 0]),
  m('2025-08-08T18:00:00Z', 3, 1, [0, 0], [0, 0]),
  m('2025-08-15T18:00:00Z', 1, 3, [3, 2], [2, 1]),
  m('2025-08-22T18:00:00Z', 2, 1, [1, 1], null),
  m('2025-08-29T18:00:00Z', 2, 3, [0, 2], [0, 1]),
  m('2025-09-05T18:00:00Z', 1, 2, [4, 0], [2, 0]),
  m('2024-05-01T18:00:00Z', 1, 2, [0, 1], [0, 0], 2024),
];
const index = buildTeamIndex(matches);
const over25 = MARKET_BY_ID.get('over25')!;
const homeWin = MARKET_BY_ID.get('home_win')!;
const htOver05 = MARKET_BY_ID.get('ht_over05')!;

describe('orientación', () => {
  it('coloca al equipo en el lugar del local o del visitante del partido analizado', () => {
    const away = matches[1]; // T3 0-0 T1, T1 visitante
    expect(orient(matches[0], 1, 'home')).toEqual({ h: 2, a: 1, hh: 1, ha: 0 });
    expect(orient(matches[0], 2, 'away')).toEqual({ h: 2, a: 1, hh: 1, ha: 0 });
    expect(orient(away, 1, 'home')).toEqual({ h: 0, a: 0, hh: 0, ha: 0 });
  });
});

describe('muestras sin mirar el futuro', () => {
  it('filtra por localía, temporada y fecha anterior', () => {
    const before = Date.parse('2025-09-05T18:00:00Z');
    const home = teamSample(index, 1, 'home', 'current', before, 2025);
    expect(home.map(x => x.id)).toEqual([matches[2].id, matches[0].id]);
    const both = teamSample(index, 1, 'both', 'current_last', before, 2025);
    expect(both).toHaveLength(5);
    expect(teamSample(index, 1, 'both', 'last5', Infinity, 2025)).toHaveLength(5);
  });
  it('excluye partidos sin marcador al descanso de los mercados HT, sin rellenarlos', () => {
    const est = estimate(index, { homeId: 2, awayId: 1, t: Infinity, season: 2025 }, {
      id: 'x', name: 'x', sample: 'current', homeAs: 'both', awayAs: 'both', minSample: 1,
    }, htOver05);
    expect(est.home.n).toBe(3); // T2 jugó 4 partidos en 2025; uno sin HT
  });
});

describe('estimación de cuota justa (prob. estimada = 1 / cuota justa)', () => {
  it('promedia la frecuencia de ambos equipos y calcula 1/p', () => {
    const est = estimate(index, { homeId: 1, awayId: 2, t: Date.parse('2025-09-05T18:00:00Z'), season: 2025 },
      { id: 'p', name: 'p', sample: 'current', homeAs: 'both', awayAs: 'both', minSample: 1 }, over25);
    // T1: 2-1 sí, 0-0 no, 3-2 sí, 1-1 no -> 2/4 ; T2: 2-1 sí, 1-1 no, 0-2 no -> 1/3
    expect(est.home).toMatchObject({ n: 4, hits: 2 });
    expect(est.away).toMatchObject({ n: 3, hits: 1 });
    expect(est.prob).toBeCloseTo((0.5 + 1 / 3) / 2);
    expect(est.fair).toBeCloseTo(1 / est.prob!);
  });
  it('no devuelve cuota cuando la muestra es menor que el mínimo', () => {
    const est = estimate(index, { homeId: 1, awayId: 2, t: Infinity, season: 2025 },
      { id: 'p', name: 'p', sample: 'current', homeAs: 'home', awayAs: 'away', minSample: 5 }, homeWin);
    expect(est.prob).toBeNull();
    expect(est.fair).toBeNull();
  });
  it('calcula el valor frente a la cuota de la casa', () => {
    expect(valuePct(2.2, 0.5)).toBeCloseTo(10);
    expect(valuePct(null, 0.5)).toBeNull();
  });
});

describe('forma, rachas y H2H', () => {
  it('PPG y racha vigente', () => {
    expect(ppg(teamSample(index, 1, 'both', 'current', Infinity, 2025), 1)).toBeCloseTo((3 + 1 + 3 + 1 + 3) / 5);
    expect(currentStreak(index, 1, homeWin)).toBe(1);
    expect(currentStreak(index, 3, MARKET_BY_ID.get('btts_no')!)).toBe(1);
  });
  it('H2H con los enfrentamientos reales más recientes', () => {
    expect(headToHead(index, 1, 2).map(x => x.ft)).toEqual([{ home: 4, away: 0 }, { home: 1, away: 1 }, { home: 2, away: 1 }, { home: 0, away: 1 }]);
  });
  it('distribución y clasificación', () => {
    const d = scoreDistribution(matches.filter(x => x.season === 2025));
    expect(d.n).toBe(6);
    expect(d.totals.reduce((s, x) => s + x.count, 0)).toBe(6);
    const table = standings(matches.filter(x => x.season === 2025));
    expect(table[0]).toMatchObject({ teamId: 1, p: 5, w: 3, d: 2, pts: 11 });
  });
});

describe('backtesting', () => {
  const system: BacktestSystem = {
    id: 's', name: 'Over 2.5', comments: '', leagues: [{ id: 39, name: 'PL' }], seasons: [2025], marketId: 'over25',
    profile: { id: 'p', name: 'p', sample: 'current_last', homeAs: 'both', awayAs: 'both', minSample: 1 },
    filters: { ...EMPTY_FILTERS }, stake: 1, fixedOdd: 2, createdAt: '', updatedAt: '',
  };
  it('usa solo partidos anteriores, cuenta aciertos y calcula beneficio, yield y drawdown', () => {
    const r = runBacktest(system, matches);
    expect(r.examined).toBe(6);
    // el 1er partido de T1-T2 2025 tiene muestra previa (temporada 2024)
    expect(r.n).toBeGreaterThan(0);
    expect(r.hits + r.picks.filter(p => !p.hit).length).toBe(r.n);
    expect(r.profit).toBeCloseTo(r.hits * 1 - (r.n - r.hits));
    expect(r.yieldPct).toBeCloseTo((r.profit / r.n) * 100);
    expect(r.equity).toHaveLength(r.n);
    expect(r.maxDrawdown).toBeGreaterThanOrEqual(0);
  });
  it('aplica filtros de probabilidad y equipos excluidos', () => {
    const none = runBacktest({ ...system, filters: { ...EMPTY_FILTERS, minProb: 101 } }, matches);
    expect(none.n).toBe(0);
    expect(none.rate).toBeNull();
    const excl = runBacktest({ ...system, filters: { ...EMPTY_FILTERS, excludedTeams: [1] } }, matches);
    expect(excl.picks.every(p => p.home !== 'T1' && p.away !== 'T1')).toBe(true);
  });
});

describe('cuotas de casas', () => {
  it('busca la apuesta y etiqueta exactas del proveedor y ordena de mayor a menor', () => {
    const odds = { bookmakers: [
      { name: 'Betano', markets: [{ name: 'Goals Over/Under', values: [{ label: 'Over 2.5', odd: 1.9 }] }] },
      { name: '1xBet', markets: [{ name: 'Goals Over/Under', values: [{ label: 'Over 2.5', odd: 2.05 }, { label: 'Under 2.5', odd: 1.8 }] }] },
    ] };
    expect(bookOddsFor(odds, over25)).toEqual([{ bookmaker: '1xBet', odd: 2.05 }, { bookmaker: 'Betano', odd: 1.9 }]);
    expect(bookOddsFor(odds, homeWin)).toEqual([]);
  });
});
