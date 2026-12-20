// El módulo no puede alterar otras pestañas ni consultar a API-Football.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
// @ts-expect-error: el proyecto no incluye los tipos de Node; vitest entrega vacío un CSS importado, así que se lee del disco.
import { readFileSync } from 'node:fs';
import { DEFAULT_WINDOW, leagueRows, makeRow, type Row } from './model';
import { VIEWS, Views, type Team } from './views';

const css: string = readFileSync(new URL('./tendencias.css', import.meta.url), 'utf8');
const sources = import.meta.glob(['./*.ts', './*.tsx', '!./*.test.*'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const others = import.meta.glob(['../studio/**/*.{ts,tsx}', '../access/**/*.{ts,tsx}', '!../**/*.test.*'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('aislamiento', () => {
  it('todas las reglas de estilo empiezan con .td', () => {
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]+\{/g, '').split('}').map(r => r.split('{')[0].trim()).filter(Boolean);
    expect(rules.length).toBeGreaterThan(80);
    expect(rules.flatMap(r => r.split(',')).filter(s => !/^\.td(?=[ {]|$)/.test(s.trim()))).toEqual([]);
  });
  it('no usa ninguna función que consulte al proveedor ni escribe datos', () => {
    const code = Object.values(sources).join('\n').replace(/\/\/.*$/gm, '');
    expect(Object.keys(sources)).toHaveLength(9);
    expect(code).not.toMatch(/\b(loadFixtures|useFixtures|loadHistory|renewHistory|loadScanner|loadOdds|loadStats|useSavedHistories|MissingSeasons|fetch|setValue|localStorage)\b/);
    expect(code).toContain("useHistories(keys, 'never')");
  });
  it('el resto de la aplicación solo lo conoce por la navegación', () => {
    expect(Object.entries(others).filter(([, s]) => /tendencias\/(Tendencias|Rankings|ranking|model|views|data)/.test(s)).map(([f]) => f)).toEqual(['../studio/StudioApp.tsx']);
  });
  it('la tabla principal y FAVORITOS solo usan el indicador, cargado aparte y con lo ya guardado', () => {
    expect(Object.entries(others).filter(([, s]) => /tendencias\/aligned/.test(s)).map(([f]) => f)).toEqual(['../studio/pages/FavTable.tsx', '../studio/pages/PrePartido.tsx']);
  });
});

describe('vistas', () => {
  const team = (side: 'home' | 'away', rows: Row[]): Team => ({ side, id: 1, name: side === 'home' ? 'Uno' : 'Dos', logo: null, every: rows, rows, at: { home: rows, away: [] }, venue: 'all' });
  const rows = Array.from({ length: 7 }, (_, i) => makeRow({ id: i, t: 10 - i, date: '2026-12-01T00:00:00Z', competition: 'Liga' }, true, 'X', { home: 2, away: 1 }, i ? { home: 1, away: 0 } : null));
  const draw = (view: (typeof VIEWS)[number][0], list: Row[]) => renderToStaticMarkup(<Views view={view} teams={[team('home', list), team('away', [])]} size={DEFAULT_WINDOW} league={leagueRows([], 0)} ranks={[[], []]} alignment={{ list: [], unsure: false, custom: false }} />);
  it('son seis y ninguna falla con muestra parcial, dato faltante o equipo sin partidos', () => {
    expect(VIEWS).toHaveLength(6);
    for (const [id] of VIEWS) for (const list of [rows, []]) expect(draw(id, list)).not.toMatch(/NaN|undefined|Infinity/);
  });
  it('muestra aciertos y muestra real, y «s/d» en vez de cero', () => {
    const html = draw('mercados', rows);
    expect(html).toContain('<b>100%</b> <small>7/7</small>');
    expect(html).toContain('<b>100%</b> <small>6/6</small>'); // sin dato del 1.er tiempo en un partido
    expect(html).toContain('<em>s/d</em>');
    expect(draw('resumen', rows)).toContain('7 de 20 partidos (muestra parcial)');
  });
  it('no inventa minutos', () => expect(draw('tiempos', rows)).toContain('Los partidos guardados no incluyen el minuto de los goles'));
});
