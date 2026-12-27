// Gráfico de bankroll: solo operaciones liquidadas del historial guardado, con el saldo del servidor en cada punto.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { axisLabel, bankPoints, groupPoints, niceTicks } from './bankCurve';
import { BankChart, PointDetail } from './pages/BankChart';
import type { SimOperation, SimState, SimSummary } from './simulated';

type Row = [at: string, state: SimState, odd?: string];
/** Arma la respuesta como lo hace el servidor: saldo acumulado solo con GANADA y PERDIDA, en orden de liquidación. */
function data(rows: Row[]): SimSummary {
  const operations = rows.map(([at, state, odd = '1.60'], i) => {
    const profit = state === 'GANADA' ? (Number(odd) - 1) * 100 : state === 'PERDIDA' ? -100 : null;
    return { fixture_id: i + 1, home: `Local ${i + 1}`, away: `Visita ${i + 1}`, state, entry_odd: odd, stake: '100.00', profit: profit?.toFixed(2) ?? null, settled_at: at, kickoff: at } as SimOperation;
  });
  let bank = 10000;
  const evolution = operations.filter(o => o.state === 'GANADA' || o.state === 'PERDIDA').map(o => {
    bank += Number(o.profit);
    return { fixture_id: o.fixture_id, settled_at: o.settled_at!, profit: o.profit!, bank: bank.toFixed(2) };
  });
  return { bank_start: '10000.00', operations, evolution, metrics: { bank: bank.toFixed(2) } } as SimSummary;
}
const banks = (d: SimSummary, view: 'all' | 'day' | 'month' = 'all') => groupPoints(bankPoints(d), view).map(p => p.bank);
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;

const MIX = data([
  ['2026-11-08T20:55:00+00:00', 'GANADA', '1.80'], ['2026-11-08T22:55:00+00:00', 'GANADA', '1.50'],
  ['2026-11-15T18:55:00+00:00', 'PERDIDA'], ['2026-11-16T18:55:00+00:00', 'PERDIDA'],
  ['2026-12-01T03:30:00+00:00', 'GANADA', '1.90'], // 30/11 a las 22:30 en Colombia
  ['2026-12-05T18:55:00+00:00', 'ANULADA'], ['2026-12-06T18:55:00+00:00', 'PENDIENTE'], ['2026-12-07T18:55:00+00:00', 'NO APOSTADA'], ['2026-12-07T19:55:00+00:00', 'APOSTADA'],
  ['2026-12-12T20:55:00+00:00', 'GANADA', '2.05'],
]);

describe('evolución del bankroll', () => {
  it('una ganada suma su beneficio neto y una perdida resta 100', () => {
    expect(banks(data([['2026-12-18T15:00:00+00:00', 'GANADA', '1.65']]))).toEqual([10065]);
    expect(banks(data([['2026-12-18T15:00:00+00:00', 'PERDIDA']]))).toEqual([9900]);
  });

  it('varias seguidas: un punto por operación liquidada, sin pendientes, anuladas ni no apostadas', () => {
    expect(banks(MIX)).toEqual([10080, 10130, 10030, 9930, 10020, 10125]);
    const html = renderToStaticMarkup(<BankChart data={MIX} />);
    expect(count(html, /class="seg up"/g)).toBe(4);
    expect(count(html, /class="seg down"/g)).toBe(2);
    expect(count(html, /class="dot (up|down)"/g)).toBe(6);
    expect(html).toContain('class="ref"');
    expect(html).not.toContain('Aún no hay apuestas liquidadas');
  });

  it('DIARIO y MENSUAL muestran el saldo de cierre del período en hora de Colombia, nunca una suma de saldos', () => {
    const day = groupPoints(bankPoints(MIX), 'day');
    expect(day.map(p => [p.key, p.bank, p.won, p.lost])).toEqual([
      ['2026-11-08', 10130, 2, 0], ['2026-11-15', 10030, 0, 1], ['2026-11-16', 9930, 0, 1], ['2026-11-30', 10020, 1, 0], ['2026-12-12', 10125, 1, 0]]);
    expect(day[0].net).toBeCloseTo(130);
    expect(groupPoints(bankPoints(MIX), 'month').map(p => [p.key, p.bank, p.won + p.lost])).toEqual([['2026-11', 10020, 5], ['2026-12', 10125, 1]]);
  });

  it('las tres vistas terminan en el mismo saldo que informa el historial', () => {
    for (const view of ['all', 'day', 'month'] as const) {
      expect(banks(MIX, view).at(-1)).toBe(Number(MIX.metrics.bank));
      const net = groupPoints(bankPoints(MIX), view).reduce((a, p) => a + p.net, 0);
      expect(10000 + net).toBeCloseTo(Number(MIX.metrics.bank));
      expect(renderToStaticMarkup(<BankChart data={MIX} initialView={view} />)).toContain('USD 10.125,00');
    }
  });

  it('una operación repetida o ajena al historial no agrega puntos', () => {
    const extra = { ...MIX, evolution: [...MIX.evolution, MIX.evolution[0], { fixture_id: 999, settled_at: '2026-12-18T07:14:00+00:00', profit: '-27.30', bank: '9972.70' }] };
    expect(banks(extra)).toEqual(banks(MIX));
  });

  it('sin apuestas liquidadas: línea en USD 10.000 y el aviso, sin puntos inventados', () => {
    for (const d of [data([]), data([['2026-12-18T15:00:00+00:00', 'PENDIENTE'], ['2026-12-18T15:00:00+00:00', 'ANULADA']])]) {
      const html = renderToStaticMarkup(<BankChart data={d} />);
      for (const t of ['Aún no hay apuestas liquidadas', 'Bank inicial USD 10.000,00', 'class="ref"']) expect(html).toContain(t);
      expect(html).not.toMatch(/class="(seg|dot) (up|down)/);
      expect(html.match(/class="(seg|dot) flat"/g)).toHaveLength(2); // la línea estable y su punto de inicio
    }
  });

  it('la etiqueta muestra los siete datos de la operación y, agrupada, el cierre del período', () => {
    const [p] = bankPoints(MIX);
    const one = renderToStaticMarkup(<PointDetail p={p} view="all" />);
    for (const t of ['08/11/2026', '15:55', 'Local 1 vs Visita 1', 'GANADA', '1.80', 'USD 100,00', '+USD 80,00', 'USD 10.080,00']) expect(one).toContain(t);
    const month = renderToStaticMarkup(<PointDetail p={groupPoints(bankPoints(MIX), 'month')[0]} view="month" />);
    for (const t of ['noviembre de 2026', '3 G · 2 P', '+USD 20,00', 'USD 10.020,00']) expect(month).toContain(t);
    expect(axisLabel(p, 'all')).toEqual(['08/11', '15:55']);
  });

  it('el eje cubre todos los saldos con marcas parejas', () => {
    for (const v of [[10000], [10000, 9900], [10000, 10065], [10000, 15340, 8120]]) {
      const t = niceTicks(v);
      expect(t[0]).toBeLessThan(Math.min(...v));
      expect(t.at(-1)).toBeGreaterThan(Math.max(...v));
      expect(t.length).toBeLessThanOrEqual(8);
    }
  });
});
