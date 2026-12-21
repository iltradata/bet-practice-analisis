// Actualización del histórico bajo demanda: un único servicio para 1 GOL, FAVORITOS y TENDENCIAS.
// Solo se consulta a API-Football cuando el usuario lo pide y confirma la estimación; mostrar una fila o abrir una
// pestaña no consulta nada. El servidor decide el costo, comprueba la cuota (con la reserva de 2.000 consultas para el
// resto de BET PRACTICE) y guarda lo recuperado en la copia compartida, por fixture.
import { REAL_API_BASE, RealApiError } from '../realApi';
import type { StreakGap } from './completeHistory';
import { adoptHistory, locateMatch, type RawHistory } from './data';

export type RefreshSide = { side: 'Local' | 'Visitante'; team: number; name: string; gap: StreakGap };
export type RefreshTarget = { fixtureId: number; kickoff: string; leagueId: number | null; season: number | null; home: { id: number | null; name: string }; away: { id: number | null; name: string } };
type Wanted = { id: number; home_id: number | null; away_id: number | null; date: string };
export type RefreshBody = { league: number; season: number; fixture_id: number; kickoff: string; teams: number[]; ids: Wanted[]; sequence_teams: number[] };
export type RefreshPlan = {
  key: string; items: { id: number; state: 'ht_faltante' | 'ausente' | 'ya_verificado' | 'conflicto'; date: string | null }[]; need: number[];
  sequence_teams: number[]; requests: number; available: number; reserve: number; usable: number; allowed: boolean; last_valid: Record<string, string | null>;
};
export type RefreshResult = {
  status: RefreshStatus; requests_used: number; requests_planned: number; outcomes: Record<string, string>; recovered: number[]; still_missing: number[];
  conflicts: number[]; already_verified: number[]; last_valid_before: Record<string, string | null>; last_valid_after: Record<string, string | null>;
  error: { code: string; message: string } | null; quota_before: { available: number; reserve: number; usable: number } | null;
  quota_after: { available: number; reserve: number; usable: number } | null; document: RawHistory | null; synced: boolean;
};
export const STATUSES = ['HISTÓRICO ACTUALIZADO', 'ACTUALIZACIÓN PARCIAL', 'HISTÓRICO SIN CAMBIOS', 'HISTÓRICO NO ACTUALIZADO', 'CONFLICTO PENDIENTE DE VALIDACIÓN'] as const;
export type RefreshStatus = (typeof STATUSES)[number];
/** Partidos del aviso que no son de esta competición: no están en su histórico (los usa el análisis del Escáner). */
export type Outside = { id: number; date: string };
/** El partido a analizar, tal como lo muestran las tres pantallas. */
export const refreshTarget = (fx: { id: number; date: string; league_id?: number | null; league_season?: number | null; home_team: { id: number | null; name: string }; away_team: { id: number | null; name: string } }): RefreshTarget => ({
  fixtureId: fx.id, kickoff: fx.date, leagueId: fx.league_id ?? null, season: fx.league_season ?? null,
  home: { id: fx.home_team.id, name: fx.home_team.name }, away: { id: fx.away_team.id, name: fx.away_team.name },
});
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

async function post<T>(path: string, body: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(new URL(`${REAL_API_BASE}/api/v1/betpractice/history-refresh${path}`), {
      method: 'POST', credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(90_000),
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
  } catch { throw new RealApiError('No se pudo conectar con el servidor.', 'connection'); }
  const data = await r.json().catch(() => null) as (T & { detail?: { message?: string } }) | null;
  if (!r.ok) {
    const message = data?.detail?.message ?? (r.status === 401 || r.status === 403 ? 'Solo las cuentas propietarias pueden actualizar históricos.' : `El servidor respondió con estado ${r.status}.`);
    throw new RealApiError(message, r.status === 429 ? 'rate_limit' : r.status === 401 || r.status === 403 ? 'unauthorized' : 'provider');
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
    const r = await post<RefreshResult>('/run', { ...b, confirmed_requests: plans[i].requests });
    if (r.document) await adoptHistory(r.document);
    out.push(r);
  }
  return out;
}

/** Un solo estado para todas las temporadas actualizadas. */
export function overall(results: RefreshResult[]): RefreshStatus {
  const has = (s: RefreshStatus) => results.some(r => r.status === s);
  if (has('CONFLICTO PENDIENTE DE VALIDACIÓN')) return 'CONFLICTO PENDIENTE DE VALIDACIÓN';
  const good = has('HISTÓRICO ACTUALIZADO') || has('ACTUALIZACIÓN PARCIAL');
  if (good) return results.every(r => r.status === 'HISTÓRICO ACTUALIZADO') ? 'HISTÓRICO ACTUALIZADO' : 'ACTUALIZACIÓN PARCIAL';
  return has('HISTÓRICO NO ACTUALIZADO') ? 'HISTÓRICO NO ACTUALIZADO' : 'HISTÓRICO SIN CAMBIOS';
}

// ---------- último resultado por partido (se ve en las tres pantallas) ----------
export type RefreshReport = { at: number; status: RefreshStatus; results: RefreshResult[]; outside: Outside[]; teams: { team: number; name: string }[]; error?: string };
const reports = new Map<number, RefreshReport>();
const listeners = new Set<() => void>();
export const reportFor = (fixtureId: number) => reports.get(fixtureId) ?? null;
export function saveReport(fixtureId: number, report: RefreshReport) { reports.set(fixtureId, report); for (const f of listeners) f(); }
export function onReports(f: () => void) { listeners.add(f); return () => { listeners.delete(f); }; }
