// AJUSTES, PERFIL y ACCESOS: solo para las cuentas propietarias, con la confirmación del servidor; para el resto no existen.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createAccessApi, isOwnerSession, type Me } from './accessApi';
import { sessionChange } from './AccessGate';
import { NAV, RESTRICTED, Restricted, Shell, navFor, pageFor, titleFor } from '../studio/StudioApp';
import { StudioProvider } from '../studio/store';
import appSource from '../studio/StudioApp.tsx?raw';
import gateSource from './AccessGate.tsx?raw';
import apiSource from './accessApi.ts?raw';
import mainSource from '../main.tsx?raw';

afterEach(() => vi.unstubAllGlobals());
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const none = { authenticated: false, is_admin: false, email: null, platforms: { betpractice: 'none', scanner: 'none' } };
const owner = { authenticated: true, is_admin: true, owner: true, email: null, platforms: { betpractice: 'approved', scanner: 'approved' } };
const server = (mail: unknown, main: unknown = none) =>
  vi.stubGlobal('fetch', vi.fn(async (url: string) => ok(url.endsWith('/betpractice/access/me') ? mail : main)));

describe('AJUSTES y PERFIL', () => {
  it('la navegación los quita por completo y conserva el resto', () => {
    expect(navFor(true)).toEqual([...NAV]);
    expect(navFor(false).map(n => n.id)).toEqual(['prepartido', 'ranking', 'tendencias', 'favoritos']);
  });
  it('el permiso sale solo de la respuesta del servidor para la sesión de correo', async () => {
    const api = createAccessApi('https://back.test');
    const mail = { authenticated: true, email: 'a@b.co', can_manage: true };
    server({ ...mail, can_configure: true });
    expect((await api.betpracticeMe()).can_configure).toBe(true);
    for (const value of [false, undefined, 'true', 1]) {
      server({ ...mail, can_configure: value });
      expect((await api.betpracticeMe()).can_configure).toBe(false);
      expect(await api.canConfigure()).toBe(false);
    }
    server({ authenticated: false, email: null }, { ...owner, can_configure: true }); // credencial sin correo
    expect((await api.betpracticeMe()).can_configure).toBe(false);
  });
  it('sin sesión, con error o sin conexión se niega', async () => {
    const api = createAccessApi('https://back.test');
    for (const answer of [async () => new Response('{}', { status: 401 }), async () => new Response('', { status: 500 }), async () => { throw new TypeError('red'); }]) {
      vi.stubGlobal('fetch', vi.fn(answer));
      expect(await api.canConfigure()).toBe(false);
    }
  });
  it('por enlace directo no se dibuja nada antes de verificar', () => {
    for (const need of ['canConfigure', 'canManage'] as const) {
      const html = renderToStaticMarkup(<StudioProvider><Restricted need={need} apiBase="https://back.test"><p>CONTENIDO PRIVADO</p></Restricted></StudioProvider>);
      expect(html).not.toContain('CONTENIDO PRIVADO');
    }
    for (const page of [...RESTRICTED.filter(p => p !== 'radar'), 'accesos']) expect(appSource).toContain(`page === '${page}' && <Restricted`);
    // RADAR sigue montado al cambiar de pestaña, con el mismo permiso y la misma verificación.
    expect(appSource).toMatch(/canConfigure && radarOpen && <PageBoundary>.*<Restricted need="canConfigure" apiBase=\{apiBase\}><RadarIntegrado /);
  });
});

const account = (email: string | null, extra: Partial<Me> = {}): Me => ({ authenticated: true, is_admin: false, email, can_manage: false, can_configure: false, platforms: { betpractice: 'approved', scanner: 'none' }, ...extra });
const HOTMAIL = account('duenio_0925@hotmail.com', { can_manage: true, can_configure: true });
const GMAIL = account('duenio0925@gmail.com', { can_manage: true, can_configure: true });
const COMMON = account('comun@example.com');
const NOBODY = account(null, { authenticated: false });
const PRIVATE = ['radar', 'configuracion', 'perfil', 'accesos'];
const screen = (me: Me, hash: string) => {
  vi.stubGlobal('window', { location: { hash } });
  return renderToStaticMarkup(<StudioProvider><Shell access={{ me, logout: async () => {}, refresh: async () => {} }} apiBase="https://back.test" /></StudioProvider>);
};
const tabs = (html: string) => [...html.matchAll(/class="bp-pill[^"]*"[^>]*>([^<]+)</g)].map(m => m[1]);

describe('qué ve cada cuenta', () => {
  it.each([['Hotmail', HOTMAIL], ['Gmail', GMAIL]])('propietario %s: todas las pestañas y páginas', (_, me) => {
    expect(tabs(screen(me, '#/prepartido'))).toEqual(['1 GOL PRIMER TIEMPO', 'RANKING HT', 'TENDENCIAS DE LOS EQUIPOS', 'RADAR DE CUOTAS', 'FAVORITOS', 'AJUSTES', 'PERFIL', 'ACCESOS']);
    for (const page of ['prepartido', 'ranking', 'tendencias', 'favoritos', ...PRIVATE, 'cuota-real', 'explorar', 'backtesting']) expect(pageFor(page, me)).toBe(page);
  });
  it('cuenta común: solo las cuatro deportivas, en cualquier dirección y sin rastro del resto', () => {
    for (const hash of ['', '#/tendencias', '#/favoritos', '#/configuracion', '#/perfil', '#/accesos', '#/radar', '#/radar/partido', '#/propietario', '#/demo']) {
      const html = screen(COMMON, hash);
      expect(tabs(html)).toEqual(['1 GOL PRIMER TIEMPO', 'RANKING HT', 'TENDENCIAS DE LOS EQUIPOS', 'FAVORITOS']);
      expect(html).not.toMatch(/ajustes|perfil|accesos|configuracion|propietario|administra|radar/i);
    }
  });
  it('cuenta común: una dirección privada, conservada o desconocida lleva a 1 GOL', () => {
    for (const page of ['prepartido', 'ranking', 'tendencias', 'favoritos', 'explorar']) expect(pageFor(page, COMMON)).toBe(page);
    for (const page of [...PRIVATE, 'cuota-real', 'demo', 'propietario', 'dashboard', 'backtesting', 'en-vivo', 'mis-partidos', 'favoritos-vip', 'x']) expect(pageFor(page, COMMON), page).toBe('prepartido');
    expect(mainSource).toContain('demo && isOwnerSession(access.me)');
  });
  it('no avisa que existen secciones ocultas', () => {
    expect(titleFor('explorar')).toBe('BET PRACTICE ANÁLISIS');
    expect(titleFor('perfil')).toBe('PERFIL · BET PRACTICE ANÁLISIS');
    expect(appSource).not.toMatch(/Acceso denegado|sección es privada/);
  });
  it('la credencial con la sesión administrativa vencida ya no muestra ACCESOS', () => {
    const expired = account(null, { owner: true });
    expect(tabs(screen(expired, '#/prepartido'))).toEqual(['1 GOL PRIMER TIEMPO', 'RANKING HT', 'TENDENCIAS DE LOS EQUIPOS', 'FAVORITOS']);
    for (const page of PRIVATE) expect(pageFor(page, expired)).toBe('prepartido');
  });
});

describe('cambio de sesión', () => {
  it('otra cuenta, o ninguna, empieza de cero; un permiso distinto se actualiza', () => {
    for (const [a, b] of [[HOTMAIL, COMMON], [COMMON, GMAIL], [HOTMAIL, NOBODY], [COMMON, NOBODY], [HOTMAIL, GMAIL]]) expect(sessionChange(a, b)).toBe('restart');
    expect(sessionChange(HOTMAIL, { ...HOTMAIL })).toBe('same');
    expect(sessionChange(HOTMAIL, { ...HOTMAIL, can_manage: false, can_configure: false })).toBe('update');
    expect(sessionChange(null, COMMON)).toBe('update');
    expect(sessionChange(NOBODY, HOTMAIL)).toBe('update');
  });
  it('una credencial del propietario olvidada no le sirve a una cuenta común', async () => {
    const api = createAccessApi('https://back.test');
    server({ authenticated: true, email: COMMON.email, can_manage: false, can_configure: false }, owner);
    const me = await api.betpracticeMe();
    expect(me).toEqual(COMMON);
    expect(isOwnerSession(me)).toBe(false);
    expect(await api.canManage()).toBe(false);
    server({ authenticated: false, email: null }, owner);
    expect(await api.canManage()).toBe(true);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('red'); }));
    expect(await api.canManage()).toBe(false);
  });
  it('los permisos no se guardan en el navegador ni viajan entre pestañas', () => {
    for (const source of [gateSource, apiSource, appSource]) expect(source).not.toMatch(/localStorage|sessionStorage|indexedDB/);
    expect(gateSource).toContain("postMessage('changed')");
    for (const event of ['focus', 'visibilitychange', 'pageshow', 'message']) expect(gateSource).toContain(`addEventListener('${event}'`);
  });
});
