// Casas autorizadas para BET PRACTICE: solo Betano, Rushbet, BetPlay y 1xBet.
// La identificación es por el nombre que entrega API-Football, normalizado y comparado de forma EXACTA
// (sin ids numéricos supuestos ni coincidencias parciales: «Betano.de» o «1xBet Kenya» NO cuentan como
// Betano o 1xBet). Una casa que el proveedor no entrega para un partido queda como «no disponible».
import type { MarketDef } from './engine';

export type HouseId = 'betano' | 'rushbet' | 'betplay' | '1xbet';
export type House = { id: HouseId; label: string; abbr: string; cls: string; names: string[] };

export const HOUSES: House[] = [
  { id: 'betano', label: 'Betano', abbr: 'BTN', cls: 'btn', names: ['betano'] },
  { id: 'rushbet', label: 'Rushbet', abbr: 'RSH', cls: 'rsh', names: ['rushbet'] },
  { id: 'betplay', label: 'BetPlay', abbr: 'BPL', cls: 'bpl', names: ['betplay'] },
  { id: '1xbet', label: '1xBet', abbr: '1X', cls: 'x1', names: ['1xbet'] },
];
export const HOUSE_BY_ID = new Map(HOUSES.map(h => [h.id, h]));
export const BOOK_OPTIONS: { id: 'best' | HouseId; label: string }[] = [{ id: 'best', label: 'Mejor cuota' }, ...HOUSES.map(h => ({ id: h.id, label: h.label }))];

export const normName = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Casa autorizada que corresponde exactamente al nombre del proveedor, o null. */
export function houseOf(providerName: string): House | null {
  const n = normName(providerName);
  return HOUSES.find(h => h.names.includes(n)) ?? null;
}

type OddsLike = { bookmakers: { name: string; markets: { name: string; values: { label: string; odd: number }[] }[] }[] };
export type HouseQuote = { house: House; odd: number | null };

/**
 * Cuota de cada casa autorizada para el mercado EXACTO (nombre del mercado y selección iguales, sin
 * mayúsculas): «Goals Over/Under First Half» + «Over 0.5» no se confunde con FT ni con Over 1.5.
 */
export function houseQuotes(odds: OddsLike | null | undefined, market: MarketDef): HouseQuote[] {
  const bet = market.odds?.bet.toLowerCase();
  const value = market.odds?.value.toLowerCase();
  return HOUSES.map(house => {
    let best: number | null = null;
    if (odds && bet && value) {
      for (const b of odds.bookmakers) {
        if (houseOf(b.name)?.id !== house.id) continue;
        const mk = b.markets.find(x => x.name.toLowerCase() === bet);
        const v = mk?.values.find(x => x.label.toLowerCase() === value);
        if (v && Number.isFinite(v.odd) && v.odd > 1 && (best == null || v.odd > best)) best = v.odd;
      }
    }
    return { house, odd: best };
  });
}

export type Pick = { house: House; odd: number } | null;

/** «Mejor cuota»: el precio decimal más alto entre las cuatro; una casa concreta: solo su precio. */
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
