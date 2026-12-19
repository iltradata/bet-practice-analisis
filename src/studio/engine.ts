// Motor de cálculo de BET PRACTICE ANÁLISIS (funciones puras).
// Todo se calcula sobre partidos reales finalizados (marcador final y al descanso del proveedor).
// Si falta un dato (p. ej. el marcador al descanso), el partido se excluye de ese cálculo: nunca se rellena.
import { houseQuotes } from './bookmakers';

export type HistTeam = { id: number; name: string | null; logo: string | null };
export type HistMatch = {
  id: number;
  date: string;
  t: number;
  round?: string | null;
  status: string;
  home: HistTeam;
  away: HistTeam;
  ft: { home: number; away: number };
  ht: { home: number; away: number } | null;
  /** Por qué no hay HT utilizable (completeHistory): no publicado, copias que discrepan o HT mayor que el final. */
  htIssue?: 'missing' | 'conflict' | 'over_ft';
  leagueId: number;
  season: number;
};

/** Marcador orientado: h = equipo que ocupa el lugar del local del partido analizado; a = el del visitante. */
export type Oriented = { h: number; a: number; hh: number | null; ha: number | null };

export type MarketGroup = 'Resultado' | 'Goles' | '1ª parte' | '2ª parte' | 'Equipos' | 'Ambos marcan';
export type MarketDef = {
  id: string;
  group: MarketGroup;
  label: string;
  short: string;
  test: (o: Oriented) => boolean | null;
  /** Nombre de la apuesta y etiqueta exactas de API-Football para buscar la cuota de las casas. */
  odds?: { bet: string; value: string };
};

const half = (o: Oriented) => (o.hh == null || o.ha == null ? null : o.hh + o.ha);
const second = (o: Oriented) => (o.hh == null || o.ha == null ? null : o.h - o.hh + (o.a - o.ha));
const gt = (v: number | null, n: number) => (v == null ? null : v > n);
const lt = (v: number | null, n: number) => (v == null ? null : v < n);

const goalLines = [0.5, 1.5, 2.5, 3.5, 4.5];

export const MARKETS: MarketDef[] = [
  { id: 'home_win', group: 'Resultado', label: 'Gana local (FT)', short: '1', test: o => o.h > o.a, odds: { bet: 'Match Winner', value: 'Home' } },
  { id: 'draw', group: 'Resultado', label: 'Empate (FT)', short: 'X', test: o => o.h === o.a, odds: { bet: 'Match Winner', value: 'Draw' } },
  { id: 'away_win', group: 'Resultado', label: 'Gana visitante (FT)', short: '2', test: o => o.a > o.h, odds: { bet: 'Match Winner', value: 'Away' } },
  { id: 'dc_1x', group: 'Resultado', label: 'Doble oportunidad 1X', short: '1X', test: o => o.h >= o.a, odds: { bet: 'Double Chance', value: 'Home/Draw' } },
  { id: 'dc_12', group: 'Resultado', label: 'Doble oportunidad 12', short: '12', test: o => o.h !== o.a, odds: { bet: 'Double Chance', value: 'Home/Away' } },
  { id: 'dc_x2', group: 'Resultado', label: 'Doble oportunidad X2', short: 'X2', test: o => o.a >= o.h, odds: { bet: 'Double Chance', value: 'Draw/Away' } },
  ...goalLines.map<MarketDef>(n => ({
    id: `over${String(n).replace('.', '')}`, group: 'Goles', label: `Más de ${String(n).replace('.', ',')} goles (FT)`, short: `+${n}`,
    test: o => o.h + o.a > n, odds: { bet: 'Goals Over/Under', value: `Over ${n}` },
  })),
  ...[1.5, 2.5, 3.5].map<MarketDef>(n => ({
    id: `under${String(n).replace('.', '')}`, group: 'Goles', label: `Menos de ${String(n).replace('.', ',')} goles (FT)`, short: `-${n}`,
    test: o => o.h + o.a < n, odds: { bet: 'Goals Over/Under', value: `Under ${n}` },
  })),
  { id: 'btts_yes', group: 'Ambos marcan', label: 'Ambos marcan: Sí (FT)', short: 'AM', test: o => o.h > 0 && o.a > 0, odds: { bet: 'Both Teams Score', value: 'Yes' } },
  { id: 'btts_no', group: 'Ambos marcan', label: 'Ambos marcan: No (FT)', short: 'AM No', test: o => !(o.h > 0 && o.a > 0), odds: { bet: 'Both Teams Score', value: 'No' } },
  { id: 'ht_btts', group: 'Ambos marcan', label: 'Ambos marcan 1ª parte', short: 'AM 1T', test: o => (o.hh == null || o.ha == null ? null : o.hh > 0 && o.ha > 0), odds: { bet: 'Both Teams Score - First Half', value: 'Yes' } },
  ...[0.5, 1.5, 2.5].map<MarketDef>(n => ({
    id: `ht_over${String(n).replace('.', '')}`, group: '1ª parte', label: `Más de ${String(n).replace('.', ',')} goles (HT)`, short: `+${n} HT`,
    test: o => gt(half(o), n), odds: { bet: 'Goals Over/Under First Half', value: `Over ${n}` },
  })),
  { id: 'ht_under05', group: '1ª parte', label: 'Menos de 0,5 goles (HT)', short: '-0.5 HT', test: o => lt(half(o), 0.5), odds: { bet: 'Goals Over/Under First Half', value: 'Under 0.5' } },
  { id: 'ht_home_win', group: '1ª parte', label: 'Gana local al descanso', short: '1 HT', test: o => (o.hh == null || o.ha == null ? null : o.hh > o.ha), odds: { bet: 'First Half Winner', value: 'Home' } },
  { id: 'ht_draw', group: '1ª parte', label: 'Empate al descanso', short: 'X HT', test: o => (o.hh == null || o.ha == null ? null : o.hh === o.ha), odds: { bet: 'First Half Winner', value: 'Draw' } },
  { id: 'ht_away_win', group: '1ª parte', label: 'Gana visitante al descanso', short: '2 HT', test: o => (o.hh == null || o.ha == null ? null : o.ha > o.hh), odds: { bet: 'First Half Winner', value: 'Away' } },
  ...[0.5, 1.5].map<MarketDef>(n => ({
    id: `2h_over${String(n).replace('.', '')}`, group: '2ª parte', label: `Más de ${String(n).replace('.', ',')} goles (2ª parte)`, short: `+${n} 2T`,
    test: o => gt(second(o), n), odds: { bet: 'Goals Over/Under - Second Half', value: `Over ${n}` },
  })),
  { id: 'home_over05', group: 'Equipos', label: 'Local marca', short: 'L +0.5', test: o => o.h > 0, odds: { bet: 'Total - Home', value: 'Over 0.5' } },
  { id: 'home_over15', group: 'Equipos', label: 'Local más de 1,5', short: 'L +1.5', test: o => o.h > 1, odds: { bet: 'Total - Home', value: 'Over 1.5' } },
  { id: 'away_over05', group: 'Equipos', label: 'Visitante marca', short: 'V +0.5', test: o => o.a > 0, odds: { bet: 'Total - Away', value: 'Over 0.5' } },
  { id: 'away_over15', group: 'Equipos', label: 'Visitante más de 1,5', short: 'V +1.5', test: o => o.a > 1, odds: { bet: 'Total - Away', value: 'Over 1.5' } },
  { id: 'home_cs', group: 'Equipos', label: 'Local portería a cero', short: 'L PaC', test: o => o.a === 0, odds: { bet: 'Clean Sheet - Home', value: 'Yes' } },
  { id: 'away_cs', group: 'Equipos', label: 'Visitante portería a cero', short: 'V PaC', test: o => o.h === 0, odds: { bet: 'Clean Sheet - Away', value: 'Yes' } },
  { id: 'home_win_nil', group: 'Equipos', label: 'Local gana sin recibir', short: 'L WtN', test: o => o.h > o.a && o.a === 0, odds: { bet: 'Win to Nil - Home', value: 'Yes' } },
  { id: 'away_win_nil', group: 'Equipos', label: 'Visitante gana sin recibir', short: 'V WtN', test: o => o.a > o.h && o.h === 0, odds: { bet: 'Win to Nil - Away', value: 'Yes' } },
];

export const MARKET_BY_ID = new Map(MARKETS.map(m => [m.id, m]));
export const MARKET_GROUPS: MarketGroup[] = ['Resultado', 'Goles', '1ª parte', '2ª parte', 'Equipos', 'Ambos marcan'];
export const DEFAULT_MARKETS = ['home_win', 'draw', 'away_win', 'over25', 'btts_yes', 'ht_over05'];

// ---------- orientación y muestras ----------

/** Orienta un partido de la muestra de `teamId` para que el equipo ocupe el lugar `role` del partido analizado. */
export function orient(match: HistMatch, teamId: number, role: 'home' | 'away'): Oriented {
  const isHome = match.home.id === teamId;
  const tf = isHome ? match.ft.home : match.ft.away;
  const of = isHome ? match.ft.away : match.ft.home;
  const th = match.ht ? (isHome ? match.ht.home : match.ht.away) : null;
  const oh = match.ht ? (isHome ? match.ht.away : match.ht.home) : null;
  return role === 'home' ? { h: tf, a: of, hh: th, ha: oh } : { h: of, a: tf, hh: oh, ha: th };
}

export function orientFixture(match: HistMatch): Oriented {
  return { h: match.ft.home, a: match.ft.away, hh: match.ht?.home ?? null, ha: match.ht?.away ?? null };
}

export type SampleMode = 'last5' | 'last8' | 'last10' | 'last15' | 'current' | 'current_last' | 'current_2last';
export type VenueSel = 'home' | 'away' | 'both';
export type RealOddsProfile = {
  id: string;
  name: string;
  sample: SampleMode;
  homeAs: VenueSel;
  awayAs: VenueSel;
  minSample: number;
  /** pooled: aciertos / partidos únicos de las dos muestras (un cruce directo cuenta una vez). mean: media de las dos frecuencias. */
  method?: 'pooled' | 'mean';
};

export const SAMPLE_LABELS: Record<SampleMode, string> = {
  last5: 'Últimos 5 partidos', last8: 'Últimos 8 partidos', last10: 'Últimos 10 partidos', last15: 'Últimos 15 partidos',
  current: 'Temporada actual', current_last: 'Actual + anterior', current_2last: 'Actual + 2 anteriores',
};
export const VENUE_LABELS: Record<VenueSel, string> = { home: 'como local', away: 'como visitante', both: 'local y visitante' };

export const DEFAULT_PROFILE: RealOddsProfile = { id: 'default', name: 'Temp. actual + 1 · Ambos', sample: 'current_last', homeAs: 'both', awayAs: 'both', minSample: 3, method: 'pooled' };

/** Temporadas que necesita un perfil, empezando por la del partido. */
export function seasonsFor(mode: SampleMode, season: number): number[] {
  if (mode === 'current') return [season];
  if (mode === 'current_2last') return [season, season - 1, season - 2];
  return [season, season - 1];
}

const LAST_N: Partial<Record<SampleMode, number>> = { last5: 5, last8: 8, last10: 10, last15: 15 };

export type TeamIndex = Map<number, HistMatch[]>;

/** Índice por equipo, con los partidos ordenados por fecha ascendente. */
export function buildTeamIndex(matches: HistMatch[]): TeamIndex {
  const index: TeamIndex = new Map();
  const seen = new Set<number>();
  for (const m of [...matches].sort((x, y) => x.t - y.t)) {
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    for (const id of [m.home.id, m.away.id]) {
      const list = index.get(id);
      if (list) list.push(m);
      else index.set(id, [m]);
    }
  }
  return index;
}

/** Un índice por competición (league.id): nunca se mezclan liga y copa ni torneos del mismo país. */
export function buildLeagueIndexes(matches: HistMatch[]): Map<number, TeamIndex> {
  const groups = new Map<number, HistMatch[]>();
  for (const m of matches) {
    const g = groups.get(m.leagueId);
    if (g) g.push(m); else groups.set(m.leagueId, [m]);
  }
  return new Map([...groups].map(([id, list]) => [id, buildTeamIndex(list)]));
}
const EMPTY_INDEX: TeamIndex = new Map();
export function leagueIndex(indexes: Map<number, TeamIndex>, leagueId: number | null | undefined): TeamIndex {
  return (leagueId != null && indexes.get(leagueId)) || EMPTY_INDEX;
}

/** Partidos del equipo anteriores a `before` (sin mirar el futuro), según localía y perfil. Más reciente primero. */
export function teamSample(index: TeamIndex, teamId: number, venue: VenueSel, mode: SampleMode, before: number, season: number): HistMatch[] {
  const list = index.get(teamId) ?? [];
  const allowed = new Set(seasonsFor(mode, season));
  const out: HistMatch[] = [];
  const limit = LAST_N[mode];
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i];
    if (m.t >= before) continue;
    if (!limit && !allowed.has(m.season)) continue;
    if (venue === 'home' && m.home.id !== teamId) continue;
    if (venue === 'away' && m.away.id !== teamId) continue;
    out.push(m);
    if (limit && out.length >= limit) break;
  }
  return out;
}

export type SideRate = { n: number; hits: number; rate: number | null };

export function rateFor(sample: HistMatch[], teamId: number, role: 'home' | 'away', market: MarketDef): SideRate {
  let n = 0;
  let hits = 0;
  for (const m of sample) {
    const r = market.test(orient(m, teamId, role));
    if (r == null) continue;
    n++;
    if (r) hits++;
  }
  return { n, hits, rate: n ? hits / n : null };
}

export type FixtureRef = { homeId: number; awayId: number; t: number; season: number };
export type MarketEstimate = {
  market: MarketDef;
  home: SideRate;
  away: SideRate;
  prob: number | null;
  fair: number | null;
  /** Partidos únicos y aciertos usados (método pooled); en "mean" es la suma de ambas muestras. */
  n: number;
  hits: number;
};

/** Probabilidad = media de la frecuencia del local (en su muestra) y la del visitante (en la suya). Cuota justa = 1 / probabilidad. */
export function estimate(index: TeamIndex, fx: FixtureRef, profile: RealOddsProfile, market: MarketDef): MarketEstimate {
  const homeSample = teamSample(index, fx.homeId, profile.homeAs, profile.sample, fx.t, fx.season);
  const awaySample = teamSample(index, fx.awayId, profile.awayAs, profile.sample, fx.t, fx.season);
  const home = rateFor(homeSample, fx.homeId, 'home', market);
  const away = rateFor(awaySample, fx.awayId, 'away', market);
  const ok = home.rate != null && away.rate != null && home.n >= profile.minSample && away.n >= profile.minSample;
  if (profile.method === 'pooled') {
    const seen = new Map<number, boolean>();
    for (const m of homeSample) { const r = market.test(orient(m, fx.homeId, 'home')); if (r != null && !seen.has(m.id)) seen.set(m.id, r); }
    for (const m of awaySample) { const r = market.test(orient(m, fx.awayId, 'away')); if (r != null && !seen.has(m.id)) seen.set(m.id, r); }
    const n = seen.size;
    const hits = [...seen.values()].filter(Boolean).length;
    const prob = ok && n ? hits / n : null;
    return { market, home, away, prob, fair: prob && prob > 0 ? 1 / prob : null, n, hits };
  }
  const prob = ok ? ((home.rate as number) + (away.rate as number)) / 2 : null;
  return { market, home, away, prob, fair: prob && prob > 0 ? 1 / prob : null, n: home.n + away.n, hits: home.hits + away.hits };
}

export function valuePct(bookOdd: number | null | undefined, prob: number | null): number | null {
  if (!bookOdd || prob == null) return null;
  return (bookOdd * prob - 1) * 100;
}

// ---------- forma, PPG, rachas ----------

export function resultFor(m: HistMatch, teamId: number): 'W' | 'D' | 'L' {
  const o = orient(m, teamId, 'home');
  return o.h > o.a ? 'W' : o.h === o.a ? 'D' : 'L';
}

export function ppg(sample: HistMatch[], teamId: number): number | null {
  if (!sample.length) return null;
  let pts = 0;
  for (const m of sample) {
    const r = resultFor(m, teamId);
    pts += r === 'W' ? 3 : r === 'D' ? 1 : 0;
  }
  return pts / sample.length;
}

/** Racha vigente: partidos consecutivos más recientes (antes de `before`) en los que se cumple el mercado con el equipo como "local". */
export function currentStreak(index: TeamIndex, teamId: number, market: MarketDef, before = Infinity): number {
  const list = index.get(teamId) ?? [];
  let count = 0;
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].t >= before) continue;
    const r = market.test(orient(list[i], teamId, 'home'));
    if (r == null) continue; // sin resultado válido (p. ej. sin HT): se excluye, no corta la racha
    if (!r) break;
    count++;
  }
  return count;
}

export type StreakDef = { id: string; label: string; group: 'FT' | 'HT' | 'Otros'; market: MarketDef };
const perspective = (id: string, label: string, group: StreakDef['group'], test: MarketDef['test']): StreakDef => ({
  id, label, group, market: { id, group: 'Equipos', label, short: label, test },
});
export const STREAKS: StreakDef[] = [
  perspective('wins', 'Victorias seguidas', 'FT', o => o.h > o.a),
  perspective('unbeaten', 'Sin perder', 'FT', o => o.h >= o.a),
  perspective('losses', 'Derrotas seguidas', 'FT', o => o.h < o.a),
  perspective('over25', 'Más de 2,5 seguidos', 'FT', o => o.h + o.a > 2.5),
  perspective('over15', 'Más de 1,5 seguidos', 'FT', o => o.h + o.a > 1.5),
  perspective('btts', 'Ambos marcan seguidos', 'FT', o => o.h > 0 && o.a > 0),
  perspective('scored', 'Marca en todos', 'FT', o => o.h > 0),
  perspective('clean', 'Portería a cero', 'FT', o => o.a === 0),
  perspective('ht_over05', 'Gol al descanso seguidos', 'HT', o => gt(half(o), 0.5)),
  perspective('ht_under05', 'Sin gol al descanso', 'HT', o => lt(half(o), 0.5)),
  perspective('ht_lead', 'Gana al descanso', 'HT', o => (o.hh == null || o.ha == null ? null : o.hh > o.ha)),
  perspective('2h_goal', 'Gol en 2ª parte', 'Otros', o => gt(second(o), 0.5)),
  perspective('under25', 'Menos de 2,5 seguidos', 'Otros', o => o.h + o.a < 2.5),
];

export function headToHead(index: TeamIndex, homeId: number, awayId: number, before = Infinity, limit = 10): HistMatch[] {
  return (index.get(homeId) ?? []).filter(m => m.t < before && (m.home.id === awayId || m.away.id === awayId)).slice(-limit).reverse();
}

export function scoreDistribution(matches: HistMatch[], teamId?: number, role: 'home' | 'away' = 'home') {
  const scores = new Map<string, number>();
  const totals = new Map<number, number>();
  for (const m of matches) {
    const o = teamId == null ? orientFixture(m) : orient(m, teamId, role);
    const key = `${o.h}-${o.a}`;
    scores.set(key, (scores.get(key) ?? 0) + 1);
    const total = Math.min(o.h + o.a, 6);
    totals.set(total, (totals.get(total) ?? 0) + 1);
  }
  return {
    n: matches.length,
    scores: [...scores.entries()].map(([score, count]) => ({ score, count })).sort((a, b) => b.count - a.count),
    totals: [0, 1, 2, 3, 4, 5, 6].map(g => ({ goals: g, count: totals.get(g) ?? 0 })),
  };
}

/** Evolución acumulada del indicador partido a partido (orden cronológico). */
export function evolution(sample: HistMatch[], teamId: number, role: 'home' | 'away', market: MarketDef) {
  const ordered = [...sample].sort((a, b) => a.t - b.t);
  const points: { t: number; date: string; hit: boolean; rate: number }[] = [];
  let n = 0;
  let hits = 0;
  for (const m of ordered) {
    const r = market.test(orient(m, teamId, role));
    if (r == null) continue;
    n++;
    if (r) hits++;
    points.push({ t: m.t, date: m.date, hit: r, rate: hits / n });
  }
  return points;
}

// ---------- liga ----------

export type StandingRow = { teamId: number; name: string; logo: string | null; p: number; w: number; d: number; l: number; gf: number; ga: number; pts: number };

export function standings(matches: HistMatch[]): StandingRow[] {
  const rows = new Map<number, StandingRow>();
  const row = (t: HistTeam) => {
    let r = rows.get(t.id);
    if (!r) rows.set(t.id, (r = { teamId: t.id, name: t.name ?? `#${t.id}`, logo: t.logo, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 }));
    return r;
  };
  for (const m of matches) {
    const h = row(m.home);
    const a = row(m.away);
    h.p++; a.p++;
    h.gf += m.ft.home; h.ga += m.ft.away; a.gf += m.ft.away; a.ga += m.ft.home;
    if (m.ft.home > m.ft.away) { h.w++; a.l++; h.pts += 3; } else if (m.ft.home < m.ft.away) { a.w++; h.l++; a.pts += 3; } else { h.d++; a.d++; h.pts++; a.pts++; }
  }
  return [...rows.values()].sort((x, y) => y.pts - x.pts || y.gf - y.ga - (x.gf - x.ga) || y.gf - x.gf);
}

export function leagueMarketRates(matches: HistMatch[]) {
  return MARKETS.map(market => {
    let n = 0;
    let hits = 0;
    for (const m of matches) {
      const r = market.test(orientFixture(m));
      if (r == null) continue;
      n++;
      if (r) hits++;
    }
    return { market, n, hits, rate: n ? hits / n : null };
  });
}

export function averages(matches: HistMatch[]) {
  if (!matches.length) return { n: 0, goals: null, htGoals: null, htN: 0 };
  const withHt = matches.filter(m => m.ht);
  return {
    n: matches.length,
    goals: matches.reduce((s, m) => s + m.ft.home + m.ft.away, 0) / matches.length,
    htGoals: withHt.length ? withHt.reduce((s, m) => s + (m.ht as { home: number; away: number }).home + (m.ht as { home: number; away: number }).away, 0) / withHt.length : null,
    htN: withHt.length,
  };
}

// ---------- backtesting ----------

export type BacktestFilters = {
  minProb: number | null;
  maxProb: number | null;
  minHomeRate: number | null;
  minAwayRate: number | null;
  minHomeStreak: number | null;
  minAwayStreak: number | null;
  minHomePpg: number | null;
  maxHomePpg: number | null;
  minAwayPpg: number | null;
  maxAwayPpg: number | null;
  excludedTeams: number[];
  onlyTeams: number[];
};

export type BacktestSystem = {
  id: string;
  name: string;
  comments: string;
  leagues: { id: number; name: string; country?: string | null }[];
  seasons: number[];
  marketId: string;
  profile: RealOddsProfile;
  filters: BacktestFilters;
  stake: number;
  /** No hay cuotas históricas del proveedor: el beneficio se calcula con esta cuota fija declarada por el usuario. */
  fixedOdd: number;
  createdAt: string;
  updatedAt: string;
};

export const EMPTY_FILTERS: BacktestFilters = {
  minProb: null, maxProb: null, minHomeRate: null, minAwayRate: null, minHomeStreak: null, minAwayStreak: null,
  minHomePpg: null, maxHomePpg: null, minAwayPpg: null, maxAwayPpg: null, excludedTeams: [], onlyTeams: [],
};

export type BacktestPick = {
  matchId: number;
  date: string;
  season: number;
  leagueId: number;
  home: string;
  away: string;
  score: string;
  prob: number;
  fair: number;
  homeRate: number;
  awayRate: number;
  hit: boolean;
  profit: number;
};

export type BacktestResult = {
  picks: BacktestPick[];
  examined: number;
  skippedNoData: number;
  skippedSample: number;
  n: number;
  hits: number;
  rate: number | null;
  breakEvenOdd: number | null;
  staked: number;
  profit: number;
  yieldPct: number | null;
  maxDrawdown: number;
  longestWin: number;
  longestLoss: number;
  avgFair: number | null;
  bySeason: { season: number; n: number; hits: number; profit: number }[];
  byLeague: { leagueId: number; n: number; hits: number; profit: number }[];
  equity: number[];
};

const within = (v: number, min: number | null, max: number | null) => (min == null || v >= min) && (max == null || v <= max);

export function runBacktest(system: BacktestSystem, matches: HistMatch[]): BacktestResult {
  const market = MARKET_BY_ID.get(system.marketId);
  if (!market) throw new Error('Mercado desconocido');
  const index = buildTeamIndex(matches);
  const leagues = new Set(system.leagues.map(l => l.id));
  const seasons = new Set(system.seasons);
  const f = system.filters;
  const excluded = new Set(f.excludedTeams);
  const only = new Set(f.onlyTeams);
  const targets = [...new Map(matches.map(m => [m.id, m])).values()]
    .filter(m => leagues.has(m.leagueId) && seasons.has(m.season))
    .sort((a, b) => a.t - b.t);
  const picks: BacktestPick[] = [];
  let skippedNoData = 0;
  let skippedSample = 0;
  for (const m of targets) {
    if (excluded.has(m.home.id) || excluded.has(m.away.id)) continue;
    if (only.size && !only.has(m.home.id) && !only.has(m.away.id)) continue;
    const outcome = market.test(orientFixture(m));
    if (outcome == null) { skippedNoData++; continue; }
    const est = estimate(index, { homeId: m.home.id, awayId: m.away.id, t: m.t, season: m.season }, system.profile, market);
    if (est.prob == null || est.fair == null) { skippedSample++; continue; }
    const pct = est.prob * 100;
    if (!within(pct, f.minProb, f.maxProb)) continue;
    if (f.minHomeRate != null && (est.home.rate ?? 0) * 100 < f.minHomeRate) continue;
    if (f.minAwayRate != null && (est.away.rate ?? 0) * 100 < f.minAwayRate) continue;
    if (f.minHomeStreak != null && currentStreak(index, m.home.id, market, m.t) < f.minHomeStreak) continue;
    if (f.minAwayStreak != null && currentStreak(index, m.away.id, market, m.t) < f.minAwayStreak) continue;
    if (f.minHomePpg != null || f.maxHomePpg != null) {
      const v = ppg(teamSample(index, m.home.id, system.profile.homeAs, system.profile.sample, m.t, m.season), m.home.id);
      if (v == null || !within(v, f.minHomePpg, f.maxHomePpg)) continue;
    }
    if (f.minAwayPpg != null || f.maxAwayPpg != null) {
      const v = ppg(teamSample(index, m.away.id, system.profile.awayAs, system.profile.sample, m.t, m.season), m.away.id);
      if (v == null || !within(v, f.minAwayPpg, f.maxAwayPpg)) continue;
    }
    picks.push({
      matchId: m.id, date: m.date, season: m.season, leagueId: m.leagueId,
      home: m.home.name ?? `#${m.home.id}`, away: m.away.name ?? `#${m.away.id}`,
      score: `${m.ft.home}-${m.ft.away}${m.ht ? ` (${m.ht.home}-${m.ht.away})` : ''}`,
      prob: est.prob, fair: est.fair, homeRate: est.home.rate ?? 0, awayRate: est.away.rate ?? 0,
      hit: outcome, profit: outcome ? system.stake * (system.fixedOdd - 1) : -system.stake,
    });
  }
  return summarize(picks, targets.length, skippedNoData, skippedSample, system.stake);
}

export function summarize(picks: BacktestPick[], examined: number, skippedNoData: number, skippedSample: number, stake: number): BacktestResult {
  let profit = 0;
  let peak = 0;
  let maxDrawdown = 0;
  let run = 0;
  let longestWin = 0;
  let longestLoss = 0;
  const equity: number[] = [];
  const bySeason = new Map<number, { season: number; n: number; hits: number; profit: number }>();
  const byLeague = new Map<number, { leagueId: number; n: number; hits: number; profit: number }>();
  for (const p of picks) {
    profit += p.profit;
    equity.push(profit);
    peak = Math.max(peak, profit);
    maxDrawdown = Math.max(maxDrawdown, peak - profit);
    run = p.hit ? (run > 0 ? run + 1 : 1) : run < 0 ? run - 1 : -1;
    longestWin = Math.max(longestWin, run);
    longestLoss = Math.max(longestLoss, -run);
    const s = bySeason.get(p.season) ?? { season: p.season, n: 0, hits: 0, profit: 0 };
    s.n++; s.hits += p.hit ? 1 : 0; s.profit += p.profit; bySeason.set(p.season, s);
    const l = byLeague.get(p.leagueId) ?? { leagueId: p.leagueId, n: 0, hits: 0, profit: 0 };
    l.n++; l.hits += p.hit ? 1 : 0; l.profit += p.profit; byLeague.set(p.leagueId, l);
  }
  const hits = picks.filter(p => p.hit).length;
  const n = picks.length;
  const staked = n * stake;
  return {
    picks, examined, skippedNoData, skippedSample, n, hits,
    rate: n ? hits / n : null,
    breakEvenOdd: hits ? n / hits : null,
    staked, profit,
    yieldPct: staked ? (profit / staked) * 100 : null,
    maxDrawdown, longestWin, longestLoss,
    avgFair: n ? picks.reduce((s, p) => s + p.fair, 0) / n : null,
    bySeason: [...bySeason.values()].sort((a, b) => b.season - a.season),
    byLeague: [...byLeague.values()],
    equity,
  };
}

// ---------- cuotas de casas ----------

export type BookOdd = { bookmaker: string; odd: number };
type OddsLike = { bookmakers: { name: string; markets: { name: string; values: { label: string; odd: number }[] }[] }[] };

/** Ofertas del mercado exacto, SOLO de las casas autorizadas (Betano, 1xBet, Bet365). */
export function bookOddsFor(odds: OddsLike | null | undefined, market: MarketDef): BookOdd[] {
  return houseQuotes(odds, market).filter(q => q.odd != null).map(q => ({ bookmaker: q.house.label, odd: q.odd as number })).sort((a, b) => b.odd - a.odd);
}
