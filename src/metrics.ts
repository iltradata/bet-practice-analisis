import type { AnalysisProfile, Fixture, HistoricalMatch, Metric, RangeMap } from './domain';
import { BOOKMAKERS } from './domain';
import { averageStatistic, calculateMarketValue, ppg, rangeMatches, realMarketOdds, streakLength } from './engine';

export function getBookmakerOdds(
  fixture: Fixture,
  marketId: string,
  bookmaker: string,
  favoriteBookmakers?: string[],
): { odds: number | null; house: string | null } {
  const all = fixture.odds[marketId] ?? {};
  const allowedHouses =
    favoriteBookmakers && favoriteBookmakers.length > 0
      ? BOOKMAKERS.filter(b => favoriteBookmakers.includes(b))
      : [...BOOKMAKERS];
  const pool = allowedHouses.length > 0 ? allowedHouses : [...BOOKMAKERS];

  if (bookmaker === 'best') {
    let bestHouse: string | null = null;
    let bestOdds: number | null = null;
    for (const house of pool) {
      const price = all[house];
      if (typeof price === 'number' && Number.isFinite(price) && price > 1 && (bestOdds == null || price > bestOdds)) {
        bestOdds = price;
        bestHouse = house;
      }
    }
    if (bestOdds != null) return { odds: bestOdds, house: bestHouse };
    const entries = Object.entries(all).filter(([, v]) => typeof v === 'number' && Number.isFinite(v) && v > 1);
    if (!entries.length) return { odds: null, house: null };
    entries.sort((a, b) => b[1] - a[1]);
    return { odds: entries[0][1], house: entries[0][0] };
  }

  const exact = all[bookmaker];
  if (typeof exact === 'number' && Number.isFinite(exact) && exact > 1) {
    return { odds: exact, house: bookmaker };
  }
  const fallbackEntry = Object.entries(all).find(([, v]) => typeof v === 'number' && Number.isFinite(v) && v > 1);
  return fallbackEntry ? { odds: fallbackEntry[1], house: fallbackEntry[0] } : { odds: null, house: null };
}

export function getMetric(
  fixture: Fixture,
  marketId: string,
  profile: AnalysisProfile,
  bookmaker: string,
  history: HistoricalMatch[],
): Metric {
  const real = realMarketOdds(history, fixture, marketId, profile);
  const { odds: book } = getBookmakerOdds(fixture, marketId, bookmaker, profile.favorites.bookmakers);
  return {
    rate: real.probability * 100,
    fair: real.odds,
    book,
    value: calculateMarketValue(book ?? undefined, real.odds),
    n: real.n,
    sample: real.sample,
  };
}

export function oddsLabel(odds: number | null | undefined) {
  return odds == null ? '—' : odds.toFixed(2);
}

export function valueLabel(value: number | null) {
  return value == null ? '—' : `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
}

export function meetsLiveThresholds(
  f: Fixture,
  min: number,
  max: number,
  thresholds: string[],
  mode: 'any' | 'all',
  onlyZeroZero = false,
): boolean {
  const live = f.live;
  if (!live) return false;
  if (onlyZeroZero && (live.home !== 0 || live.away !== 0)) return false;
  if (live.minute < min || live.minute > max) return false;

  const criteria: [string, number][] = [
    ['xg', live.homeXg + live.awayXg],
    ['sot', live.homeSot + live.awaySot],
    ['box', live.homeBoxShots + live.awayBoxShots],
    ['corners', live.corners],
  ];
  const configured = thresholds
    .map((x, i) => (x !== '' && Number.isFinite(Number(x)) ? { key: ['xg', 'sot', 'box', 'corners'][i], min: Number(x) } : null))
    .filter((x): x is { key: string; min: number } => !!x);

  if (!configured.length) return true;
  const checks = configured.map(item => (criteria.find(([key]) => key === item.key)?.[1] ?? 0) >= item.min);
  return mode === 'any' ? checks.some(Boolean) : checks.every(Boolean);
}

export function applyRanges(
  f: Fixture,
  marketIds: string[],
  statIds: string[],
  streakIds: string[],
  profile: AnalysisProfile,
  history: HistoricalMatch[],
  bookmaker: string,
  ranges: RangeMap,
  metricCache?: Record<string, Metric>,
): boolean {
  const checked = (group: string, key: string, value: number | null) => {
    const r = ranges[group]?.[key];
    if (!r || (!r.min && !r.max)) return true;
    return rangeMatches(value, r.min ? +r.min : undefined, r.max ? +r.max : undefined);
  };

  for (const id of marketIds) {
    const m = metricCache?.[id] ?? getMetric(f, id, profile, bookmaker, history);
    if (!checked('odds', `${id}:fair`, m.fair) || !checked('odds', `${id}:book`, m.book) || !checked('odds', `${id}:value`, m.value)) {
      return false;
    }
  }
  for (const id of statIds) {
    const a = averageStatistic(history, f, f.home, profile.statistics.homeAs, profile.statistics.season, id);
    const b = averageStatistic(history, f, f.away, profile.statistics.awayAs, profile.statistics.season, id);
    const avgVal = a.average == null || b.average == null ? null : (a.average + b.average) / 2;
    if (
      !checked('stats', `${id}:home`, a.average) ||
      !checked('stats', `${id}:away`, b.average) ||
      !checked('stats', `${id}:avg`, avgVal) ||
      !checked('stats', `${id}:n`, Math.min(a.n, b.n))
    ) {
      return false;
    }
  }
  for (const id of streakIds) {
    if (
      !checked('streaks', `${id}:home`, streakLength(history, f, f.home, id, profile.streaks.homeAs, profile.streaks.season)) ||
      !checked('streaks', `${id}:away`, streakLength(history, f, f.away, id, profile.streaks.awayAs, profile.streaks.season))
    ) {
      return false;
    }
  }
  const sampleN = marketIds.length ? (metricCache?.[marketIds[0]] ?? getMetric(f, marketIds[0], profile, bookmaker, history)).n : null;
  return (
    checked('misc', 'ppg_home', ppg(history, f, f.home, profile.ppg.homeAs, 'current').ppg) &&
    checked('misc', 'ppg_away', ppg(history, f, f.away, profile.ppg.awayAs, 'current').ppg) &&
    checked('misc', 'sample', sampleN)
  );
}
