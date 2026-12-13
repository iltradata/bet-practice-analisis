import { describe, expect, it } from 'vitest';
import { marketOutcome, statisticDefinitions, streakDefinitions } from './markets';
import type { HistoricalMatch } from './domain';
import { averageStatistic, rangeMatches, streakLength } from './engine';
import { defaultProfile } from './domain';
import type { Fixture } from './domain';
import { isCacheFresh, mergeById } from './storage';

const match: HistoricalMatch = {
  id: 11, league: 'Demo', season: 2025, kickoff: '2025-08-01T18:00:00Z', home: 'Local', away: 'Visita',
  homeFt: 2, awayFt: 1, homeHt: 1, awayHt: 1, homeGoalMinutes: [8, 72], awayGoalMinutes: [23],
  homeCorners: 6, awayCorners: 4, homeShots: 12, awayShots: 9, homeSot: 5, awaySot: 3,
  homeDangerous: 32, awayDangerous: 24, homeYellow: 1, awayYellow: 2,
};
const fixture: Fixture = { id: 1, league: 'Demo', country: 'Demo', kickoff: '2025-09-01T18:00:00Z', home: 'Local', away: 'Visita', homePpg: 0, awayPpg: 0, odds: {} };

describe('catálogo de mercados', () => {
  it('evalúa resultados, goles, córners y tiempos por separado', () => {
    expect(marketOutcome('home_ft', match)).toBe(true);
    expect(marketOutcome('draw_ht', match)).toBe(true);
    expect(marketOutcome('away_2h', match)).toBe(false);
    expect(marketOutcome('over25_ft', match)).toBe(true);
    expect(marketOutcome('corners_over85', match)).toBe(true);
    expect(marketOutcome('htft_DH', match)).toBe(true);
  });

  it('usa eventos de gol para primer y último gol', () => {
    expect(marketOutcome('first_goal_0_10', match)).toBe(true);
    expect(marketOutcome('first_goal_21_30', match)).toBe(false);
    expect(marketOutcome('last_goal_home', match)).toBe(true);
    expect(marketOutcome('last_goal_away', match)).toBe(false);
    expect(marketOutcome('last_goal_none', match)).toBe(false);
  });

  it('expone promedios y rachas desde el perfil evaluando la perspectiva correcta del equipo', () => {
    const rows = [match, { ...match, id: 12, kickoff: '2025-07-01T18:00:00Z', homeFt: 0, awayFt: 0, homeHt: 0, awayHt: 0 }];
    const avg = averageStatistic(rows, fixture, 'Local', 'home', 'current', 'goals_for');
    expect(avg.average).toBe(1);
    expect(avg.n).toBe(2);
    expect(streakDefinitions.length).toBeGreaterThan(12);
    expect(streakLength([match], fixture, 'Local', 'home_ft', 'home', 'current')).toBe(1);
    expect(streakLength([match], fixture, 'Visita', 'team_loss_ft', 'both', 'current')).toBe(1);
    expect(streakLength([match], fixture, 'Visita', 'home_clean_sheet', 'both', 'current')).toBe(0);
    const awayCleanSheetMatch: HistoricalMatch = {
      ...match,
      id: 13,
      home: 'Otro',
      away: 'Visita',
      homeFt: 0,
      awayFt: 2,
    };
    expect(streakLength([awayCleanSheetMatch], fixture, 'Visita', 'home_clean_sheet', 'both', 'current')).toBe(1);
    expect(streakLength([awayCleanSheetMatch], fixture, 'Visita', 'team_clean_sheet', 'both', 'current')).toBe(1);
    expect(defaultProfile.favorites.markets).toContain('over05_ht');
    expect(statisticDefinitions.some(item => item.id === 'shots_target')).toBe(true);
  });
});

describe('rangos y caché local', () => {
  it('aplica extremos opcionales y excluye valores ausentes si hay límite', () => {
    expect(rangeMatches(10, 10, 10)).toBe(true);
    expect(rangeMatches(9.99, 10)).toBe(false);
    expect(rangeMatches(null, undefined, 5)).toBe(false);
    expect(rangeMatches(null)).toBe(true);
  });

  it('identifica caché vigente y reemplaza duplicados por id', () => {
    const now = Date.parse('2025-09-01T00:00:00Z');
    expect(isCacheFresh('2025-08-31T23:55:00Z', 10 * 60_000, now)).toBe(true);
    expect(isCacheFresh('2025-08-31T23:00:00Z', 10 * 60_000, now)).toBe(false);
    expect(isCacheFresh('2025-09-01T00:01:00Z', 10 * 60_000, now)).toBe(false);
    expect(mergeById([{ id: 1, value: 'old' }, { id: 2, value: 'kept' }], [{ id: 1, value: 'new' }]))
      .toEqual([{ id: 1, value: 'new' }, { id: 2, value: 'kept' }]);
  });
});
