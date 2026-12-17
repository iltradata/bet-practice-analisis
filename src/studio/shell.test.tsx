// Barra superior sin «Perfil activo» y sistema de perfiles intacto; panel de caché.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import appSource from './StudioApp.tsx?raw';
import profileSource from './pages/Profile.tsx?raw';
import pageSource from './pages/PrePartido.tsx?raw';
import { DEFAULT_USER_PROFILE, StudioProvider } from './store';
import { PresetManager } from './pages/PrePartido';
import { EMPTY_FILTERS, filtersLabel, seedPresets } from './filters';
import { CacheTables } from './pages/CachePanel';

describe('etiqueta superior', () => {
  it('no se muestra, y el perfil PRINCIPAL sigue existiendo con su selector', () => {
    expect(appSource).not.toContain('Perfil activo');
    expect(DEFAULT_USER_PROFILE.name).toBe('PRINCIPAL');
    expect(profileSource).toContain('profiles');
  });
});
describe('panel de caché', () => {
  it('separa lecturas guardadas de consultas reales y tolera un servidor sin contadores', () => {
    const html = renderToStaticMarkup(<CacheTables local={{ day: '2026-12-15', counts: { odds: { cache: 4, expired: 1 } } }}
      server={{ day: '2026-12-15', totals: {}, endpoints: { fixtures: { cache_hit: 40, shared: 2, provider_call: 3 } }, stored_responses: 9, stored_bytes: 1_048_576 }} />);
    expect(html).toContain('<td>42</td><td><b>3</b></td>');
    expect(html).toContain('<th>Cuotas</th><td>4</td><td>0</td><td>0</td><td>1</td>');
    expect(renderToStaticMarkup(<CacheTables local={null} server="off" />)).toContain('no informó sus contadores');
  });
});

describe('barra superior y panel lateral', () => {
  it('no muestra «Datos reales (API-Football)» y conserva el contador y la salida', () => {
    expect(appSource).not.toContain('Datos reales');
    expect(appSource).toContain('<ApiUsageBadge />');
    expect(appSource).toContain('access.logout()');
  });
  it('un solo indicador de filtros', () => {
    expect(filtersLabel(EMPTY_FILTERS)).toBe('FILTROS');
    expect(filtersLabel({ ...EMPTY_FILTERS, active: ['a'] })).toBe('FILTROS (1 ACTIVO)');
    expect(filtersLabel({ ...EMPTY_FILTERS, active: ['a', 'b', 'c'] })).toBe('FILTROS (3 ACTIVOS)');
  });
  it('el bloque Perfil solo aparece con dos perfiles o más', () => {
    expect(pageSource).toContain('{settings.userProfiles.length > 1 && <Section title="Perfil" open>');
  });
  it('Estrategia: visibles el selector y Guardar cambios; el resto, dentro de Administrar estrategias', () => {
    const { presets } = seedPresets([]);
    const snapshot = () => ({ filters: EMPTY_FILTERS, sort: 'time' as const, book: 'best', hideNoOdds: false });
    const html = renderToStaticMarkup(<StudioProvider><PresetManager presets={presets} savePresets={() => {}} currentId={presets[0].id} onLoad={() => {}} snapshot={snapshot} dirty /></StudioProvider>);
    const [outside, inside] = html.split('<summary>Administrar estrategias</summary>');
    expect(outside).toContain('Guardar cambios');
    expect(outside).toContain('Cambios sin guardar');
    expect(outside).not.toContain('Duplicar');
    expect(outside).not.toContain('controles activos');
    for (const action of ['Guardar como nuevo', 'Duplicar', 'Renombrar', 'Crear vacío', 'Eliminar']) expect(inside).toContain(action);
  });
});
