// Puntos del gráfico de bankroll. El saldo de cada punto es el que calculó y guardó el servidor después de esa liquidación:
// aquí no se suma nada. Agrupar por día o por mes es quedarse con el saldo de cierre de ese período.
import type { SimOperation, SimSummary } from './simulated';

export type BankView = 'all' | 'day' | 'month';
export type BankPoint = {
  key: string; at: string; bank: number; net: number; won: number; lost: number;
  /** Solo en ACUMULADO: la operación que produjo el movimiento. */
  op: SimOperation | null;
};

const ZONE = 'America/Bogota';
const part = (iso: string, options: Intl.DateTimeFormatOptions, locale = 'es-CO') => new Intl.DateTimeFormat(locale, { timeZone: ZONE, ...options }).format(new Date(iso));
/** Fechas con números: siempre dos cifras (08/11), como en el resto de la página. */
const numeric = (iso: string, options: Intl.DateTimeFormatOptions) => part(iso, options, 'en-GB');
/** AAAA-MM-DD en hora de Colombia. */
const dayKey = (iso: string) => part(iso, { year: 'numeric', month: '2-digit', day: '2-digit' }, 'en-CA');

/** Un punto por operación liquidada, en orden cronológico y sin repetir. Pendientes, anuladas y no apostadas no tienen punto. */
export function bankPoints(data: Pick<SimSummary, 'evolution' | 'operations'>): BankPoint[] {
  const ops = new Map(data.operations.map(o => [o.fixture_id, o]));
  const seen = new Set<number>();
  const out: BankPoint[] = [];
  for (const e of data.evolution) {
    const op = ops.get(e.fixture_id);
    if (!op || (op.state !== 'GANADA' && op.state !== 'PERDIDA') || seen.has(e.fixture_id)) continue;
    seen.add(e.fixture_id);
    const won = op.state === 'GANADA';
    out.push({ key: String(e.fixture_id), at: e.settled_at, bank: Number(e.bank), net: Number(e.profit), won: won ? 1 : 0, lost: won ? 0 : 1, op });
  }
  return out;
}

/** Cierre de cada día o mes (hora de Colombia): el saldo es el de la última operación del período, no una suma de saldos. */
export function groupPoints(points: BankPoint[], view: BankView): BankPoint[] {
  if (view === 'all') return points;
  const groups = new Map<string, BankPoint>();
  for (const p of points) {
    const key = dayKey(p.at).slice(0, view === 'day' ? 10 : 7);
    const g = groups.get(key);
    groups.set(key, { key, at: p.at, bank: p.bank, net: (g?.net ?? 0) + p.net, won: (g?.won ?? 0) + p.won, lost: (g?.lost ?? 0) + p.lost, op: null });
  }
  return [...groups.values()];
}

export const axisLabel = (p: BankPoint, view: BankView): [string, string?] =>
  view === 'month' ? [part(p.at, { month: 'short' }).replace('.', ''), part(p.at, { year: 'numeric' })]
    : view === 'day' ? [numeric(p.at, { day: '2-digit', month: '2-digit' })]
      : [numeric(p.at, { day: '2-digit', month: '2-digit' }), part(p.at, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })];

/** Fecha de la primera referencia del gráfico: el inicio del ciclo, con el bank inicial. */
export const startLabel = (iso: string) => numeric(iso, { day: '2-digit', month: '2-digit', year: 'numeric' });

export const periodLabel = (p: BankPoint, view: BankView) =>
  view === 'month' ? part(p.at, { month: 'long', year: 'numeric' })
    : view === 'day' ? numeric(p.at, { day: '2-digit', month: '2-digit', year: 'numeric' })
      : numeric(p.at, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** Marcas redondas del eje vertical que cubren todos los valores. */
export function niceTicks(values: number[], count = 4): number[] {
  const low = Math.min(...values); const high = Math.max(...values);
  const raw = Math.max(high - low, 100) / count;
  const base = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find(m => m * base >= raw) ?? 10) * base;
  let from = Math.floor(low / step) * step; let to = Math.ceil(high / step) * step;
  if (from === low) from -= step;
  if (to === high) to += step;
  return Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);
}
