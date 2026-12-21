// Actualización del histórico bajo demanda: un único servicio para 1 GOL, FAVORITOS y TENDENCIAS.
// Solo se consulta a API-Football cuando el usuario lo pide y confirma la estimación; mostrar una fila o abrir una
// pestaña no consulta nada. El servidor decide el costo, comprueba la cuota (con la reserva de 2.000 consultas para el
// resto de BET PRACTICE) y guarda en la copia compartida solo los HT verificados, por fixture. Únicamente para partidos
// que todavía no empezaron. El resultado de cada consulta se muestra en pantalla y no se guarda en ningún lado.
import { REAL_API_BASE, RealApiError } from '../realApi';
import type { StreakGap } from './completeHistory';
import { adoptHistory, locateMatch, type RawHistory } from './data';
import { isUpcoming } from './filters';

export type RefreshSide = { side: 'Local' | 'Visitante'; team: number; name: string; gap: StreakGap };
export type RefreshTarget = { fixtureId: number; kickoff: string; /** Estado del proveedor. */ status: string; leagueId: number | null; season: number | null; home: { id: number | null; name: string }; away: { id: number | null; name: string } };
type Wanted = { id: number; home_id: number | null; away_id: number | null; date: string };
export type RefreshBody = { league: number; season: number; fixture_id: number; kickoff: string; teams: number[]; ids: Wanted[]; sequence_teams: number[] };
export type RefreshPlan = {
  key: string; items: { id: number; state: 'ht_faltante' | 'ausente' | 'ya_verificado' | 'conflicto'; date: string | null }[]; need: number[];
  sequence_teams: number[]; requests: number; available: number; reserve: number; usable: number; allowed: boolean; last_valid: Record<string, string | null>;
};
/** Qué pasó con cada partido consultado (o con los últimos partidos de un equipo). Es temporal: solo para la pantalla. */
export const MESSAGES = {
  recuperado: 'HISTÓRICO ACTUALIZADO Y SINCRONIZADO',
  ya_verificado: 'HISTÓRICO SIN CAMBIOS',
  ht_no_disponible: 'CONSULTA REALIZADA — HT NO DISPONIBLE',
  no_devuelto: 'FIXTURE NO DEVUELTO POR EL PROVEEDOR',
  no_finalizado: 'PARTIDO TODAVÍA NO FINALIZADO',
  discrepancia: 'CONFLICTO DE IDENTIFICACIÓN',
  conflicto: 'CONFLICTO DE IDENTIFICACIÓN',
  error_consulta: 'ERROR DE CONSULTA',
  cuota_insuficiente: 'CONSULTA NO EJECUTADA — CUOTA INSUFICIENTE',
  no_ejecutada: 'CONSULTA NO EJECUTADA',
} as const;
export type Outcome = keyof typeof MESSAGES;
type Score = { home: number; away: number } | null;
export type FixtureResult = { id: number | null; team?: number; result: Outcome; home?: string | null; away?: string | null; status?: string | null; ft?: Score; ht?: Score };
/** Encabezado de la operación: si se guardó un HT, eso; si no, lo que más atención pide. */
const HEADLINE: Outcome[] = ['recuperado', 'cuota_insuficiente', 'error_consulta', 'no_ejecutada', 'conflicto', 'discrepancia', 'no_finalizado', 'no_devuelto', 'ht_no_disponible'];
export function headline(results: RefreshResult[]): string {
  const seen = new Set(results.flatMap(r => r.results.map(x => x.result)));
  return MESSAGES[HEADLINE.find(o => seen.has(o)) ?? 'ya_verificado'];
}
export type RefreshResult = {
  requests_used: number; requests_planned: number; outcomes: Record<string, string>; recovered: number[]; still_missing: number[];
  conflicts: number[]; already_verified: number[]; last_valid_before: Record<string, string | null>; last_valid_after: Record<string, string | null>;
  error: { code: string; message: string } | null; quota_before: { available: number; reserve: number; usable: number } | null;
  quota_after: { available: number; reserve: number; usable: number } | null; document: RawHistory | null;
  /** Solo si el servidor escribió un HT verificado; recibir la copia no es guardar. */ synced: boolean;
  results: FixtureResult[];
};
/** Partidos del aviso que no son de esta competición: no están en su histórico (los usa el análisis del Escáner). */
export type Outside = { id: number; date: string };
/** El partido a analizar, tal como lo muestran las tres pantallas. */
export const refreshTarget = (fx: { id: number; date: string; status: { short: string }; league_id?: number | null; league_season?: number | null; home_team: { id: number | null; name: string }; away_team: { id: number | null; name: string } }): RefreshTarget => ({
  fixtureId: fx.id, kickoff: fx.date, status: fx.status.short, leagueId: fx.league_id ?? null, season: fx.league_season ?? null,
  home: { id: fx.home_team.id, name: fx.home_team.name }, away: { id: fx.away_team.id, name: fx.away_team.name },
});
/** Solo partidos «por jugar» (la misma regla del filtro Por jugar): nunca en juego, terminados, aplazados ni cancelados. */
export const canRefresh = (t: RefreshTarget, now = Date.now()) => isUpcoming(t.status, t.kickoff, now);
export type Prepared = { bodies: RefreshBody[]; outside: Outside[] };

/**
 * Qué falta exactamente, por temporada de la competición del partido. Cada partido sin HT verificable del aviso se pide
 * por su ID (con los equipos y la fecha esperados); un equipo con días sin ninguna lista guardada pide además sus últimos
 * partidos de la competición. Lo que no se puede ubicar en esta competición queda en `outside`, sin consultas.
 */
export function prepareRefresh(target: RefreshTarget, sides: RefreshSide[], locate = locateMatch): Prepared {
  const bodies = new Map<number, RefreshBody>(); const outside: Outside[] = [];
  const { leagueId, season } = target;
  if (leagueId == null || season == null) return { bodies: [], outside: sides.flatMap(s => s.gap.unresolved) };
  const teams = [target.home.id, target.away.id].filter((t): t is number => t != null);
  const body = (s: number) => {
    let b = bodies.get(s);
    if (!b) bodies.set(s, b = { league: leagueId, season: s, fixture_id: target.fixtureId, kickoff: target.kickoff, teams, ids: [], sequence_teams: [] });
    return b;
  };
  for (const s of sides) {
    for (const m of s.gap.unresolved) {
      const at = locate(leagueId, m.id);
      if (!at) { if (!outside.some(o => o.id === m.id)) outside.push(m); continue; }
      const b = body(at.season);
      if (!b.ids.some(w => w.id === m.id)) b.ids.push({ id: m.id, home_id: at.home_id, away_id: at.away_id, date: at.date });
    }
    if (s.gap.uncovered && !body(season).sequence_teams.includes(s.team)) body(season).sequence_teams.push(s.team);
  }
  return { bodies: [...bodies.values()].filter(b => b.ids.length || b.sequence_teams.length), outside };
}

/** El servidor no ejecutó lo pedido y dice por qué. */
class Refused extends RealApiError {
  constructor(readonly code: string, message: string, kind: ConstructorParameters<typeof RealApiError>[1]) { super(message, kind); }
}
const NO_QUOTA = new Set(['quota_reserved', 'quota_unknown']);
/** Una temporada que no llegó a completarse: se informa sin perder lo que ya se guardó en las otras. */
function failed(plan: RefreshPlan, x: unknown): RefreshResult {
  const result: Outcome = !(x instanceof Refused) ? 'error_consulta' : NO_QUOTA.has(x.code) ? 'cuota_insuficiente' : 'no_ejecutada';
  return {
    requests_used: 0, requests_planned: plan.requests, outcomes: {}, recovered: [], still_missing: [], conflicts: [], already_verified: [],
    last_valid_before: plan.last_valid, last_valid_after: plan.last_valid, error: { code: result, message: (x as Error).message },
    quota_before: null, quota_after: null, document: null, synced: false,
    results: [...plan.need.map(id => ({ id, result })), ...plan.sequence_teams.map(team => ({ id: null, team, result }))],
  };
}

async function post<T>(path: string, body: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(new URL(`${REAL_API_BASE}/api/v1/betpractice/history-refresh${path}`), {
      method: 'POST', credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(90_000),
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
  } catch { throw new RealApiError('No se pudo conectar con el servidor.', 'connection'); }
  const data = await r.json().catch(() => null) as (T & { detail?: { code?: string; message?: string } }) | null;
  if (!r.ok) {
    const message = data?.detail?.message ?? (r.status === 401 || r.status === 403 ? 'Solo las cuentas propietarias pueden actualizar históricos.' : `El servidor respondió con estado ${r.status}.`);
    throw new Refused(data?.detail?.code ?? '', message, r.status === 429 ? 'rate_limit' : r.status === 401 || r.status === 403 ? 'unauthorized' : 'provider');
  }
  if (!data || typeof data !== 'object') throw new RealApiError('El servidor devolvió una respuesta inválida.', 'provider');
  return data;
}

// ---------- quién ve el botón ----------
// Solo las cuentas propietarias, según la sesión verificada en el servidor. Esto solo decide si se muestra: cada ruta que
// consulta vuelve a comprobarlo y responde 403 a cualquier otra cuenta.
let allowedCache: boolean | null = null;
let allowedAsk: Promise<boolean> | null = null;
export const refreshAllowedNow = () => allowedCache;
export function noteRefreshAllowed(value: boolean | null) { allowedCache = value; allowedAsk = null; }
export function refreshAllowed(): Promise<boolean> {
  if (allowedCache !== null) return Promise.resolve(allowedCache);
  return allowedAsk ??= fetch(new URL(`${REAL_API_BASE}/api/v1/betpractice/history-refresh/allowed`), { credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(15_000) })
    .then(r => (r.ok ? r.json() as Promise<{ allowed?: boolean }> : { allowed: false }))
    .then(b => (allowedCache = b.allowed === true))
    .catch(() => { allowedAsk = null; return false; }); // sin conexión: se vuelve a preguntar la próxima vez
}

/** Estimación: no consulta a API-Football. */
export const planRefresh = (bodies: RefreshBody[]) => Promise.all(bodies.map(b => post<RefreshPlan>('/plan', b)));

/**
 * Ejecuta lo confirmado, en orden: consulta, validación y guardado en el servidor; después la copia compartida queda
 * también en este navegador y las pantallas abiertas recalculan con ella. Si una temporada falla, las demás siguen.
 */
export async function runRefresh(bodies: RefreshBody[], plans: RefreshPlan[]): Promise<RefreshResult[]> {
  const out: RefreshResult[] = [];
  for (const [i, b] of bodies.entries()) {
    let r: RefreshResult;
    try { r = await post<RefreshResult>('/run', { ...b, confirmed_requests: plans[i].requests }); } catch (x) { out.push(failed(plans[i], x)); continue; }
    if (r.document) await adoptHistory(r.document);
    out.push(r);
  }
  return out;
}

// ---------- último resultado por partido ----------
// Solo en memoria, para verlo en las tres pantallas: se pierde al recargar y no se envía a ningún lado.
export type RefreshReport = { headline: string; results: RefreshResult[]; outside: Outside[]; teams: { team: number; name: string }[] };
const reports = new Map<number, RefreshReport>();
const listeners = new Set<() => void>();
export const reportFor = (fixtureId: number) => reports.get(fixtureId) ?? null;
export function saveReport(fixtureId: number, report: RefreshReport) { reports.set(fixtureId, report); for (const f of listeners) f(); }
export function onReports(f: () => void) { listeners.add(f); return () => { listeners.delete(f); }; }
