// Copia central (SQLite persistente en el servidor), compartida por todas las sesiones de BET PRACTICE.
// Orden de lectura: memoria → IndexedDB → copia central → API-Football. Nada de este módulo consulta a API-Football.
// Con un servidor anterior (sin estos endpoints) todo sigue funcionando solo con el navegador.
import { getValue, setValue } from '../storage';
import { REAL_API_BASE, RealApiError } from '../realApi';

const BASE = `${REAL_API_BASE}/api/v1/betpractice/central`;
/** Versión del cálculo de las siete frecuencias. Debe coincidir con la del servidor (central_cache.METHODOLOGY). */
export const METHODOLOGY = 'ht05-7f-1';
const MAX_KEYS = 1000;
/** Lo ya preguntado sin novedad no se vuelve a preguntar por este tiempo. */
const RECHECK = 5 * 60_000;

type Meta = { home_team_id?: number | null; away_team_id?: number | null; league_id?: number | null; season?: number | null; kickoff?: number | null };
type WireItem = { key: string; at: number; checksum: string; gz: string; fresh: boolean; final: boolean };
export type CentralDoc = { value: unknown; /** Fecha original del dato (ms). */ at: number };
export type CentralSummary = {
  methodology: string; can_write: boolean;
  kinds: Record<string, { count: number; bytes: number; stale: number; oldest: string | null; last_update: string | null; from_browser: number }>;
};

// ---------- formato ----------
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha256 = async (bytes: Uint8Array<ArrayBuffer>) => hex(await crypto.subtle.digest('SHA-256', bytes));
const pipe = async (bytes: Uint8Array<ArrayBuffer>, through: ReadableWritablePair) =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(through as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer());
const fromBase64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const toBase64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };

// ---------- red ----------
/** null = sin sondear; false = el servidor no tiene copia central (versión anterior). */
let supported: boolean | null = null;
let pausedUntil = 0;

async function call<T>(path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(new URL(`${BASE}${path}`), {
      method: body === undefined ? 'GET' : 'POST', credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(30_000),
      headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch { throw new RealApiError('No se pudo conectar con la copia central.', 'connection'); }
  if (response.status === 404 || response.status === 405) { supported = false; throw new RealApiError('El servidor todavía no tiene copia central.', 'provider'); }
  if (!response.ok) {
    const retry = Number(response.headers.get('Retry-After'));
    throw new RealApiError(`La copia central respondió con estado ${response.status}.`, response.status === 429 ? 'rate_limit' : response.status === 401 || response.status === 403 ? 'unauthorized' : 'provider', retry > 0 ? retry : null);
  }
  const data = await response.json().catch(() => null) as T | null;
  if (!data || typeof data !== 'object') throw new RealApiError('La copia central devolvió una respuesta inválida.', 'provider');
  supported = true;
  return data;
}

// ---------- lectura ----------
const asked = new Map<string, number>();
let canWrite = false;
/** ¿Esta sesión puede subir a la copia central? Lo decide el servidor; acá solo evita intentos inútiles. */
export const setCentralWriter = (allowed: boolean) => { canWrite = allowed; };

async function decode(item: WireItem): Promise<unknown> {
  const bytes = await pipe(fromBase64(item.gz), new DecompressionStream('gzip'));
  if (await sha256(bytes) !== item.checksum) throw new Error('huella distinta');
  const value = JSON.parse(new TextDecoder().decode(bytes));
  if (!item.key.startsWith('real-fixtures-')) return value;
  return { items: value.items, updatedAt: value.updated_at, expiresAt: Date.parse(value.expires_at ?? '') || item.at * 1000 + 60_000 };
}

/** Lo que la copia central tiene más nuevo que lo de este navegador (`at`: fecha de la copia propia, ms).
 *  Nunca falla: sin servidor, sin sesión o con una copia dañada, sigue valiendo lo del navegador. */
export async function centralRead(wanted: { key: string; at?: number }[]): Promise<Map<string, CentralDoc>> {
  const out = new Map<string, CentralDoc>();
  const now = Date.now();
  if (supported === false || now < pausedUntil) return out;
  const want = new Map(wanted.filter(w => !(now - (asked.get(w.key) ?? -Infinity) < RECHECK)).map(w => [w.key, w.at]));
  let left = [...want.keys()];
  try {
    while (left.length) {
      const keys = left.slice(0, MAX_KEYS);
      const have = Object.fromEntries(keys.flatMap(k => { const at = want.get(k); return at ? [[k, at / 1000]] : []; }));
      const r = await call<{ items: WireItem[]; missing: string[]; pending: string[]; same: string[] }>('/read', { keys, have });
      for (const item of r.items) {
        try { out.set(item.key, { value: await decode(item), at: item.at * 1000 }); } catch { /* copia dañada: como si no estuviera */ }
        asked.set(item.key, now);
      }
      for (const k of [...r.missing, ...r.same]) asked.set(k, now);
      const pending = new Set(r.pending);
      if (pending.size >= keys.length) break; // sin avance
      left = [...keys.filter(k => pending.has(k)), ...left.slice(MAX_KEYS)];
    }
  } catch { pausedUntil = Date.now() + 30_000; }
  return out;
}

/** Vuelve a preguntar estas claves aunque se hayan consultado hace poco (una corrección compartida las cambió). */
export const centralForget = (keys: string[]) => { for (const k of keys) asked.delete(k); };

/** ¿La última lectura falló y está en pausa? Entonces «no vino» no significa «no existe». Solo informa. */
export const centralPaused = () => Date.now() < pausedUntil;

export const centralSummary = () => call<CentralSummary>('/summary');

/** Cuotas de una jornada: si el servidor tiene habilitada la consulta agrupada, las prepara con menos consultas. */
export async function prefetchOdds(date: string, fixtureIds: number[]): Promise<void> {
  if (!fixtureIds.length || supported === false) return;
  await fetch(new URL(`${REAL_API_BASE}/api/v1/betpractice/odds/prefetch`), {
    method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ date, fixture_ids: fixtureIds }), signal: AbortSignal.timeout(60_000),
  }).catch(() => undefined); // solo ahorra: sin esto las cuotas se piden de a una, como siempre
}

// ---------- subida (solo propietario, a pedido) ----------
/** Registros deportivos. Favoritos, presets, ajustes, apuestas y contadores no se sincronizan nunca. */
const KINDS: [string, RegExp, string][] = [
  ['fixtures', /^real-fixtures-\d{4}-\d\d-\d\d$/, 'Jornadas'], ['scan', /^scan-\d+$/, 'Análisis de las siete frecuencias'], ['comp', /^comp-\d+$/, 'Porcentajes de misma competición'],
  ['hist', /^hist:\d+:20\d\d$/, 'Históricos por liga'], ['odds', /^odds-\d+$/, 'Cuotas'], ['stats', /^stats-\d+$/, 'Estadísticas por equipo'], ['leagues', /^leagues$/, 'Ligas'],
];
export const KIND_LABELS: Record<string, string> = Object.fromEntries(KINDS.map(([k, , label]) => [k, label]));
export const kindOfKey = (key: string) => KINDS.find(([, re]) => re.test(key))?.[0] ?? null;

type Listed = { id: number; date: string; league_id?: number | null; league_season?: number | null; home_team: { id: number | null }; away_team: { id: number | null } };
type Loose = { updated_at?: string; updatedAt?: string; expiresAt?: number; items?: Listed[]; data?: Loose; at?: number };
export type Packed = { key: string; text: string; at: number; meta: Meta };

/** El registro tal como está en el navegador, con su fecha original. null = vacío o sin fecha. */
export function pack(key: string, value: unknown, fixtures: Map<number, Listed>): Packed | null {
  const kind = kindOfKey(key); const v = value as Loose | null;
  if (!kind || !v || typeof v !== 'object') return null;
  if (kind === 'fixtures' && !v.items?.length) return null; // una fecha sin partidos no aporta nada
  const perMatch = kind === 'scan' || kind === 'odds' || kind === 'stats' || kind === 'comp';
  const body = kind === 'fixtures' ? { items: v.items, updated_at: v.updatedAt, expires_at: v.expiresAt ? new Date(v.expiresAt).toISOString() : null } : perMatch ? v.data : v;
  const at = Date.parse((body as Loose | undefined)?.updated_at ?? '') || v.at;
  if (!body || !at) return null;
  const f = perMatch ? fixtures.get(Number(key.split('-')[1])) : undefined;
  return {
    key, at, text: JSON.stringify(body),
    meta: f ? { home_team_id: f.home_team.id, away_team_id: f.away_team.id, league_id: f.league_id, season: f.league_season, kickoff: Date.parse(f.date) / 1000 } : {},
  };
}

export type SyncPlan = { total: number; byKind: Record<string, { local: number; upload: number; present: number }>; upload: string[]; undated: number };
export type SyncResult = { uploaded: number; verified: number; kept: number; rejected: Record<string, number>; pending: string[] };
type Progress = (done: number, total: number) => void;

const chunks = <T,>(list: T[], n: number) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
const read = (key: string) => getValue<unknown>('cache', key, null);
const utf8 = (s: string) => new TextEncoder().encode(s);

async function patient<T>(task: () => Promise<T>): Promise<T> {
  for (let tries = 0; ; tries++) {
    try { return await task(); } catch (e) {
      const limited = e instanceof RealApiError && e.kind === 'rate_limit';
      const offline = e instanceof RealApiError && e.kind === 'connection';
      if (!(limited || offline) || tries >= (limited ? 8 : 4)) throw e;
      await new Promise(r => setTimeout(r, ((limited && (e as RealApiError).retryAfter) || Math.min(15, 2 * (tries + 1))) * 1000));
    }
  }
}

async function listed(keys: string[]): Promise<Map<number, Listed>> {
  const out = new Map<number, Listed>();
  for (const key of keys.filter(k => kindOfKey(k) === 'fixtures')) for (const f of ((await read(key)) as Loose | null)?.items ?? []) out.set(f.id, f);
  return out;
}

/** Compara los registros del navegador con la copia central. Solo lee. */
export async function planSync(keys: string[], onProgress: Progress = () => undefined): Promise<SyncPlan> {
  const order = KINDS.map(([k]) => k);
  const mine = keys.filter(kindOfKey).sort((a, b) => order.indexOf(kindOfKey(a)!) - order.indexOf(kindOfKey(b)!)); // primero las jornadas: dan fecha y equipos a lo demás
  const fixtures = await listed(mine);
  const plan: SyncPlan = { total: mine.length, byKind: {}, upload: [], undated: 0 };
  let done = 0;
  for (const part of chunks(mine, 200)) {
    const items: { key: string; checksum: string; at: number }[] = [];
    for (const key of part) {
      const p = pack(key, await read(key), fixtures);
      if (!p) plan.undated++;
      else items.push({ key, checksum: await sha256(utf8(p.text)), at: p.at / 1000 });
    }
    const { states } = items.length ? await patient(() => call<{ states: Record<string, string> }>('/inventory', { items })) : { states: {} as Record<string, string> };
    for (const { key } of items) {
      const row = (plan.byKind[kindOfKey(key)!] ??= { local: 0, upload: 0, present: 0 });
      row.local++;
      if (states[key] === 'missing' || states[key] === 'older_here') { row.upload++; plan.upload.push(key); } else row.present++;
    }
    onProgress(done += part.length, mine.length);
  }
  return plan;
}

/** Sube lo que falta y comprueba que la copia central quedó igual. Lo del navegador no se modifica ni se borra. */
export async function runSync(upload: string[], allKeys: string[], onProgress: Progress = () => undefined, signal?: AbortSignal): Promise<SyncResult> {
  const fixtures = await listed(allKeys);
  const result: SyncResult = { uploaded: 0, verified: 0, kept: 0, rejected: {}, pending: [] };
  let batch: (Omit<Packed, 'text'> & { checksum: string; gz: string })[] = []; let size = 0; let done = 0;
  const flush = async () => {
    if (!batch.length) return;
    const items = batch; batch = []; size = 0;
    const { results } = await patient(() => call<{ results: Record<string, string> }>('/import', { items }));
    const sent = items.filter(i => results[i.key] === 'stored' || results[i.key] === 'updated' || results[i.key] === 'same');
    for (const i of items) {
      const r = results[i.key] ?? 'sin_respuesta';
      if (r.startsWith('kept')) result.kept++; // la copia central ya tenía uno más nuevo o más completo
      else if (!sent.includes(i)) { const why = r.replace('rejected:', ''); result.rejected[why] = (result.rejected[why] ?? 0) + 1; }
    }
    result.uploaded += sent.length;
    if (sent.length) {
      const { states } = await patient(() => call<{ states: Record<string, string> }>('/inventory', { items: sent.map(({ key, checksum, at }) => ({ key, checksum, at })) }));
      for (const i of sent) if (states[i.key] === 'same') result.verified++; else result.pending.push(i.key);
    }
    onProgress(done += items.length, upload.length);
  };
  for (const key of upload) {
    if (signal?.aborted) break;
    const p = pack(key, await read(key), fixtures);
    if (!p) { done++; continue; }
    const bytes = utf8(p.text);
    const gz = toBase64(await pipe(bytes, new CompressionStream('gzip')));
    if (batch.length >= 25 || (batch.length && size + gz.length > 1_500_000)) await flush();
    batch.push({ key, at: p.at / 1000, meta: p.meta, checksum: await sha256(bytes), gz });
    size += gz.length;
  }
  await flush();
  return result;
}

// ---------- porcentajes de misma competición (los calcula el navegador) ----------
export type CompetitionSnapshot = {
  fixture_id: number; methodology: string; league_id: number | null; seasons: number[]; calculated_at: string; updated_at: string; average: number | null;
  values: { key: string; n: number; hits: number; size: number; fixtures: number[] }[];
  histories: { key: string; saved_at: string }[];
};
/** Archiva en este navegador el resultado calculado (con los partidos usados) y, con sesión de propietario, también en la copia central. */
export async function archiveCompetition(snaps: CompetitionSnapshot[], fixtures: Listed[]): Promise<void> {
  const changed: string[] = [];
  const same = (a: CompetitionSnapshot, b: CompetitionSnapshot) => JSON.stringify(a.values) === JSON.stringify(b.values);
  // Lo que este navegador no tiene puede estar ya en la copia central: se adopta con su fecha original en lugar de rehacerlo.
  const local = new Map<string, { data: CompetitionSnapshot } | null>();
  for (const s of snaps) local.set(`comp-${s.fixture_id}`, await getValue<{ data: CompetitionSnapshot } | null>('cache', `comp-${s.fixture_id}`, null));
  const unknown = [...local].filter(([, v]) => !v).map(([key]) => key);
  for (const [key, doc] of await centralRead(unknown.map(key => ({ key })))) {
    const found = { data: doc.value as CompetitionSnapshot, at: doc.at };
    await setValue('cache', key, found);
    local.set(key, found);
  }
  for (const s of snaps) {
    const key = `comp-${s.fixture_id}`;
    const old = local.get(key);
    if (!old && supported !== false && !asked.has(key)) continue; // sin respuesta de la copia central: no se arriesga su fecha original
    if (old && (same(old.data, s) || total(s) < total(old.data))) continue; // igual o con menos datos: queda el anterior
    await setValue('cache', key, { data: s, at: Date.parse(s.updated_at) });
    changed.push(key);
  }
  if (!changed.length || !canWrite || supported === false) return;
  const byId = new Map(fixtures.map(f => [f.id, f]));
  const items = await Promise.all(changed.map(async key => {
    const p = pack(key, await read(key), byId)!; const bytes = utf8(p.text);
    return { key, at: p.at / 1000, meta: p.meta, checksum: await sha256(bytes), gz: toBase64(await pipe(bytes, new CompressionStream('gzip'))) };
  }));
  for (const part of chunks(items, 25)) await patient(() => call('/import', { items: part }));
}
const total = (s: CompetitionSnapshot) => s.values.reduce((n, v) => n + v.n, 0);
