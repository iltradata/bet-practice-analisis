// AJUSTES y PERFIL: solo con la confirmación del servidor; sin ella no se muestran ni se abren por enlace.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createAccessApi } from './accessApi';
import { NAV, RESTRICTED, Restricted, navFor } from '../studio/StudioApp';
import { StudioProvider } from '../studio/store';
import appSource from '../studio/StudioApp.tsx?raw';

afterEach(() => vi.unstubAllGlobals());
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const none = { authenticated: false, is_admin: false, email: null, platforms: { betpractice: 'none', scanner: 'none' } };
const owner = { authenticated: true, is_admin: true, owner: true, email: null, platforms: { betpractice: 'approved', scanner: 'approved' } };
const server = (mail: unknown, main: unknown = none) =>
  vi.stubGlobal('fetch', vi.fn(async (url: string) => ok(url.endsWith('/betpractice/access/me') ? mail : main)));

describe('AJUSTES y PERFIL', () => {
  it('la navegación los quita por completo y conserva el resto', () => {
    expect(navFor(true)).toEqual([...NAV]);
    expect(navFor(false).map(n => n.id)).toEqual(['prepartido', 'tendencias', 'favoritos']);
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
  it('por enlace directo no se dibuja nada antes de verificar, ni siquiera con permiso previo', () => {
    for (const allowed of [false, true]) {
      const html = renderToStaticMarkup(<StudioProvider><Restricted allowed={allowed} apiBase="https://back.test"><p>CONTENIDO PRIVADO</p></Restricted></StudioProvider>);
      expect(html).not.toContain('CONTENIDO PRIVADO');
    }
    for (const page of RESTRICTED) expect(appSource).toContain(`page === '${page}' && <Restricted`);
  });
});
