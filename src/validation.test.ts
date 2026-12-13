import { describe, expect, it } from 'vitest';
import { defaultProfile, shiftLocalDateKey, toLocalDateKey } from './domain';
import { advanceLiveFixtures, buildSeedFixtures, buildSeedHistory } from './seed';
import { getBookmakerOdds, meetsLiveThresholds } from './metrics';
import {
  FIXTURES_CSV_TEMPLATE,
  HISTORICAL_CSV_TEMPLATE,
  parseFixturesImport,
  parseHistoricalImport,
  validateBackupPayload,
} from './validation';

describe('validación de respaldos JSON', () => {
  it('acepta un respaldo válido y normaliza presets', () => {
    const sample = {
      format: 'bet-practice-local-backup-v1',
      exportedAt: '2026-12-13T12:00:00Z',
      data: {
        favoriteIds: [10001, 10001],
        bets: [
          {
            fixtureId: 10001,
            marketId: 'over05_ht',
            home: 'Arsenal',
            away: 'Brighton',
            bookmaker: 'Bet365',
            odds: 1.45,
            stake: 25,
            createdAt: '2026-12-13T12:00:00Z',
            status: 'won',
          },
        ],
        profiles: [defaultProfile],
        profile: defaultProfile,
        presets: [
          {
            name: 'Mi vista',
            league: 'Todas',
            country: 'Todas',
            minValue: 0,
            markets: ['over05_ht'],
            statistics: ['goals_total'],
            streaks: ['over05_ht'],
            sort: 'Hora',
            bookmaker: 'best',
          },
        ],
        fixtures: buildSeedFixtures().slice(0, 2),
      },
    };
    const res = validateBackupPayload(sample);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.payload.data.favoriteIds).toEqual([10001]);
      expect(res.payload.data.bets).toHaveLength(1);
    }
  });

  it('rechaza respaldos corruptos o con cuotas/importes inválidos', () => {
    expect(validateBackupPayload({ format: 'otro' }).ok).toBe(false);
    expect(
      validateBackupPayload({
        format: 'bet-practice-local-backup-v1',
        data: {
          favoriteIds: ['bad'],
          bets: [],
          profiles: [defaultProfile],
          presets: [],
          fixtures: [],
        },
      }).ok,
    ).toBe(false);
    expect(
      validateBackupPayload({
        format: 'bet-practice-local-backup-v1',
        data: {
          favoriteIds: [],
          bets: [{ fixtureId: 1, marketId: 'over05_ht', bookmaker: 'Bet365', odds: 0.5, stake: -10, createdAt: '2026-12-13T12:00:00Z' }],
          profiles: [defaultProfile],
          presets: [],
          fixtures: [],
        },
      }).ok,
    ).toBe(false);
  });
});

describe('importación CSV/JSON y fechas multi-día', () => {
  it('importa plantillas CSV válidas y rechaza CSV incompletos', () => {
    const hist = parseHistoricalImport(HISTORICAL_CSV_TEMPLATE, 'csv');
    expect(hist.ok).toBe(true);
    if (hist.ok) expect(hist.rows).toHaveLength(1);

    const fix = parseFixturesImport(FIXTURES_CSV_TEMPLATE, 'csv');
    expect(fix.ok).toBe(true);
    if (fix.ok) expect(fix.rows).toHaveLength(1);

    expect(parseHistoricalImport('league,season\nPremier League,2026', 'csv').ok).toBe(false);
    expect(parseFixturesImport('{bad json', 'json').ok).toBe(false);
  });

  it('genera fixtures para ayer, hoy y mañana en hora local y temporadas futuras en 2027+', () => {
    const ref = new Date(2027, 9, 15, 10, 0, 0);
    const allFixtures = buildSeedFixtures(ref);
    const todayKey = toLocalDateKey(ref);
    const yesterdayKey = shiftLocalDateKey(todayKey, -1);
    const tomorrowKey = shiftLocalDateKey(todayKey, 1);

    expect(allFixtures.some(f => toLocalDateKey(f.kickoff) === yesterdayKey)).toBe(true);
    expect(allFixtures.some(f => toLocalDateKey(f.kickoff) === todayKey)).toBe(true);
    expect(allFixtures.some(f => toLocalDateKey(f.kickoff) === tomorrowKey)).toBe(true);

    const hist2027 = buildSeedHistory(ref);
    expect(hist2027.some(m => m.season === 2027)).toBe(true);
  });

  it('avanza simulación en vivo hasta 90 y respeta casas favoritas', () => {
    const initial = buildSeedFixtures();
    const liveBefore = initial.filter(f => f.live);
    expect(liveBefore.length).toBeGreaterThan(0);
    expect(liveBefore.some(f => (f.live?.minute ?? 0) > 45)).toBe(true);
    expect(meetsLiveThresholds(liveBefore[1], 1, 90, ['', '', '', ''], 'any', false)).toBe(true);

    const next = advanceLiveFixtures(initial);
    const liveAfter = next.filter(f => f.live);
    expect(liveAfter[0].live!.minute).toBeGreaterThan(liveBefore[0].live!.minute);

    const quote = getBookmakerOdds(initial[0], 'over05_ht', 'best', ['Pinnacle']);
    expect(quote.house).toBe('Pinnacle');
  });
});
