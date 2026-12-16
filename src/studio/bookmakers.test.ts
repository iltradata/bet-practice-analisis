// Cuotas prematch Más de 0,5 HT: tres casas autorizadas (Betano, 1xBet, Bet365), mercado exacto, motivo de ausencia y ventana del proveedor.
// Todo con respuestas simuladas (forma normalizada del backend); ninguna llamada real.
import { describe, expect, it } from 'vitest';
import { HOUSES, NO_ODDS_TEXT, ODDS_WINDOW_MS, houseOf, houseQuotes, noOddsReason, pickQuote, valueVsFair } from './bookmakers';
import { MARKET_BY_ID } from './engine';
import { planDay } from './dayAnalysis';

const ht = MARKET_BY_ID.get('ht_over05')!;
type V = { label: string; odd: number; suspended?: boolean };
const HT = (values: V[]) => ({ id: 6, name: 'Goals Over/Under First Half', values });
const FT = (values: V[]) => ({ id: 5, name: 'Goals Over/Under', values });
const bk = (id: number | null, name: string, ...markets: { id: number; name: string; values: V[] }[]) => ({ id, name, markets });
const over = (odd: number, extra: Partial<V> = {}): V => ({ label: 'Over 0.5', odd, ...extra });
const quotes = (o: Parameters<typeof houseQuotes>[0]) => Object.fromEntries(houseQuotes(o, ht).map(q => [q.house.id, q.odd]));

describe('cada casa autorizada, por separado', () => {
  const cases: [string, number | null, string][] = [['Betano', 32, 'betano'], ['1xBet', 11, '1xbet'], ['Bet365', 8, 'bet365']];
  for (const [name, id, key] of cases) {
    it(`${name} disponible → su precio y su nombre`, () => {
      const o = { bookmakers: [bk(id, name, HT([over(1.42)]))] };
      expect(quotes(o)[key]).toBe(1.42);
      expect(pickQuote(houseQuotes(o, ht), 'best')).toEqual({ house: HOUSES.find(h => h.id === key), odd: 1.42 });
    });
  }
  it('Rushbet y BetPlay ya no se aceptan aunque lleguen con precio', () => {
    const o = { bookmakers: [bk(null, 'Rushbet', HT([over(2.5)])), bk(null, 'BetPlay', HT([over(2.4)]))] };
    expect(pickQuote(houseQuotes(o, ht), 'best')).toBeNull();
    expect(noOddsReason(o, ht)).toBe('no_house');
  });
  it('Bet365 usa su id oficial (8); el mismo nombre con otro id no se acepta', () => {
    expect(houseOf('Bet365', 8)?.id).toBe('bet365');
    expect(houseOf('Bet365', 99)).toBeNull();
    expect(houseOf('bet 365', 8)?.id).toBe('bet365'); // alias de escritura del mismo operador
    expect(houseOf('Bet365 Mobile', 8)).toBeNull();
  });
});

describe('mejor cuota entre varias casas', () => {
  const o = { bookmakers: [bk(32, 'Betano', HT([over(1.34)])), bk(11, '1xBet', HT([over(1.26)])), bk(8, 'Bet365', HT([over(1.38)])), bk(4, 'Pinnacle', HT([over(1.9)]))] };
  it('solo una casa con cuota', () => expect(pickQuote(houseQuotes({ bookmakers: [bk(11, '1xBet', HT([over(1.25)]))] }, ht), 'best')?.house.label).toBe('1xBet'));
  it('varias casas: gana la mayor de las tres; Pinnacle no participa aunque pague más', () => {
    expect(pickQuote(houseQuotes(o, ht), 'best')).toMatchObject({ odd: 1.38, house: { label: 'Bet365' } });
  });
  it('deduplicación: la misma casa repetida aporta una sola cuota (la mayor válida)', () => {
    const dup = { bookmakers: [bk(32, 'Betano', HT([over(1.30)])), bk(32, 'Betano', HT([over(1.33)]))] };
    expect(houseQuotes(dup, ht).filter(q => q.odd != null)).toHaveLength(1);
    expect(quotes(dup).betano).toBe(1.33);
  });
  it('valor frente a la cuota justa: (1.38 / 1.25 − 1) × 100 = 10.4 %', () => expect(valueVsFair(1.38, 1.25)).toBeCloseTo(10.4, 1));
});

describe('mercado exacto y precios inválidos', () => {
  it('mercado HT disponible (por id 6 aunque cambie el nombre)', () => {
    expect(quotes({ bookmakers: [bk(8, 'Bet365', { id: 6, name: 'Over/Under 1st Half', values: [over(1.3)] })] }).bet365).toBe(1.3);
  });
  it('mercado FT sin HT: nunca se usa la cuota FT', () => {
    const o = { bookmakers: [bk(8, 'Bet365', FT([over(1.05), { label: 'Over 1.5', odd: 1.3 }]))] };
    expect(quotes(o).bet365).toBeNull();
    expect(noOddsReason(o, ht)).toBe('no_market');
  });
  it('mercado HT sin la línea Over 0.5', () => {
    const o = { bookmakers: [bk(32, 'Betano', HT([{ label: 'Over 1.5', odd: 3.1 }, { label: 'Under 0.5', odd: 3.4 }]))] };
    expect(quotes(o).betano).toBeNull();
    expect(noOddsReason(o, ht)).toBe('no_line');
  });
  it('cuota suspendida o inválida → sin precio, sin sustituto', () => {
    expect(quotes({ bookmakers: [bk(11, '1xBet', HT([over(1.4, { suspended: true })]))] })['1xbet']).toBeNull();
    for (const bad of [1, 0.9, Number.NaN, Number.POSITIVE_INFINITY]) expect(quotes({ bookmakers: [bk(11, '1xBet', HT([over(bad)]))] })['1xbet']).toBeNull();
  });
});

describe('motivo de ausencia (solo con lo que devolvió el proveedor)', () => {
  const now = Date.parse('2026-12-15T12:00:00Z');
  it('fixture sin cuotas / respuesta vacía', () => expect(noOddsReason({ bookmakers: [] }, ht)).toBe('no_prematch'));
  it('bookmaker ausente: hay cuotas, pero de casas no autorizadas', () => expect(noOddsReason({ bookmakers: [bk(4, 'Pinnacle', HT([over(1.3)]))] }, ht)).toBe('no_house'));
  it('sin respuesta: error, partido iniciado, fuera de ventana o todavía no consultado', () => {
    expect(noOddsReason(null, ht, { error: true })).toBe('error');
    expect(noOddsReason(null, ht, { started: true })).toBe('started');
    expect(noOddsReason(null, ht, { kickoff: now + ODDS_WINDOW_MS + 3_600_000, now })).toBe('out_of_window');
    expect(noOddsReason(null, ht, { kickoff: now + 86_400_000, now })).toBe('not_requested');
  });
  it('cada motivo tiene un texto breve; nunca se inventa una cuota', () => {
    for (const t of Object.values(NO_ODDS_TEXT)) expect(t.length).toBeLessThan(110);
    expect(houseQuotes({ bookmakers: [] }, ht).every(q => q.odd === null)).toBe(true);
    expect(houseQuotes(null, ht).every(q => q.odd === null)).toBe(true);
  });
});

describe('ventana temporal y caché del plan del día', () => {
  const now = Date.parse('2026-12-15T12:00:00Z');
  it('solo pide cuotas de partidos no iniciados dentro de los 14 días del proveedor', () => {
    const p = planDay([
      { id: 1, leagueId: 39, season: 2026, status: 'NS', t: now + 3_600_000 },
      { id: 2, leagueId: 39, season: 2026, status: 'NS', t: now + 20 * 86_400_000 },
      { id: 3, leagueId: 39, season: 2026, status: 'FT', t: now - 3_600_000 },
      { id: 1, leagueId: 39, season: 2026, status: 'NS', t: now + 3_600_000 },
    ], () => 'league', () => [], now);
    expect(p.odds).toEqual([1]); // deduplicado; fuera de ventana e iniciados no se consultan
  });
});
