// Capa de datos reales de BET PRACTICE ANÁLISIS.
// Solo habla con el backend propio (que consulta API-Football a través de APIQuotaManager).
// Evita peticiones duplicadas: caché en memoria + IndexedDB, deduplicación de peticiones en curso
// y una cola con concurrencia limitada.
import { useEffect, useMemo, useRef, useState } from 'react';
import { getValue, setValue } from '../storage';
import { REAL_API_BASE, REAL_TIMEZONE, RealApiError, realApi, type RealAnalysis, type RealFixture, type RealOdds, type RealFixtureStats } from '../realApi';
import type { HistMatch } from './engine';
import type { FavOrigin } from './favorites';
import type { DayPlan, SavedState } from './dayAnalysis';
import { trace } from './trace';

export type StudioFixture = RealFixture & {
  league_id?: number | null;
  league_season?: number | null;
  league_logo?: string | null;
  country_flag?: string | null;
  halftime?: { home: number | null; away: number | null } | null;
  /** Instantánea guardada al marcar favorito: mercado principal, cuota de la casa (si estaba cargada) y perfil. */
  pick?: { marketId: string; odd: number | null; bookmaker: string | null; strategy: string; savedAt: string; vip?: boolean };
  /** Estrategias con las que se seleccionó (todas, en orden). Ausente en favoritos anteriores a este registro. */
  origins?: FavOrigin[];
  /** Se guardó antes de registrar estrategias y después se volvió a seleccionar con alguna. */
  legacyOrigin?: boolean;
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
  /** Vencimiento de la caché compartida del backend (ausente en respuestas de versiones anteriores). */
  expires_at?: string | null;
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
  expiresAt: string | null;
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

// ---------- vencimientos ----------
/** Manda el vencimiento que informa el backend; si no lo informa, la vigencia propia de cada dato. */
export function expiryOf(expiresAt: string | null | undefined, at: number, ttl: number): number {
  const t = expiresAt ? Date.parse(expiresAt) : NaN;
  return Number.isFinite(t) ? t : at + ttl;
}

// ---------- históricos de liga ----------
const CURRENT_TTL = 6 * 3600_000;
const CLOSED_TTL = 7 * 24 * 3600_000;
const memory = new Map<string, LeagueHistory>();
/** Temporadas pedidas en esta sesión que fallaron y no tienen copia: la fila se calcula con las demás, como siempre. */
const failedHistories = new Set<string>();

export function toHistory(raw: RawHistory, fromCache = false): LeagueHistory {
  return {
    leagueId: raw.league.id, season: raw.league.season, name: raw.league.name ?? null, country: raw.league.country ?? null,
    logo: raw.league.logo ?? null, flag: raw.league.flag ?? null, closed: raw.season_closed, savedAt: raw.updated_at, expiresAt: raw.expires_at ?? null, fromCache,
    matches: raw.matches.map(m => ({
      id: m.id, date: m.date, t: Date.parse(m.date), round: m.round, status: m.status, home: m.home, away: m.away,
      ft: m.ft, ht: m.ht, leagueId: raw.league.id, season: raw.league.season,
    })),
  };
}

function fresh(h: LeagueHistory) {
  const at = Date.parse(h.savedAt);
  return Number.isFinite(at) && Date.now() < expiryOf(h.expiresAt, at, h.closed ? CLOSED_TTL : CURRENT_TTL);
}

/** Un histórico nuevo no reemplaza al guardado si llega vacío o con una caída grande de partidos (respuesta incompleta). */
export const isHistoryComplete = (prev: number, next: number) => prev === 0 || next >= prev * 0.9;

export async function loadHistory(leagueId: number, season: number): Promise<LeagueHistory> {
  const key = `hist:${leagueId}:${season}`;
  const mem = memory.get(key);
  if (mem && fresh(mem)) { trace('history', 'cache'); return mem; }
  return dedupe(key, async () => {
    const stored = await getValue<RawHistory | null>('cache', key, null);
    if (stored) {
      const h = toHistory(stored, true);
      if (fresh(h)) { memory.set(key, h); trace('history', 'cache'); return h; }
    }
    trace('history', stored ? 'expired' : 'missing');
    try {
      const raw = await queued(() => getJson<RawHistory>('/api/v1/betpractice/league-history', { league: leagueId, season }));
      if (stored && !isHistoryComplete(stored.matches.length, raw.matches.length)) throw new RealApiError('El histórico nuevo llegó incompleto: se conserva el guardado.', 'provider');
      await setValue('cache', key, raw).catch(() => undefined);
      const h = toHistory(raw);
      memory.set(key, h);
      return h;
    } catch (error) {
      if (stored) { const h = toHistory(stored, true); memory.set(key, h); trace('history', 'stale'); return h; } // copia guardada (no actual), se indica en la UI
      trace('history', 'error');
      failedHistories.add(historyKey(leagueId, season));
      throw error;
    }
  });
}

/** Para ANALIZAR: si la temporada no se pudo renovar, avisa con un error (la copia guardada sigue en uso). */
export async function renewHistory(leagueId: number, season: number): Promise<LeagueHistory> {
  const h = await loadHistory(leagueId, season);
  if (!fresh(h)) throw new RealApiError('No se pudo renovar: se conserva la copia guardada.', 'provider');
  return h;
}

/** Copia guardada de una temporada, aunque haya vencido. Nunca consulta al backend ni escribe. */
export async function savedHistory(leagueId: number, season: number): Promise<LeagueHistory | null> {
  const key = `hist:${leagueId}:${season}`;
  const mem = memory.get(key);
  if (mem) return mem;
  const stored = await getValue<RawHistory | null>('cache', key, null);
  if (!stored) return null;
  const h = toHistory(stored, true);
  memory.set(key, h);
  return h;
}

const LEAGUES_SAVED_TTL = 30 * 24 * 3600_000;
/** `saved`: vale la copia guardada aunque tenga más de un día (para saber si es liga o copa al abrir). */
export async function loadLeagues(saved: boolean | 'only' = false): Promise<LeagueInfo[]> {
  if (saved === 'only') return (await getValue<{ items: LeagueInfo[] } | null>('cache', 'leagues', null))?.items ?? []; // nunca consulta
  if (saved) {
    const copy = await getValue<{ items: LeagueInfo[]; updated_at: string } | null>('cache', 'leagues', null);
    if (copy && Date.now() - Date.parse(copy.updated_at) < LEAGUES_SAVED_TTL) { trace('leagues', 'cache'); return copy.items; }
  }
  return dedupe('leagues', async () => {
    const stored = await getValue<{ items: LeagueInfo[]; updated_at: string } | null>('cache', 'leagues', null);
    if (stored && Date.now() - Date.parse(stored.updated_at) < 24 * 3600_000) { trace('leagues', 'cache'); return stored.items; }
    trace('leagues', stored ? 'expired' : 'missing');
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
export type FixturesState = { items: StudioFixture[]; updatedAt: string | null; stale: boolean; /** Lista guardada ya vencida: se muestra sin consultar. */ old: boolean; error: string | null; loading: boolean; errorKind: string | null };
type DayEntry = { items: StudioFixture[]; updatedAt: string; expiresAt: number };
const FIXTURES_TTL = 60_000;
const fixturesMemory = new Map<string, DayEntry>();
/** Inicio de cada partido visto: permite saber si un análisis guardado se hizo con el partido ya empezado. */
const kickoffs = new Map<number, number>();
const remember = (date: string, e: DayEntry) => { fixturesMemory.set(date, e); for (const f of e.items) kickoffs.set(f.id, Date.parse(f.date)); };

/** Lista guardada de una fecha, aunque haya vencido. Nunca consulta al backend ni escribe. */
export async function savedFixtures(date: string): Promise<{ items: StudioFixture[]; updatedAt: string; old: boolean } | null> {
  const e = fixturesMemory.get(date) ?? await getValue<Partial<DayEntry> & { items: StudioFixture[]; updatedAt: string } | null>('cache', `real-fixtures-${date}`, null);
  if (!e?.items?.length) return null;
  for (const f of e.items) kickoffs.set(f.id, Date.parse(f.date));
  trace('fixtures', 'cache');
  return { items: e.items, updatedAt: e.updatedAt, old: !(e.expiresAt && Date.now() < e.expiresAt) };
}

/** Primero lo guardado (memoria e IndexedDB) si sigue vigente; si no, el backend. `force` = actualización pedida por el usuario. */
export async function loadFixtures(date: string, force = false): Promise<{ items: StudioFixture[]; updatedAt: string; stale: boolean; error?: RealApiError }> {
  const mem = fixturesMemory.get(date);
  if (!force && mem && Date.now() < mem.expiresAt) { trace('fixtures', 'cache'); return { items: mem.items, updatedAt: mem.updatedAt, stale: false }; }
  return dedupe(`fx:${date}:${force}`, async () => {
    const stored = await getValue<Partial<DayEntry> & { items: StudioFixture[]; updatedAt: string } | null>('cache', `real-fixtures-${date}`, null);
    if (stored) for (const f of stored.items) kickoffs.set(f.id, Date.parse(f.date));
    if (!force && stored?.expiresAt && Date.now() < stored.expiresAt) {
      remember(date, stored as DayEntry);
      trace('fixtures', 'cache');
      return { items: stored.items, updatedAt: stored.updatedAt, stale: false };
    }
    trace('fixtures', force ? 'manual' : stored ? 'expired' : 'missing');
    try {
      const res = await realApi.fixtures(date, undefined, force);
      if (!res.items.length && stored?.items.length) throw new RealApiError('La lista nueva llegó vacía: se conserva la guardada.', 'provider');
      const value: DayEntry = { items: res.items as StudioFixture[], updatedAt: res.updated_at, expiresAt: expiryOf(res.expires_at, Date.now(), FIXTURES_TTL) };
      remember(date, value);
      await setValue('cache', `real-fixtures-${date}`, value).catch(() => undefined);
      return { items: value.items, updatedAt: value.updatedAt, stale: false };
    } catch (error) {
      if (stored) { trace('fixtures', 'stale'); return { items: stored.items, updatedAt: stored.updatedAt, stale: true, error: error as RealApiError }; }
      trace('fixtures', 'error');
      throw error;
    }
  });
}

/** `saved`: si hay una lista guardada se muestra tal cual, sin consultar, hasta que el usuario pida actualizar.
 *  `version`: al cambiar, vuelve a leer lo guardado. */
export function useFixtures(date: string, refreshKey = 0, saved = false, version = 0) {
  const [state, setState] = useState<FixturesState>({ items: [], updatedAt: null, stale: false, old: false, error: null, loading: true, errorKind: null });
  const last = useRef(refreshKey);
  useEffect(() => {
    let alive = true;
    const force = last.current !== refreshKey;
    last.current = refreshKey;
    setState(s => ({ ...s, loading: true }));
    const load = async () => {
      const copy = saved && !force ? await savedFixtures(date) : null;
      return copy ? { ...copy, stale: false, error: undefined } : { ...(await loadFixtures(date, force)), old: false };
    };
    load()
      .then(r => alive && setState({ items: r.items, updatedAt: r.updatedAt, stale: r.stale, old: r.old, loading: false,
        error: r.error ? r.error.message : null, errorKind: r.error ? r.error.kind : null }))
      .catch((e: RealApiError) => alive && setState({ items: [], updatedAt: null, stale: false, old: false, loading: false, error: e.message ?? 'Error', errorKind: e.kind ?? 'provider' }));
    return () => { alive = false; };
  }, [date, refreshKey, saved, version]);
  return state;
}

// ---------- históricos para un conjunto de ligas (carga progresiva) ----------
/** missing = no hay copia guardada y no se pidió al backend. */
export type HistoryStatus = 'loading' | 'ready' | 'error' | 'missing';
/**
 * Cuándo consultar al backend: `stale` = lo que falte o haya vencido; `missing` = solo lo que no esté guardado;
 * `never` = nunca. En los dos últimos, lo guardado se muestra aunque haya vencido.
 */
export type HistoryNetwork = 'stale' | 'missing' | 'never';
export type HistoriesState = {
  histories: Map<string, LeagueHistory>;
  status: Map<string, HistoryStatus>;
  errors: Map<string, string>;
  matches: HistMatch[];
  pending: number;
  /** Fecha de la copia vencida más antigua que se está mostrando (null = todo vigente). */
  oldest: string | null;
};

export function historyKey(leagueId: number, season: number) {
  return `${leagueId}:${season}`;
}

export function useHistories(keys: { leagueId: number; season: number }[], network: HistoryNetwork = 'stale', version = 0): HistoriesState {
  const signature = useMemo(() => [...new Set(keys.map(k => historyKey(k.leagueId, k.season)))].sort().join(','), [keys]);
  const [histories, setHistories] = useState(new Map<string, LeagueHistory>());
  const [status, setStatus] = useState(new Map<string, HistoryStatus>());
  const [errors, setErrors] = useState(new Map<string, string>());
  const asked = useRef({ network, keys: new Map<string, Promise<LeagueHistory>>() }); // con `missing`, cada temporada se pide una sola vez
  useEffect(() => {
    let alive = true;
    const wanted = signature ? signature.split(',') : [];
    setStatus(prev => {
      const next = new Map(prev);
      for (const k of wanted) if (!next.has(k) || (network === 'stale' && next.get(k) === 'error')) next.set(k, 'loading');
      return next;
    });
    if (asked.current.network !== network) asked.current = { network, keys: new Map() };
    for (const k of wanted) {
      if (network === 'stale' && histories.has(k)) continue;
      const [leagueId, season] = k.split(':').map(Number);
      const load = async () => {
        const copy = network === 'stale' ? null : await savedHistory(leagueId, season);
        if (copy || network === 'never') return copy;
        if (network === 'stale') return loadHistory(leagueId, season);
        const before = asked.current.keys.get(k);
        if (before) return before;
        const request = loadHistory(leagueId, season);
        asked.current.keys.set(k, request);
        if (alive) setStatus(prev => new Map(prev).set(k, 'loading'));
        return request;
      };
      load()
        .then(h => {
          if (!alive) return;
          if (!h) { setStatus(prev => (prev.get(k) === 'error' ? prev : new Map(prev).set(k, failedHistories.has(k) ? 'error' : 'missing'))); return; }
          setHistories(prev => (prev.get(k) === h ? prev : new Map(prev).set(k, h)));
          setStatus(prev => (prev.get(k) === 'ready' ? prev : new Map(prev).set(k, 'ready')));
        })
        .catch((e: RealApiError) => {
          if (!alive) return;
          setStatus(prev => new Map(prev).set(k, 'error'));
          setErrors(prev => new Map(prev).set(k, e.message ?? 'Error'));
        });
    }
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, network, version]);
  const oldest = useMemo(() => {
    const old = (signature ? signature.split(',') : []).map(k => histories.get(k)).filter((h): h is LeagueHistory => !!h && !fresh(h)).map(h => h.savedAt).sort();
    return old[0] ?? null;
  }, [histories, signature]);
  const matches = useMemo(() => {
    const wanted = new Set(signature ? signature.split(',') : []);
    const out: HistMatch[] = [];
    for (const [k, h] of histories) if (wanted.has(k)) out.push(...h.matches);
    return out;
  }, [histories, signature]);
  const pending = useMemo(() => [...status.entries()].filter(([k, s]) => s === 'loading' && signature.split(',').includes(k)).length, [status, signature]);
  return { histories, status, errors, matches, pending, oldest };
}

// ---------- cuotas, análisis y estadísticas (bajo demanda, persistidos por partido) ----------
type Entry<T> = { data: T; at: number };
export type Saved<T> = { data: T; at: number; expired: boolean };
/** Caché por partido: memoria → IndexedDB → backend, con un solo pedido en curso por partido.
 *  `accept`: si ya hay un registro, el nuevo solo lo reemplaza cuando devuelve true; si no, se conserva y se informa el error. */
function fixtureCache<T>(lane: 'odds' | 'scan' | 'stats', expires: (e: Entry<T>, id: number) => number, fetch: (id: number) => Promise<T>, accept: (prev: T, next: T) => boolean = () => true) {
  const mem = new Map<number, Entry<T>>();
  const fresh = (e: Entry<T> | null | undefined, id: number): e is Entry<T> => !!e && Date.now() < expires(e, id);
  const read = (id: number) => getValue<Entry<T> | null>('cache', `${lane}-${id}`, null).catch(() => null);
  return {
    has: (id: number) => fresh(mem.get(id), id),
    peek: (id: number): T | null => { const e = mem.get(id); return fresh(e, id) ? e.data : null; },
    async load(id: number): Promise<T> {
      const m = mem.get(id);
      if (fresh(m, id)) { trace(lane, 'cache'); return m.data; }
      return dedupe(`${lane}:${id}`, async () => {
        const stored = await read(id);
        const prev = (stored ?? m ?? null) as Entry<T> | null;
        if (fresh(stored, id)) { mem.set(id, stored); trace(lane, 'cache'); return stored.data; }
        trace(lane, stored ? 'expired' : 'missing');
        try {
          const entry = { data: await queued(() => fetch(id)), at: Date.now() };
          if (prev?.data && !accept(prev.data, entry.data)) throw new RealApiError('El cálculo nuevo llegó incompleto: se conserva el análisis guardado.', 'provider');
          if (Date.now() < expires(entry, id)) {
            mem.set(id, entry);
            await setValue('cache', `${lane}-${id}`, entry).catch(() => undefined);
          }
          return entry.data;
        } catch (error) { trace(lane, 'error'); throw error; }
      });
    },
    /** Lo guardado de estos partidos aunque haya vencido. Nunca consulta al backend, ni borra, ni escribe. */
    async saved(ids: number[]): Promise<Map<number, Saved<T>>> {
      const out = new Map<number, Saved<T>>();
      await Promise.all(ids.map(async id => {
        const e = mem.get(id) ?? await read(id);
        if (e?.data) out.set(id, { data: e.data, at: e.at, expired: !fresh(e, id) });
      }));
      return out;
    },
    /** Lo ya guardado y vigente de estos partidos, sin consultar al backend. */
    async restore(ids: number[]): Promise<Map<number, T>> {
      const out = new Map<number, T>();
      await Promise.all(ids.map(async id => {
        const m = mem.get(id);
        const e = fresh(m, id) ? m : await read(id);
        if (fresh(e, id)) { mem.set(id, e); out.set(id, e.data); }
      }));
      return out;
    },
  };
}

// El proveedor actualiza las cuotas prematch cada 3 horas; el backend informa cuándo vence cada una.
const ODDS_TTL = 3 * 3600_000;
const DAY = 24 * 3600_000;
export const FINAL_TTL = 60 * DAY;
/** 24 h; 60 días si se calculó con el partido ya empezado (sus muestras, anteriores al inicio, no cambian). */
export function scannerExpiry(updatedAt: string, at: number, kickoff: number | undefined): number {
  return at + (kickoff != null && Date.parse(updatedAt) >= kickoff ? FINAL_TTL : DAY);
}
/** El recálculo reemplaza al análisis guardado solo si es del mismo partido y trae los siete indicadores
 *  con, al menos, la misma cantidad de datos. Las muestras son partidos ya jugados: no deberían achicarse. */
export function isAnalysisComplete(prev: RealAnalysis, next: RealAnalysis): boolean {
  if (next?.fixture_id !== prev.fixture_id || !Array.isArray(next.indicators) || next.data_status === 'unavailable') return false;
  return prev.indicators.every(p => {
    const n = next.indicators.find(x => x.key === p.key);
    return !!n && n.sample_size >= p.sample_size && (p.percentage == null || n.percentage != null);
  });
}
const odds = fixtureCache<RealOdds>('odds', e => expiryOf(e.data.expires_at, e.at, ODDS_TTL), id => realApi.odds(id));
const scans = fixtureCache<RealAnalysis>('scan', (e, id) => scannerExpiry(e.data.updated_at, e.at, kickoffs.get(id)), id => realApi.analysis(id), isAnalysisComplete);
// Las estadísticas pendientes del proveedor no se guardan: se vuelven a pedir.
const stats = fixtureCache<RealFixtureStats>('stats', e => (e.data.teams.some(t => t.availability_status === 'pending') ? 0 : e.at + DAY), id => realApi.stats(id));

export const loadOdds = odds.load;
export const cachedOdds = odds.peek;
export const restoreOdds = odds.restore;
/** Análisis del Escáner (7 criterios). */
export const loadScanner = scans.load;
export const cachedScanner = scans.peek;
export const restoreScanners = scans.restore;
/** Análisis guardados, también los de más de 24 h (con `expired`): se muestran con su fecha, sin consultar. */
export const savedScanners = scans.saved;
export const savedStats = stats.saved;
export const loadStats = stats.load;

/** Para la cola de jornada: ¿se puede servir sin consultar al backend? */
export function isCachedLocally(lane: 'history' | 'scan' | 'odds', key: string): boolean {
  if (lane === 'scan') return scans.has(Number(key));
  if (lane === 'odds') return odds.has(Number(key));
  const [l, s] = key.split(':');
  const h = memory.get(`hist:${l}:${s}`);
  return !!h && fresh(h);
}

/** Qué hay guardado de un plan de jornada (vigente o vencido). Solo lee: no consulta ni escribe. */
export async function inspectPlan(plan: DayPlan): Promise<SavedState> {
  const [scan, quote, hist] = await Promise.all([
    scans.saved(plan.scans), odds.saved(plan.odds),
    Promise.all(plan.histories.map(async h => [historyKey(h.leagueId, h.season), await savedHistory(h.leagueId, h.season)] as const)),
  ]);
  const state = <T,>(m: Map<number, Saved<T>>) => new Map([...m].map(([id, s]) => [id, s.expired]));
  return { scans: state(scan), odds: state(quote), histories: new Map(hist.filter(([, h]) => h).map(([k, h]) => [k, !fresh(h as LeagueHistory)])) };
}

export { REAL_TIMEZONE };

export function seasonOf(fx: StudioFixture): number | null {
  return fx.league_season ?? null;
}
