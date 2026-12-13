import { demoMatches, type Match } from './data';
import type { Fixture, HistoricalMatch } from './domain';
import { markets } from './markets';

const teamsByLeague = new Map<string, string[]>();
for (const m of demoMatches) {
  const teams = teamsByLeague.get(m.league) ?? [];
  for (const t of [m.home, m.away]) if (!teams.includes(t)) teams.push(t);
  teamsByLeague.set(m.league, teams);
}

function n(seed: number, mod: number) {
  let x = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) % mod;
}

const goalTimes = (full: number, firstHalf: number, seed: number) =>
  [
    ...Array.from({ length: firstHalf }, (_, i) => 1 + n(seed + i * 3, 45)),
    ...Array.from({ length: full - firstHalf }, (_, i) => 46 + n(seed + 19 + i * 5, 45)),
  ].sort((a, b) => a - b);

export function buildSeedHistory(referenceDate = new Date()): HistoricalMatch[] {
  const currentSeason = referenceDate.getUTCFullYear() - (referenceDate.getUTCMonth() < 6 ? 1 : 0);
  const endSeason = Math.max(2026, currentSeason);
  const startSeason = Math.min(2022, endSeason - 4);
  const rows: HistoricalMatch[] = [];
  let id = 1;

  for (const [league, teams] of teamsByLeague) {
    for (let season = startSeason; season <= endSeason; season++) {
      for (let ti = 0; ti < teams.length; ti++) {
        for (let j = 0; j < 10; j++) {
          const isHome = j % 2 === 0;
          const team = teams[ti];
          const opponent = teams[(ti + j + 1) % teams.length];
          const homeTeam = isHome ? team : opponent;
          const awayTeam = isHome ? opponent : team;
          const seed = season * 1000 + ti * 31 + j * 7 + league.length;
          const hg = n(seed, 5);
          const ag = n(seed + 11, 5);
          const hh = Math.min(hg, n(seed + 3, 3));
          const ah = Math.min(ag, n(seed + 5, 3));
          const kickoff = new Date(Date.UTC(season, 7, 1 + j * 22 + (ti % 11), 15 + (j % 4))).toISOString();
          rows.push({
            id: id++,
            league,
            season,
            kickoff,
            home: homeTeam,
            away: awayTeam,
            homeFt: hg,
            awayFt: ag,
            homeHt: hh,
            awayHt: ah,
            homeGoalMinutes: goalTimes(hg, hh, seed + 1),
            awayGoalMinutes: goalTimes(ag, ah, seed + 37),
            homeCorners: 2 + n(seed + 2, 8),
            awayCorners: 2 + n(seed + 4, 8),
            homeShots: 5 + n(seed + 5, 15),
            awayShots: 4 + n(seed + 6, 15),
            homeSot: 1 + n(seed + 7, 8),
            awaySot: 1 + n(seed + 8, 8),
            homeDangerous: 15 + n(seed + 9, 45),
            awayDangerous: 12 + n(seed + 10, 45),
            homeYellow: n(seed + 12, 5),
            awayYellow: n(seed + 14, 5),
          });
        }
      }
    }
  }
  return rows;
}

function buildOdds(seedOffset: number): Fixture['odds'] {
  const odds: Fixture['odds'] = {};
  for (const market of markets) {
    const prob = 0.28 + n(seedOffset * 11 + market.id.length, 50) / 100;
    const fair = 1 / prob;
    odds[market.id] = {
      Bet365: +(fair * 1.06).toFixed(2),
      Pinnacle: +(fair * 1.04).toFixed(2),
      '1xBet': +(fair * 1.09).toFixed(2),
    };
  }
  return odds;
}

function toFixture(
  m: Match,
  index: number,
  referenceDate: Date,
  dayOffset: number,
  options?: { idOverride?: number; home?: string; away?: string; live?: boolean; seedOffset?: number },
): Fixture {
  const day = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate() + dayOffset);
  const [hh, mm] = m.time.split(':').map(Number);
  const kickoff = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hh, mm, 0, 0).toISOString();
  const seedBase = options?.seedOffset ?? index;
  const homePpg = +(0.9 + ((seedBase * 7) % 18) / 10).toFixed(2);
  const awayPpg = +(0.7 + ((seedBase * 11) % 17) / 10).toFixed(2);
  const isLive = options?.live ?? m.live;
  const [scoreHome, scoreAway] = (m.score ?? '0-0').split('-').map(x => Number(x) || 0);

  return {
    id: options?.idOverride ?? m.id,
    league: m.league,
    country: m.country,
    kickoff,
    home: options?.home ?? m.home,
    away: options?.away ?? m.away,
    homePpg,
    awayPpg,
    odds: buildOdds(seedBase),
    live: isLive
      ? {
          minute: m.minute ?? 20,
          home: scoreHome,
          away: scoreAway,
          homeXg: +(0.25 + index * 0.14 + scoreHome * 0.65).toFixed(2),
          awayXg: +(0.18 + index * 0.09 + scoreAway * 0.55).toFixed(2),
          homeSot: 2 + (index % 4) + scoreHome,
          awaySot: 1 + (index % 3) + scoreAway,
          homeBoxShots: 3 + (index % 5) + scoreHome,
          awayBoxShots: 2 + (index % 4) + scoreAway,
          corners: m.corners,
        }
      : undefined,
  };
}

export function buildSeedFixtures(referenceDate = new Date()): Fixture[] {
  const todayList = demoMatches.map((m, i) => toFixture(m, i, referenceDate, 0));

  const yesterdayList = demoMatches.slice(0, 6).map((m, i) => {
    const pair = demoMatches[(i + 6) % demoMatches.length];
    return toFixture(m, i, referenceDate, -1, {
      idOverride: 20001 + i,
      home: pair.away,
      away: m.home,
      live: false,
      seedOffset: i + 17,
    });
  });

  const tomorrowList = demoMatches.slice(6, 12).map((m, i) => {
    const pair = demoMatches[i];
    return toFixture(m, i, referenceDate, 1, {
      idOverride: 30001 + i,
      home: m.away,
      away: pair.home,
      live: false,
      seedOffset: i + 31,
    });
  });

  return [...yesterdayList, ...todayList, ...tomorrowList];
}

export function advanceLiveFixtures(current: Fixture[]): Fixture[] {
  return current.map(f => {
    if (!f.live || f.live.minute >= 90) return f;
    const step = 1 + n(f.id + f.live.minute, 2);
    const nextMinute = Math.min(90, f.live.minute + step);
    const tickSeed = f.id * 17 + nextMinute;
    const homeShot = n(tickSeed, 3) === 0 ? 1 : 0;
    const awayShot = n(tickSeed + 3, 4) === 0 ? 1 : 0;
    const homeGoal = nextMinute < 90 && n(tickSeed + 7, 19) === 0 ? 1 : 0;
    const awayGoal = nextMinute < 90 && n(tickSeed + 11, 23) === 0 ? 1 : 0;
    const cornerInc = n(tickSeed + 13, 4) === 0 ? 1 : 0;

    return {
      ...f,
      live: {
        minute: nextMinute,
        home: f.live.home + homeGoal,
        away: f.live.away + awayGoal,
        homeXg: +(f.live.homeXg + (homeShot ? 0.14 : 0.03) + homeGoal * 0.42).toFixed(2),
        awayXg: +(f.live.awayXg + (awayShot ? 0.12 : 0.02) + awayGoal * 0.38).toFixed(2),
        homeSot: f.live.homeSot + homeShot + homeGoal,
        awaySot: f.live.awaySot + awayShot + awayGoal,
        homeBoxShots: f.live.homeBoxShots + homeShot + (n(tickSeed + 5, 3) === 0 ? 1 : 0),
        awayBoxShots: f.live.awayBoxShots + awayShot + (n(tickSeed + 9, 4) === 0 ? 1 : 0),
        corners: f.live.corners + cornerInc,
      },
    };
  });
}

export const history: HistoricalMatch[] = buildSeedHistory();
export const fixtures: Fixture[] = buildSeedFixtures();
