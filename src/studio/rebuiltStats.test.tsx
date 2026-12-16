// Tarjetas reconstruidas con lo guardado: mismas reglas que el backend, sin estimar y sin tapar las originales.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { RealAnalysis, RealAuditRow, RealFixtureStats } from '../realApi';
import type { StudioFixture } from './data';
import { MARKET_BY_ID, buildLeagueIndexes, leagueIndex } from './engine';
import { ScannerView } from './pages/ScannerPanel';
import { analysisFinals, missingFinals, rebuildStats, round2, type Finals } from './rebuiltStats';

const home = { id: 7, name: 'Local FC' }, away = { id: 9, name: 'Visita FC' };
let id = 1;
const row = (scope: 'home' | 'away', day: string, ht: [number, number] | null, extra: Partial<RealAuditRow> = {}): RealAuditRow => ({
  scope, fixture_id: id++, date: `${day}T15:00:00-05:00`, team_id: scope === 'home' ? 7 : 9, opponent: 'X', venue: 'home', league_id: 140, league_name: 'Liga', league_type: 'League',
  league_season: Number(day.slice(0, 4)), status: 'FT', halftime_home: ht?.[0] ?? null, halftime_away: ht?.[1] ?? null, had_goal: ht ? ht[0] + ht[1] > 0 : null, included: false, reason: ht ? 'outside_requested_sample' : 'missing_halftime', indicators: [], ...extra,
});
const analysis = (audit: RealAuditRow[]): RealAnalysis => ({
  fixture_id: 500, market: 'Más de 0,5 goles al descanso', descriptive_average: 70, indicators_with_data: 7, indicator_count: 7, data_status: 'available', historical_warning: null, indicators: [],
  updated_at: '2026-12-12T18:00:00Z', requested_season: 2026, audit,
});
const visitor = () => [row('away', '2026-02-01', [1, 0]), row('away', '2025-02-01', [0, 0])];
const local = () => [
  row('home', '2026-05-01', [1, 0]), row('home', '2026-04-01', [0, 2], { venue: 'away' }), row('home', '2026-03-01', null), row('home', '2026-02-01', [0, 0]),
  row('home', '2025-09-01', [0, 0]), row('home', '2025-08-01', [1, 1]),
  // No entran: amistoso, sin terminar, posterior al partido, temporada más vieja y repetido.
  row('home', '2026-04-15', [0, 0], { league_name: 'Club Friendlies', reason: 'friendly' }), row('home', '2026-06-01', null, { status: 'NS', reason: 'not_finished' }),
  row('home', '2026-07-01', [0, 0], { reason: 'not_before_kickoff' }), row('home', '2024-05-01', [0, 0]),
];
const finalsOf = (a: RealAnalysis): Finals => new Map(a.audit!.map(r => [r.fixture_id!, { home: 2, away: 1 }]));

describe('reconstrucción de tarjetas', () => {
  it('mismas reglas que la tarjeta original: dos temporadas, sin amistosos ni partidos posteriores', () => {
    const a = analysis([...local(), ...visitor()]);
    const r = rebuildStats(a, home, away, finalsOf(a))!;
    expect(r.kind).toBe('complete');
    expect(r.analyzedAt).toBe('2026-12-12T18:00:00Z');
    expect(r.stats.teams[0]).toMatchObject({
      team_id: 7, seasons: [2026, 2025], sample_size: 5, missing_ht: 1, goals_ht_hits: 3, goals_ht_percentage: 60, current_streak: 2, current_streak_type: 'with_goal',
      goal_record: 2, no_goal_record: 2, last_10_ht: [true, true, false, false, true], average_ht_goals: 1,
      average_total_goals: 3, average_goals_for: round2(11 / 6), average_goals_against: round2(7 / 6), updated_at: a.updated_at,
    });
  });
  it('con un solo marcador final ausente los promedios quedan en «—» y lo del descanso sigue exacto', () => {
    const a = analysis([...local(), ...visitor()]);
    const finals = finalsOf(a); finals.delete(a.audit![2].fixture_id!);
    expect(missingFinals(a, home, away, finals)).toEqual(['140:2026']);
    const r = rebuildStats(a, home, away, finals)!;
    expect(r.kind).toBe('partial');
    expect(r.stats.teams[0]).toMatchObject({ missing_finals: 1, average_total_goals: null, average_goals_for: null, average_goals_against: null, average_ht_goals: 1, goals_ht_hits: 3 });
    expect(r.stats.teams[1]).toMatchObject({ missing_finals: 0, average_total_goals: 3 });
  });
  it('información insuficiente: falta una temporada, no hay auditoría o el equipo no coincide', () => {
    const one = analysis([...local(), row('away', '2026-02-01', [1, 0])]);
    expect(rebuildStats(one, home, away, finalsOf(one))).toBeNull();
    expect(missingFinals(one, home, away, new Map())).toEqual([]);
    expect(rebuildStats({ ...one, audit: undefined }, home, away, new Map())).toBeNull();
    const a = analysis([...local(), ...visitor()]);
    expect(rebuildStats(a, { id: 8, name: 'Otro' }, away, finalsOf(a))).toBeNull();
  });
  it('toma los marcadores finales de las muestras del análisis', () => {
    const a = analysis([]);
    const m = { date: '', home_team: '', away_team: '', halftime_home: 0, halftime_away: 0, had_goal: false };
    a.indicators = [{ key: 'k', label: '', hits: 0, sample_size: 2, requested_size: 20, percentage: 0, used_matches: [{ ...m, fixture_id: 1, fulltime_home: 0, fulltime_away: 3 }, { ...m, fixture_id: 2, fulltime_home: null, fulltime_away: null }] }];
    expect([...analysisFinals(a)]).toEqual([[1, { home: 0, away: 3 }]]);
  });
  it('redondea como el backend', () => {
    expect([1.125, 1.375, 2.625, 0.875, 1.005, 2 / 3, 62.5].map(round2)).toEqual([1.12, 1.38, 2.62, 0.88, 1, 0.67, 62.5]);
  });
});

describe('presentación', () => {
  const fx = { id: 500, date: '2026-12-15T20:00:00Z', competition: 'Liga', league_id: 140, country: 'X', round: null, home_team: { ...home, logo: null }, away_team: { ...away, logo: null } } as unknown as StudioFixture;
  const market = MARKET_BY_ID.get('ht_over05')!;
  const competition = { name: 'Liga', seasons: [2026, 2025], market, result: null, index: leagueIndex(buildLeagueIndexes([]), 140), t: 0, homeId: 7, awayId: 9 };
  const a = analysis([...local(), ...visitor()]);
  const finals = finalsOf(a); finals.delete(a.audit![0].fixture_id!);
  const rebuilt = rebuildStats(a, home, away, finals)!;
  it('rotula la reconstrucción con la fecha del análisis y «—» donde falta', () => {
    const html = renderToStaticMarkup(<ScannerView fx={fx} analysis={a} stats={null} rebuilt={rebuilt} competition={competition} />);
    expect(html).toContain('Reconstruida con datos guardados');
    expect(html).toContain('12 de dic de 2026');
    expect(html).toContain('<span>Goles x partido</span><strong>—</strong>');
    expect(html).toContain('falta 1 marcador final guardado');
    expect(html.match(/bp-sc-team-card/g)).toHaveLength(2);
  });
  it('la tarjeta original siempre tiene prioridad', () => {
    const teams = rebuilt.stats.teams.map(t => ({ ...t, goal_record: 77 }));
    const html = renderToStaticMarkup(<ScannerView fx={fx} analysis={a} stats={{ ...rebuilt.stats, teams } as RealFixtureStats} rebuilt={rebuilt} competition={competition} />);
    expect(html).not.toContain('Reconstruida con datos guardados');
    expect(html).toContain('<strong>77</strong>');
  });
});
