// Capa de datos reales de BET PRACTICE ANÁLISIS.
// Solo habla con el backend propio (que consulta API-Football a través de APIQuotaManager).
// Evita peticiones duplicadas: caché en memoria + IndexedDB, deduplicación de peticiones en curso
// y una cola con concurrencia limitada.
import { useEffect, useMemo, useRef, useState } from 'react';
import { getValue, setValue } from '../storage';
import { REAL_API_BASE, REAL_TIMEZONE, RealApiError, realApi, type RealAnalysis, type RealFixture, type RealOdds, type RealFixtureStats } from '../realApi';
import type { HistMatch } from './engine';

export type StudioFixture = RealFixture & {
  league_id?: number | null;
  league_season?: number | null;
  league_logo?: string | null;
  country_flag?: string | null;
  halftime?: { home: number | null; away: number | null } | null;
  /** Instantánea guardada al marcar favorito: mercado principal, cuota de la casa (si estaba cargada) y perfil. */
  pick?: { marketId: string; odd: number | null; bookmaker: string | null; strategy: string; savedAt: string; vip?: boolean };
};

type RawHistory = {
  league: { id: number; season: number; name?: string; country?: string | null; logo?: string | null; flag?: string | null };
  matches: {
    id: number; date: string; round?: string | null; status: string;
    home: { id: number; name: string | null; logo: string | null }; away: { id: number; name: string | null; logo: string | null };
    ft: { home: number; away: number }; ht: { home: number; away: number } | null;
  }[];
  count: number;
  season_closed: boolean;
  updated_at: string;
  data_status: string;
};

export type LeagueHistory = {
  leagueId: number;
  season: number;
  name: string | null;
  country: string | null;
  logo: string | null;
  flag: string | null;
  matches: HistMatch[];
  closed: boolean;
  savedAt: string;
  fromCache: boolean;
};

export type LeagueInfo = { id: number; name: string; type?: string | null; logo: string | null; country: string | null; flag: string | null; current_season: number };

async function getJson<T>(path: string, params: Record<string, string | number>): Promise<T> {
  const url = new URL(`${REAL_API_BASE}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  let response: Response;
  try {
    response = await fetch(url, { credentials: 'include', headers: { Accept: 'application/json' } });
  } catch {
    throw new RealApiError('No se pudo conectar con el backend de datos reales.', 'connection');
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = body && typeof body === 'object' ? (body as { detail?: unknown }).detail : undefined;
    const message = detail && typeof detail === 'object' && typeof (detail as { message?: unknown }).message === 'string'
      ? (detail as { message: string }).message : `El backend respondió con estado ${response.status}.`;
    const kind = response.status === 429 ? 'rate_limit' : response.status === 401 || response.status === 403 ? 'unauthorized' : 'provider';
    const retry = Number(response.headers.get('Retry-After'));
    throw new RealApiError(message, kind, Number.isFinite(retry) && retry > 0 ? retry : null);
  }
  if (!body || typeof body !== 'object') throw new RealApiError('El backend devolvió una respuesta inválida.', 'provider');
  return body as T;
}

// ---------- cola con concurrencia limitada ----------
// El backend (APIQuotaManager) admite como máximo 5 consultas por segundo: la cola espacia los
// inicios (≤4/s) y solo reintenta cuando el backend pide una espera corta (límite por segundo).
// Los límites largos (minuto, día, proveedor) se devuelven al usuario sin reintentar.
const MAX_CONCURRENCY = 3;
const MIN_START_GAP_MS = 260;
const MAX_SHORT_RETRIES = 2;
let active = 0;
let lastStart = 0;
const waiting: (() => void)[] = [];
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
async function queued<T>(task: () => Promise<T>): Promise<T> {
  if (active >= MAX_CONCURRENCY) await new Promise<void>(resolve => waiting.push(resolve));
  active++;
  try {
    for (let attempt = 0; ; attempt++) {
      const gap = lastStart + MIN_START_GAP_MS - Date.now();
      lastStart = Math.max(Date.now(), lastStart + MIN_START_GAP_MS);
      if (gap > 0) await sleep(gap);
      try {
        return await task();
      } catch (error) {
        const short = error instanceof RealApiError && error.kind === 'rate_limit' && (error.retryAfter ?? 1) <= 5;
        if (!short || attempt >= MAX_SHORT_RETRIES) throw error;
        await sleep(((error as RealApiError).retryAfter ?? 1) * 1000 + 250);
      }
    }
  } finally {
    active--;
    waiting.shift()?.();
  }
}

const inflight = new Map<string, Promise<unknown>>();
function dedupe<T>(key: string, task: () => Promise<T>): Promise<T> {
  const existing = inflight.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const promise = task().finally(() => inflight.delete(key));
  inflight.set(key, promise);
  return promise;
}

// ---------- históricos de liga ----------
const CURRENT_TTL = 6 * 3600_000;
const CLOSED_TTL = 7 * 24 * 3600_000;
const memory = new Map<string, LeagueHistory>();

export function toHistory(raw: RawHistory, fromCache = false): LeagueHistory {
  return {
    leagueId: raw.league.id, season: raw.league.season, name: raw.league.name ?? null, country: raw.league.country ?? null,
    logo: raw.league.logo ?? null, flag: raw.league.flag ?? null, closed: raw.season_closed, savedAt: raw.updated_at, fromCache,
    matches: raw.matches.map(m => ({
      id: m.id, date: m.date, t: Date.parse(m.date), round: m.round, status: m.status, home: m.home, away: m.away,
      ft: m.ft, ht: m.ht, leagueId: raw.league.id, season: raw.league.season,
    })),
  };
}

function fresh(h: LeagueHistory) {
  const age = Date.now() - Date.parse(h.savedAt);
  return Number.isFinite(age) && age < (h.closed ? CLOSED_TTL : CURRENT_TTL);
}

export async function loadHistory(leagueId: number, season: number): Promise<LeagueHistory> {
  const key = `hist:${leagueId}:${season}`;
  const mem = memory.get(key);
  if (mem && fresh(mem)) return mem;
  return dedupe(key, async () => {
    const stored = await getValue<RawHistory | null>('cache', key, null);
    if (stored) {
      const h = toHistory(stored, true);
      if (fresh(h)) { memory.set(key, h); return h; }
    }
    try {
      const raw = await queued(() => getJson<RawHistory>('/api/v1/betpractice/league-history', { league: leagueId, season }));
      await setValue('cache', key, raw).catch(() => undefined);
      const h = toHistory(raw);
      memory.set(key, h);
      return h;
    } catch (error) {
      if (stored) { const h = toHistory(stored, true); memory.set(key, h); return h; } // copia guardada (no actual), se indica en la UI
      throw error;
    }
  });
}

export async function loadLeagues(): Promise<LeagueInfo[]> {
  return dedupe('leagues', async () => {
    const stored = await getValue<{ items: LeagueInfo[]; updated_at: string } | null>('cache', 'leagues', null);
    if (stored && Date.now() - Date.parse(stored.updated_at) < 24 * 3600_000) return stored.items;
    try {
      const raw = await queued(() => getJson<{ items: LeagueInfo[]; updated_at: string }>('/api/v1/betpractice/leagues', {}));
      await setValue('cache', 'leagues', raw).catch(() => undefined);
      return raw.items;
    } catch (error) {
      if (stored) return stored.items;
      throw error;
    }
  });
}

// ---------- partidos del día ----------
export type FixturesState = { items: StudioFixture[]; updatedAt: string | null; stale: boolean; error: string | null; loading: boolean; errorKind: string | null };
const fixturesMemory = new Map<string, { items: StudioFixture[]; updatedAt: string; at: number }>();

export async function loadFixtures(date: string, force = false): Promise<{ items: StudioFixture[]; updatedAt: string; stale: boolean; error?: RealApiError }> {
  const mem = fixturesMemory.get(date);
  if (!force && mem && Date.now() - mem.at < 60_000) return { items: mem.items, updatedAt: mem.updatedAt, stale: false };
  return dedupe(`fx:${date}:${force}`, async () => {
    try {
      const res = await realApi.fixtures(date);
      const value = { items: res.items as StudioFixture[], updatedAt: res.updated_at, at: Date.now() };
      fixturesMemory.set(date, value);
      await setValue('cache', `real-fixtures-${date}`, { items: res.items, updatedAt: res.updated_at }).catch(() => undefined);
      return { items: value.items, updatedAt: value.updatedAt, stale: false };
    } catch (error) {
      const stored = await getValue<{ items: StudioFixture[]; updatedAt: string } | null>('cache', `real-fixtures-${date}`, null);
      if (stored) return { items: stored.items, updatedAt: stored.updatedAt, stale: true, error: error as RealApiError };
      throw error;
    }
  });
}

export function useFixtures(date: string, refreshKey = 0) {
  const [state, setState] = useState<FixturesState>({ items: [], updatedAt: null, stale: false, error: null, loading: true, errorKind: null });
  const last = useRef(refreshKey);
  useEffect(() => {
    let alive = true;
    const force = last.current !== refreshKey;
    last.current = refreshKey;
    setState(s => ({ ...s, loading: true }));
    loadFixtures(date, force)
      .then(r => alive && setState({ items: r.items, updatedAt: r.updatedAt, stale: r.stale, loading: false,
        error: r.error ? r.error.message : null, errorKind: r.error ? r.error.kind : null }))
      .catch((e: RealApiError) => alive && setState({ items: [], updatedAt: null, stale: false, loading: false, error: e.message ?? 'Error', errorKind: e.kind ?? 'provider' }));
    return () => { alive = false; };
  }, [date, refreshKey]);
  return state;
}

// ---------- históricos para un conjunto de ligas (carga progresiva) ----------
export type HistoryStatus = 'loading' | 'ready' | 'error';
export type HistoriesState = {
  histories: Map<string, LeagueHistory>;
  status: Map<string, HistoryStatus>;
  errors: Map<string, string>;
  matches: HistMatch[];
  pending: number;
};

export function historyKey(leagueId: number, season: number) {
  return `${leagueId}:${season}`;
}

export function useHistories(keys: { leagueId: number; season: number }[]): HistoriesState {
  const signature = useMemo(() => [...new Set(keys.map(k => historyKey(k.leagueId, k.season)))].sort().join(','), [keys]);
  const [histories, setHistories] = useState(new Map<string, LeagueHistory>());
  const [status, setStatus] = useState(new Map<string, HistoryStatus>());
  const [errors, setErrors] = useState(new Map<string, string>());
  useEffect(() => {
    let alive = true;
    const wanted = signature ? signature.split(',') : [];
    setStatus(prev => {
      const next = new Map(prev);
      for (const k of wanted) if (!next.has(k) || next.get(k) === 'error') next.set(k, 'loading');
      return next;
    });
    for (const k of wanted) {
      if (histories.has(k)) continue;
      const [leagueId, season] = k.split(':').map(Number);
      loadHistory(leagueId, season)
        .then(h => {
          if (!alive) return;
          setHistories(prev => new Map(prev).set(k, h));
          setStatus(prev => new Map(prev).set(k, 'ready'));
        })
        .catch((e: RealApiError) => {
          if (!alive) return;
          setStatus(prev => new Map(prev).set(k, 'error'));
          setErrors(prev => new Map(prev).set(k, e.message ?? 'Error'));
        });
    }
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);
  const matches = useMemo(() => {
    const wanted = new Set(signature ? signature.split(',') : []);
    const out: HistMatch[] = [];
    for (const [k, h] of histories) if (wanted.has(k)) out.push(...h.matches);
    return out;
  }, [histories, signature]);
  const pending = useMemo(() => [...status.entries()].filter(([k, s]) => s === 'loading' && signature.split(',').includes(k)).length, [status, signature]);
  return { histories, status, errors, matches, pending };
}

// ---------- cuotas y estadísticas (bajo demanda) ----------
const ODDS_TTL = 15 * 60_000;
const oddsMemory = new Map<number, { data: RealOdds; at: number }>();
export async function loadOdds(fixtureId: number): Promise<RealOdds> {
  const mem = oddsMemory.get(fixtureId);
  if (mem && Date.now() - mem.at < ODDS_TTL) return mem.data;
  return dedupe(`odds:${fixtureId}`, async () => {
    const stored = await getValue<{ data: RealOdds; at: number } | null>('cache', `odds-${fixtureId}`, null).catch(() => null);
    if (stored && Date.now() - stored.at < ODDS_TTL) { oddsMemory.set(fixtureId, stored); return stored.data; }
    const data = await queued(() => realApi.odds(fixtureId));
    const entry = { data, at: Date.now() };
    oddsMemory.set(fixtureId, entry);
    await setValue('cache', `odds-${fixtureId}`, entry).catch(() => undefined);
    return data;
  });
}

/** Para la cola de jornada: ¿se puede servir sin consultar al backend? */
export function isCachedLocally(lane: 'history' | 'scan' | 'odds', key: string): boolean {
  if (lane === 'scan') return scannerMemory.has(Number(key));
  if (lane === 'odds') { const m = oddsMemory.get(Number(key)); return !!m && Date.now() - m.at < ODDS_TTL; }
  const [l, s] = key.split(':');
  const h = memory.get(`hist:${l}:${s}`);
  return !!h && fresh(h);
}

export function cachedOdds(fixtureId: number): RealOdds | null {
  return oddsMemory.get(fixtureId)?.data ?? null;
}

const statsMemory = new Map<number, RealFixtureStats>();
export async function loadStats(fixtureId: number): Promise<RealFixtureStats> {
  const mem = statsMemory.get(fixtureId);
  if (mem) return mem;
  return dedupe(`stats:${fixtureId}`, async () => {
    const data = await queued(() => realApi.stats(fixtureId));
    if (!data.teams.some(t => t.availability_status === 'pending')) statsMemory.set(fixtureId, data);
    return data;
  });
}

export { REAL_TIMEZONE };

export function seasonOf(fx: StudioFixture): number | null {
  return fx.league_season ?? null;
}

// ---------- análisis del Escáner (7 criterios, bajo demanda) ----------
// Resultados persistidos 24 h (igual que la caché del backend): sobreviven a recargas y cambios de fecha.
const SCANNER_TTL = 24 * 3600_000;
const scannerMemory = new Map<number, RealAnalysis>();
async function storedScanner(fixtureId: number): Promise<RealAnalysis | null> {
  const s = await getValue<{ data: RealAnalysis; at: number } | null>('cache', `scan-${fixtureId}`, null).catch(() => null);
  return s && Date.now() - s.at < SCANNER_TTL ? s.data : null;
}
export async function loadScanner(fixtureId: number): Promise<RealAnalysis> {
  const mem = scannerMemory.get(fixtureId);
  if (mem) return mem;
  return dedupe(`scan:${fixtureId}`, async () => {
    const stored = await storedScanner(fixtureId);
    if (stored) { scannerMemory.set(fixtureId, stored); return stored; }
    const data = await queued(() => realApi.analysis(fixtureId));
    scannerMemory.set(fixtureId, data);
    await setValue('cache', `scan-${fixtureId}`, { data, at: Date.now() }).catch(() => undefined);
    return data;
  });
}
/** Recupera, sin consultar al backend, los análisis ya guardados de estos partidos. */
export async function restoreScanners(ids: number[]): Promise<Map<number, RealAnalysis>> {
  const out = new Map<number, RealAnalysis>();
  await Promise.all(ids.map(async id => {
    const a = scannerMemory.get(id) ?? await storedScanner(id);
    if (a) { scannerMemory.set(id, a); out.set(id, a); }
  }));
  return out;
}
/** Igual para cuotas (vigencia 15 min). */
export async function restoreOdds(ids: number[]): Promise<Map<number, RealOdds>> {
  const out = new Map<number, RealOdds>();
  await Promise.all(ids.map(async id => {
    const mem = oddsMemory.get(id);
    if (mem && Date.now() - mem.at < ODDS_TTL) { out.set(id, mem.data); return; }
    const s = await getValue<{ data: RealOdds; at: number } | null>('cache', `odds-${id}`, null).catch(() => null);
    if (s && Date.now() - s.at < ODDS_TTL) { oddsMemory.set(id, s); out.set(id, s.data); }
  }));
  return out;
}
export function cachedScanner(fixtureId: number): RealAnalysis | null {
  return scannerMemory.get(fixtureId) ?? null;
}
