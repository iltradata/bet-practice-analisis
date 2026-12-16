import { useMemo } from 'react';
import {
  MARKET_BY_ID, buildLeagueIndexes, buildTeamIndex, estimate, leagueIndex, ppg, seasonsFor, teamSample,
  type FixtureRef, type MarketEstimate, type RealOddsProfile, type TeamIndex,
} from './engine';
import { useSavedHistories, type StudioFixture } from './data';

export function fixtureRef(fx: StudioFixture): FixtureRef | null {
  if (fx.home_team.id == null || fx.away_team.id == null || fx.league_season == null) return null;
  return { homeId: fx.home_team.id, awayId: fx.away_team.id, t: Date.parse(fx.date), season: fx.league_season };
}

export function historyKeys(fixtures: StudioFixture[], profile: RealOddsProfile) {
  const keys: { leagueId: number; season: number }[] = [];
  const seen = new Set<string>();
  for (const fx of fixtures) {
    if (fx.league_id == null || fx.league_season == null) continue;
    for (const season of seasonsFor(profile.sample, fx.league_season)) {
      const k = `${fx.league_id}:${season}`;
      if (!seen.has(k)) { seen.add(k); keys.push({ leagueId: fx.league_id, season }); }
    }
  }
  return keys;
}

export type FixtureAnalysis = {
  ready: boolean;
  estimates: Map<string, MarketEstimate>;
  homePpg: number | null;
  awayPpg: number | null;
};

/** Históricos guardados (los que falten se piden con `hist.loadMissing`) + índice + estimaciones para un conjunto de partidos y mercados. */
export function useAnalyses(fixtures: StudioFixture[], profile: RealOddsProfile, marketIds: string[]) {
  const keys = useMemo(() => historyKeys(fixtures, profile), [fixtures, profile]);
  const hist = useSavedHistories(keys);
  const index: TeamIndex = useMemo(() => buildTeamIndex(hist.matches), [hist.matches]);
  // Cálculos por partido: solo con la competición del partido (liga y copa no se mezclan).
  const indexes = useMemo(() => buildLeagueIndexes(hist.matches), [hist.matches]);
  const indexFor = useMemo(() => (fx: StudioFixture) => leagueIndex(indexes, fx.league_id), [indexes]);
  const analyses = useMemo(() => {
    const out = new Map<number, FixtureAnalysis>();
    for (const fx of fixtures) {
      const ref = fixtureRef(fx);
      const own = fx.league_id != null && fx.league_season != null
        ? seasonsFor(profile.sample, fx.league_season).map(s => hist.status.get(`${fx.league_id}:${s}`))
        : [];
      const ready = !!ref && own.length > 0 && own.every(s => s === 'ready' || s === 'error') && own.some(s => s === 'ready');
      const estimates = new Map<string, MarketEstimate>();
      let homePpg: number | null = null;
      let awayPpg: number | null = null;
      if (ready && ref) {
        const index = indexFor(fx);
        for (const id of marketIds) {
          const market = MARKET_BY_ID.get(id);
          if (market) estimates.set(id, estimate(index, ref, profile, market));
        }
        homePpg = ppg(teamSample(index, ref.homeId, profile.homeAs, profile.sample, ref.t, ref.season), ref.homeId);
        awayPpg = ppg(teamSample(index, ref.awayId, profile.awayAs, profile.sample, ref.t, ref.season), ref.awayId);
      }
      out.set(fx.id, { ready, estimates, homePpg, awayPpg });
    }
    return out;
  }, [fixtures, profile, marketIds, indexFor, hist.status]);
  return { keys, hist, index, indexFor, analyses };
}

/** Short competition code, e.g. "SCO-PRE" (country + initials of the league name). Full name goes in a tooltip. */
export function leagueCode(country: string | null | undefined, name: string) {
  const c = (country ?? 'INT').normalize('NFD').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'INT';
  const words = name.normalize('NFD').replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
  const num = words.find(w => /^\d+$/.test(w)) ?? '';
  const letters = words.filter(w => !/^\d+$/.test(w));
  const abbr = letters.length === 1 ? letters[0].slice(0, 3) : letters.map(w => w[0]).join('').slice(0, 3);
  return `${c}-${abbr.toUpperCase()}${num}`;
}

export function leagueLabel(fx: StudioFixture) {
  return `${fx.country ?? ''}${fx.country ? ' · ' : ''}${fx.competition}`;
}
