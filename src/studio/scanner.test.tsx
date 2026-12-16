// Escáner integrado, solo competición, rachas y auditoría (sin red: todo con datos fijos).
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { STUDIO_FORMAT, validateStudioBackup } from './backup';
import { MARKET_BY_ID, buildLeagueIndexes, currentStreak, leagueIndex, type HistMatch } from './engine';
import { STANDARD_CRITERIA, STREAK_BY_ID, compareSources, competitionAudit, competitionSeasons, criteriaFor, streakOf } from './prematch';
import { SCANNER_FETCH_ERROR, ScannerView, competitionLabel, panelReducer, scannerStatus } from './pages/ScannerPanel';
import type { RealAnalysis } from '../realApi';
import type { StudioFixture } from './data';

let seq = 1000;
function m(day: number, home: number, away: number, ht: [number, number] | null, opts: { league?: number; season?: number; ft?: [number, number]; id?: number } = {}): HistMatch {
  const date = new Date(Date.UTC(2026, 0, 1) + day * 86_400_000).toISOString();
  const ft = opts.ft ?? (ht ? [ht[0] + 1, ht[1]] : [1, 0]);
  return {
    id: opts.id ?? seq++, date, t: Date.parse(date), status: 'FT', leagueId: opts.league ?? 140, season: opts.season ?? 2025,
    home: { id: home, name: `T${home}`, logo: null }, away: { id: away, name: `T${away}`, logo: null },
    ft: { home: ft[0], away: ft[1] }, ht: ht ? { home: ht[0], away: ht[1] } : null,
  };
}
const htOver = STREAK_BY_ID.get('ht_over0.5')!;
const win = STREAK_BY_ID.get('win')!;
const cleanSheet = STREAK_BY_ID.get('cs_yes')!;
const htMarket = MARKET_BY_ID.get('ht_over05')!;

describe('rachas', () => {
  it('actual y máxima con gol al HT; un 0-0 HT válido corta y un HT ausente se excluye', () => {
    const list = [
      m(1, 7, 1, [1, 0]), m(2, 7, 2, [0, 1]), m(3, 3, 7, [0, 0]), // máx. 2, corta
      m(4, 7, 4, [2, 0]), m(5, 5, 7, null), m(6, 7, 6, [0, 1]), m(7, 8, 7, [1, 1]), // HT ausente no corta: actual 3
    ];
    expect(streakOf(list, 7, htOver)).toEqual({ current: 3, max: 3, n: 6 });
  });
  it('no depende del orden recibido y no cuenta duplicados', () => {
    const list = [m(1, 7, 1, [1, 0], { id: 1 }), m(2, 7, 2, [0, 0], { id: 2 }), m(3, 7, 3, [1, 0], { id: 3 })];
    const shuffled = [list[2], list[0], list[1], list[2]];
    expect(streakOf(shuffled, 7, htOver)).toEqual({ current: 1, max: 1, n: 3 });
  });
  it('se mide desde el equipo analizado aunque sea visitante (Gana / Valla invicta)', () => {
    // Equipo 7 gana dos veces como visitante sin recibir goles.
    const list = [m(1, 1, 7, [0, 1], { ft: [0, 2] }), m(2, 2, 7, [0, 0], { ft: [0, 1] })];
    expect(streakOf(list, 7, win)).toEqual({ current: 2, max: 2, n: 2 });
    expect(streakOf(list, 7, cleanSheet)).toEqual({ current: 2, max: 2, n: 2 });
    // El rival (local) no gana nunca.
    expect(streakOf([list[0]], 1, win).max).toBe(0);
  });
  it('la racha del Panel salta los partidos sin HT en lugar de cortarse', () => {
    const idx = leagueIndex(buildLeagueIndexes([m(1, 7, 1, [1, 0]), m(2, 7, 2, null), m(3, 7, 3, [0, 1])]), 140);
    expect(currentStreak(idx, 7, htMarket)).toBe(2);
  });
});

describe('solo competición', () => {
  const league = [
    ...Array.from({ length: 12 }, (_, i) => m(10 + i, 7, 20 + i, i < 3 ? [0, 0] : [1, 0], { league: 140, season: 2026 })),
    ...Array.from({ length: 4 }, (_, i) => m(i, 7, 40 + i, [0, 0], { league: 140, season: 2024 })), // temporada fuera de rango
    m(30, 7, 9, [2, 2], { league: 140, season: 2026 }),
  ];
  const cup = Array.from({ length: 6 }, (_, i) => m(40 + i, 7, 60 + i, [0, 0], { league: 143, season: 2026 }));
  const indexes = buildLeagueIndexes([...league, ...cup]);
  const t = Date.parse('2026-03-01T00:00:00Z');

  it('liga y copa quedan separadas por league.id', () => {
    const inLeague = criteriaFor(leagueIndex(indexes, 140), 7, 9, t, htMarket, STANDARD_CRITERIA, competitionSeasons(2026));
    const inCup = criteriaFor(leagueIndex(indexes, 143), 7, 9, t, htMarket, STANDARD_CRITERIA, competitionSeasons(2026));
    const l20 = inLeague.items.find(x => x.key === 'home_20')!;
    const c20 = inCup.items.find(x => x.key === 'home_20')!;
    expect(l20.matches.every(x => x.leagueId === 140)).toBe(true);
    expect(c20.matches.every(x => x.leagueId === 143)).toBe(true);
    expect([l20.hits, l20.n]).toEqual([10, 13]); // 2026 (13 partidos, 3 con 0-0 HT); 2024 excluida
    expect([c20.hits, c20.n]).toEqual([0, 6]);
  });
  it('usa solo la temporada actual y la anterior', () => {
    const r = criteriaFor(leagueIndex(indexes, 140), 7, 9, t, htMarket, STANDARD_CRITERIA, competitionSeasons(2026));
    expect(r.items.flatMap(x => x.matches).every(x => x.season === 2026 || x.season === 2025)).toBe(true);
    expect(competitionSeasons(2026)).toEqual([2026, 2025]);
  });
  it('salta partidos sin resultado válido y completa con más antiguos; muestra parcial informada', () => {
    const idx = leagueIndex(buildLeagueIndexes([m(1, 7, 2, [1, 0], { season: 2026 }), m(2, 7, 3, null, { season: 2026 }), m(3, 7, 4, [0, 0], { season: 2026 })]), 140);
    const r = criteriaFor(idx, 7, 99, t, htMarket, STANDARD_CRITERIA, [2026, 2025]);
    const six = r.items.find(x => x.key === 'home_6')!;
    expect([six.hits, six.n, six.size]).toEqual([1, 2, 6]);
    expect(six.pass).toBeNull(); // menos de la mitad del tramo: sin veredicto
    const h2h = r.items.find(x => x.key === 'h2h_10')!;
    expect(h2h.rate).toBeNull();
  });
  it('H2H con un máximo de 10 enfrentamientos válidos', () => {
    const idx = leagueIndex(buildLeagueIndexes(Array.from({ length: 14 }, (_, i) => m(i, i % 2 ? 7 : 9, i % 2 ? 9 : 7, [1, 0], { season: 2026 }))), 140);
    const r = criteriaFor(idx, 7, 9, t, htMarket, STANDARD_CRITERIA, [2026, 2025]);
    expect(r.items.find(x => x.key === 'h2h_10')!.n).toBe(10);
  });
  it('la auditoría explica inclusiones y exclusiones', () => {
    const idx = leagueIndex(indexes, 140);
    const res = criteriaFor(idx, 7, 9, t, htMarket, STANDARD_CRITERIA, [2026, 2025]);
    const rows = competitionAudit(idx, 7, t, htMarket, res, [2026, 2025]);
    expect(rows.filter(r => r.reason === 'season_out_of_range')).toHaveLength(4);
    expect(rows.filter(r => r.included).every(r => r.leagueId === 140 && r.criteria.length > 0)).toBe(true);
  });
});

const fx = {
  id: 555, date: '2026-03-01T20:00:00Z', competition: 'Copa del Rey', country: 'Spain', country_flag: null, league_id: 143, league_season: 2026,
  status: { short: 'NS', long: 'Not Started', elapsed: null }, goals: { home: null, away: null }, halftime: null,
  home_team: { id: 7, name: 'Espanyol', logo: null }, away_team: { id: 9, name: 'Celta Vigo', logo: null },
} as unknown as StudioFixture;
const indicator = (key: string, label: string, hits: number, n: number, req: number) => ({ key, label, hits, sample_size: n, requested_size: req, percentage: n ? Math.round(hits / n * 1000) / 10 : null, used_matches: [] });
const analysis: RealAnalysis = {
  fixture_id: 555, market: 'Más de 0,5 goles al descanso', descriptive_average: 71, indicators_with_data: 7, indicator_count: 7,
  data_status: 'partial', historical_warning: null, updated_at: '2026-03-01T10:00:00Z',
  indicators: [
    indicator('home_last_20', 'Local · últimos 20', 15, 20, 20), indicator('home_last_10_home', 'Local · últimos 10 en casa', 7, 10, 10),
    indicator('home_last_6', 'Local · últimos 6', 4, 6, 6), indicator('away_last_20', 'Visitante · últimos 20', 14, 20, 20),
    indicator('away_last_10_away', 'Visitante · últimos 10 fuera', 6, 10, 10), indicator('away_last_6', 'Visitante · últimos 6', 5, 6, 6),
    indicator('head_to_head', 'Enfrentamientos directos · últimos 10', 4, 7, 10),
  ],
  audit: [{ scope: 'home', fixture_id: 1, date: '2026-02-01T20:00:00Z', team_id: 7, opponent: 'Rival', venue: 'home', league_id: 667, league_name: 'Club Friendlies', league_type: 'Friendly', league_season: 2026, status: 'FT', halftime_home: 1, halftime_away: 0, had_goal: true, included: false, reason: 'friendly', indicators: [] }],
};

describe('panel ESCÁNER', () => {
  it('abre y cierra', () => {
    let s = panelReducer({ open: false, fixtureId: null }, { type: 'open', fixtureId: 555 });
    expect(s).toEqual({ open: true, fixtureId: 555 });
    s = panelReducer(s, { type: 'close' });
    expect(s).toEqual({ open: false, fixtureId: null });
    expect(panelReducer(s, { type: 'close' })).toBe(s);
  });
  it('muestra las siete frecuencias del motor original, el índice y el nombre de la competición', () => {
    const idx = leagueIndex(buildLeagueIndexes([]), 143);
    const html = renderToStaticMarkup(
      <ScannerView fx={fx} analysis={analysis} stats={null}
        competition={{ name: 'Copa del Rey', seasons: [2026, 2025], market: htMarket, result: null, index: idx, t: Date.parse(fx.date), homeId: 7, awayId: 9 }} />,
    );
    for (const i of analysis.indicators) expect(html).toContain(i.label);
    expect(html).toContain('71%');
    expect(html).toContain('TODAS LAS COMPETICIONES');
    expect(html).toContain('MISMA COMP. · COPA DEL REY');
    expect(html).not.toContain('MISMA COMP. · LIGA');
    expect(html).toContain('Muestra incompleta'); // H2H 7 de 10
    expect(html).toContain('amistoso'); // auditoría A
  });
  it('estado de disponibilidad y respuestas incompletas', () => {
    expect(scannerStatus(null).cls).toBe('none');
    expect(scannerStatus(analysis).cls).toBe('partial');
    expect(scannerStatus({ ...analysis, data_status: 'unavailable', descriptive_average: null }).cls).toBe('err');
    // Tooltip del punto según el estado real: nunca «completos» si la muestra es parcial.
    expect(scannerStatus(null).tip).toBe('Análisis todavía no consultado.');
    expect(scannerStatus({ ...analysis, data_status: 'available' }).tip).toBe('Análisis del Escáner disponible con datos completos.');
    expect(scannerStatus(analysis).tip).toBe('Análisis disponible con muestra parcial. Algunos datos están incompletos.');
    expect(scannerStatus({ ...analysis, data_status: 'historical_reference_only' }).cls).toBe('partial');
    expect(scannerStatus({ ...analysis, data_status: 'historical_reference_only' }).tip).not.toContain('completos.');
    expect(SCANNER_FETCH_ERROR).toMatchObject({ cls: 'err', tip: 'No se pudo recuperar el análisis del Escáner.' });
    const html = renderToStaticMarkup(
      <ScannerView fx={fx} analysis={{ ...analysis, indicators: [], descriptive_average: null, data_status: 'unavailable', audit: undefined }} stats={null}
        competition={{ name: 'LaLiga', seasons: [2026, 2025], market: htMarket, result: null, index: new Map(), t: 0, homeId: 7, awayId: 9 }} />,
    );
    expect(html).toContain('MISMA COMP. · LALIGA');
    expect(html).toContain('—');
  });
  it('etiqueta dinámica por competición', () => {
    expect(competitionLabel('Premier League')).toBe('MISMA COMP. · PREMIER LEAGUE');
    expect(competitionLabel('FA Cup')).toBe('MISMA COMP. · FA CUP');
  });
  it('compara tramo a tramo las dos fuentes sin mezclarlas', () => {
    const idx = leagueIndex(buildLeagueIndexes(Array.from({ length: 10 }, (_, i) => m(i, 7, 30 + i, [1, 0], { season: 2026 }))), 140);
    const res = criteriaFor(idx, 7, 9, Date.parse('2026-03-01'), htMarket, STANDARD_CRITERIA, [2026, 2025]);
    const cmp = compareSources(analysis.indicators, res);
    const h20 = cmp.find(c => c.key === 'home_last_20')!;
    expect([h20.scanner, h20.competition, h20.competitionN, h20.diff]).toEqual([75, 100, 10, 25]);
    expect(cmp.find(c => c.key === 'head_to_head')!.competition).toBeNull();
  });
});

describe('persistencia de filtros', () => {
  it('un preset con rangos, estadísticas y rachas sobrevive al respaldo JSON', () => {
    const preset = { id: 'p', name: 'Mi filtro', markets: ['ht_over05'], leagues: [140], statFilters: [], minValue: null, sort: 'crit_avg', createdAt: 'x',
      stats: ['goals_ht'], streaks: ['ht_over0.5'], book: 'best', hideNoOdds: true, ranges: { 'v:ppg_home': { min: 1.5, max: null } }, allCriteria: true };
    const r = validateStudioBackup(JSON.parse(JSON.stringify({ format: STUDIO_FORMAT, data: { presets: [preset] } })));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.presets?.[0]).toMatchObject({ ranges: { 'v:ppg_home': { min: 1.5 } }, streaks: ['ht_over0.5'], allCriteria: true });
  });
});
