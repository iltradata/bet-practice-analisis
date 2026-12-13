import type { Match } from './data';
import type { AnalysisProfile, Fixture, HistoricalMatch, VenueFilter } from './domain';
import { evaluateStreakMarket, marketOutcome, statisticDefinitions } from './markets';

export function impliedProbability(decimalOdds: number) {
  if (!Number.isFinite(decimalOdds) || decimalOdds <= 1) throw new Error('La cuota debe ser mayor que 1');
  return 1 / decimalOdds;
}

export function fairOdds(successPercent: number) {
  if (successPercent <= 0 || successPercent > 100) throw new Error('La probabilidad debe estar entre 0 y 100');
  return 100 / successPercent;
}

export function valuePercent(bookOdds: number, realOdds: number) {
  if (bookOdds <= 1 || realOdds <= 1) throw new Error('Las cuotas decimales deben ser mayores que 1');
  return (bookOdds / realOdds - 1) * 100;
}

export function filterMatches(
  matches: Match[],
  f: { search: string; league: string; minValue: number; favorites: number[]; onlyFavorites: boolean; getValue?: (m: Match) => number | null },
) {
  return matches.filter(
    m =>
      (!f.search || `${m.home} ${m.away} ${m.league}`.toLowerCase().includes(f.search.toLowerCase())) &&
      (f.league === 'Todas' || m.league === f.league) &&
      ((f.getValue?.(m) ?? m.value) >= f.minValue) &&
      (!f.onlyFavorites || f.favorites.includes(m.id)),
  );
}

export function inVenue(record: HistoricalMatch, team: string, venue: VenueFilter) {
  if (venue === 'ignore') return false;
  if (venue === 'both') return record.home === team || record.away === team;
  if (venue === 'home') return record.home === team;
  return record.away === team;
}

function getSeasonFromIso(kickoff: string) {
  const d = new Date(kickoff);
  return d.getUTCFullYear() - (d.getUTCMonth() < 6 ? 1 : 0);
}

export function teamSample(
  history: HistoricalMatch[],
  fixture: Fixture,
  team: string,
  venue: VenueFilter,
  window: AnalysisProfile['realOdds']['sample'],
) {
  const currentSeason = getSeasonFromIso(fixture.kickoff);
  const rows = history.filter(
    m => m.league === fixture.league && m.kickoff < fixture.kickoff && m.season <= currentSeason && inVenue(m, team, venue),
  );
  if (window === 'last_8') return rows.sort((a, b) => b.kickoff.localeCompare(a.kickoff)).slice(0, 8);
  const extra = window === 'current_plus_1' ? 1 : window === 'current_plus_2' ? 2 : window === 'current_plus_3' ? 3 : 0;
  const minSeason = currentSeason - extra;
  return rows.filter(m => m.season >= minSeason);
}

export function realMarketOdds(history: HistoricalMatch[], fixture: Fixture, marketId: string, profile: AnalysisProfile) {
  const home = teamSample(history, fixture, fixture.home, profile.realOdds.homeAs, profile.realOdds.sample);
  const away = teamSample(history, fixture, fixture.away, profile.realOdds.awayAs, profile.realOdds.sample);
  const unique = new Map([...home, ...away].map(m => [m.id, m]));
  const sample = [...unique.values()];
  const hits = sample.filter(m => marketOutcome(marketId, m)).length;
  const p = sample.length ? hits / sample.length : 0;
  return { odds: p ? 1 / p : null, probability: p, n: sample.length, hits, sample };
}

export function ppg(
  history: HistoricalMatch[],
  fixture: Fixture,
  team: string,
  venue: 'home' | 'away' | 'both',
  window: 'current' | 'current_plus_1',
) {
  const cur = getSeasonFromIso(fixture.kickoff);
  const min = cur - (window === 'current_plus_1' ? 1 : 0);
  const rows = history.filter(
    m => m.league === fixture.league && m.season >= min && m.season <= cur && m.kickoff < fixture.kickoff && inVenue(m, team, venue),
  );
  if (!rows.length) return { ppg: null, n: 0 };
  const points = rows.reduce(
    (s, m) =>
      s + (m.home === team ? (m.homeFt > m.awayFt ? 3 : m.homeFt === m.awayFt ? 1 : 0) : m.awayFt > m.homeFt ? 3 : m.awayFt === m.homeFt ? 1 : 0),
    0,
  );
  return { ppg: points / rows.length, n: rows.length };
}

export function averageStatistic(
  history: HistoricalMatch[],
  fixture: Fixture,
  team: string,
  venue: VenueFilter,
  window: 'current' | 'current_plus_1',
  statisticId: string,
) {
  const def = statisticDefinitions.find(s => s.id === statisticId);
  if (!def) return { average: null, n: 0 };
  const cur = getSeasonFromIso(fixture.kickoff);
  const min = cur - (window === 'current_plus_1' ? 1 : 0);
  const rows = history.filter(
    m => m.league === fixture.league && m.season >= min && m.season <= cur && m.kickoff < fixture.kickoff && inVenue(m, team, venue),
  );
  return { average: rows.length ? rows.reduce((s, m) => s + def.get(m, team), 0) / rows.length : null, n: rows.length };
}

export function calculateMarketValue(bookOdds: number | undefined, realOdds: number | null) {
  if (!bookOdds || !realOdds) return null;
  return (bookOdds / realOdds - 1) * 100;
}

export function rangeMatches(value: number | null | undefined, min?: number, max?: number) {
  if (value == null && (min != null || max != null)) return false;
  return (min == null || value! >= min) && (max == null || value! <= max);
}

export function streakLength(
  history: HistoricalMatch[],
  fixture: Fixture,
  team: string,
  marketId: string,
  venue: VenueFilter,
  window: 'current' | 'current_plus_1',
) {
  const season = getSeasonFromIso(fixture.kickoff);
  const min = season - (window === 'current_plus_1' ? 1 : 0);
  const rows = history
    .filter(
      m => m.league === fixture.league && m.season >= min && m.season <= season && m.kickoff < fixture.kickoff && inVenue(m, team, venue),
    )
    .sort((a, b) => b.kickoff.localeCompare(a.kickoff));
  let count = 0;
  for (const row of rows) {
    if (!evaluateStreakMarket(marketId, row, team)) break;
    count++;
  }
  return count;
}

export function combineUniqueSample(home: HistoricalMatch[], away: HistoricalMatch[]) {
  return [...new Map([...home, ...away].map(m => [m.id, m])).values()];
}

export function marketRealOddsFromSample(sample: HistoricalMatch[], marketId: string) {
  const hits = sample.filter(m => marketOutcome(marketId, m)).length;
  const p = sample.length ? hits / sample.length : 0;
  return { probability: p, odds: p ? 1 / p : null, n: sample.length, hits };
}
