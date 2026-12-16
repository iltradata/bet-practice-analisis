// Casas autorizadas para BET PRACTICE: Betano, 1xBet y Bet365. Ninguna otra se muestra.
// Identificación: id oficial de API-Football + nombre normalizado EXACTO. Los ids se verificaron en las
// respuestas reales de /odds y en el catálogo /odds/bookmakers (Bet365 = 8, 1xBet = 11, Betano = 32).
// Rushbet y BetPlay se retiraron (2026-12-15): no existen en el catálogo de API-Football.
// Sin coincidencias parciales: «Betano.de» o «1xBet Kenya» NO cuentan; un id distinto con el mismo nombre
// tampoco (se rechaza en lugar de adivinar).
import type { MarketDef } from './engine';

export type HouseId = 'betano' | '1xbet' | 'bet365';
export type House = { id: HouseId; label: string; abbr: string; cls: string; names: string[]; providerId: number | null };

export const HOUSES: House[] = [
  { id: 'betano', label: 'Betano', abbr: 'BTN', cls: 'btn', names: ['betano'], providerId: 32 },
  { id: '1xbet', label: '1xBet', abbr: '1X', cls: 'x1', names: ['1xbet'], providerId: 11 },
  { id: 'bet365', label: 'Bet365', abbr: 'B365', cls: 'b365', names: ['bet365'], providerId: 8 },
];
export const HOUSES_TEXT = 'Betano, 1xBet y Bet365';
export const HOUSE_BY_ID = new Map(HOUSES.map(h => [h.id, h]));
export const BOOK_OPTIONS: { id: 'best' | HouseId; label: string }[] = [{ id: 'best', label: 'Mejor cuota' }, ...HOUSES.map(h => ({ id: h.id, label: h.label }))];

/** Id oficial de API-Football de cada mercado usado (verificado en las respuestas: 6 = «Goals Over/Under First Half»). */
export const BET_IDS: Record<string, number> = { 'Goals Over/Under First Half': 6 };

/** Ventana de cuotas prematch documentada por API-Football: entre 1 y 14 días antes; se actualizan cada 3 horas. */
export const ODDS_WINDOW_MS = 14 * 86_400_000;
export const ODDS_REFRESH_MS = 3 * 3_600_000;

export const normName = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Casa autorizada que corresponde al bookmaker del proveedor (nombre exacto y, si se conoce, id oficial), o null. */
export function houseOf(providerName: string, providerId?: number | null): House | null {
  const n = normName(providerName);
  const h = HOUSES.find(x => x.names.includes(n));
  if (!h) return null;
  if (h.providerId != null && providerId != null && providerId !== h.providerId) return null;
  return h;
}

type OddsValue = { label: string; odd: number; suspended?: boolean };
type OddsLike = { bookmakers: { id?: number | null; name: string; markets: { id?: number | null; name: string; values: OddsValue[] }[] }[] };
export type HouseQuote = { house: House; odd: number | null };

const validOdd = (v: OddsValue) => !v.suspended && typeof v.odd === 'number' && Number.isFinite(v.odd) && v.odd > 1;
function marketOf(b: OddsLike['bookmakers'][number], market: MarketDef) {
  const name = market.odds?.bet;
  if (!name) return undefined;
  const id = BET_IDS[name];
  return b.markets.find(x => (id != null && x.id === id) || x.name.toLowerCase() === name.toLowerCase());
}

/**
 * Cuota de cada casa autorizada para el mercado EXACTO (id/nombre del mercado y selección iguales):
 * «Goals Over/Under First Half» + «Over 0.5» no se confunde con FT, Over 1.5, ambos marcan ni 1X2.
 * Sin precio válido (ausente, suspendido, ≤ 1 o no numérico) la casa queda en null: nunca se inventa ni se sustituye.
 */
export function houseQuotes(odds: OddsLike | null | undefined, market: MarketDef): HouseQuote[] {
  const value = market.odds?.value.toLowerCase();
  return HOUSES.map(house => {
    let best: number | null = null;
    if (odds && value) {
      for (const b of odds.bookmakers) {
        if (houseOf(b.name, b.id)?.id !== house.id) continue;
        const v = marketOf(b, market)?.values.find(x => x.label.toLowerCase() === value && validOdd(x));
        if (v && (best == null || v.odd > best)) best = v.odd;
      }
    }
    return { house, odd: best };
  });
}

export type Pick = { house: House; odd: number } | null;

/** «Mejor cuota»: el precio decimal más alto entre las tres; una casa concreta: solo su precio. */
export function pickQuote(quotes: HouseQuote[], book: string): Pick {
  if (book === 'best') {
    let best: Pick = null;
    for (const q of quotes) if (q.odd != null && (!best || q.odd > best.odd)) best = { house: q.house, odd: q.odd };
    return best;
  }
  const q = quotes.find(x => x.house.id === book);
  return q && q.odd != null ? { house: q.house, odd: q.odd } : null;
}

/** Valor (%) = (cuota de la casa / cuota justa − 1) × 100. */
export function valueVsFair(bookOdd: number | null | undefined, fair: number | null | undefined): number | null {
  if (!bookOdd || !fair || !Number.isFinite(fair) || fair <= 0) return null;
  return (bookOdd / fair - 1) * 100;
}

export const isBookOption = (v: unknown): v is 'best' | HouseId => typeof v === 'string' && BOOK_OPTIONS.some(o => o.id === v);

// ---------- motivo de ausencia de cuota ----------
export type NoOddsReason = 'started' | 'out_of_window' | 'not_requested' | 'error' | 'no_prematch' | 'no_house' | 'no_market' | 'no_line' | 'unknown';
export const NO_ODDS_TEXT: Record<NoOddsReason, string> = {
  started: 'Partido iniciado o finalizado: las cuotas prematch no se consultan.',
  out_of_window: 'Fuera de ventana: el proveedor publica cuotas prematch entre 1 y 14 días antes del partido.',
  not_requested: 'Cuotas todavía no consultadas: pulsá ANALIZAR.',
  error: 'No se pudieron consultar las cuotas del proveedor.',
  no_prematch: 'Sin cuotas prematch: el proveedor no publica cuotas para este partido.',
  no_house: 'Casa no disponible: ninguna de las casas autorizadas (Betano, 1xBet, Bet365) cotiza este partido.',
  no_market: 'Sin mercado HT publicado por las casas autorizadas para este partido.',
  no_line: 'Mercado HT publicado sin la línea Más de 0,5.',
  unknown: 'Sin cuota disponible.',
};

/**
 * Por qué no hay precio, solo con lo que el proveedor efectivamente devolvió (nada se infiere de la ausencia):
 * respuesta presente → sin cuotas / sin casa / sin mercado / sin línea; sin respuesta → error, partido iniciado,
 * fuera de ventana o todavía no consultado.
 */
export function noOddsReason(odds: OddsLike | null | undefined, market: MarketDef,
  ctx: { error?: boolean; started?: boolean; kickoff?: number; now?: number } = {}): NoOddsReason {
  if (odds) {
    if (!odds.bookmakers.length) return 'no_prematch';
    const ours = odds.bookmakers.filter(b => houseOf(b.name, b.id));
    if (!ours.length) return 'no_house';
    const mks = ours.map(b => marketOf(b, market)).filter(Boolean);
    if (!mks.length) return 'no_market';
    const value = market.odds?.value.toLowerCase();
    if (!mks.some(m => m!.values.some(v => v.label.toLowerCase() === value))) return 'no_line';
    return 'unknown';
  }
  if (ctx.error) return 'error';
  if (ctx.started) return 'started';
  if (ctx.kickoff != null && ctx.kickoff - (ctx.now ?? Date.now()) > ODDS_WINDOW_MS) return 'out_of_window';
  return 'not_requested';
}
