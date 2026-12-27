// Apuestas simuladas automáticas (Over 0.5 HT, cuotas en vivo de API-Football). Todo lo calcula y guarda el servidor:
// esta página solo lee. Leer nunca consulta a API-Football; las consultas las hace un único vigilante del servidor.
import { REAL_API_BASE } from '../realApi';

export type SimState = 'EN OBSERVACIÓN' | 'APOSTADA' | 'GANADA' | 'PERDIDA' | 'NO APOSTADA' | 'PENDIENTE' | 'ANULADA';
export type SimObservation = { at: string; update: string | null; odd: string | null; minute: number | null; score: string | null; period: string | null; suspended: boolean | null; reason: string };
/** Ficha de entrada y de liquidación que guarda el servidor, una sola vez por operación. */
export type SimCheck = { condicion: string; exigido: string | boolean; observado: string | number | boolean | null; cumple: boolean };
export type SimEntryTrace = {
  fixture_id: number; fuente: string; endpoint: string; parametros: { bet: number }; mercado_id: number | null; mercado_nombre: string | null;
  seleccion: string; cuota: string | null; casa: string; observada_at: string | null; recibida_at: string; antiguedad_segundos: number | null;
  minuto: number | null; reloj: string | null; marcador: string | null; estado_partido: string | null; seleccion_suspendida: boolean | null;
  evento: { detenido: boolean | null; bloqueado: boolean | null; finalizado: boolean | null };
  validacion: { resultado: string; favorito_activo: boolean; condiciones: SimCheck[] };
};
export type SimSettlementTrace = {
  fixture_id: number; fuente: string; endpoint: string; parametro: string; campo: string; marcador_ht: string | null;
  estado_partido: string; consultado_at: string; resultado: string; neto: string;
};
export type SimAlert = { state: 'PENDIENTE' | 'ENVIANDO' | 'ENVIADA' | 'AMBIGUA' | 'FALLIDA'; attempts: number; next_at: string | null; message_id: number | null; http_status: number | null; last_error: string | null; updated_at: string };
export type SimStep = { at: string; kind: string; detail: Record<string, unknown> };
export type SimWatcherStatus = {
  status: 'ACTIVADO' | 'DESACTIVADO' | 'PAUSADO POR LÍMITE DE CONSULTAS' | 'PAUSADO POR RESERVA DE CUOTA' | 'CON ERROR DE CONEXIÓN';
  detail: string; last_at: string | null; next_at: string | null; watching: number; held: number;
};
export type SimOperation = {
  fixture_id: number; home: string | null; away: string | null; competition: string | null; country: string | null; kickoff: string;
  market: string; source: string; bookmaker: { id?: number; name?: string } | null; state: SimState; active: boolean; created_at: string;
  entry_odd: string | null; entry_minute: number | null; entry_clock: string | null; entry_score: string | null;
  entry_observed_at: string | null; entry_received_at: string | null; entry_suspended: number | null;
  stake: string | null; units: string | null; ht_home: number | null; ht_away: number | null; profit: string | null;
  settled_at: string | null; reason: string | null; last_observation: SimObservation | null;
  entry_trace?: SimEntryTrace | null; settlement_trace?: SimSettlementTrace | null;
  alert?: SimAlert | null; transitions?: SimStep[];
};
export type SimMetrics = {
  bets: number; won: number; lost: number; open: number; pending: number; observing: number; no_bet: number; void: number;
  settled: number; hit_rate: string | null; profit: string; bank: string; roi: string | null; units: string; staked: string;
};
export type SimSummary = {
  enabled: boolean; source: string; market: string; bank_start: string; stake: string; unit: string; min_odd: string;
  settings: { poll_seconds: number; live_bet_id: number; daily_cap: number; quota_reserve: number; max_odds_age_seconds: number };
  activated_at: string | null; operations: SimOperation[]; evolution: { fixture_id: number; settled_at: string; profit: string; bank: string }[];
  metrics: SimMetrics; consumption: { today: number; total: number; by_endpoint: Record<string, number>; last_call_at: string | null };
  /** Desde el reinicio de FAVORITOS: operaciones, contadores y gráfico son de ese ciclo; bank, beneficio, unidades y apostado siguen completos. */
  cycle_started_at?: string; evolution_start?: string;
  watcher: { at: string; watching: number; poll_seconds: number } | null;
  watcher_status?: SimWatcherStatus; alerts?: { pending: number; sent: number; ambiguous: number; failed: number };
};
export type SimAnswer = { status: 'ok'; data: SimSummary } | { status: 'denied' } | { status: 'error'; message: string };

export const SOURCE_LABEL = 'API-FOOTBALL LIVE — CASA NO IDENTIFICADA';

export async function loadSimulated(signal?: AbortSignal): Promise<SimAnswer> {
  try {
    const r = await fetch(`${REAL_API_BASE}/api/v1/betpractice/simulated`, { credentials: 'include', cache: 'no-store', signal: signal ?? AbortSignal.timeout(10_000) });
    if ([401, 403, 404].includes(r.status)) return { status: 'denied' };
    if (!r.ok) return { status: 'error', message: `Estado ${r.status}` };
    const b = await r.json() as SimSummary;
    if (!b || !Array.isArray(b.operations) || !b.metrics) return { status: 'error', message: 'Respuesta no válida' };
    return { status: 'ok', data: b };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Sin conexión' };
  }
}

/** Qué ve cada cuenta en HISTORIAL. Solo si el servidor entregó el bank hay pestañas; cualquier otra cuenta ve su historial de siempre. */
export function historyMode(owner: boolean, view: 'auto' | 'fav') {
  return { tabs: owner, auto: owner && view === 'auto', own: !owner || view === 'fav' };
}

const text = (v: unknown) => (v == null || v === '' ? '—' : String(v));
/** Un paso de la operación, en palabras. */
export function stepText({ kind, detail: d }: SimStep): string {
  switch (kind) {
    case 'oportunidad_creada': return 'Se empezó a observar';
    case 'estado_oficial': return `Estado oficial: ${d.antes ? `${text(d.antes)} → ` : ''}${text(d.ahora)}`;
    case 'nuevo_horario': return 'El proveedor cambió el horario';
    case 'inicio_demorado': return `Comenzó más tarde de lo programado (minuto ${text(d.minuto)})`;
    case 'apuesta_registrada': return `Apuesta registrada a ${text(d.odd)} en el minuto ${text(d.minute)}`;
    case 'no_apostada': return `Cerrada sin apuesta: ${text(d.motivo)}`;
    case 'liquidada': return `${text(d.estado)} con HT ${text(d.ht)}`;
    case 'pendiente': return 'Pendiente del marcador oficial del descanso';
    case 'anulada': return `Anulada: partido ${text(d.status)}`;
    case 'quitado_de_favoritos': return 'Quitada de FAVORITOS';
    case 'consulta_abandonada': return 'Sin resultado oficial tras 48 h: se dejó de consultar';
    case 'alerta_telegram': return `Alerta ${text(d.estado)} (intento ${text(d.intento)})${d.error ? `: ${text(d.error)}` : ''}`;
    default: return kind;
  }
}

/** Las cuatro listas de la pantalla, sin mezclar: en juego (apostadas y pendientes), liquidadas, no apostadas y en observación. */
export function sections(ops: SimOperation[]) {
  const by = (...s: SimState[]) => ops.filter(o => s.includes(o.state));
  return {
    placed: by('APOSTADA'),
    pending: by('PENDIENTE'),
    settled: by('GANADA', 'PERDIDA', 'ANULADA').sort((a, b) => (b.settled_at ?? b.kickoff).localeCompare(a.settled_at ?? a.kickoff)),
    notPlaced: by('NO APOSTADA'),
    observing: by('EN OBSERVACIÓN').sort((a, b) => a.kickoff.localeCompare(b.kickoff)),
  };
}

/** Casa: solo si el proveedor la informó explícitamente en esa observación. */
export const houseOf = (o: SimOperation) => o.bookmaker?.name ? `${o.bookmaker.name} (informada por el proveedor)` : 'Casa no identificada';

export const usd = (v: string | number | null | undefined, sign = false) => {
  if (v == null || v === '') return '—';
  const n = Number(v);
  const s = Math.abs(n).toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${sign ? (n > 0 ? '+' : n < 0 ? '−' : '') : n < 0 ? '−' : ''}USD ${s}`;
};

export const htText = (o: SimOperation) => (o.ht_home != null && o.ht_away != null ? `${o.ht_home}-${o.ht_away}` : '—');
