// Preset privado: qué ve cada sesión, qué se exporta y colores de la probabilidad. Los límites son inventados.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { blankPreset, builtinPresets, seedPresets, SNIPER_ID, SNIPER_PARAMS_ID, stateOf, visiblePresets } from './filters';
import { NO_PRIVATE, PresetChanged, exportFavorites, followPreset, keepPrivateOrigins, hidesOrigin, isPrivatePreset, privateApi, resolvePrivate, splitPresets } from './privatePresets';
import { makeOrigin } from './favorites';
import { probClass } from './pages/PrePartido';
import type { CouponPreset } from './store';
import type { StudioFixture } from './data';

const limits = { active: ['c:avg'], ranges: { 'c:avg': { min: 61, max: null } } };
const main: CouponPreset = { ...blankPreset('abc', 'PARÁMETROS SNIPER'), ...limits, role: 'sniper-params' };
const retired: CouponPreset = { ...blankPreset(SNIPER_ID, 'SNIPER'), builtin: true, active: ['c:min'], ranges: { 'c:min': { min: 11, max: null } } };
const auto: CouponPreset = { ...blankPreset(SNIPER_PARAMS_ID, 'PARÁMETROS SNIPER'), ...limits, builtin: true, role: 'sniper-params' };
const mine = blankPreset('mio', 'MI PRESET');

describe('presets privados guardados en el navegador', () => {
  it('se apartan sin modificarse, con sus copias aunque tengan otro nombre; los demás quedan', () => {
    const copy = { ...main, id: 'c1', name: 'PARÁMETROS SNIPER (copia)', role: undefined };
    const renamed = { ...main, id: 'c2', name: 'OTRO NOMBRE', role: undefined };
    const { open, held } = splitPresets([...builtinPresets('x'), retired, main, copy, renamed, mine]);
    expect(open.map(p => p.name)).toEqual(['7 CRITERIOS', 'RACHA SIN GOL HT 2+', 'MI PRESET']);
    expect(held).toEqual([retired, main, copy, renamed]);
    expect(held[1]).toBe(main);
  });
  it('un preset propio marcado como no privado sigue visible aunque coincida', () => {
    const own = { ...main, id: 'c3', name: 'PARAMETROS SNIPER', role: undefined, private: false };
    expect(isPrivatePreset(own)).toBe(false);
    expect(splitPresets([main, own]).open).toEqual([own]);
  });
  it('una instalación nueva solo recibe los dos presets públicos, sin la configuración privada', () => {
    const { presets } = seedPresets([]);
    expect(visiblePresets(presets).map(p => p.name)).toEqual(['7 CRITERIOS', 'RACHA SIN GOL HT 2+']);
    expect(presets.some(isPrivatePreset)).toBe(false);
  });
});

describe('qué presets privados usa cada sesión', () => {
  it('sin permiso, ninguno, aunque haya una copia en el navegador', () => {
    expect(resolvePrivate(NO_PRIVATE, [main])).toEqual({ items: [], upload: false });
    expect(resolvePrivate({ allowed: false, version: 3, items: [main] }, [main])).toEqual({ items: [], upload: false });
  });
  it('con permiso: la copia compartida; solo si no existe, la local real se sube sin cambios', () => {
    const server = { ...main, id: 'srv' };
    for (const local of [[], [main], [retired, main], [auto]]) expect(resolvePrivate({ allowed: true, version: 1, items: [server] }, local)).toEqual({ items: [server], upload: false });
    expect(resolvePrivate({ allowed: true, version: 0, items: [] }, [retired, main])).toEqual({ items: [retired, main], upload: true });
    expect(resolvePrivate({ allowed: true, version: 0, items: [] }, [auto])).toEqual({ items: [auto], upload: false });
  });
  it('un «PARAMETROS SNIPER» propio sin marcar conserva id y valores', () => {
    const { items } = resolvePrivate({ allowed: true, version: 0, items: [] }, [{ ...main, name: 'PARAMETROS SNIPER', role: undefined }]);
    expect(items).toEqual([main]);
  });
});

describe('consulta al backend', () => {
  afterEach(() => vi.unstubAllGlobals());
  const answer = (status: number, body: unknown) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));
  it('401, 403, 404 o una respuesta rara equivalen a no tener permiso; un 500 se reintenta', async () => {
    for (const status of [401, 403, 404]) { answer(status, { detail: 'x' }); expect(await privateApi.load()).toEqual(NO_PRIVATE); }
    answer(200, { items: [main] }); expect(await privateApi.load()).toEqual(NO_PRIVATE);
    answer(500, {}); await expect(privateApi.load()).rejects.toThrow();
  });
  it('no manda ningún correo y no usa la caché del navegador', async () => {
    answer(200, { allowed: true, version: 4, items: [main] });
    await privateApi.load();
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(String(url)).toMatch(/\/private-presets$/);
    expect(init).toMatchObject({ credentials: 'include', cache: 'no-store' });
  });
});

describe('cambios hechos con el otro correo', () => {
  const changed = { ...main, ranges: { 'c:avg': { min: 70, max: null } } };
  it('los filtros en pantalla siguen al preset, salvo que haya cambios sin guardar', () => {
    expect(followPreset(main, changed, stateOf(main))).toEqual(stateOf(changed));
    expect(followPreset(main, changed, { ...stateOf(main), allCriteria: true })).toBeNull();
    expect(followPreset(main, changed, stateOf(changed))).toBeNull(); // lo guardó esta misma sesión
    expect(followPreset(main, { ...main }, stateOf(main))).toBeNull();
    expect(followPreset(main, mine, stateOf(main))).toBeNull(); // cambió de preset, no su contenido
  });
  it('guardar manda la versión de partida y un 409 se distingue de otro error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 409 })));
    await expect(privateApi.save([main], 4)).rejects.toBeInstanceOf(PresetChanged);
    expect(JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]!.body))).toEqual({ items: [main], version: 4 });
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })));
    await expect(privateApi.save([main], 4)).rejects.not.toBeInstanceOf(PresetChanged);
    vi.unstubAllGlobals();
  });
});

describe('favoritos', () => {
  const fx = { id: 1, home_team: { name: 'A' }, away_team: { name: 'B' }, competition: 'Liga', league_id: 1 } as unknown as StudioFixture;
  const of = (preset: CouponPreset, strategy: string) => makeOrigin(fx, { strategy, preset, filters: null, applied: true, profile: null, snapshot: null });
  const fav = { ...fx, origins: [of(main, 'SNIPER'), of(mine, 'MI PRESET')] };
  it('la configuración privada se oculta y no se exporta sin permiso; el favorito guardado no cambia', () => {
    const before = JSON.stringify(fav);
    expect([hidesOrigin(fav.origins[0], false), hidesOrigin(fav.origins[0], true), hidesOrigin(fav.origins[1], false)]).toEqual([true, false, false]);
    const [out] = exportFavorites([fav], false);
    expect(out.origins![0]).toMatchObject({ strategy: 'SNIPER', preset: null, filters: null });
    expect(out.origins![1]).toBe(fav.origins[1]);
    expect(JSON.stringify(out).replace(/\d{4}-\d\d-\d\dT[^"]*/g, '')).not.toContain('61');
    expect(exportFavorites([fav], true)[0]).toBe(fav);
    expect(JSON.stringify(fav)).toBe(before);
  });
});

describe('restaurar un respaldo sin la configuración privada', () => {
  const fx = { id: 1, home_team: { name: 'A' }, away_team: { name: 'B' }, competition: 'Liga', league_id: 1 } as unknown as StudioFixture;
  const fav = { ...fx, origins: [makeOrigin(fx, { strategy: 'SNIPER', preset: main, filters: null, applied: true, profile: null, snapshot: null })] };
  it('conserva la configuración del mismo favorito ya guardado; en otro navegador queda sin ella', () => {
    const file = JSON.parse(JSON.stringify(exportFavorites([fav], false))) as StudioFixture[];
    expect(file[0].origins![0].preset).toBeNull();
    expect(keepPrivateOrigins(file, [fav])).toEqual([fav]);
    expect(keepPrivateOrigins(file, [])).toEqual(file);
    expect(keepPrivateOrigins(file, [{ ...fav, id: 2 }])).toEqual(file);
  });
});

describe('color de la Prob. estimada', () => {
  it('80 verde, 79 y 51 amarillo, 50 rojo, ausente gris', () => {
    expect([0.8, 0.79, 0.51, 0.5].map(probClass)).toEqual(['prob-hi', 'prob-mid', 'prob-mid', 'prob-lo']);
    expect([null, undefined, NaN].map(probClass)).toEqual(['', '', '']);
  });
  it('usa el porcentaje que se ve en pantalla', () => {
    expect([0.796, 0.794, 0.506, 0.504, 1, 0.01].map(probClass)).toEqual(['prob-hi', 'prob-mid', 'prob-mid', 'prob-lo', 'prob-hi', 'prob-lo']);
  });
});
