// Cliente de datos reales: consume exclusivamente el backend FastAPI del Escáner,
// que a su vez consulta API-Football con su administrador central de cuota.
// Aquí no hay claves ni llamadas directas al proveedor.

export const REAL_API_BASE = (
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ??
  'https://industrious-expression-production-a0ae54aa.up.railway.app'
).replace(/\/$/, '');
export const REAL_TIMEZONE = 'America/Bogota';

export type RealTeam = { id: number | null; name: string; logo: string | null };
export type RealFixture = {
  id: number;
  date: string;
  status: { short: string; long: string; elapsed: number | null };
  competition: string;
  country: string | null;
  country_code: string | null;
  round: string | null;
  home_team: RealTeam;
  away_team: RealTeam;
  goals: { home: number | null; away: number | null };
};
export type RealFixturesResponse = {
  items: RealFixture[];
  count: number;
  date: string;
  timezone: string;
  updated_at: string;
  expires_at?: string | null;
  data_status: 'available' | 'empty' | 'cached';
};
export type RealUsedMatch = {
  fixture_id: number;
  date: string;
  home_team: string;
  away_team: string;
  halftime_home: number;
  halftime_away: number;
  had_goal: boolean;
  fulltime_home?: number | null;
  fulltime_away?: number | null;
  league_id?: number | null;
  league_name?: string | null;
  league_season?: number | string | null;
};
export type RealAuditRow = {
  scope: 'home' | 'away' | 'h2h';
  fixture_id: number | null;
  date: string | null;
  team_id: number | null;
  opponent: string | null;
  venue: 'home' | 'away' | null;
  league_id: number | null;
  league_name: string | null;
  league_type: string | null;
  league_season: number | string | null;
  status: string | null;
  halftime_home: number | null;
  halftime_away: number | null;
  had_goal: boolean | null;
  included: boolean;
  reason: string | null;
  indicators: string[];
};
export type RealIndicator = {
  key: string;
  label: string;
  hits: number;
  sample_size: number;
  requested_size: number;
  percentage: number | null;
  used_matches: RealUsedMatch[];
};
export type RealAnalysis = {
  fixture_id: number;
  market: string;
  descriptive_average: number | null;
  indicators_with_data: number;
  indicator_count: number;
  data_status: 'available' | 'partial' | 'unavailable' | 'historical_reference_only';
  historical_warning: string | null;
  indicators: RealIndicator[];
  updated_at: string;
  coverage_warning?: string | null;
  sample_numerically_complete?: boolean;
  competitions_included?: Record<string, unknown>[];
  seasons_included?: Record<string, unknown>[];
  /** Temporada del partido (la de referencia de las tarjetas). */
  requested_season?: number | string | null;
  audit?: RealAuditRow[];
};
export type RealOddsValue = { label: string; odd: number };
export type RealOddsMarket = { id: number | null; name: string; values: RealOddsValue[] };
export type RealOdds = {
  fixture_id: number;
  bookmakers: { id: number | null; name: string; markets: RealOddsMarket[] }[];
  provider_updated_at: string | null;
  updated_at: string;
  expires_at?: string | null;
  data_status: 'available' | 'empty' | 'cached';
};
export type RealTeamStats = {
  team_id: number;
  team_name: string;
  availability_status: string;
  sample_size: number;
  missing_ht: number;
  goals_ht_hits: number;
  goals_ht_percentage: number | null;
  current_streak_type: 'with_goal' | 'without_goal' | 'unavailable';
  current_streak: number;
  last_10_ht: (boolean | null)[];
  average_total_goals: number | null;
  average_goals_for: number | null;
  average_goals_against: number | null;
  average_ht_goals: number | null;
  no_goal_record?: number;
  /** Racha máxima con gol 1T en la misma muestra (backend ≥ esta versión). */
  goal_record?: number;
  seasons?: number[];
  warning: string | null;
  updated_at: string;
};
export type RealFixtureStats = { fixture_id: number; market: string; teams: RealTeamStats[] };

/** Hoy (UTC), por endpoint del proveedor: lecturas de la caché compartida y consultas reales. */
export type CacheStats = { day: string; totals: Record<string, number>; endpoints: Record<string, Record<string, number>>; stored_responses: number; stored_bytes: number;
  /** Ausentes en servidores anteriores a la copia central. */
  stale_responses?: number; previous_odds?: number; last_update?: string | null; limit_bytes?: number; over_limit?: boolean; file_bytes?: number; disk_free_bytes?: number;
  /** ¿El archivo está en el volumen persistente? null = el servidor no lo informa. */ persistent?: boolean | null };

export class RealApiError extends Error {
  constructor(message: string, readonly kind: 'connection' | 'provider' | 'rate_limit' | 'unauthorized', readonly retryAfter: number | null = null) {
    super(message);
    this.name = 'RealApiError';
  }
}

async function getJson<T>(path: string, params: Record<string, string | number>, signal?: AbortSignal): Promise<T> {
  const url = new URL(`${REAL_API_BASE}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  let response: Response;
  try {
    response = await fetch(url, { signal, credentials: 'include', headers: { Accept: 'application/json' } });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new RealApiError('No se pudo conectar con el backend de datos reales.', 'connection');
  }
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  if (!response.ok) {
    const detail = body && typeof body === 'object' ? (body as { detail?: unknown }).detail : undefined;
    const message =
      detail && typeof detail === 'object' && typeof (detail as { message?: unknown }).message === 'string'
        ? (detail as { message: string }).message
        : typeof detail === 'string'
          ? detail
          : `El backend respondió con estado ${response.status}.`;
    const retry = Number(response.headers.get('Retry-After'));
    const kind = response.status === 429 ? 'rate_limit' : response.status === 401 || response.status === 403 ? 'unauthorized' : 'provider';
    throw new RealApiError(message, kind, Number.isFinite(retry) && retry > 0 ? retry : null);
  }
  if (!body || typeof body !== 'object') throw new RealApiError('El backend devolvió una respuesta inválida.', 'provider');
  return body as T;
}

export const realApi = {
  fixtures: (date: string, signal?: AbortSignal, refresh = false) =>
    getJson<RealFixturesResponse>('/api/v1/betpractice/fixtures', { date, timezone: REAL_TIMEZONE, ...(refresh ? { refresh: 'true' } : {}) }, signal),
  analysis: (fixtureId: number, signal?: AbortSignal) =>
    getJson<RealAnalysis>('/api/v1/betpractice/analysis', { fixture_id: fixtureId, timezone: REAL_TIMEZONE }, signal),
  odds: (fixtureId: number, signal?: AbortSignal) => getJson<RealOdds>('/api/v1/betpractice/odds', { fixture_id: fixtureId }, signal),
  cacheStats: (signal?: AbortSignal) => getJson<CacheStats>('/api/v1/betpractice/cache-stats', {}, signal),
  /** Consumo diario compartido (lee APIQuotaManager; no consulta al proveedor). */
  usage: (signal?: AbortSignal) => getJson<unknown>('/api/v1/betpractice/usage', {}, signal),
  stats: (fixtureId: number, signal?: AbortSignal) =>
    getJson<RealFixtureStats>(`/api/v1/betpractice/fixtures/${fixtureId}/stats`, { timezone: REAL_TIMEZONE }, signal),
};

// ---------- Cálculos puros (probados en realApi.test.ts) ----------

export const LIVE_STATUSES = new Set(['1H', 'HT', '2H', 'ET', 'BT', 'P', 'LIVE', 'INT', 'SUSP']);
export const FINISHED_STATUSES = new Set(['FT', 'AET', 'PEN']);

export function statusKind(short: string): 'live' | 'finished' | 'scheduled' | 'other' {
  if (LIVE_STATUSES.has(short)) return 'live';
  if (FINISHED_STATUSES.has(short)) return 'finished';
  if (short === 'NS' || short === 'TBD') return 'scheduled';
  return 'other';
}

/** Muestra deduplicada por partido de los siete indicadores HT (fórmula de Bet Practice: cuota justa = 1 / frecuencia). */
export function htSampleFromAnalysis(analysis: RealAnalysis): { n: number; hits: number; rate: number | null; fair: number | null } {
  const seen = new Map<number, boolean>();
  for (const indicator of analysis.indicators) {
    for (const match of indicator.used_matches ?? []) {
      if (!seen.has(match.fixture_id)) seen.set(match.fixture_id, match.had_goal);
    }
  }
  const n = seen.size;
  const hits = [...seen.values()].filter(Boolean).length;
  if (!n) return { n: 0, hits: 0, rate: null, fair: null };
  const rate = hits / n;
  return { n, hits, rate, fair: hits ? +(1 / rate).toFixed(2) : null };
}

export const HT_OVER05_MARKET = 'Goals Over/Under First Half';
export const HT_OVER05_LABEL = 'Over 0.5';

export function bestOdd(odds: RealOdds | null, marketName: string, label: string): { bookmaker: string; odd: number } | null {
  if (!odds) return null;
  let best: { bookmaker: string; odd: number } | null = null;
  for (const bookmaker of odds.bookmakers) {
    const market = bookmaker.markets.find(m => m.name === marketName);
    const value = market?.values.find(v => v.label === label);
    if (value && (!best || value.odd > best.odd)) best = { bookmaker: bookmaker.name, odd: value.odd };
  }
  return best;
}

export function valuePercent(book: number | null, fair: number | null): number | null {
  if (!book || !fair) return null;
  return +((book / fair - 1) * 100).toFixed(1);
}

export function marketNames(odds: RealOdds | null): string[] {
  if (!odds) return [];
  const names = new Set<string>();
  for (const b of odds.bookmakers) for (const m of b.markets) names.add(m.name);
  return [...names].sort((a, b) => a.localeCompare(b));
}

export function formatBogota(iso: string, opts: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' }): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('es-CO', { timeZone: REAL_TIMEZONE, ...opts }).format(d);
}
