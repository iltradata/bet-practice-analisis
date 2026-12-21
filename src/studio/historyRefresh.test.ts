// Actualización del histórico bajo demanda, del lado de la página: qué se pide, en qué orden y cómo queda la racha.
// Servidor simulado con el mismo contrato que /history-refresh (el servidor real tiene sus propias pruebas). Sin red.
// Caso de regresión: Redditch United vs Worcester City, liga 931, temporada 2026, fixture 1597059 (HT 0-1, FT 2-1).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';

let disk = new Map<string, unknown>();
vi.mock('../storage', () => ({
  getValue: async (_s: string, k: string, fallback: unknown) => structuredClone(disk.get(k) ?? fallback),
  setValue: async (_s: string, k: string, v: unknown) => { disk.set(k, structuredClone(v)); return k; },
  eachValue: async () => undefined,
}));

import { streakGap } from './completeHistory';
import { toHistory, type RawHistory } from './data';
import { noteRefreshAllowed, overall, planRefresh, prepareRefresh, refreshTarget, runRefresh, type RefreshSide } from './historyRefresh';
import { RefreshHistory } from './RefreshHistory';

const WORCESTER = 9010, REDDITCH = 7741, STORTFORD = 7701;
const m = (id: number, date: string, home: number, away: number, ft: [number, number], ht: [number, number] | null) => ({
  id, date, round: 'Regular Season', status: 'FT', home: { id: home, name: `E${home}`, logo: null }, away: { id: away, name: `E${away}`, logo: null },
  ft: { home: ft[0], away: ft[1] }, ht: ht && { home: ht[0], away: ht[1] },
});
const raw = (worcesterHt: [number, number] | null, extra: Partial<RawHistory> = {}): RawHistory => ({
  league: { id: 931, season: 2026, name: 'Non League Premier - Southern Central' },
  matches: [m(1597043, '2026-12-05T15:00:00+00:00', 7790, WORCESTER, [0, 3], [0, 1]), m(1597056, '2026-12-12T15:00:00+00:00', WORCESTER, 7800, [3, 1], [1, 1]),
    m(1597058, '2026-12-19T15:00:00+00:00', 7696, REDDITCH, [0, 1], [0, 1]), m(1597059, '2026-12-19T15:00:00+00:00', STORTFORD, WORCESTER, [2, 1], worcesterHt)],
  count: 4, season_closed: false, updated_at: '2026-12-20T19:06:06+00:00', expires_at: '2026-12-21T19:06:06+00:00', data_status: 'available', ...extra,
});
const KICKOFF = '2026-12-21T19:45:00+00:00';
const fx = { id: 1596947, date: KICKOFF, league_id: 931, league_season: 2026, home_team: { id: REDDITCH, name: 'Redditch United' }, away_team: { id: WORCESTER, name: 'Worcester City' } };
const gapOf = (doc: RawHistory, team = WORCESTER) => streakGap(toHistory(doc).matches.filter(x => x.home.id === team || x.away.id === team), team, Date.parse(KICKOFF), []);
const sidesOf = (doc: RawHistory): RefreshSide[] => { const g = gapOf(doc); return g ? [{ side: 'Visitante', team: WORCESTER, name: 'Worcester City', gap: g }] : []; };
const locate = (_: number, id: number) => (id === 1597059 ? { season: 2026, home_id: STORTFORD, away_id: WORCESTER, date: '2026-12-19T15:00:00+00:00', inHistory: true } : null);

/** Servidor simulado: copia compartida, cuota y proveedor. */
let shared: RawHistory; let providerHt: [number, number] | null; let providerCalls: number; let available: number; let calls: string[];
beforeEach(() => {
  disk = new Map(); shared = raw(null); providerHt = [0, 1]; providerCalls = 0; available = 7_047; calls = [];
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    const path = String(url).split('/history-refresh')[1];
    const body = JSON.parse(String(init.body));
    calls.push(path);
    const missing = body.ids.filter((w: { id: number }) => shared.matches.find(x => x.id === w.id)?.ht === null).map((w: { id: number }) => w.id);
    const plan = { key: 'hist:931:2026', items: body.ids.map((w: { id: number }) => ({ id: w.id, state: missing.includes(w.id) ? 'ht_faltante' : 'ya_verificado', date: null })),
      need: missing, sequence_teams: [], requests: missing.length ? 1 : 0, available, reserve: 2000, usable: Math.max(0, available - 2000),
      allowed: !missing.length || available - 2000 >= 1, last_valid: { [WORCESTER]: gapOf(shared)?.lastValid ?? '2026-12-19T15:00:00+00:00' } };
    if (path === '/plan') return new Response(JSON.stringify(plan));
    if (body.confirmed_requests < plan.requests) return new Response(JSON.stringify({ detail: { message: 'La estimación cambió' } }), { status: 409 });
    if (!plan.allowed) return new Response(JSON.stringify({ detail: { message: 'Quedan 2.000 consultas y 2000 están reservadas para el resto de BET PRACTICE.' } }), { status: 429 });
    const before = plan.last_valid;
    let recovered: number[] = [], still: number[] = [];
    if (plan.requests) {
      providerCalls++; available--;
      if (providerHt) { shared = { ...shared, matches: shared.matches.map(x => (x.id === 1597059 ? { ...x, ht: { home: providerHt![0], away: providerHt![1] } } : x)) }; recovered = [1597059]; } else still = [1597059];
    }
    return new Response(JSON.stringify({ status: recovered.length ? 'HISTÓRICO ACTUALIZADO' : 'HISTÓRICO SIN CAMBIOS', requests_used: plan.requests, requests_planned: plan.requests,
      outcomes: {}, recovered, still_missing: still, conflicts: [], already_verified: [], last_valid_before: before,
      last_valid_after: { [WORCESTER]: gapOf(shared)?.lastValid ?? '2026-12-19T15:00:00+00:00' }, error: null, quota_before: null, quota_after: null, document: shared, synced: true }));
  });
});

describe('actualizar histórico y analizar', () => {
  it('identifica solo el HT faltante del 1597059 y lo pide por su ID', () => {
    const p = prepareRefresh(refreshTarget(fx), sidesOf(shared), locate);
    expect(p.bodies).toEqual([{ league: 931, season: 2026, fixture_id: 1596947, kickoff: KICKOFF, teams: [REDDITCH, WORCESTER],
      ids: [{ id: 1597059, home_id: STORTFORD, away_id: WORCESTER, date: '2026-12-19T15:00:00+00:00' }], sequence_teams: [] }]);
    expect(p.outside).toEqual([]);
    const lejos = prepareRefresh(refreshTarget(fx), [{ side: 'Visitante', team: WORCESTER, name: 'W', gap: { lastValid: null, unresolved: [{ id: 42, date: '2026-12-01' }], uncovered: '2026-12-13' } }], locate);
    expect(lejos.outside).toEqual([{ id: 42, date: '2026-12-01' }]); // otra competición: no se consulta
    expect(lejos.bodies[0].sequence_teams).toEqual([WORCESTER]); // días sin listas: últimos partidos del equipo
  });

  it('A: recupera el HT, lo guarda en este navegador y la racha deja de estar incompleta', async () => {
    expect(gapOf(shared)?.lastValid).toBe('2026-12-12T15:00:00+00:00');
    const { bodies } = prepareRefresh(refreshTarget(fx), sidesOf(shared), locate);
    const plans = await planRefresh(bodies);
    expect(calls).toEqual(['/plan']); // la estimación no consulta ni ejecuta nada
    expect(plans[0]).toMatchObject({ requests: 1, reserve: 2000, allowed: true });
    const results = await runRefresh(bodies, plans);
    expect((calls as string[]).slice(1)).toEqual(['/run']);
    expect(providerCalls).toBe(1);
    expect(overall(results)).toBe('HISTÓRICO ACTUALIZADO');
    const local = disk.get('hist:931:2026') as RawHistory; // J: queda guardado para la próxima apertura
    expect(local.matches.find(x => x.id === 1597059)?.ht).toEqual({ home: 0, away: 1 });
    expect(gapOf(local)).toBeNull(); // el aviso desaparece porque llegó un dato válido
    const valid = toHistory(local).matches.filter(x => x.ht && (x.home.id === WORCESTER || x.away.id === WORCESTER)).map(x => x.date).sort().pop();
    expect(valid).toBe('2026-12-19T15:00:00+00:00');
  });

  it('B: si el proveedor sigue sin HT, el aviso continúa y no se inventa nada', async () => {
    providerHt = null;
    const { bodies } = prepareRefresh(refreshTarget(fx), sidesOf(shared), locate);
    const results = await runRefresh(bodies, await planRefresh(bodies));
    expect(overall(results)).toBe('HISTÓRICO SIN CAMBIOS');
    const local = disk.get('hist:931:2026') as RawHistory;
    expect(local.matches.find(x => x.id === 1597059)?.ht).toBeNull();
    expect(gapOf(local)?.lastValid).toBe('2026-12-12T15:00:00+00:00');
  });

  it('C y F: si la copia compartida ya lo tiene, no se gasta ninguna consulta y este navegador la recibe', async () => {
    shared = raw([0, 1]); // otra cuenta propietaria ya lo actualizó
    const old = raw(null);
    const { bodies } = prepareRefresh(refreshTarget(fx), sidesOf(old), locate);
    const plans = await planRefresh(bodies);
    expect(plans[0].requests).toBe(0);
    await runRefresh(bodies, plans);
    expect(providerCalls).toBe(0);
    expect(gapOf(disk.get('hist:931:2026') as RawHistory)).toBeNull();
  });

  it('E: sin cuota por encima de la reserva no se consulta', async () => {
    available = 2_000;
    const { bodies } = prepareRefresh(refreshTarget(fx), sidesOf(shared), locate);
    const plans = await planRefresh(bodies);
    expect(plans[0].allowed).toBe(false);
    await expect(runRefresh(bodies, plans)).rejects.toThrow(/reservadas/);
    expect(providerCalls).toBe(0);
  });

  it('I: un conflicto deja el partido sin HT verificado (la racha conserva el aviso)', () => {
    const doc = raw([1, 0], { conflicts: [{ id: 1597059, field: 'ht', kept: { home: 1, away: 0 }, received: { home: 0, away: 1 }, source: 'API-Football', at: null }] });
    expect(toHistory(doc).matches.find(x => x.id === 1597059)?.ht).toBeNull();
    expect(gapOf(doc)?.unresolved.map(u => u.id)).toEqual([1597059]);
    expect(doc.matches.find(x => x.id === 1597059)?.ht).toEqual({ home: 1, away: 0 }); // el dato guardado no se toca
  });

  it('la acción es visible solo para las cuentas propietarias, con aviso, y nunca consulta al mostrarse', () => {
    noteRefreshAllowed(false); // cuenta común (lo decide el servidor)
    expect(renderToStaticMarkup(createElement(RefreshHistory, { target: refreshTarget(fx), sides: sidesOf(shared) }))).toBe('');
    noteRefreshAllowed(null); // todavía sin respuesta del servidor: tampoco se muestra
    expect(renderToStaticMarkup(createElement(RefreshHistory, { target: refreshTarget(fx), sides: sidesOf(shared) }))).toBe('');
    noteRefreshAllowed(true);
    const html = renderToStaticMarkup(createElement(RefreshHistory, { target: refreshTarget(fx), sides: sidesOf(shared) }));
    expect(html).toContain('ACTUALIZAR HISTÓRICO Y ANALIZAR');
    expect(renderToStaticMarkup(createElement(RefreshHistory, { target: refreshTarget(fx), sides: [] }))).not.toContain('ACTUALIZAR');
    expect(calls).toEqual([]);
  });
});
