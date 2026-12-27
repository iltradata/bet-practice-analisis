// Apuestas automáticas en FAVORITOS → HISTORIAL: la vista solo muestra lo que calculó el servidor, sin inventar casas.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { historyMode, houseOf, loadSimulated, sections, stepText, usd, type SimOperation, type SimSummary } from './simulated';
import { SimulatedView } from './pages/SimulatedHistory';

const op = (over: Partial<SimOperation>): SimOperation => ({
  fixture_id: 1, home: 'Local', away: 'Visita', competition: 'Liga', country: 'Inglaterra', kickoff: '2026-12-18T15:00:00+00:00',
  market: 'Over 0.5 HT', source: 'API-FOOTBALL LIVE — CASA NO IDENTIFICADA', bookmaker: null, state: 'EN OBSERVACIÓN', active: true,
  created_at: '2026-12-18T14:00:00+00:00', entry_odd: null, entry_minute: null, entry_clock: null, entry_score: null,
  entry_observed_at: null, entry_received_at: null, entry_suspended: null, stake: null, units: null, ht_home: null, ht_away: null,
  profit: null, settled_at: null, reason: null, last_observation: null, ...over,
});

const summary = (ops: SimOperation[]): SimSummary => ({
  enabled: true, source: 'API-FOOTBALL LIVE — CASA NO IDENTIFICADA', market: 'Over 0.5 HT', bank_start: '10000.00', stake: '100.00', unit: '100.00', min_odd: '1.50',
  settings: { poll_seconds: 30, live_bet_id: 49, daily_cap: 2500, quota_reserve: 2000, max_odds_age_seconds: 90 },
  activated_at: '2026-12-18T12:00:00+00:00', operations: ops,
  evolution: [{ fixture_id: 2, settled_at: '2026-12-18T15:50:00+00:00', profit: '65.00', bank: '10065.00' }],
  metrics: { bets: 2, won: 1, lost: 0, open: 1, pending: 0, observing: 1, no_bet: 1, void: 0, settled: 1, hit_rate: '100.0', profit: '65.00', bank: '10065.00', roi: '65.00', units: '0.65', staked: '100.00' },
  consumption: { today: 12, total: 30, by_endpoint: { 'odds/live': 11, fixtures: 1 }, last_call_at: null }, watcher: null,
});

describe('apuestas automáticas', () => {
  const ops = [
    op({ fixture_id: 1 }),
    op({ fixture_id: 2, state: 'GANADA', entry_odd: '1.65', entry_minute: 23, entry_score: '0-0', ht_home: 1, ht_away: 0, profit: '65.00', settled_at: '2026-12-18T15:50:00+00:00' }),
    op({ fixture_id: 3, state: 'APOSTADA', entry_odd: '1.50', entry_minute: 30, entry_score: '0-0' }),
    op({ fixture_id: 4, state: 'NO APOSTADA', reason: 'gol antes de alcanzar la cuota mínima' }),
  ];

  it('separa apostadas, pendientes, liquidadas, no apostadas y en observación', () => {
    const s = sections(ops);
    expect([s.placed, s.pending, s.settled, s.notPlaced, s.observing].map(l => l.map(o => o.fixture_id))).toEqual([[3], [], [2], [4], [1]]);
  });

  it('nunca atribuye una casa que el proveedor no informó', () => {
    expect(houseOf(op({}))).toBe('Casa no identificada');
    expect(houseOf(op({ bookmaker: { id: 8, name: 'Bet365' } }))).toBe('Bet365 (informada por el proveedor)');
  });

  it('formatea los montos en USD con signo', () => {
    expect(usd('65.00', true)).toBe('+USD 65,00');
    expect(usd('-100.00', true)).toBe('−USD 100,00');
    expect(usd('10065.00')).toBe('USD 10.065,00');
  });

  it('muestra bank, métricas y la cuota exacta tal como la guardó el servidor', () => {
    const html = renderToStaticMarkup(<SimulatedView answer={{ status: 'ok', data: summary(ops) }} />);
    for (const text of ['USD 10.000,00', 'USD 10.065,00', '+USD 65,00', '+0,65 U', '100.0%', '+65.00%', 'Casa no identificada',
      'Operaciones apostadas', 'Operaciones pendientes', 'Resultados liquidados', 'Oportunidades no apostadas', 'API-FOOTBALL LIVE — CASA NO IDENTIFICADA',
      '<b>1.65</b>', '<b>1.50</b>', 'gol antes de alcanzar la cuota mínima', '1-0']) expect(html).toContain(text);
    expect(html).not.toMatch(/Betano/);
  });

  it('muestra la trazabilidad de la entrada y de la liquidación, y nada si el servidor no la tiene', () => {
    const traced = op({
      fixture_id: 2, state: 'GANADA', entry_odd: '1.571', profit: '57.10', ht_home: 1, ht_away: 1, settled_at: '2026-12-18T15:50:00+00:00',
      entry_trace: {
        fixture_id: 2, fuente: 'API-Football LIVE', endpoint: '/odds/live', parametros: { bet: 49 }, mercado_id: 49, mercado_nombre: 'Over/Under (1st Half)',
        seleccion: 'Over 0.5 HT', cuota: '1.571', casa: 'CASA NO IDENTIFICADA', observada_at: '2026-12-18T15:13:55+00:00', recibida_at: '2026-12-18T15:14:18+00:00',
        antiguedad_segundos: 23.8, minuto: 15, reloj: '15:02', marcador: '0-0', estado_partido: 'First Half', seleccion_suspendida: false,
        evento: { detenido: false, bloqueado: false, finalizado: false },
        validacion: { resultado: 'entrada válida', favorito_activo: true, condiciones: [{ condicion: 'cuota mínima', exigido: '1.50', observado: '1.571', cumple: true }] },
      },
      settlement_trace: { fixture_id: 2, fuente: 'API-Football', endpoint: '/fixtures', parametro: 'ids', campo: 'score.halftime', marcador_ht: '1-1', estado_partido: 'FT', consultado_at: '2026-12-18T20:06:20+00:00', resultado: 'GANADA', neto: '57.10' },
    });
    const html = renderToStaticMarkup(<SimulatedView answer={{ status: 'ok', data: summary([traced]) }} />);
    for (const text of ['Trazabilidad', '/odds/live?bet=49', '49 · Over/Under (1st Half) · Over 0.5 HT', 'CASA NO IDENTIFICADA', '23.8 s', '10:13:55 (Colombia)', '10:14:18 (Colombia)', '15:06:20 (Colombia)', 'First Half', 'entrada válida',
      '✓ cuota mínima: 1.571', '/fixtures?ids= · score.halftime', '+USD 57,10', 'consulta cada 30 s']) expect(html).toContain(text);
    expect(renderToStaticMarkup(<SimulatedView answer={{ status: 'ok', data: summary(ops) }} />)).not.toContain('Trazabilidad');
  });

  it('muestra el estado del vigilante, el motivo y el próximo ciclo en cada caso', () => {
    const show = (status: NonNullable<SimSummary['watcher_status']>['status'], detail: string, next_at: string | null) => renderToStaticMarkup(
      <SimulatedView answer={{ status: 'ok', data: { ...summary([]), watcher_status: { status, detail, last_at: '2026-12-18T15:00:00+00:00', next_at, watching: 0, held: 0 } } }} />);
    const on = show('ACTIVADO', 'Sin partidos en ventana: no se consulta.', '2026-12-18T15:01:00+00:00');
    for (const x of ['bp-res w', 'ACTIVADO', 'Sin partidos en ventana', '10:01:00 (Colombia)']) expect(on).toContain(x);
    expect(show('DESACTIVADO', 'apagado', null)).toContain('no previsto');
    for (const s of ['PAUSADO POR LÍMITE DE CONSULTAS', 'PAUSADO POR RESERVA DE CUOTA', 'CON ERROR DE CONEXIÓN'] as const) expect(show(s, 'motivo', null)).toContain(s);
  });

  it('avisa las alertas de Telegram que no se entregaron y muestra el recorrido de la operación', () => {
    const o = op({
      state: 'APOSTADA', entry_odd: '1.60', alert: { state: 'PENDIENTE', attempts: 2, next_at: '2026-12-18T15:01:00+00:00', message_id: null, http_status: 500, last_error: 'Telegram respondió 500', updated_at: '2026-12-18T15:00:00+00:00' },
      transitions: [{ at: '2026-12-18T15:00:00+00:00', kind: 'estado_oficial', detail: { antes: 'NS', ahora: 'SUSP' } }],
    });
    const html = renderToStaticMarkup(<SimulatedView answer={{ status: 'ok', data: { ...summary([o]), watcher_status: { status: 'ACTIVADO', detail: '', last_at: null, next_at: null, watching: 1, held: 0 }, alerts: { pending: 1, sent: 0, ambiguous: 0, failed: 0 } } }} />);
    for (const x of ['1 por enviar', 'Alerta PENDIENTE', 'reintento', 'Recorrido', 'Estado oficial: NS → SUSP']) expect(html).toContain(x);
    expect(stepText({ at: '', kind: 'no_apostada', detail: { motivo: 'partido suspendido (INT)' } })).toBe('Cerrada sin apuesta: partido suspendido (INT)');
  });

  it('otras cuentas no ven el bank', () => {
    expect(renderToStaticMarkup(<SimulatedView answer={{ status: 'denied' }} />)).toContain('solo de las cuentas propietarias');
  });

  it('una cuenta común ve solo su historial de siempre, sin pestañas ni avisos', () => {
    for (const view of ['auto', 'fav'] as const) expect(historyMode(false, view)).toEqual({ tabs: false, auto: false, own: true });
    expect(historyMode(true, 'auto')).toEqual({ tabs: true, auto: true, own: false });
    expect(historyMode(true, 'fav')).toEqual({ tabs: true, auto: false, own: true });
  });

  afterEach(() => vi.unstubAllGlobals());
  it('la decisión es del servidor: 401, 403 y 404 niegan; una falla o una respuesta rara no abre nada', async () => {
    const answer = async (status: number, body: unknown = {}) => { vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body), { status })); return (await loadSimulated()).status; };
    for (const s of [401, 403, 404]) expect(await answer(s, summary([]))).toBe('denied');
    expect(await answer(500)).toBe('error');
    expect(await answer(200, { hola: 1 })).toBe('error');
    expect(await answer(200, summary([]))).toBe('ok');
  });
});
