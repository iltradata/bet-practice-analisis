import type {
  AnalysisProfile,
  Bet,
  BetStatus,
  DataSourceMode,
  Fixture,
  HistoricalMatch,
  Preset,
  SeasonWindow,
  VenueFilter,
  ViewMode,
} from './domain';
import type { RealFixture } from './realApi';
import { createEmptyRanges } from './domain';

export type BackupPayload = {
  format: 'bet-practice-local-backup-v1';
  exportedAt: string;
  data: {
    favoriteIds: number[];
    bets: Bet[];
    profiles: AnalysisProfile[];
    profile: AnalysisProfile;
    presets: Preset[];
    fixtures: Fixture[];
    history?: HistoricalMatch[];
    updatedAt?: string;
    dataSource?: DataSourceMode;
    realFavorites?: RealFixture[];
    viewMode?: ViewMode;
  };
};

function isValidRealFixture(raw: unknown): raw is RealFixture {
  if (!isObject(raw)) return false;
  if (!isFiniteNumber(raw.id) || !Number.isInteger(raw.id) || raw.id <= 0) return false;
  if (!isNonEmptyString(raw.date) || Number.isNaN(Date.parse(raw.date))) return false;
  if (!isNonEmptyString(raw.competition)) return false;
  const status = raw.status, home = raw.home_team, away = raw.away_team, goals = raw.goals;
  if (!isObject(status) || !isNonEmptyString(status.short) || typeof status.long !== 'string') return false;
  if (!isObject(home) || !isNonEmptyString(home.name) || !isObject(away) || !isNonEmptyString(away.name)) return false;
  if (!isObject(goals)) return false;
  const goalOk = (v: unknown) => v === null || (isFiniteNumber(v) && Number.isInteger(v) && v >= 0);
  return goalOk(goals.home) && goalOk(goals.away);
}

const VALID_VENUES: VenueFilter[] = ['home', 'away', 'both', 'ignore'];
const VALID_SAMPLES: SeasonWindow[] = ['last_8', 'current', 'current_plus_1', 'current_plus_2', 'current_plus_3'];
const VALID_BET_STATUSES: BetStatus[] = ['pending', 'won', 'lost', 'void'];

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isNonEmptyString = (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0;
const isFiniteNumber = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isStringArray = (x: unknown): x is string[] => Array.isArray(x) && x.every(item => typeof item === 'string');

function isValidProfile(raw: unknown): raw is AnalysisProfile {
  if (!isObject(raw) || !isNonEmptyString(raw.name)) return false;
  if (!isObject(raw.realOdds) || !VALID_SAMPLES.includes(raw.realOdds.sample as SeasonWindow)) return false;
  if (!VALID_VENUES.includes(raw.realOdds.homeAs as VenueFilter) || !VALID_VENUES.includes(raw.realOdds.awayAs as VenueFilter)) return false;
  if (!isObject(raw.ppg) || !['home', 'both'].includes(String(raw.ppg.homeAs)) || !['away', 'both'].includes(String(raw.ppg.awayAs))) return false;
  for (const key of ['statistics', 'streaks'] as const) {
    const group = raw[key];
    if (!isObject(group) || !['current', 'current_plus_1'].includes(String(group.season))) return false;
    if (!VALID_VENUES.includes(group.homeAs as VenueFilter) || !VALID_VENUES.includes(group.awayAs as VenueFilter)) return false;
  }
  if (!isObject(raw.favorites)) return false;
  return (
    isStringArray(raw.favorites.leagues) &&
    isStringArray(raw.favorites.markets) &&
    isStringArray(raw.favorites.statistics) &&
    isStringArray(raw.favorites.streaks) &&
    isStringArray(raw.favorites.bookmakers)
  );
}

function isValidBet(raw: unknown): raw is Bet {
  if (!isObject(raw)) return false;
  if (!isFiniteNumber(raw.fixtureId) || !isNonEmptyString(raw.marketId) || !isNonEmptyString(raw.bookmaker)) return false;
  if (!isFiniteNumber(raw.odds) || raw.odds <= 1) return false;
  if (!isFiniteNumber(raw.stake) || raw.stake <= 0) return false;
  if (!isNonEmptyString(raw.createdAt) || Number.isNaN(Date.parse(raw.createdAt))) return false;
  if (raw.status != null && !VALID_BET_STATUSES.includes(raw.status as BetStatus)) return false;
  if (raw.source != null && raw.source !== 'demo' && raw.source !== 'imported' && raw.source !== 'real') return false;
  return true;
}

function isValidPreset(raw: unknown): raw is Preset {
  if (!isObject(raw) || !isNonEmptyString(raw.name)) return false;
  if (typeof raw.league !== 'string' || typeof raw.country !== 'string' || !isFiniteNumber(raw.minValue)) return false;
  if (!isStringArray(raw.markets) || !isStringArray(raw.statistics) || !isStringArray(raw.streaks)) return false;
  if (typeof raw.sort !== 'string' || typeof raw.bookmaker !== 'string') return false;
  return true;
}

export function isValidFixture(raw: unknown): raw is Fixture {
  if (!isObject(raw)) return false;
  if (!isFiniteNumber(raw.id) || !isNonEmptyString(raw.league) || !isNonEmptyString(raw.country)) return false;
  if (!isNonEmptyString(raw.kickoff) || Number.isNaN(Date.parse(raw.kickoff))) return false;
  if (!isNonEmptyString(raw.home) || !isNonEmptyString(raw.away)) return false;
  if (!isObject(raw.odds)) return false;
  if (raw.live != null) {
    if (!isObject(raw.live)) return false;
    const liveObj = raw.live;
    const nums = ['minute', 'home', 'away', 'homeXg', 'awayXg', 'homeSot', 'awaySot', 'homeBoxShots', 'awayBoxShots', 'corners'];
    if (!nums.every(k => isFiniteNumber(liveObj[k]) && (liveObj[k] as number) >= 0)) return false;
  }
  return true;
}

export function isValidHistoricalMatch(raw: unknown): raw is HistoricalMatch {
  if (!isObject(raw)) return false;
  if (!isFiniteNumber(raw.id) || !isNonEmptyString(raw.league) || !isFiniteNumber(raw.season)) return false;
  if (!isNonEmptyString(raw.kickoff) || Number.isNaN(Date.parse(raw.kickoff))) return false;
  if (!isNonEmptyString(raw.home) || !isNonEmptyString(raw.away)) return false;
  const stats = [
    'homeFt',
    'awayFt',
    'homeHt',
    'awayHt',
    'homeCorners',
    'awayCorners',
    'homeShots',
    'awayShots',
    'homeSot',
    'awaySot',
    'homeDangerous',
    'awayDangerous',
    'homeYellow',
    'awayYellow',
  ];
  return stats.every(k => isFiniteNumber(raw[k]) && (raw[k] as number) >= 0);
}

export function validateBackupPayload(raw: unknown): { ok: true; payload: BackupPayload } | { ok: false; error: string } {
  if (!isObject(raw) || raw.format !== 'bet-practice-local-backup-v1' || !isObject(raw.data)) {
    return { ok: false, error: 'El archivo no tiene la cabecera válida bet-practice-local-backup-v1.' };
  }
  const d = raw.data;
  if (!Array.isArray(d.favoriteIds) || !d.favoriteIds.every(x => isFiniteNumber(x) && Number.isInteger(x))) {
    return { ok: false, error: 'Lista de favoritos inválida en el respaldo.' };
  }
  if (!Array.isArray(d.bets) || !d.bets.every(isValidBet)) {
    return { ok: false, error: 'Registros de Mis partidos corruptos o con cuotas/importes inválidos.' };
  }
  if (!Array.isArray(d.profiles) || d.profiles.length === 0 || !d.profiles.every(isValidProfile)) {
    return { ok: false, error: 'Los perfiles del respaldo son inválidos o están incompletos.' };
  }
  const activeProfile = d.profile != null ? d.profile : d.profiles[0];
  if (!isValidProfile(activeProfile)) {
    return { ok: false, error: 'El perfil activo del respaldo es inválido.' };
  }
  if (!Array.isArray(d.presets) || !d.presets.every(isValidPreset)) {
    return { ok: false, error: 'Los presets del respaldo contienen datos inválidos.' };
  }
  if (!Array.isArray(d.fixtures) || !d.fixtures.every(isValidFixture)) {
    return { ok: false, error: 'Los partidos del respaldo tienen formato inválido.' };
  }
  if (d.history != null && (!Array.isArray(d.history) || !d.history.every(isValidHistoricalMatch))) {
    return { ok: false, error: 'El historial estadístico del respaldo contiene registros inválidos.' };
  }
  if (d.dataSource != null && d.dataSource !== 'demo' && d.dataSource !== 'imported') {
    return { ok: false, error: 'Origen de datos inválido en el respaldo.' };
  }
  if (d.realFavorites != null && (!Array.isArray(d.realFavorites) || !d.realFavorites.every(isValidRealFixture))) {
    return { ok: false, error: 'Los favoritos reales del respaldo contienen partidos inválidos.' };
  }
  if (d.viewMode != null && d.viewMode !== 'demo' && d.viewMode !== 'real') {
    return { ok: false, error: 'Modo de datos (Demo/Reales) inválido en el respaldo.' };
  }

  const normalizedPresets: Preset[] = d.presets.map(p => ({
    ...p,
    ranges: isObject(p.ranges) ? (p.ranges as Preset['ranges']) : createEmptyRanges(),
  }));

  return {
    ok: true,
    payload: {
      format: 'bet-practice-local-backup-v1',
      exportedAt: isNonEmptyString(raw.exportedAt) ? raw.exportedAt : new Date().toISOString(),
      data: {
        favoriteIds: [...new Set(d.favoriteIds)],
        bets: d.bets,
        profiles: d.profiles,
        profile: activeProfile,
        presets: normalizedPresets,
        fixtures: d.fixtures,
        history: d.history ?? undefined,
        updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : new Date().toISOString(),
        dataSource: d.dataSource ?? undefined,
        realFavorites: Array.isArray(d.realFavorites)
          ? [...new Map((d.realFavorites as RealFixture[]).map(f => [f.id, f])).values()]
          : undefined,
        viewMode: (d.viewMode as ViewMode | undefined) ?? undefined,
      },
    },
  };
}

function splitCsvLines(text: string): string[][] {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);
  if (!lines.length) return [];
  const delimiter = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
  return lines.map(line => {
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  });
}

function toNonNegInt(raw: string | undefined, fallback = 0): number {
  if (raw == null || raw === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : NaN;
}

export function parseHistoricalImport(
  text: string,
  format: 'json' | 'csv',
): { ok: true; rows: HistoricalMatch[] } | { ok: false; error: string } {
  try {
    if (format === 'json') {
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed) ? parsed : isObject(parsed) && Array.isArray(parsed.history) ? parsed.history : null;
      if (!list || !list.length) return { ok: false, error: 'El JSON no contiene un arreglo de partidos históricos.' };
      if (!list.every(isValidHistoricalMatch)) {
        return { ok: false, error: 'Uno o más registros históricos JSON no cumplen el esquema requerido.' };
      }
      return { ok: true, rows: list };
    }

    const table = splitCsvLines(text);
    if (table.length < 2) return { ok: false, error: 'El CSV debe incluir fila de encabezados y al menos un registro.' };
    const headers = table[0].map(h => h.toLowerCase());
    const required = ['league', 'season', 'kickoff', 'home', 'away', 'homeft', 'awayft', 'homeht', 'awayht'];
    const missing = required.filter(col => !headers.includes(col));
    if (missing.length) return { ok: false, error: `Faltan columnas obligatorias en el CSV histórico: ${missing.join(', ')}.` };

    const rows: HistoricalMatch[] = [];
    for (let r = 1; r < table.length; r++) {
      const row = table[r];
      const get = (name: string) => row[headers.indexOf(name)];
      const id = get('id') ? Number(get('id')) : 900000 + r;
      const season = Number(get('season'));
      const kickoffRaw = get('kickoff');
      const parsedDate = Date.parse(kickoffRaw);
      const candidate: HistoricalMatch = {
        id,
        league: get('league') ?? '',
        season,
        kickoff: Number.isFinite(parsedDate) ? new Date(parsedDate).toISOString() : '',
        home: get('home') ?? '',
        away: get('away') ?? '',
        homeFt: toNonNegInt(get('homeft')),
        awayFt: toNonNegInt(get('awayft')),
        homeHt: toNonNegInt(get('homeht')),
        awayHt: toNonNegInt(get('awayht')),
        homeCorners: toNonNegInt(get('homecorners'), 4),
        awayCorners: toNonNegInt(get('awaycorners'), 4),
        homeShots: toNonNegInt(get('homeshots'), 10),
        awayShots: toNonNegInt(get('awayshots'), 9),
        homeSot: toNonNegInt(get('homesot'), 4),
        awaySot: toNonNegInt(get('awaysot'), 3),
        homeDangerous: toNonNegInt(get('homedangerous'), 25),
        awayDangerous: toNonNegInt(get('awaydangerous'), 22),
        homeYellow: toNonNegInt(get('homeyellow'), 2),
        awayYellow: toNonNegInt(get('awayyellow'), 2),
      };
      if (!isValidHistoricalMatch(candidate)) {
        return { ok: false, error: `Fila ${r + 1} inválida en el CSV histórico.` };
      }
      rows.push(candidate);
    }
    return { ok: true, rows };
  } catch {
    return { ok: false, error: 'No se pudo leer el archivo. Verifica que sea JSON o CSV válido.' };
  }
}

export function parseFixturesImport(
  text: string,
  format: 'json' | 'csv',
): { ok: true; rows: Fixture[] } | { ok: false; error: string } {
  try {
    if (format === 'json') {
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed) ? parsed : isObject(parsed) && Array.isArray(parsed.fixtures) ? parsed.fixtures : null;
      if (!list || !list.length) return { ok: false, error: 'El JSON no contiene un arreglo de partidos (fixtures).' };
      if (!list.every(isValidFixture)) {
        return { ok: false, error: 'Uno o más partidos JSON no cumplen el esquema requerido.' };
      }
      return { ok: true, rows: list };
    }

    const table = splitCsvLines(text);
    if (table.length < 2) return { ok: false, error: 'El CSV debe incluir encabezados y al menos un partido.' };
    const headers = table[0].map(h => h.toLowerCase());
    const required = ['league', 'country', 'kickoff', 'home', 'away'];
    const missing = required.filter(col => !headers.includes(col));
    if (missing.length) return { ok: false, error: `Faltan columnas obligatorias en el CSV de partidos: ${missing.join(', ')}.` };

    const rows: Fixture[] = [];
    for (let r = 1; r < table.length; r++) {
      const row = table[r];
      const get = (name: string) => row[headers.indexOf(name)];
      const id = get('id') ? Number(get('id')) : 800000 + r;
      const kickoffRaw = get('kickoff');
      const parsedDate = Date.parse(kickoffRaw);
      const marketId = get('marketid') || 'over05_ht';
      const bet365 = Number(get('bet365') || 1.4);
      const pinnacle = Number(get('pinnacle') || 1.42);
      const onexbet = Number(get('1xbet') || 1.45);
      const odds: Fixture['odds'] = {};
      if ([bet365, pinnacle, onexbet].every(v => Number.isFinite(v) && v > 1)) {
        odds[marketId] = { Bet365: bet365, Pinnacle: pinnacle, '1xBet': onexbet };
      }
      const candidate: Fixture = {
        id,
        league: get('league') ?? '',
        country: get('country') ?? '',
        kickoff: Number.isFinite(parsedDate) ? new Date(parsedDate).toISOString() : '',
        home: get('home') ?? '',
        away: get('away') ?? '',
        homePpg: Number.isFinite(Number(get('homeppg'))) ? Number(get('homeppg')) : 0,
        awayPpg: Number.isFinite(Number(get('awayppg'))) ? Number(get('awayppg')) : 0,
        odds,
      };
      if (!isValidFixture(candidate)) {
        return { ok: false, error: `Fila ${r + 1} inválida en el CSV de partidos.` };
      }
      rows.push(candidate);
    }
    return { ok: true, rows };
  } catch {
    return { ok: false, error: 'No se pudo leer el archivo de partidos. Verifica el formato JSON o CSV.' };
  }
}

export const HISTORICAL_CSV_TEMPLATE =
  'id,league,season,kickoff,home,away,homeFt,awayFt,homeHt,awayHt,homeCorners,awayCorners,homeShots,awayShots,homeSot,awaySot,homeDangerous,awayDangerous,homeYellow,awayYellow\n' +
  '9001,Premier League,2026,2026-11-01T15:00:00Z,Arsenal,Brighton,2,1,1,0,6,4,14,8,6,3,42,24,1,2\n';

export const FIXTURES_CSV_TEMPLATE =
  'id,league,country,kickoff,home,away,marketId,Bet365,Pinnacle,1xBet\n' +
  `8001,Premier League,Inglaterra,${new Date().toISOString()},Arsenal,Brighton,over05_ht,1.38,1.41,1.43\n`;
