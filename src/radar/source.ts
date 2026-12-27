// RADAR DE CUOTAS: única entrada de datos del módulo. Habla solo con el servidor propio, que guarda la clave del proveedor.
// Abrir la pestaña lee lo guardado y no gasta créditos; las consultas al proveedor salen únicamente de los botones.
import { REAL_API_BASE } from '../realApi';
import type { EventRef, House, Identity, MarketId, Opportunity, Side } from './model';

/** `used` y `limit`: gasto y tope del mes. `remaining`: saldo que informa el proveedor. */
export type Credits = { used: number; limit: number; available: number; remaining: number | null; last: number | null };
/** Plan de OddsPapi según la propia cuenta. `included`: casas del RADAR con mercados de jugador permitidos. */
export type OddsPapiStatus = { credits: Credits; plan: { limit: number; used: number; houses: number; props: number; live: number; included: string[]; pinnacle: boolean } | null };
export type EventReading = EventRef & {
  providers?: string[]; /** Cuotas de bolsas de intercambio, fuera de la comparación. */ exchange?: number; /** Cuotas que el proveedor marcó inactivas. */ inactive?: number;
  /** Cuotas de jugador de Pinnacle: 0 si cubre el partido sin esos mercados; null si no figura. */ pinnacle?: number | null;
  /** Partido de API-Football reconocido, solo si su listado ya estaba guardado. */
  fixtureId: number | null;
  readings: number; readAt: string; previousAt: string | null; quotes: number; dropped: number; comparable: number; moved: number;
  markets: Partial<Record<MarketId, string[]>>;
  /** Casas que publican las mismas cuotas: cuentan como un solo grupo. */
  sameFeed: string[][];
  players: number; identities: Partial<Record<Identity, number>>; unresolved: { name: string; status: Identity; reason: string }[];
  /** Diferencias descartadas por no ser la misma apuesta comprobada. */
  excluded: Partial<Record<Opportunity['kind'], number>>;
};
export type Snapshot =
  | { status: 'sin-proveedor' }
  | { status: 'error'; message: string }
  | { status: 'listo'; provider: string; readAt: string | null; houses: House[]; opportunities: Opportunity[]; events: EventReading[]; credits: Credits; oddsPapi?: OddsPapiStatus | null; canRead: boolean };
/** Clase de valor: contra el margen de otras casas, contra un modelo, o contra los dos. */
export type ValueClass = 'mercado' | 'modelo' | 'ambos';
export type ValueSignal = {
  id: string; rank: number; sport: string; event: EventRef; player: { id: number | null; name: string; team: string | null; identity: Identity };
  market: MarketId; line: number; side: Side; /** Mercado de sí o no. */ yes: boolean; house: string; odds: number; readAt: string | null;
  class: ValueClass; verified: boolean; probability: number; push: number; fairOdds: number; minimumOdds: number; ev: number; quality: number;
  references: number; spread: number | null; checks: Record<string, boolean>;
  model: { version: string; status: string; games: number; starts: number; plays: number; minutes: number; trained: number } | null;
  run?: number;
  providers?: string[]; /** Probabilidades por separado: consenso de casas, Pinnacle y modelo. */ sources?: { mercado: number | null; sharp: number | null; modelo: number | null };
};
export type ValueRun = {
  id: number; at: string; hash: string; series: string; note?: string; matches: number; withOdds: number; players: number; predictions: number; playerQuotes: number; evaluated: number;
  discarded: Record<string, number>; examples: Record<string, string[]>; leagues: Record<string, { entrenados: number; partidos: number }>; models: Record<string, string>;
  control: { name: string; quotes: number; houses: number; computed: number; positive: number; meanEv: number | null };
  usage: { apiFootball: number; apiFootballToday: number; apiFootballCap: number; theOddsApi: number };
};
export type Values =
  | { status: 'sin-corridas' }
  | { status: 'error'; message: string }
  | { status: 'listo'; full: boolean; signals: ValueSignal[]; history: ValueSignal[]; runs: ValueRun[]; telegram: { mode: string; ready: boolean } };
/** Una casa en MERCADOS DE PARTIDO. `edge`: probabilidad justa por cuota, menos uno. `ev`: con devoluciones y medias apuestas incluidas; null si no se pudo calcular. */
export type MatchTarget = { odds: number; active: boolean; changedAt: string | null; edge: number | null; ev: number | null; status: 'confirmada' | 'estimada' | 'sin-ventaja' | 'inactiva' | 'sin-calcular'; rules: RulesLevel };
/** Reglas de liquidación frente a las de Pinnacle. */
export type RulesLevel = 'equivalente' | 'equivalente-con-reservas' | 'no-equivalente' | 'informacion-insuficiente';
export type TargetId = 'betplay' | 'rushbet' | 'betano';
export type MatchRow = {
  id: string; market: 'goles' | 'handicap'; side: 'over' | 'under' | 'home' | 'away'; /** Línea de la propia selección. */ line: number; kind: 'medio' | 'entero' | 'cuarto';
  pinnacle: { odds: number; active: boolean; changedAt: string | null; limit: number | null } | null; probability: number | null; fairOdds: number | null; margin: number | null;
  results: Record<'win' | 'halfWin' | 'push' | 'halfLoss' | 'lose', number> | null;
  targets: Partial<Record<TargetId, MatchTarget>>; comparability: 'comparable' | 'con-reservas' | 'no-comparable'; reasons: string[];
};
export type MatchComparison = { event: EventRef; started: boolean; readAt: string; previousAt: string | null; movements: { id: string; house: TargetId; state: Movement }[]; rows: MatchRow[]; summary: Record<TargetId, { computed: number; mean: number | null; best: number | null; positive: number }>; /** De qué sitio leyó el proveedor cada casa. */ sites: Partial<Record<TargetId | 'pinnacle', { domain: string | null; local: boolean }>> };
/** Media y extremos del intervalo del 95%. */
export type Interval = [number, number, number];
/** Las mismas reglas aplicadas a partidos ya jugados, fuera de línea. Solo resúmenes. */
export type MatchValidation = {
  date: string; summary: string; approved: MatchRow['market'][];
  houses: { house: TargetId; market: MatchRow['market']; matches: number; mean: number; closing: number | null; positiveTime: number }[];
  signals: { name: string; matches: number; clv: Interval | null; falsePositives: number | null; profit: Interval | null; settled: number; minutes: number | null; state: string }[];
};
export type SignalState = 'vigente' | 'vencida' | 'suspendida' | 'retirada' | 'sin-referencia' | 'sin-lectura-reciente';
/** Qué le pasó a una cuota entre dos lecturas. Que no haya cambiado se afirma solo si el proveedor la volvió a dar por activa. */
export type Movement = 'movió' | 'estable' | 'atrasada' | 'sin-novedad' | 'suspendida' | 'retirada' | 'nueva';
/** Señal registrada antes del partido. `odds` y `ev`: al registrarla; `nowOdds` y `nowEv`: en la última lectura. */
export type MatchSignal = {
  id: string; rank?: number; event: EventRef; market: MatchRow['market']; side: MatchRow['side']; line: number; house: TargetId; alsoAt: TargetId[]; label: 'experimental' | 'mercado' | 'modelo' | 'validada';
  odds: number; probability: number; fairOdds: number; minimumOdds: number; margin: number; ev: number; readAt: string; state: SignalState; checkedAt: string; nowOdds: number | null; nowEv: number | null;
  clv?: number | null; score?: [number, number] | null; profit?: number | null;
};
export type MatchSignals = { current: MatchSignal[]; history: MatchSignal[]; totals: { signals: number; clv: number | null; clvMatches: number; profit: number | null; settledMatches: number } };
export type ScanCredits = Pick<Credits, 'available'>;
export type MatchMarketsData = { status: 'sin-lecturas'; scan?: ScanCredits | null; validation?: MatchValidation | null } | { status: 'error'; message: string } | { status: 'listo'; source: string; matches: MatchComparison[]; rulesDate: string; minimumEv: number; validation: MatchValidation | null; signals: MatchSignals | null; /** Solicitudes disponibles, si la cuenta puede leer. */ scan: ScanCredits | null; houses: { id: string; name: string; platform: string | null; /** Si alguna lectura trae sus cuotas de Colombia. */ covered: boolean; rules: Record<'goles' | 'handicap', RulesLevel> | null }[] };
export type Competition = { key: string; name: string; active: boolean; events: { id: string; home: string; away: string; kickoff: string }[] };

async function call<T>(path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${REAL_API_BASE}/api/v1/betpractice/odds-radar${path}`, {
      method: body === undefined ? 'GET' : 'POST', credentials: 'include',
      headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error('No se pudo conectar con el servidor.');
  }
  const data = await response.json().catch(() => null) as { detail?: { message?: unknown } } | null;
  if (!response.ok || !data) throw Object.assign(new Error(typeof data?.detail?.message === 'string' ? data.detail.message : `El servidor respondió con estado ${response.status}.`), { status: response.status });
  return data as T;
}

/** Un servidor que todavía no tiene el módulo responde 404: equivale a no tener proveedor. */
export const loadRadar = (): Promise<Snapshot> => call<Snapshot>('').catch((e: Error & { status?: number }) => {
  if (e.status === 404) return { status: 'sin-proveedor' as const };
  throw e;
});
export const loadValues = (): Promise<Values> => call<Values>('/value').catch((e: Error & { status?: number }) => {
  if (e.status === 404) return { status: 'sin-corridas' as const };
  throw e;
});
/** MERCADOS DE PARTIDO, con lo guardado: no gasta créditos. */
export const loadMatchMarkets = (): Promise<MatchMarketsData> => call<MatchMarketsData>('/match-markets').catch((e: Error & { status?: number }) => {
  if (e.status === 404) return { status: 'sin-lecturas' as const };
  throw e;
});
export const listEvents = () => call<{ competitions: Competition[]; credits: Credits }>('/events', {});
export const findMarkets = (event_id: string) => call<{ markets: Record<string, string[]>; cost: number; credits: Credits }>('/markets', { event_id });
export const readOdds = (event_id: string) => call<{ read: string[]; recent: string[]; credits: Credits }>('/read', { event_id });

export const listPapiEvents = () => call<{ events: EventRef[]; credits: Credits }>('/oddspapi/events', {});
export const readPapiOdds = (event_id: string) => call<{ read: boolean; credits: Credits }>('/oddspapi/read', { event_id });

/** Goles y hándicap de todos los partidos próximos de cinco ligas: dos solicitudes. */
export const scanLeagues = (group: 'europa-y-australia' | 'grandes-ligas') => call<{ read: boolean; matches: number; signals: number; credits: Credits }>('/oddspapi/scan', { group });

/**
 * Auditoría de cobertura del 22/12/2026 (cobertura pública de odds-api.net, últimos 30 días): en cuántas competiciones se observó cada
 * mercado. Es un registro fijo con su fecha, no una lectura en vivo, y no incluye jugadores, líneas ni cuotas.
 * `shared`: la clave de la casa agrupa varios países, así que no está probado que sus cuotas sean las de Colombia.
 */
export const AUDIT: { date: string; source: string; rows: { house: string; origin?: string; shared?: boolean; seen: Partial<Record<MarketId, number>> }[]; without: string } = {
  date: '22/12/2026',
  source: 'odds-api.net',
  rows: [
    { house: 'BetPlay', origin: 'Kambi', seen: { remates: 18, 'remates-arco': 28, asistencias: 28, faltas: 14, tarjetas: 25 } },
    { house: 'Rushbet', origin: 'Kambi', seen: { remates: 17, 'remates-arco': 27, asistencias: 27, faltas: 13, tarjetas: 24 } },
    { house: 'Sportium', seen: { remates: 18, 'remates-arco': 15, asistencias: 18, faltas: 18 } },
    { house: 'Stake', seen: { remates: 23, 'remates-arco': 27, asistencias: 31, faltas: 19 } },
    { house: 'Betano', shared: true, seen: { remates: 30, 'remates-arco': 30, asistencias: 28, faltas: 12, tarjetas: 35, pases: 9 } },
    { house: 'Betsson', shared: true, seen: { remates: 29, 'remates-arco': 29, asistencias: 29, faltas: 25, tarjetas: 28 } },
    { house: 'bwin', shared: true, seen: { remates: 18, 'remates-arco': 26, asistencias: 26, faltas: 14, tarjetas: 15 } },
  ],
  without: 'Wplay, YaJuego, Zamba, MrYoker, Codere, Luckia y Rivalo',
};
