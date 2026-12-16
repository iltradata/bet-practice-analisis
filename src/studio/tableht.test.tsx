// Tabla especializada Más de 0,5 HT: tres casas, mejor cuota, valor, buscador en español y columnas.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { BOOK_OPTIONS, HOUSES, houseOf, houseQuotes, isBookOption, pickQuote, valueVsFair } from './bookmakers';
import { competitionEs, countryEs, countryMatches, searchCompetitions, type SearchItem } from './competitions';
import { MARKET_BY_ID, bookOddsFor } from './engine';
import { TABLE_HEADERS, TABLE_MARKET, TABLE_STATS, TABLE_STREAKS } from './pages/PrePartido';
import { ScannerView } from './pages/ScannerPanel';
import type { RealFixtureStats, RealTeamStats } from '../realApi';
import type { StudioFixture } from './data';

const htOver = MARKET_BY_ID.get('ht_over05')!;
const mk = (name: string, values: [string, number][]) => ({ name, values: values.map(([label, odd]) => ({ label, odd })) });
// Respuesta simulada con la forma normalizada del backend (sin llamadas reales).
const odds = {
  bookmakers: [
    { name: 'Bet365', markets: [mk('Goals Over/Under First Half', [['Over 0.5', 1.6]])] },
    { name: 'Pinnacle', markets: [mk('Goals Over/Under First Half', [['Over 0.5', 1.7]])] },
    { name: 'Betano', markets: [mk('Goals Over/Under First Half', [['Over 0.5', 1.44], ['Over 1.5', 3.1]]), mk('Goals Over/Under', [['Over 0.5', 1.05]])] },
    { name: '1xBet', markets: [mk('Goals Over/Under First Half', [['Over 0.5', 1.47]]), mk('Goals Over/Under - Second Half', [['Over 0.5', 1.3]])] },
    { name: 'Rushbet', markets: [mk('Goals Over/Under', [['Over 0.5', 1.08], ['Over 1.5', 1.4]])] }, // sin mercado HT
    { name: 'Betano.de', markets: [mk('Goals Over/Under First Half', [['Over 0.5', 2.5]])] }, // otro operador
  ],
};

describe('tres casas autorizadas', () => {
  it('opciones: Mejor cuota, Betano, 1xBet y Bet365 (por defecto Mejor cuota)', () => {
    expect(BOOK_OPTIONS.map(o => o.label)).toEqual(['Mejor cuota', 'Betano', '1xBet', 'Bet365']);
    expect(isBookOption('rushbet')).toBe(false);
    expect(isBookOption('betplay')).toBe(false);
    expect(BOOK_OPTIONS[0].id).toBe('best');
    expect(isBookOption('bet365')).toBe(true);
    expect(isBookOption('pinnacle')).toBe(false);
  });
  it('identifica por nombre exacto del proveedor, sin coincidencias parciales', () => {
    expect(houseOf('Betano')?.id).toBe('betano');
    expect(houseOf('1xBet')?.id).toBe('1xbet');
    expect(houseOf('BetPlay')).toBeNull(); // retiradas: no existen en API-Football
    expect(houseOf('Rushbet')).toBeNull();
    expect(houseOf('Betano.de')).toBeNull();
    expect(houseOf('Bet365')?.id).toBe('bet365');
    expect(houseOf('Pinnacle')).toBeNull();
  });
  it('toma solo el mercado exacto Over 0.5 del primer tiempo', () => {
    const q = Object.fromEntries(houseQuotes(odds, htOver).map(x => [x.house.id, x.odd]));
    expect(q).toEqual({ betano: 1.44, '1xbet': 1.47, bet365: 1.6 });
  });
  it('mejor cuota = la más alta de las tres; Pinnacle, Rushbet y Betano.de no participan', () => {
    const best = pickQuote(houseQuotes(odds, htOver), 'best');
    expect([best?.house.label, best?.odd]).toEqual(['Bet365', 1.6]);
    expect(bookOddsFor(odds, htOver).map(b => b.bookmaker)).toEqual(['Bet365', '1xBet', 'Betano']);
  });
  it('una casa concreta muestra solo su precio y si no tiene, no disponible (nunca otra casa)', () => {
    const quotes = houseQuotes(odds, htOver);
    expect(pickQuote(quotes, 'betano')).toMatchObject({ odd: 1.44 });
    expect(pickQuote(quotes, '1xbet')).toMatchObject({ odd: 1.47 });
    expect(pickQuote(quotes, 'bet365')).toMatchObject({ odd: 1.6 });
    expect(pickQuote(houseQuotes(null, htOver), 'best')).toBeNull();
  });
  it('valor = (cuota casa / cuota justa − 1) × 100', () => {
    expect(valueVsFair(1.47, 1.63)).toBeCloseTo(-9.8, 1);
    expect(valueVsFair(1.8, 1.5)).toBeCloseTo(20, 6);
    expect(valueVsFair(null, 1.63)).toBeNull();
    expect(valueVsFair(1.5, null)).toBeNull();
  });
  it('hay exactamente tres casas', () => expect(HOUSES).toHaveLength(3));
});

describe('buscador de competiciones en español', () => {
  const items: SearchItem[] = [
    { id: 140, provider: 'La Liga', country: 'Spain', season: 2026 }, { id: 141, provider: 'Segunda División', country: 'Spain' },
    { id: 143, provider: 'Copa del Rey', country: 'Spain' }, { id: 39, provider: 'Premier League', country: 'England' },
    { id: 45, provider: 'FA Cup', country: 'England' }, { id: 135, provider: 'Serie A', country: 'Italy' }, { id: 71, provider: 'Serie A', country: 'Brazil' },
    { id: 78, provider: 'Bundesliga', country: 'Germany' }, { id: 61, provider: 'Ligue 1', country: 'France' }, { id: 88, provider: 'Eredivisie', country: 'Netherlands' },
    { id: 94, provider: 'Primeira Liga', country: 'Portugal' }, { id: 128, provider: 'Liga Profesional Argentina', country: 'Argentina' },
    { id: 239, provider: 'Primera A', country: 'Colombia' }, { id: 999, provider: 'Some Cup', country: 'Spain' },
  ];
  const ids = (q: string) => searchCompetitions(items, q).map(h => h.id);
  it('nombres en español, alias y gentilicios', () => {
    expect(ids('liga española')).toEqual([140]);
    expect(ids('copa del rey')).toEqual([143]);
    expect(ids('liga argentina')).toEqual([128]);
    expect(ids('primera division de colombia')).toEqual([239]);
    expect(ids('liga de portugal')).toEqual([94]);
    expect(ids('FA Cup')[0]).toBe(45);
    expect(ids('eredivisie')).toEqual([88]);
    expect(ids('bundesliga')).toEqual([78]);
    expect(ids('ligue 1')).toEqual([61]);
  });
  it('sin acentos ni mayúsculas', () => {
    expect(ids('LIGA ESPANOLA')).toEqual([140]);
    expect(ids('Liga Española')).toEqual([140]);
    expect(ids('segunda division')).toEqual([141]);
  });
  it('evita ambigüedades: Serie A italiana y brasileña se distinguen por país', () => {
    expect(ids('serie a italia')).toEqual([135]);
    expect(ids('serie a brasil')).toEqual([71]);
    expect(searchCompetitions(items, 'serie a').map(h => h.es)).toEqual(expect.arrayContaining(['Serie A', 'Serie A de Brasil']));
  });
  it('muestra en español y conserva el id oficial; si no está en el catálogo, el nombre del proveedor', () => {
    const [hit] = searchCompetitions(items, 'la liga');
    expect([hit.id, hit.es, hit.countryEs, hit.season]).toEqual([140, 'La Liga', 'España', 2026]);
    expect(competitionEs(999, 'Some Cup')).toBe('Some Cup');
    expect(competitionEs(140, 'Otra cosa')).toBe('Otra cosa'); // id y nombre no coinciden: no se renombra
    expect(competitionEs(239, 'Primera A')).toBe('Primera A de Colombia');
  });
  it('países en español', () => {
    expect(countryEs('England')).toBe('Inglaterra');
    expect(countryEs('Saudi-Arabia')).toBe('Arabia Saudita');
    expect(countryMatches('Spain', 'españa')).toBe(true);
    expect(countryMatches('Germany', 'alemania')).toBe(true);
    expect(countryMatches('Germany', 'francia')).toBe(false);
  });
});

describe('tabla principal', () => {
  it('siete columnas en el orden definitivo, solo Más de 0,5 HT', () => {
    expect(TABLE_HEADERS).toEqual(['Partido', 'Más de 0,5 HT', 'Goles tot.', 'Goles 1T', 'HT Over 0,5', 'HT Under 0,5', 'Criterios']);
    expect(TABLE_MARKET).toBe('ht_over05');
    expect(TABLE_STATS).toEqual(['goals_total', 'goals_ht']);
    expect(TABLE_STREAKS).toEqual(['ht_over0.5', 'ht_under0.5']);
    expect(TABLE_HEADERS.join(' ')).not.toMatch(/Gana|Empate|2,5|Ambos|1X2/);
  });
});

describe('tarjetas del Escáner', () => {
  it('incluyen racha actual, racha máxima, récord sin gol y promedios', () => {
    const team = (id: number, name: string): RealTeamStats => ({
      team_id: id, team_name: name, availability_status: 'available', sample_size: 56, missing_ht: 0, goals_ht_hits: 33, goals_ht_percentage: 58.9,
      current_streak_type: 'with_goal', current_streak: 1, last_10_ht: [true, false, null], average_total_goals: 2.46, average_goals_for: 1.12,
      average_goals_against: 1.34, average_ht_goals: 0.98, no_goal_record: 5, goal_record: 10, seasons: [2026, 2025], warning: null, updated_at: '2026-12-14T09:21:00Z',
    });
    const stats: RealFixtureStats = { fixture_id: 1, market: 'x', teams: [team(7, 'Espanyol'), team(9, 'Celta Vigo')] };
    const fx = { id: 1, date: '2026-12-14T20:00:00Z', competition: 'La Liga', league_id: 140, country: 'Spain', round: 'Regular Season - 16',
      home_team: { id: 7, name: 'Espanyol', logo: null }, away_team: { id: 9, name: 'Celta Vigo', logo: null } } as unknown as StudioFixture;
    const html = renderToStaticMarkup(<ScannerView fx={fx} analysis={null} stats={stats}
      competition={{ name: 'La Liga', seasons: [2026, 2025], market: htOver, result: null, index: new Map(), t: 0, homeId: 7, awayId: 9 }} />);
    for (const text of ['RACHA ACTUAL', 'Racha máxima con gol 1T', 'Récord sin gol 1T', 'Goles x partido', 'A favor', 'En contra', 'Goles 1T', '33/56', 'España', 'Local', 'Visitante'])
      expect(html).toContain(text);
  });
});
