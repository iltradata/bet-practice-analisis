// Datos ficticios, solo para las pruebas automáticas. La aplicación no importa este archivo (lo comprueba radar.test.tsx).
import type { House, LineError, PriceError, Quote, StaleQuote } from './model';

export const NOW = Date.parse('2030-01-01T18:00:00Z');
const at = (min: number) => new Date(NOW - min * 60_000).toISOString();
const event = { id: 'ev1', competition: 'Competición de prueba', home: 'Local de prueba', away: 'Visitante de prueba', kickoff: '2030-01-01T20:00:00Z' };
const player = { id: null, name: 'Jugador Ñandú de prueba', team: event.home, identity: 'confirmada' as const };
const rules = { key: 'r1', summary: 'Reglas de prueba' };
export const HOUSES: House[] = [
  { id: 'co', name: 'Casa CO', jurisdiction: 'CO', colombian: true, platform: null, group: 'g1' },
  { id: 'co2', name: 'Casa CO 2', jurisdiction: 'CO', colombian: true, platform: null, group: 'g1' },
  { id: 'int1', name: 'Casa Int 1', jurisdiction: 'GB', colombian: false, platform: null, group: 'g2' },
  { id: 'int2', name: 'Casa Int 2', jurisdiction: 'US', colombian: false, platform: null, group: null },
];
export const quote = (house: number, line: number | null, odds: number | null, extra: Partial<Quote> = {}): Quote =>
  ({ event, player, market: 'remates-arco', period: 'partido', line, side: 'over', odds, house: HOUSES[house], sourceAt: at(4), capturedAt: at(3), available: true, rules, ...extra });
const base = { event, player, market: 'remates-arco' as const, period: 'partido' as const, comparability: 'con-reservas' as const, reasons: ['Reglas de liquidación sin confirmar'] };

const lo = quote(0, 0.5, 1.8);
export const LINE: LineError = { ...base, id: 'l1', kind: 'linea', offered: lo, quotes: [lo, quote(0, 0.5, 1.95, { side: 'under' }), quote(1, 0.5, 1.8), quote(2, 1.5, 2.1), quote(2, 1.5, 1.7, { side: 'under' }), quote(3, 1.5, null)], consensusLine: 1.5, alternativeOdds: 3.1, probability: 0.61, ev: 0.098 };
const po = quote(0, 1.5, 2.6);
export const PRICE: PriceError = { ...base, id: 'p1', kind: 'precio', offered: po, quotes: [po, quote(2, 1.5, 2.1), quote(3, 1.5, 2.05), quote(3, 2.5, 4)], referenceOdds: 2.075, implied: 1 / 2.6, fairProbability: 0.45, fairOdds: 2.22, ev: 0.17 };
const so = quote(0, 1.5, 2.2, { market: 'remates' });
export const STALE: StaleQuote = { ...base, market: 'remates', id: 's1', kind: 'desactualizada', offered: so, quotes: [so, quote(2, 2.5, 1.9, { market: 'remates' })], previousLine: 1.5, previousOdds: 2.2, consensusLine: 2.5, consensusOdds: 1.9, marketMovedAt: at(25), status: 'abierto' };
