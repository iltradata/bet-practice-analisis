// Trazabilidad de datos en este navegador: de dónde salió cada lectura del día.
//   cache = copia de este navegador · central = copia central del servidor (sin consultar a API-Football)
//   missing = no estaba · expired = estaba vencida · manual = actualización pedida
//   error = la consulta falló · stale = se mostró una copia vencida porque la consulta falló.
// missing + expired + manual = pedidos al backend propio; cuántos llegaron a API-Football lo informa el backend (/cache-stats).
import { getValue, setValue } from '../storage';

export type TraceKind = 'cache' | 'central' | 'missing' | 'expired' | 'manual' | 'error' | 'stale';
export type TraceLane = 'fixtures' | 'history' | 'scan' | 'odds' | 'stats' | 'leagues';
export type Trace = { day: string; counts: Partial<Record<TraceLane, Partial<Record<TraceKind, number>>>> };
export const LANE_LABELS: Record<TraceLane, string> = {
  fixtures: 'Partidos del día', history: 'Históricos por liga', scan: 'Análisis del Escáner', odds: 'Cuotas', stats: 'Estadísticas por equipo', leagues: 'Ligas',
};

const today = () => new Date().toISOString().slice(0, 10);
let current: Trace = { day: today(), counts: {} };
let restored: Promise<void> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

/** Suma lo guardado hoy en aperturas anteriores (una sola vez). */
function restore() {
  return (restored ??= getValue<Trace | null>('cache', 'trace', null).then(saved => {
    if (!saved || saved.day !== current.day) return;
    for (const [lane, kinds] of Object.entries(saved.counts)) for (const [kind, n] of Object.entries(kinds ?? {})) bump(lane as TraceLane, kind as TraceKind, n ?? 0);
  }));
}
function bump(lane: TraceLane, kind: TraceKind, n = 1) {
  if (current.day !== today()) current = { day: today(), counts: {} };
  const row = (current.counts[lane] ??= {});
  row[kind] = (row[kind] ?? 0) + n;
}
export function trace(lane: TraceLane, kind: TraceKind) {
  bump(lane, kind);
  void restore();
  timer ??= setTimeout(() => { timer = null; void restore().then(() => setValue('cache', 'trace', current)).catch(() => undefined); }, 500);
}
export async function readTrace(): Promise<Trace> {
  await restore();
  return structuredClone(current);
}
