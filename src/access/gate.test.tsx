import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { RequestScreen, decisionText, parseGateRoute } from './AccessGate';
import { createAccessApi } from './accessApi';
import gateSource from './AccessGate.tsx?raw';
import gateCss from '../studio/gate-theme.css?raw';
import indexHtml from '../../index.html?raw';
import logo from '../../public/favicon.svg?raw';

const api = createAccessApi('https://backend.test');
const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
afterEach(() => vi.unstubAllGlobals());

describe('pantalla de ingreso', () => {
  const html = renderToStaticMarkup(<RequestScreen api={api} />);

  it('pide solo el correo; nada de contraseña ni credencial', () => {
    for (const text of ['BET PRACTICE <b>ANÁLISIS</b>', 'Proyecto independiente de análisis de fútbol', 'SOLICITAR ACCESO', 'Correo electrónico', 'SOLICITAR AUTORIZACIÓN']) expect(html).toContain(text);
    expect(html).not.toMatch(/type="password"|credencial|propietario"|administrador/i);
    expect(gateSource).not.toContain('Credencial privada');
  });
  it('usa solo negro, blanco, grises y naranja', () => {
    const allowed = new Set(['000', 'fff', '0c0c0c', '111', '292929', 'a0a0a0', '6e6e6e', 'ff6a00', 'e85d04']);
    for (const source of [gateCss, logo]) {
      for (const [, color] of source.matchAll(/#([0-9a-f]{3,8})\b/gi)) expect(allowed.has(color.toLowerCase()), color).toBe(true);
    }
  });
  it('declara favicon, icono de Apple y manifiesto', () => {
    for (const file of ['favicon.svg', 'favicon-32.png', 'apple-touch-icon.png', 'site.webmanifest']) expect(indexHtml).toContain(`./${file}`);
  });
  it('no guarda nada en el almacenamiento del navegador', () => {
    expect(gateSource).not.toMatch(/localStorage|sessionStorage|indexedDB/);
  });
});

describe('rutas del ingreso', () => {
  it('reconoce los enlaces con token y la recuperación del propietario', () => {
    expect(parseGateRoute('#/ingresar?t=abc-_1')).toEqual({ page: 'ingresar', token: 'abc-_1' });
    expect(parseGateRoute('#/autorizar?t=xyz')).toEqual({ page: 'autorizar', token: 'xyz' });
    expect(parseGateRoute('#/propietario')).toEqual({ page: 'propietario' });
    for (const hash of ['', '#/', '#/autorizar', '#/ingresar?t=', '#/prepartido?date=2026-12-15']) expect(parseGateRoute(hash)).toEqual({ page: 'solicitar' });
  });
});

describe('mensajes al propietario', () => {
  it('no da por enviado un correo que falló', () => {
    expect(decisionText({ status: 'approved', email: 'a@b.co', email_sent: true })).toContain('se le envió');
    expect(decisionText({ status: 'approved', email: 'a@b.co', email_sent: false })).toContain('no se pudo enviar');
    expect(decisionText({ status: 'rejected', email: 'a@b.co', email_sent: false })).toContain('no se le pudo avisar');
  });
});

describe('sesión de BET PRACTICE', () => {
  const none = { authenticated: false, is_admin: false, email: null, platforms: { betpractice: 'none', scanner: 'none' } };

  it('un correo autorizado entra solo a BET PRACTICE', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ok(url.endsWith('/betpractice/access/me') ? { authenticated: true, email: 'a@b.co' } : none)));
    expect(await api.betpracticeMe()).toEqual({ authenticated: true, is_admin: false, can_configure: false, email: 'a@b.co', platforms: { betpractice: 'approved', scanner: 'none' } });
  });
  it('la sesión del propietario sigue valiendo', async () => {
    const owner = { authenticated: true, is_admin: false, owner: true, email: null, platforms: { betpractice: 'approved', scanner: 'approved' } };
    vi.stubGlobal('fetch', vi.fn(async () => ok(owner)));
    expect(await api.betpracticeMe()).toEqual({ ...owner, can_configure: false });
  });
  it('distingue usar BET PRACTICE de administrarla', async () => {
    const answer = (can_manage: boolean, main: unknown = none) => vi.stubGlobal('fetch', vi.fn(async (url: string) => ok(url.endsWith('/betpractice/access/me') ? { authenticated: true, email: 'a@b.co', can_manage } : main)));
    answer(false);
    expect((await api.betpracticeMe()).can_manage).toBe(false);
    answer(true);
    expect(await api.betpracticeMe()).toMatchObject({ is_admin: false, can_manage: true, platforms: { scanner: 'none' } });
    answer(true, { authenticated: true, is_admin: false, owner: true, email: null, platforms: { betpractice: 'approved', scanner: 'approved' } });
    expect(await api.betpracticeMe()).toMatchObject({ owner: true, is_admin: false, email: 'a@b.co', can_manage: true });
  });
  it('con un backend anterior no se rompe; un error real no se oculta', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url.endsWith('/betpractice/access/me') ? ok({ detail: 'Not Found' }, 404) : ok(none))));
    expect((await api.betpracticeMe()).authenticated).toBe(false);
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url.endsWith('/betpractice/access/me') ? ok({}, 500) : ok(none))));
    await expect(api.betpracticeMe()).rejects.toThrow('Error 500');
  });
});
