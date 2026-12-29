// RADAR dentro de BET PRACTICE: dirección sin secretos, permisos mínimos y mensajes solo entre las dos direcciones exactas.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { RADAR_ORIGIN, RadarIntegrado, passReply, saidBy } from './RadarIntegrado';
import source from './RadarIntegrado.tsx?raw';
import gate from '../access/AccessGate.tsx?raw';
import main from '../main.tsx?raw';

const frame = {} as MessageEventSource, ready = { source: 'radar-personal', type: 'listo' };
const message = (origin: string, from: unknown, data: unknown) => ({ origin, source: from, data }) as MessageEvent;

describe('RADAR integrado', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('muestra la página oficial, con título, sin datos en la dirección y con permisos mínimos', () => {
    const html = renderToStaticMarkup(<RadarIntegrado shown />);
    expect(RADAR_ORIGIN).toBe('https://radar-personal-production-29f9f391.up.railway.app');
    expect(html).toContain(`src="${RADAR_ORIGIN}/integrado"`);
    expect(html).toContain('title="RADAR DE CUOTAS"');
    expect(html).toContain('sandbox="allow-scripts allow-same-origin allow-forms"');
    expect(html).toContain('Iniciando RADAR DE CUOTAS');
  });
  it('en otra pestaña queda oculto, sin descartarse', () => {
    expect(renderToStaticMarkup(<RadarIntegrado shown={false} />)).toMatch(/<section class="ri" hidden="".*<iframe/);
  });
  it('acepta solo los dos mensajes de RADAR, desde su dirección y su marco', () => {
    expect(saidBy(message(RADAR_ORIGIN, frame, ready), frame)).toBe('listo');
    expect(saidBy(message(RADAR_ORIGIN, frame, { ...ready, type: 'pase' }), frame)).toBe('pase');
    for (const type of ['listo', 'pase']) {
      const data = { ...ready, type };
      for (const origin of ['https://otro.example', `${RADAR_ORIGIN}.otro.example`, 'null', '']) expect(saidBy(message(origin, frame, data), frame), origin).toBeNull();
      expect(saidBy(message(RADAR_ORIGIN, {}, data), frame)).toBeNull();
      expect(saidBy(message(RADAR_ORIGIN, null, data), undefined)).toBeNull();
    }
    for (const data of [null, 'pase', {}, { type: 'pase' }, { ...ready, type: 'otro' }]) expect(saidBy(message(RADAR_ORIGIN, frame, data), frame)).toBeNull();
  });
  it('el pase sale solo hacia RADAR y no se guarda', () => {
    expect(source).not.toMatch(/localStorage|sessionStorage|document\.cookie|console\./);
    expect(source.match(/postMessage\([^)]*\)/g)).toEqual(['postMessage(reply, RADAR_ORIGIN)', "postMessage({ source: 'bet-practice', type: 'buscar' }, RADAR_ORIGIN)"]);
    expect(source).not.toMatch(/src=\{[^}]*ticket/);
  });
  it('dice por qué no hay pase', async () => {
    const reply = (status: number, body: unknown) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));
    reply(200, { ticket: 'abc', seconds: 60 });
    expect(await passReply()).toEqual({ source: 'bet-practice', type: 'pase', ticket: 'abc' });
    expect(vi.mocked(fetch).mock.calls[0][1]).toMatchObject({ method: 'POST', credentials: 'include' });
    for (const [status, type] of [[401, 'sin-acceso'], [403, 'sin-acceso'], [404, 'fallo'], [429, 'fallo'], [500, 'fallo']] as const) { reply(status, {}); expect((await passReply()).type).toBe(type); }
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error(); }));
    expect((await passReply()).type).toBe('fallo');
  });
  it('sin ingresar no se abre: solo queda la pantalla de ingreso', () => {
    expect(gate).toMatch(/if \(me\.authenticated\) return[^\n]*\n\s*return <RequestScreen/);
    expect(gate + main).not.toMatch(/visitor|radar/i);
  });
});
