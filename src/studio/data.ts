// Capa de datos reales de BET PRACTICE ANÁLISIS.
// Solo habla con el backend propio (que consulta API-Football a través de APIQuotaManager).
// Orden de lectura: memoria → IndexedDB → copia central del servidor (compartida) → backend, que consulta
// a API-Football solo si tampoco lo tiene vigente. «Vencido» no es «borrado»: lo guardado se muestra con su fecha.
// Además: un solo pedido en curso por dato y una cola con concurrencia limitada.
import { useEffect, useMemo, useRef, useState } from 'react';
import { eachValue, getValue, setValue } from '../storage';
import { REAL_API_BASE, REAL_TIMEZONE, RealApiError, realApi, type RealAnalysis, type RealFixture, type RealOdds, type RealFixtureStats } from '../realApi';
import type { HistMatch } from './engine';
import type { FavOrigin } from './favorites';
import type { DayPlan, SavedState } from './dayAnalysis';
import { trace } from './trace';
import { centralForget, centralPaused, centralRead } from './central';
import { Evidence, SPAN as PLAYED, completeHistory, type HistoryReview } from './completeHistory';
import { analysisFinals, missingFinals, rebuildStats, type RebuiltStats } from './rebuiltStats';

export type StudioFixture = RealFixture & {
  /** Favorito ya liquidado: solo lectura, con los datos que tenía al salir de la lista activa. Nunca se envía ni se guarda. */ archived?: boolean;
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

export type RawHistory = {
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
  /** Correcciones puntuales de la copia compartida (fixture, valor anterior y nuevo, fuente y fecha). */
  corrections?: { id: number; field: string; before: unknown; after: unknown; source: string; at: string }[];
  /** Respuestas distintas para un dato ya verificado: el partido no cuenta hasta validarlo. */
  conflicts?: { id: number; field: string; kept: unknown; received: unknown; source: string; at: string | null }[];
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
const CLOSED_KEEP = 90 * 24 * 3600_000;
const memory = new Map<string, LeagueHistory>();
/** Temporadas pedidas en esta sesión que fallaron y no tienen copia: la fila se calcula con las demás, como siempre. */
const failedHistories = new Set<string>();

export function toHistory(raw: RawHistory, fromCache = false): LeagueHistory {
  const blocked = new Set((raw.conflicts ?? []).map(c => c.id)); // con un conflicto, el HT no se da por verificado
  return {
    leagueId: raw.league.id, season: raw.league.season, name: raw.league.name ?? null, country: raw.league.country ?? null,
    logo: raw.league.logo ?? null, flag: raw.league.flag ?? null, closed: raw.season_closed, savedAt: raw.updated_at, expiresAt: raw.expires_at ?? null, fromCache,
    matches: raw.matches.map(m => ({
      id: m.id, date: m.date, t: Date.parse(m.date), round: m.round, status: m.status, home: m.home, away: m.away,
      ft: m.ft, ht: blocked.has(m.id) ? null : m.ht, leagueId: raw.league.id, season: raw.league.season,
    })),
  };
}

function fresh(h: LeagueHistory) {
  const at = Date.parse(h.savedAt);
  if (!Number.isFinite(at)) return false;
  // Una temporada cerrada ya no cambia: 90 días como mínimo desde que se comprobó (si el backend informa vencimiento, es que la sabe cerrada).
  const until = expiryOf(h.expiresAt, at, h.closed ? CLOSED_TTL : CURRENT_TTL);
  return Date.now() < (h.closed && h.expiresAt && at >= Date.UTC(h.season + 1, 7, 1) ? Math.max(until, at + CLOSED_KEEP) : until);
}

// ---------- correcciones compartidas ----------
const adoptedListeners = new Set<(key: string, h: LeagueHistory) => void>();
/** Guarda en este navegador la versión de la copia compartida que devolvió el servidor y la muestra en las pantallas abiertas. */
export async function adoptHistory(raw: RawHistory): Promise<LeagueHistory> {
  const key = `hist:${raw.league.id}:${raw.league.season}`;
  await setValue('cache', key, raw).catch(() => undefined);
  const h = toHistory(raw, true);
  memory.set(key, h);
  for (const f of adoptedListeners) f(key.slice(5), h);
  return h;
}

/** Partido de una liga en los históricos guardados (o en las listas del día): temporada, equipos y fecha. Solo lee. */
export function locateMatch(leagueId: number, id: number): { season: number; home_id: number | null; away_id: number | null; date: string; inHistory: boolean } | null {
  for (const [key, h] of memory) {
    if (!key.startsWith(`hist:${leagueId}:`)) continue;
    const m = h.matches.find(x => x.id === id);
    if (m) return { season: h.season, home_id: m.home.id, away_id: m.away.id, date: m.date, inHistory: true };
  }
  const k = evidence.known.get(id);
  return k && k.leagueId === leagueId && k.season != null ? { season: k.season, home_id: k.home?.id ?? null, away_id: k.away?.id ?? null, date: k.date, inHistory: false } : null;
}

const CORRECTIONS_KEY = 'history-corrections-at';
/** Al abrir la página: los históricos que alguna sesión corrigió desde la última vez se vuelven a leer de la copia central.
 *  Lee el servidor propio, nunca API-Football. Sin servidor o sin sesión no cambia nada. */
async function syncCorrections(): Promise<void> {
  const since = await getValue<number>('cache', CORRECTIONS_KEY, 0).catch(() => 0);
  const r = await fetch(new URL(`${REAL_API_BASE}/api/v1/betpractice/history-refresh/changes?since=${since}`), { credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(15_000) })
    .then(x => (x.ok ? x.json() as Promise<{ items: { key: string; at: number }[] }> : null)).catch(() => null);
  if (!r?.items?.length) return;
  const keys = r.items.map(i => i.key);
  centralForget(keys);
  const local = await Promise.all(keys.map(async k => (memory.has(k) || await getValue('cache', k, null).catch(() => null) ? k : null)));
  const own = local.filter((k): k is string => !!k).map(k => k.slice(5));
  for (const k of own) if (!memory.has(`hist:${k}`)) await savedHistory(...(k.split(':').map(Number) as [number, number]));
  const got = own.length ? await centralHistories(own) : new Map<string, LeagueHistory>();
  for (const [k, h] of got) for (const f of adoptedListeners) f(k, h);
  if (got.size === own.length) await setValue('cache', CORRECTIONS_KEY, Math.max(...r.items.map(i => i.at))).catch(() => undefined);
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

/** Versiones más nuevas de estas temporadas en la copia central; quedan también en este navegador. No consulta a API-Football. */
async function centralHistories(keys: string[]): Promise<Map<string, LeagueHistory>> {
  const own = await Promise.all(keys.map(async k => ({ key: `hist:${k}`, at: Date.parse(memory.get(`hist:${k}`)?.savedAt ?? '') || undefined })));
  const out = new Map<string, LeagueHistory>();
  for (const [key, doc] of await centralRead(own)) {
    const raw = doc.value as RawHistory;
    const prev = memory.get(key);
    if (prev && !isHistoryComplete(prev.matches.length, raw.matches.length)) continue;
    await setValue('cache', key, raw).catch(() => undefined);
    const h = toHistory(raw, true);
    memory.set(key, h);
    trace('history', 'central');
    out.set(key.slice(5), h);
  }
  return out;
}

/** Tarjetas de los equipos reconstruidas con lo guardado, para partidos sin tarjetas originales. `value` null = no alcanza.
 *  Lee el análisis y los históricos de este navegador; si falta un marcador final, también los de la copia central.
 *  No consulta a API-Football ni escribe: lo leído queda en memoria hasta cerrar la página. */
export async function rebuiltStats(fx: StudioFixture, analysis: RealAnalysis): Promise<{ value: RebuiltStats | null; /** La copia central no respondió: lo que falta puede existir. */ unsure: boolean }> {
  const finals = analysisFinals(analysis);
  const missing = () => missingFinals(analysis, fx.home_team, fx.away_team, finals);
  const add = (h: LeagueHistory | null | undefined) => { for (const m of h?.matches ?? []) if (!finals.has(m.id)) finals.set(m.id, m.ft); };
  const split = (k: string) => k.split(':').map(Number) as [number, number];
  for (const k of missing()) add(await savedHistory(...split(k)).catch(() => null));
  const rest = missing();
  if (rest.length) {
    const docs = await centralRead(rest.map(k => ({ key: `hist:${k}`, at: Date.parse(memory.get(`hist:${k}`)?.savedAt ?? '') || undefined })));
    for (const [key, doc] of docs) {
      const raw = doc.value as RawHistory; const prev = memory.get(key);
      if (!prev || isHistoryComplete(prev.matches.length, raw.matches.length)) memory.set(key, toHistory(raw, true));
    }
    for (const k of rest) add(memory.get(`hist:${k}`));
  }
  return { value: rebuildStats(analysis, fx.home_team, fx.away_team, finals), unsure: missing().length > 0 && centralPaused() };
}

// ---------- lo ya guardado que completa los históricos ----------
/** Listas diarias y análisis del Escáner guardados. Solo lectura: completar un histórico nunca consulta a API-Football. */
const evidence = new Evidence();
let evidenceRev = 0;
const evidenceListeners = new Set<() => void>();
let evidenceTimer: ReturnType<typeof setTimeout> | undefined;
/** Avisa a las pantallas abiertas, agrupando los cambios seguidos (p. ej. durante ANALIZAR). */
const evidenceChanged = () => {
  evidenceRev++;
  evidenceTimer ??= setTimeout(() => { evidenceTimer = undefined; for (const f of evidenceListeners) f(); }, 800);
};
const EVIDENCE_DAYS = 14;
const colombiaDay = (t: number) => new Date(t - 5 * 3600_000).toISOString().slice(0, 10);
let evidenceReady: Promise<void> | undefined;
/** Lee una vez lo guardado en este navegador y, de los últimos días, las listas más completas de la copia central. */
function prepareEvidence(): Promise<void> {
  return evidenceReady ??= (async () => {
    const at = new Map<string, number>();
    try { await Promise.all([
      eachValue<DayEntry>('cache', 'real-fixtures-', (key, e) => {
        const date = key.slice(14); const when = Date.parse(e?.updatedAt ?? '');
        if (e?.items && evidence.addList(date, e.items, when)) at.set(date, when);
      }),
      eachValue<{ data?: RealAnalysis }>('cache', 'scan-', (_, e) => evidence.addScan(e?.data)),
    ]); } catch { /* sin IndexedDB: se usa lo que llegue de la copia central */ }
    evidenceRev++;
    const now = Date.now();
    // Una lista guardada cuando ya habían terminado todos los partidos de ese día no puede mejorar.
    const days = Array.from({ length: EVIDENCE_DAYS + 1 }, (_, i) => colombiaDay(now - i * 24 * 3600_000))
      .filter(d => (at.get(d) ?? 0) < Date.parse(`${d}T23:59:59-05:00`) + PLAYED);
    const central = centralRead(days.map(d => ({ key: `real-fixtures-${d}`, at: at.get(d) }))).then(async docs => {
      for (const [key, doc] of docs) {
        const e = doc.value as DayEntry;
        if (!e?.items?.length) continue;
        remember(key.slice(14), e);
        await setValue('cache', key, e).catch(() => undefined);
      }
    }).catch(() => undefined);
    await Promise.race([central, new Promise(resolve => setTimeout(resolve, 5000))]);
    void syncCorrections().catch(() => undefined);
  })();
}
export const savedEvidence = () => evidence;

const LEAGUES_SAVED_TTL = 30 * 24 * 3600_000;
/** `saved` (predeterminado): vale la copia guardada aunque tenga más de un día. `only`: nunca consulta a API-Football. */
export async function loadLeagues(saved: boolean | 'only' = true): Promise<LeagueInfo[]> {
  if (saved) {
    let copy = await getValue<{ items: LeagueInfo[]; updated_at: string } | null>('cache', 'leagues', null);
    if (!copy) {
      copy = (await centralRead([{ key: 'leagues' }])).get('leagues')?.value as typeof copy ?? null;
      if (copy) { trace('leagues', 'central'); await setValue('cache', 'leagues', copy).catch(() => undefined); }
    }
    if (saved === 'only') return copy?.items ?? [];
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
const remember = (date: string, e: DayEntry) => { if (evidence.addList(date, e.items, Date.parse(e.updatedAt))) evidenceChanged(); fixturesMemory.set(date, e); for (const f of e.items) kickoffs.set(f.id, Date.parse(f.date)); };

/** Inicio de partidos que no vienen de una jornada abierta (favoritos): decide si su análisis guardado puede cambiar. */
export const noteKickoffs = (items: StudioFixture[]) => { for (const f of items) if (!kickoffs.has(f.id)) kickoffs.set(f.id, Date.parse(f.date)); };

/** Lista de una fecha en la copia central, si es más nueva que la de este navegador. No consulta a API-Football. */
export async function centralFixtures(date: string, at?: string) {
  const key = `real-fixtures-${date}`;
  const doc = (await centralRead([{ key, at: Date.parse(at ?? '') || undefined }])).get(key);
  const e = doc?.value as DayEntry | undefined;
  if (!e?.items?.length) return null;
  remember(date, e);
  trace('fixtures', 'central');
  await setValue('cache', key, e).catch(() => undefined);
  return { items: e.items, updatedAt: e.updatedAt, old: Date.now() >= e.expiresAt };
}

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

/** `saved`: si hay una lista guardada (acá o en la copia central) se muestra tal cual, sin consultar, hasta que el usuario pida actualizar.
 *  Solo una fecha que nadie abrió nunca se pide al proveedor: una consulta.
 *  `version`: al cambiar, vuelve a leer lo guardado. */
export function useFixtures(date: string, refreshKey = 0, saved = true, version = 0) {
  const [state, setState] = useState<FixturesState>({ items: [], updatedAt: null, stale: false, old: false, error: null, loading: true, errorKind: null });
  const last = useRef(refreshKey);
  useEffect(() => {
    let alive = true;
    const force = last.current !== refreshKey;
    last.current = refreshKey;
    setState(s => ({ ...s, loading: true }));
    const load = async () => {
      let copy = saved && !force ? await savedFixtures(date) : null;
      if (copy?.old && alive) {
        const { items, updatedAt } = copy;
        setState({ items, updatedAt, stale: false, old: true, loading: false, error: null, errorKind: null }); // primero lo propio; después, si hay, lo más nuevo
      }
      if (saved && !force && (!copy || copy.old)) copy = await centralFixtures(date, copy?.updatedAt) ?? copy;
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
  /** Por temporada: qué se agregó a la copia guardada y qué no se pudo resolver. */
  reviews: Map<string, HistoryReview>;
};

export function historyKey(leagueId: number, season: number) {
  return `${leagueId}:${season}`;
}

export function useHistories(keys: { leagueId: number; season: number }[], network: HistoryNetwork = 'stale', version = 0): HistoriesState {
  const signature = useMemo(() => [...new Set(keys.map(k => historyKey(k.leagueId, k.season)))].sort().join(','), [keys]);
  const [histories, setHistories] = useState(new Map<string, LeagueHistory>());
  const [known, setStatus] = useState(new Map<string, HistoryStatus>());
  const [rev, setRev] = useState(-1); // -1 = todavía no se leyó lo guardado que completa los históricos
  useEffect(() => {
    let alive = true;
    const update = () => { if (alive) setRev(evidenceRev); };
    evidenceListeners.add(update);
    void prepareEvidence().then(update);
    return () => { alive = false; evidenceListeners.delete(update); };
  }, []);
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
    const ids = (k: string) => k.split(':').map(Number) as [number, number];
    const show = (k: string, h: LeagueHistory | null) => {
      if (!alive) return;
      if (!h) { setStatus(prev => (prev.get(k) === 'error' ? prev : new Map(prev).set(k, failedHistories.has(k) ? 'error' : 'missing'))); return; }
      setHistories(prev => (prev.get(k) === h ? prev : new Map(prev).set(k, h)));
      setStatus(prev => (prev.get(k) === 'ready' ? prev : new Map(prev).set(k, 'ready')));
    };
    const adopted = (k: string, h: LeagueHistory) => { if (wanted.includes(k)) show(k, h); };
    adoptedListeners.add(adopted);
    const ask = (k: string, request: Promise<LeagueHistory>) => request.then(h => show(k, h)).catch((e: RealApiError) => {
      if (!alive) return;
      setStatus(prev => new Map(prev).set(k, 'error'));
      setErrors(prev => new Map(prev).set(k, e.message ?? 'Error'));
    });
    if (network === 'stale') {
      for (const k of wanted) if (!histories.has(k)) void ask(k, loadHistory(...ids(k)));
      return () => { alive = false; adoptedListeners.delete(adopted); };
    }
    void (async () => {
      const found = new Set<string>(); const rest: string[] = [];
      await Promise.all(wanted.map(async k => {
        const copy = await savedHistory(...ids(k));
        if (copy) { found.add(k); show(k, copy); }
        if (!copy || !fresh(copy)) rest.push(k);
      }));
      const central = rest.length ? await centralHistories(rest) : new Map<string, LeagueHistory>();
      for (const k of rest) {
        const newer = central.get(k);
        if (newer) { show(k, newer); continue; }
        if (found.has(k)) continue;
        if (network === 'never') { show(k, null); continue; }
        if (!alive) return;
        const request = asked.current.keys.get(k) ?? loadHistory(...ids(k));
        asked.current.keys.set(k, request);
        setStatus(prev => new Map(prev).set(k, 'loading'));
        void ask(k, request);
      }
    })();
    return () => { alive = false; adoptedListeners.delete(adopted); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, network, version]);
  const oldest = useMemo(() => {
    const old = (signature ? signature.split(',') : []).map(k => histories.get(k)).filter((h): h is LeagueHistory => !!h && !fresh(h)).map(h => h.savedAt).sort();
    return old[0] ?? null;
  }, [histories, signature]);
  // Todas las pantallas reciben la misma muestra: la copia guardada más los partidos terminados que le faltaban.
  const done = useRef({ rev: -1, at: 0, map: new Map<LeagueHistory, ReturnType<typeof completeHistory<LeagueHistory>>>() });
  const { completed, reviews } = useMemo(() => {
    const now = Date.now();
    if (done.current.rev !== rev || now - done.current.at > 10 * 60_000) done.current = { rev, at: now, map: new Map() };
    const out = new Map<string, LeagueHistory>(); const notes = new Map<string, HistoryReview>();
    if (rev >= 0) for (const [k, h] of histories) {
      let c = done.current.map.get(h);
      if (!c) done.current.map.set(h, c = completeHistory(h, evidence, now));
      out.set(k, c.history); notes.set(k, c.review);
    }
    return { completed: out, reviews: notes };
  }, [histories, rev]);
  const status = useMemo(() => (rev >= 0 ? known : new Map([...known].map(([k, s]) => [k, s === 'ready' ? 'loading' as const : s]))), [known, rev]);
  const matches = useMemo(() => {
    const wanted = new Set(signature ? signature.split(',') : []);
    const out: HistMatch[] = [];
    for (const [k, h] of completed) if (wanted.has(k)) out.push(...h.matches);
    return out;
  }, [completed, signature]);
  const pending = useMemo(() => [...status.entries()].filter(([k, s]) => s === 'loading' && signature.split(',').includes(k)).length, [status, signature]);
  return { histories: completed, status, errors, matches, pending, oldest, reviews };
}

/** Históricos guardados (acá o en la copia central). Lo que falte se informa en `missing` y solo se pide con `loadMissing`. */
export function useSavedHistories(keys: { leagueId: number; season: number }[], version = 0): HistoriesState & { missing: number; loadMissing: () => void } {
  const signature = useMemo(() => keys.map(k => historyKey(k.leagueId, k.season)).sort().join(','), [keys]);
  const [allowed, allow] = useState<string | null>(null);
  const hist = useHistories(keys, allowed === signature ? 'missing' : 'never', version);
  const missing = useMemo(() => signature.split(',').filter(k => hist.status.get(k) === 'missing').length, [hist.status, signature]);
  return { ...hist, missing, loadMissing: () => allow(signature) };
}

// ---------- cuotas, análisis y estadísticas (bajo demanda, persistidos por partido) ----------
type Entry<T> = { data: T; at: number };
/** `expired`: puede actualizarse. No significa que el dato esté mal ni que se vaya a borrar. */
export type Saved<T> = { data: T; at: number; expired: boolean };
/** Caché por partido: memoria → IndexedDB → copia central → backend, con un solo pedido en curso por partido.
 *  `accept`: si ya hay un registro, el nuevo solo lo reemplaza cuando devuelve true; si no, se conserva y se informa el error. */
function fixtureCache<T>(lane: 'odds' | 'scan' | 'stats', expires: (e: Entry<T>, id: number) => number, fetch: (id: number) => Promise<T>, accept: (prev: T, next: T) => boolean = () => true, onNew: (data: T) => void = () => undefined) {
  const mem = new Map<number, Entry<T>>();
  const fresh = (e: Entry<T> | null | undefined, id: number): e is Entry<T> => !!e && Date.now() < expires(e, id);
  const read = (id: number) => getValue<Entry<T> | null>('cache', `${lane}-${id}`, null).catch(() => null);
  const dated = (e: Entry<T>) => Date.parse((e.data as { updated_at?: string }).updated_at ?? '') || e.at;
  /** Versiones más nuevas en la copia central; quedan también en este navegador, con su fecha original. */
  async function newer(have: Map<number, Entry<T> | null>): Promise<Map<number, Entry<T>>> {
    const out = new Map<number, Entry<T>>();
    if (!have.size) return out;
    const docs = await centralRead([...have].map(([id, e]) => ({ key: `${lane}-${id}`, at: e?.data ? dated(e) : undefined })));
    for (const [id, prev] of have) {
      const doc = docs.get(`${lane}-${id}`);
      if (!doc || (prev?.data && !accept(prev.data, doc.value as T))) continue;
      const entry = { data: doc.value as T, at: doc.at };
      mem.set(id, entry); out.set(id, entry); onNew(entry.data); trace(lane, 'central');
      await setValue('cache', `${lane}-${id}`, entry).catch(() => undefined);
    }
    return out;
  }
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
          onNew(entry.data);
          if (Date.now() < expires(entry, id)) {
            mem.set(id, entry);
            await setValue('cache', `${lane}-${id}`, entry).catch(() => undefined);
          }
          return entry.data;
        } catch (error) { trace(lane, 'error'); throw error; }
      });
    },
    /** Lo guardado de estos partidos, acá o en la copia central, aunque haya vencido. Nunca consulta a API-Football ni borra.
     *  `first` recibe enseguida lo de este navegador cuando además hay que mirar la copia central. */
    async saved(ids: number[], first?: (own: Map<number, Saved<T>>) => void): Promise<Map<number, Saved<T>>> {
      const out = new Map<number, Saved<T>>(); const ask = new Map<number, Entry<T> | null>();
      const put = (id: number, e: Entry<T>) => out.set(id, { data: e.data, at: dated(e), expired: !fresh(e, id) });
      await Promise.all(ids.map(async id => {
        const e = mem.get(id) ?? await read(id);
        const own = e?.data ? e : null;
        if (own) put(id, own);
        if (!fresh(e, id)) ask.set(id, own);
      }));
      if (!ask.size) return out;
      first?.(new Map(out));
      for (const [id, e] of await newer(ask)) put(id, e);
      return out;
    },
    /** Lo ya guardado y vigente de estos partidos (acá o en la copia central), sin consultar a API-Football. */
    async restore(ids: number[], first?: (own: Map<number, T>) => void): Promise<Map<number, T>> {
      const out = new Map<number, T>(); const ask = new Map<number, Entry<T> | null>();
      await Promise.all(ids.map(async id => {
        const m = mem.get(id);
        if (fresh(m, id)) { out.set(id, m.data); return; }
        const e = await read(id);
        if (fresh(e, id)) { mem.set(id, e); out.set(id, e.data); return; }
        ask.set(id, ([e, m] as (Entry<T> | null | undefined)[]).find(x => x?.data) ?? null);
      }));
      if (!ask.size) return out;
      first?.(new Map(out));
      for (const [id, e] of await newer(ask)) if (fresh(e, id)) out.set(id, e.data);
      return out;
    },
  };
}

// El proveedor actualiza las cuotas prematch cada 3 horas; el backend informa cuándo vence cada una.
const ODDS_TTL = 3 * 3600_000;
const DAY = 24 * 3600_000;
const SPAN = 3 * 3600_000; // del inicio a un resultado final publicado
const RECHECK = 3 * DAY;
const SETTLED = new Set(['FT', 'AET', 'PEN', 'AWD', 'WO', 'CANC', 'ABD', 'PST']);
const friendly = (r: { league_type: string | null; league_name: string | null }) => r.league_type?.toLowerCase() === 'friendly' || !!r.league_name?.toLowerCase().includes('friendl');
/**
 * Hasta cuándo un análisis no puede cambiar (Infinity = definitivo). Su muestra son partidos ANTERIORES al analizado,
 * así que no vence por reloj: solo cambia si termina uno de los que estaban pendientes al calcularlo.
 * Misma regla que el servidor (central_cache.analysis_fresh_until).
 */
export function scannerExpiry(a: RealAnalysis, at: number, kickoff: number | undefined): number {
  const done = Date.parse(a.updated_at) || at;
  if (kickoff == null || !Number.isFinite(kickoff)) return done + DAY;
  if (done >= kickoff) return Infinity;
  // Terminado hace más de 7 días: el servidor ya quitó el detalle técnico. Su muestra no puede cambiar: no se ofrece recalcular.
  if (!a.audit) return Date.now() > kickoff + SPAN + 7 * DAY ? Infinity : done + DAY;
  const pending = a.audit.filter(r => r.fixture_id !== a.fixture_id && !SETTLED.has(r.status ?? '') && !friendly(r))
    .map(r => Date.parse(r.date ?? '')).filter(t => t < kickoff).map(t => t + SPAN);
  const coming = pending.filter(t => t > done);
  if (coming.length) return Math.min(...coming, done + RECHECK);
  if (pending.length) return done + DAY; // ya debería haber terminado y el proveedor todavía no lo informaba
  return kickoff - done <= RECHECK ? Infinity : done + RECHECK;
}
/** Fecha para mostrar junto a un análisis guardado: si puede actualizarse o si tiene más de un día. */
export const savedDate = (s: Saved<RealAnalysis> | undefined): string | null => (s && (s.expired || Date.now() - s.at > DAY) ? s.data.updated_at : null);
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
const scans = fixtureCache<RealAnalysis>('scan', (e, id) => scannerExpiry(e.data, e.at, kickoffs.get(id)), id => realApi.analysis(id), isAnalysisComplete, a => { evidence.addScan(a); evidenceChanged(); });
// Las estadísticas pendientes del proveedor no se guardan: se vuelven a pedir.
const stats = fixtureCache<RealFixtureStats>('stats', (e, id) => (e.data.teams.some(t => t.availability_status === 'pending') ? 0 : (kickoffs.get(id) ?? Infinity) <= e.at ? Infinity : e.at + DAY), id => realApi.stats(id));

export const loadOdds = odds.load;
export const cachedOdds = odds.peek;
/** Cuotas guardadas aunque hayan vencido: solo como último precio conocido, nunca como el actual. */
export const savedOdds = odds.saved;
export const restoreOdds = odds.restore;
/** Análisis del Escáner (7 criterios). */
export const loadScanner = scans.load;
export const cachedScanner = scans.peek;
export const restoreScanners = scans.restore;
/** Análisis guardados, también los que pueden actualizarse (con `expired`): se muestran con su fecha, sin consultar. */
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

/** Qué hay guardado de un plan de jornada, acá o en la copia central (vigente o vencido). No consulta a API-Football. */
export async function inspectPlan(plan: DayPlan): Promise<SavedState> {
  const own = await Promise.all(plan.histories.map(async h => [historyKey(h.leagueId, h.season), await savedHistory(h.leagueId, h.season)] as const));
  const rest = own.filter(([, h]) => !h || !fresh(h)).map(([k]) => k);
  if (rest.length) await centralHistories(rest);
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
