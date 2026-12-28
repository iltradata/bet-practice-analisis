// RADAR dentro de BET PRACTICE: dirección sin secretos, permisos mínimos y un único mensaje aceptado.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { RADAR_ORIGIN, RadarIntegrado, isReady } from './RadarIntegrado';
import source from './RadarIntegrado.tsx?raw';
import gate from '../access/AccessGate.tsx?raw';
import main from '../main.tsx?raw';

const frame = {} as MessageEventSource, ready = { source: 'radar-personal', type: 'listo' };
const message = (origin: string, from: unknown, data: unknown) => ({ origin, source: from, data }) as MessageEvent;

describe('RADAR integrado', () => {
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
  it('acepta solo el aviso de RADAR, desde su dirección y su marco', () => {
    expect(isReady(message(RADAR_ORIGIN, frame, ready), frame)).toBe(true);
    for (const origin of ['https://otro.example', `${RADAR_ORIGIN}.otro.example`, 'null', '']) expect(isReady(message(origin, frame, ready), frame), origin).toBe(false);
    expect(isReady(message(RADAR_ORIGIN, {}, ready), frame)).toBe(false);
    expect(isReady(message(RADAR_ORIGIN, null, ready), undefined)).toBe(false);
    for (const data of [null, 'listo', {}, { type: 'listo' }, { ...ready, type: 'otro' }]) expect(isReady(message(RADAR_ORIGIN, frame, data), frame)).toBe(false);
  });
  it('no guarda nada ni le habla al marco', () => {
    expect(source).not.toMatch(/localStorage|sessionStorage|postMessage|fetch\(|token/i);
  });
  it('sin ingresar no se abre: solo queda la pantalla de ingreso', () => {
    expect(gate).toMatch(/if \(me\.authenticated\) return[^\n]*\n\s*return <RequestScreen/);
    expect(gate + main).not.toMatch(/visitor|radar/i);
  });
});
