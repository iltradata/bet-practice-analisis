// RADAR DE CUOTAS: aislamiento, ausencia de datos inventados, equivalencia y vistas.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
// @ts-expect-error: el proyecto no incluye los tipos de Node; vitest entrega vacío un CSS importado, así que se lee del disco.
import { readFileSync } from 'node:fs';
import { NAV } from '../studio/StudioApp';
import { MARKETS, NO_FILTERS, TABS, VIEWS, applyFilters, checks, filterOptions, priceGroups, viewOf, type Filters, type Opportunity, type View } from './model';
import { findMarkets, loadMatchMarkets, loadRadar, loadValues, readOdds, type EventReading, type MatchMarketsData, type MatchRow, type MatchSignal, type MatchValidation, type Snapshot, type ValueSignal, type Values } from './source';
import { Audit, TopValue } from './Value';
import { RadarView } from './Radar';
import { ReadPanel } from './Reading';
import { MatchMarketsView } from './MatchMarkets';
import { LineComparison, PriceComparison } from './Comparison';
import { ago, gap, line, odds, percent, signedPercent } from './format';
import { HOUSES, LINE, NOW, PRICE, STALE, quote } from './testData';

const css: string = readFileSync(new URL('./radar.css', import.meta.url), 'utf8');
const sources = import.meta.glob(['./*.ts', './*.tsx', '!./*.test.*'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const others = import.meta.glob(['../**/*.{ts,tsx}', '!./**', '!../**/*.test.*'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const ALL: Opportunity[] = [LINE, PRICE, STALE];
const READING: EventReading = { ...LINE.event, fixtureId: null, readings: 1, readAt: new Date(NOW).toISOString(), previousAt: null, quotes: 40, dropped: 0, comparable: 0, moved: 0, markets: { 'remates-arco': ['Casa Int 1', 'Casa Int 2'] }, sameFeed: [], players: 46, identities: { confirmada: 41, probable: 3, 'sin-correspondencia': 2 }, unresolved: [{ name: 'Nombre parecido', status: 'probable', reason: '' }], excluded: { precio: 1 } };
const CREDITS = { used: 6, limit: 20, available: 14, remaining: 494, last: 5 };
const ready = (opportunities: Opportunity[], events: EventReading[] = [READING], canRead = false): Snapshot => ({ status: 'listo', provider: 'Prueba', readAt: new Date(NOW).toISOString(), houses: HOUSES, opportunities, events, credits: CREDITS, canRead });
const answer = (status: number, body: unknown) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));
afterEach(() => vi.unstubAllGlobals());
const draw = (view: View, snap: Snapshot | null, filters: Filters = NO_FILTERS) => renderToStaticMarkup(<RadarView view={view} snap={snap} filters={filters} onFilters={() => {}} onRetry={() => {}} now={NOW} />);

describe('integración', () => {
  it('está inmediatamente después de TENDENCIAS y el resto conserva su orden', () => {
    expect(NAV.map(n => n.label)).toEqual(['1 GOL PRIMER TIEMPO', 'RANKING HT', 'TENDENCIAS DE LOS EQUIPOS', 'RADAR DE CUOTAS', 'FAVORITOS', 'AJUSTES', 'PERFIL']);
  });
  it('el resto de la aplicación solo lo conoce por la navegación', () => {
    const users = (path: RegExp) => Object.entries(others).filter(([, s]) => path.test(s)).map(([f]) => f);
    expect(users(/\/radar\//)).toEqual([]); // la beta: la pestaña muestra ahora RADAR PERSONAL
    expect(users(/radarIntegrado\//)).toEqual(['../main.tsx', '../studio/StudioApp.tsx']);
  });
  it('solo consulta al servidor propio, no guarda nada y no usa cálculos de otras pestañas', () => {
    const files = Object.entries(sources).filter(([f]) => f !== './testData.ts'), app = files.map(([, s]) => s).join('\n');
    expect(app).not.toMatch(/\b(XMLHttpRequest|WebSocket|EventSource|localStorage|sessionStorage|indexedDB|setValue|setInterval|setTimeout)\b/);
    expect(files.filter(([, s]) => /\bfetch\(/.test(s)).map(([f]) => f)).toEqual(['./source.ts']);
    expect(app).not.toMatch(/the-odds-api\.com|api[-_]?key/i);
    expect([...app.matchAll(/from '(\.\.[^']+)'/g)].map(m => m[1])).toEqual(['../studio/ui', '../realApi']);
    expect(app).toContain("import { REAL_API_BASE } from '../realApi'");
    expect(app).toContain("import type { Route } from '../studio/ui'");
    expect(app).not.toContain('testData');
  });
  it('todas las reglas de estilo empiezan con .rq', () => {
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]+\{/g, '').split('}').map(r => r.split('{')[0].trim()).filter(Boolean);
    expect(rules.length).toBeGreaterThan(80);
    expect(rules.filter(s => !/^\.rq(?=[ {]|$)/.test(s))).toEqual([]);
    // Una lista de selectores separada por comas también tiene que empezar siempre con .rq.
    expect(rules.flatMap(r => r.replace(/:is\([^)]*\)/g, '').split(',')).filter(s => !/^\.rq(?=[ {]|$)/.test(s.trim()))).toEqual([]);
  });
});

describe('sin proveedor', () => {
  it('un servidor sin el módulo equivale a «sin proveedor» y ninguna vista muestra oportunidades', async () => {
    answer(404, { detail: 'Not Found' });
    const snap = await loadRadar();
    expect(snap).toEqual({ status: 'sin-proveedor' });
    for (const [id] of VIEWS) {
      const html = draw(id, snap);
      expect(html).toContain('Todavía no hay cuotas para analizar');
      expect(html).not.toContain('rq-card');
      expect(html).not.toMatch(/EV estimado<\/small>|de prueba|NaN|undefined/);
    }
  });
  it('error, carga y lectura vacía son estados distintos', () => {
    expect(draw('linea', { status: 'error', message: 'Límite del proveedor' })).toContain('Límite del proveedor');
    expect(draw('linea', null)).toContain('Cargando');
    expect(draw('linea', ready([]))).toContain('Sin diferencias de línea comprobadas');
    expect(draw('linea', ready([], []))).toContain('Todavía no hay partidos leídos');
    expect(draw('desactualizadas', ready([]))).toContain('Falta una segunda lectura');
    expect(draw('desactualizadas', ready([], [{ ...READING, previousAt: READING.readAt, comparable: 38, moved: 3 }]))).toContain('cambiaron 3 de 38');
  });
  it('un error del servidor no se confunde con falta de proveedor', async () => {
    answer(409, { detail: { code: 'credit_limit', message: 'Tope alcanzado' } });
    await expect(readOdds('x')).rejects.toThrow('Tope alcanzado');
    await expect(loadRadar()).rejects.toThrow('Tope alcanzado');
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('x'); }));
    await expect(loadRadar()).rejects.toThrow('No se pudo conectar con el servidor');
  });
  it('abrir la pestaña solo lee; gastar exige una acción', async () => {
    answer(200, ready([]));
    await loadRadar();
    expect(vi.mocked(fetch).mock.calls[0][1]).toMatchObject({ method: 'GET', credentials: 'include' });
    await findMarkets('ev');
    expect(vi.mocked(fetch).mock.calls[1][1]).toMatchObject({ method: 'POST', body: '{"event_id":"ev"}' });
  });
});

describe('proveedor conectado', () => {
  it('muestra proveedor, casas, mercados, lectura y créditos', () => {
    const html = draw('linea', ready([LINE]));
    for (const t of ['Prueba', '6 de 20', 'Partidos leídos', 'Remates al arco: Casa Int 1, Casa Int 2', '40 cuotas', '46 jugadores: 41 con identidad confirmada, 3 probables, 2 sin correspondencia', 'Nombre parecido', '1 diferencia descartada por identidad', 'Comparable con reservas', 'no apuestas de valor confirmadas']) expect(html).toContain(t);
  });
  it('solo quien puede gastar créditos ve el botón, con su costo', () => {
    expect(draw('linea', ready([]))).not.toContain('Leer un partido');
    expect(draw('linea', ready([], [READING], true))).toContain('Leer un partido');
    expect(renderToStaticMarkup(<ReadPanel credits={CREDITS} onRead={() => {}} />)).toContain('Quedan 14 créditos del tope de este mes');
  });
  it('sin cuota justa muestra referencia y diferencia, nunca EV', () => {
    const html = draw('precio', ready([{ ...PRICE, ev: null, fairOdds: null, fairProbability: null }]));
    expect(html).toContain('+25.3%');
    expect(html).toContain('Referencia');
    expect(html).not.toMatch(/EV estimado<|Cuota justa<|Prob\. justa</);
  });
  it('avisa cuando dos casas son el mismo origen', () => expect(draw('linea', ready([], [{ ...READING, sameFeed: [['A', 'B']] }]))).toContain('A y B publican las mismas cuotas y cuentan como una sola referencia'));
});

describe('vistas', () => {
  it('cada oportunidad aparece solo en la suya', () => {
    expect(ALL.map(viewOf)).toEqual(['linea', 'precio', 'desactualizadas']);
    for (const [id] of VIEWS) expect(draw(id, ready(ALL)).match(/class="rq-card/g)).toHaveLength(1);
  });
  it('muestra los valores recibidos y «—» cuando faltan', () => {
    expect(draw('linea', ready([LINE]))).toContain('+9.8%');
    expect(draw('precio', ready([{ ...PRICE, ev: null, fairOdds: null, fairProbability: null }]))).not.toMatch(/NaN|null|\+0/);
    expect([odds(null), line(undefined), percent(NaN), signedPercent(null), gap(1, null)]).toEqual(Array(5).fill('—'));
    expect([gap(0.5, 1.5), gap(2.6, 2.22, 2), signedPercent(-0.02)]).toEqual(['−1.0', '+0.38', '−2.0%']);
    expect(ago(null, NOW)).toBe('Sin hora de lectura');
  });
  it('la comparación de precio excluye otra línea; la de línea muestra todas', () => {
    const price = renderToStaticMarkup(<PriceComparison o={PRICE} mark={PRICE.fairOdds} markLabel="Cuota justa" />);
    expect(price).not.toContain('4.00');
    expect(price.match(/class="flag"/g)).toHaveLength(1);
    const lines = renderToStaticMarkup(<LineComparison o={LINE} mark={LINE.consensusLine} />);
    expect(lines.match(/scope="row"/g)).toHaveLength(4);
    expect(lines).not.toMatch(/NaN|Infinity/);
  });
});

describe('equivalencia', () => {
  const state = (o: Opportunity, label: string) => checks(o).find(c => c.label === label)?.state;
  it('sin identidad confirmada o sin reglas, no se da por confirmado', () => {
    const refs = [quote(2, 1.5, 2.1)];
    expect(state({ ...PRICE, quotes: refs }, 'Mismo jugador')).toBe('ok');
    expect(state({ ...PRICE, quotes: [quote(2, 1.5, 2.1, { player: { ...PRICE.player, identity: 'probable' }, rules: null })] }, 'Mismo jugador')).toBe('sin-dato');
    expect(checks({ ...PRICE, quotes: refs })[1]).toEqual({ label: 'Mismo jugador', state: 'ok', note: 'nombre, equipo y partido' });
    expect(state({ ...PRICE, quotes: [quote(2, 1.5, 2.1, { player: { ...PRICE.player, name: 'Otro jugador' } })] }, 'Mismo jugador')).toBe('sin-dato');
    expect(state({ ...PRICE, quotes: refs }, 'Horas próximas')).toBe('ok');
    expect(state({ ...PRICE, quotes: [quote(2, 1.5, 2.1, { sourceAt: new Date(NOW - 3_600_000).toISOString() })] }, 'Horas próximas')).toBe('no');
    expect(state({ ...PRICE, quotes: [quote(2, 1.5, 2.1, { sourceAt: null })] }, 'Horas próximas')).toBe('sin-dato');
    expect(state({ ...PRICE, quotes: [quote(2, 1.5, 2.1, { rules: null })] }, 'Mismas reglas')).toBe('sin-dato');
    expect(state({ ...PRICE, quotes: [] }, 'Mismo partido')).toBe('sin-dato');
  });
  it('detecta línea distinta en precio y no la exige en línea', () => {
    expect(state(PRICE, 'Misma línea')).toBe('no');
    expect(state(LINE, 'Misma línea')).toBeUndefined();
  });
  it('casas del mismo grupo de precio o de grupo desconocido no suman confirmaciones', () => expect(priceGroups(LINE)).toBe(1));
});

describe('filtros', () => {
  const ids = (f: Partial<Filters>) => applyFilters(ALL, { ...NO_FILTERS, ...f }).map(o => o.id);
  it('competición, partido, jugador sin tildes, mercado y casas', () => {
    expect(ids({})).toHaveLength(3);
    expect(ids({ player: 'nandu' })).toHaveLength(3);
    expect(ids({ player: 'otro' })).toEqual([]);
    expect(ids({ market: 'remates' })).toEqual(['s1']);
    expect(ids({ colombian: 'co2' })).toEqual(['l1']);
    expect(ids({ international: 'int2' })).toEqual(['l1', 'p1']);
    expect(ids({ competition: 'x' })).toEqual([]);
    expect(draw('linea', ready(ALL), { ...NO_FILTERS, market: 'pases' })).toContain('Ningún resultado con estos filtros');
  });
  it('sin datos no ofrece opciones, y los mercados son solo de jugador', () => {
    expect(filterOptions([], '')).toEqual({ competitions: [], events: [], colombian: [], international: [] });
    expect(MARKETS.map(m => m[0])).toEqual(['remates', 'remates-arco', 'asistencias', 'faltas', 'tarjetas', 'pases', 'roja']);
  });
});

describe('top value bets', () => {
  const S: ValueSignal = { id: 'v', rank: 1, sport: 'Fútbol', event: LINE.event, player: { id: 1, name: 'Jugador de prueba', team: 'Local', identity: 'confirmada' }, market: 'asistencias', line: 0.5, side: 'over', yes: true, house: 'Casa Int 1', odds: 9, readAt: new Date(NOW).toISOString(), class: 'modelo', verified: false, probability: 0.133, push: 0, fairOdds: 7.54, minimumOdds: 7.91, ev: 0.193, quality: 0.4, references: 0, spread: null, checks: { 'Jugador identificado': true, 'Reglas de liquidación': false }, model: { version: 'A1.0', status: 'en prueba', games: 17, starts: 0.9, plays: 0.8, minutes: 80, trained: 181 } };
  const RUN = { id: 2, at: new Date(NOW).toISOString(), hash: 'abc', series: 'Prueba', matches: 13, withOdds: 13, players: 535, predictions: 2140, playerQuotes: 8891, evaluated: 209, discarded: { 'EV insuficiente': 208 }, examples: { 'EV insuficiente': ['Uno'] }, leagues: { Liga: { entrenados: 181, partidos: 9 } }, models: { asistencias: 'A1.0' }, control: { name: 'Goles', quotes: 2080, houses: 8, computed: 177, positive: 0, meanEv: -0.06 }, usage: { apiFootball: 27, apiFootballToday: 25, apiFootballCap: 94, theOddsApi: 0 } };
  const listed = (signals: ValueSignal[], extra = {}): Values => ({ status: 'listo', full: true, signals, history: [], runs: [RUN], telegram: { mode: 'apagado', ready: false }, ...extra });
  const top = (v: Values | null) => renderToStaticMarkup(<TopValue values={v} now={NOW} onRetry={() => {}} />);
  it('es la primera vista y conserva las otras', () => expect(TABS.map(t => t[0])).toEqual(['top', 'precio', 'linea', 'desactualizadas', 'partido', 'historial']));
  it('muestra todos los datos y separa lo experimental de lo verificado', () => {
    const html = top(listed([S]));
    for (const t of ['Ninguna oportunidad verificada', 'Pruebas experimentales', 'Prueba experimental', 'Valor del modelo', 'Fútbol', 'Asistencias', 'Sí', '9.00', '7.54', '7.91', '13.3%', '+19.3%', 'Ninguna otra casa', '1 de 2 comprobaciones', 'A1.0']) expect(html).toContain(t);
    expect(html).not.toMatch(/>Verificada</);
    const ok = top(listed([{ ...S, verified: true }]));
    expect(ok).toContain('>Verificada<');
    expect(ok).toContain('Ninguna señal experimental vigente');
  });
  it('vacío, carga, error y falta de corridas no se confunden', () => {
    expect(top(listed([]))).toContain('Se evaluaron'.toLowerCase());
    expect(top(null)).toContain('Cargando');
    expect(top({ status: 'error', message: 'Falla' })).toContain('Falla');
    expect(top({ status: 'sin-corridas' })).toContain('Todavía no se analizó');
    expect(top(listed([], { full: false, runs: [] }))).not.toContain('experimental');
  });
  it('la auditoría muestra descartes, consumo y señales pasadas', () => {
    const html = renderToStaticMarkup(<Audit values={listed([], { history: [{ ...S, run: 1 }] })} onRetry={() => {}} />);
    for (const t of ['EV insuficiente', '208', '27 de 94', 'Corrida 1', 'Telegram: preparado y apagado']) expect(html).toContain(t);
    expect(html).not.toMatch(/NaN|undefined|null/);
  });
  it('un servidor sin el módulo no rompe la vista', async () => {
    answer(404, { detail: 'Not Found' });
    expect(await loadValues()).toEqual({ status: 'sin-corridas' });
  });
});

describe('OddsPapi', () => {
  const reading: EventReading = { ...READING, providers: ['OddsPapi'], exchange: 5, inactive: 582, pinnacle: 0 };
  const papi = { credits: { used: 6, limit: 10, available: 4, remaining: 244, last: 1 }, plan: { limit: 250, used: 6, houses: 366, props: 366, live: 0, included: ['Pinnacle', 'BetPlay'], pinnacle: true } };
  const snap = { ...ready([PRICE], [reading], true), oddsPapi: papi } as Snapshot;
  it('muestra procedencia, plan, consumo y que Pinnacle no trae mercados de jugador', () => {
    const html = draw('precio', snap);
    for (const t of ['Solicitudes OddsPapi', '6 de 10', '366 casas en el plan', 'ninguna con cuotas en vivo', 'OddsPapi: 40 cuotas', 'Pinnacle cubre el partido, pero sin mercados de jugador', '582 cuotas marcadas inactivas', 'Buscar partidos en OddsPapi · hasta 1 solicitud']) expect(html).toContain(t);
    expect(html).not.toContain('Este proveedor no trae casas colombianas');
  });
  it('sin OddsPapi la pantalla queda como antes', () => {
    const html = draw('precio', ready([PRICE], [READING], true));
    expect(html).not.toContain('OddsPapi');
    expect(html).toContain('Créditos del mes');
  });
  it('quien no puede leer no ve el botón que gasta', () => {
    expect(draw('precio', { ...snap, canRead: false } as Snapshot)).not.toContain('Buscar partidos en OddsPapi');
  });
});

describe('MERCADOS DE PARTIDO', () => {
  const at = new Date(NOW).toISOString(), RULES = 'Reglas equivalentes con reservas';
  const row = (extra: Partial<MatchRow>): MatchRow => ({ id: 'r', market: 'goles', side: 'over', line: 2.75, kind: 'cuarto', pinnacle: { odds: 1.925, active: true, changedAt: at, limit: 810 }, probability: 0.5046, fairOdds: 1.982, margin: 0.03,
    results: { win: 0.34, halfWin: 0.219, push: 0, halfLoss: 0, lose: 0.441 }, targets: { betplay: { odds: 1.85, active: true, changedAt: at, edge: -0.066, ev: -0.059, status: 'sin-ventaja', rules: 'equivalente-con-reservas' } }, comparability: 'con-reservas', reasons: [RULES], ...extra });
  const none = { computed: 0, mean: null, best: null, positive: 0 };
  const data = (rows: MatchRow[], started = false): MatchMarketsData => ({ status: 'listo', source: 'OddsPapi', rulesDate: '2026-12-27', minimumEv: 0.02, validation: null, signals: null, scan: null, houses: [{ id: 'betano', name: 'Betano', platform: 'Kaizen Gaming', covered: false, rules: { goles: 'equivalente-con-reservas', handicap: 'equivalente-con-reservas' } }], matches: [{ event: LINE.event, started, readAt: at, previousAt: null, movements: [], rows, summary: { betplay: { computed: 1, mean: -0.059, best: -0.059, positive: 0 }, rushbet: none, betano: none }, sites: { pinnacle: { domain: 'www.pinnacle.com', local: false }, betplay: { domain: 'tienda.betplay.com.co', local: true }, rushbet: { domain: 'www.rushbet.co', local: true } } }] });
  const show = (d: MatchMarketsData | null) => renderToStaticMarkup(<MatchMarketsView data={d} now={NOW} onRetry={() => {}} />);
  it('muestra partido, línea, cuotas, probabilidad, cuota justa, edge, EV y horas', () => {
    const html = show(data([row({}), row({ id: 'h', market: 'handicap', side: 'away', line: 1, kind: 'entero' })]));
    for (const t of ['Local de prueba – Visitante de prueba', 'Competición de prueba', 'Más de 2.75', 'Visitante de prueba +1.0', '1.925', '50.5%', '1.98', '1.85', '−6.6%', '−5.9%', 'Con reservas', 'no es una conclusión sobre las casas', 'Kambi', 'Sin EV calculado']) expect(html).toContain(t);
    expect(html.match(/reglas equivalentes con reservas/g)).toHaveLength(1);
  });
  it('sin calcular queda vacío y las no comparables se ocultan con su cantidad', () => {
    const html = show(data([row({}), row({ id: 'n', line: 5.5, pinnacle: null, probability: null, fairOdds: null, results: null, comparability: 'no-comparable', reasons: ['Pinnacle no ofrece esta línea'] })]));
    expect(html).toContain('Ver 1 no comparables');
    expect(html).not.toContain('Más de 5.5');
    expect(html).not.toMatch(/NaN|undefined|null/);
  });
  it('un EV positivo sin confirmar no se presenta como oportunidad', () => {
    const html = show(data([row({ targets: { betplay: { odds: 2.2, active: true, changedAt: at, edge: 0.11, ev: 0.1, status: 'estimada', rules: 'equivalente-con-reservas' } } })]));
    expect(html).toContain('Sin confirmar');
    expect(html).toMatch(/Oportunidades confirmadas<\/dt><dd>Ninguna/);
    expect(html).not.toContain('class="good"');
  });
  it('Betano sin cuotas de Colombia queda deshabilitada y fuera de filtros y tablas', () => {
    const html = show(data([row({})]));
    for (const t of ['Sin cobertura: deshabilitada', 'leídas el 27/12/2026']) expect(html).toContain(t);
    expect(html).not.toContain('<option value="betano">');
    expect(html.match(/Betano/g)).toHaveLength(1);
  });
  const SIGNAL: MatchSignal = { id: 's', rank: 1, event: LINE.event, market: 'goles', side: 'over', line: 2.5, house: 'betplay', alsoAt: ['rushbet'], label: 'experimental', odds: 2.1, probability: 0.5, fairOdds: 2, minimumOdds: 2.04, margin: 0.026, ev: 0.05, readAt: at, state: 'vigente', checkedAt: at, nowOdds: 2.08, nowEv: 0.04 };
  const totals = { signals: 1, clv: 0.031, clvMatches: 1, profit: -1, settledMatches: 1 };
  it('las señales dicen qué evidencia tienen, la cuota mínima y las dos casas de Kambi juntas', () => {
    const html = show({ ...data([row({})]), signals: { current: [SIGNAL], history: [], totals } } as MatchMarketsData);
    for (const t of ['Candidata experimental', 'No son apuestas recomendadas', 'Más de 2.5 goles', 'BetPlay y Rushbet', 'Mínima de entrada', '2.04', '2.08', '+4.0%', '1 fuente']) expect(html).toContain(t);
    expect(html).not.toMatch(/Value validada|Value de mercado|Señales anteriores/);
    expect(show({ ...data([row({})]), signals: { current: [], history: [], totals } } as MatchMarketsData)).toContain('Ninguna señal vigente');
  });
  it('el historial muestra CLV, marcador, unidades simuladas y lo que falta queda vacío', () => {
    const past = { ...SIGNAL, state: 'vencida', clv: 0.031, score: [1, 0], profit: -1 }, missing = { ...SIGNAL, id: 't', state: 'retirada', clv: null, score: null, profit: null };
    const html = show({ ...data([row({})]), signals: { current: [], history: [past, missing], totals } } as MatchMarketsData);
    for (const t of ['+3.1% en 1 partidos', '1-0', '−1.00', 'La cuota bajó de la mínima', 'Retirada por la casa', 'simulado']) expect(html).toContain(t);
    expect(html).not.toMatch(/NaN|undefined|null/);
  });
  it('entre dos lecturas distingue cambios, cuotas quietas, atrasos y falta de novedades', () => {
    const base = data([row({})]) as Extract<MatchMarketsData, { status: 'listo' }>, states = ['movió', 'estable', 'atrasada', 'sin-novedad', 'suspendida', 'retirada'] as const;
    const html = show({ ...base, matches: [{ ...base.matches[0], previousAt: at, movements: states.map(state => ({ id: state, house: 'betplay' as const, state })) }] });
    for (const t of ['1 cambiaron', '1 siguen iguales y activas', '1 siguen iguales aunque Pinnacle cambió', 'no se sabe si es la casa o el proveedor', '1 suspendidas', '1 retiradas']) expect(html).toContain(t);
  });
  it('el botón de lectura dice lo que cuesta y solo aparece si la cuenta puede leer', () => {
    expect(show({ status: 'sin-lecturas', scan: { available: 220 } })).toMatch(/2 solicitudes[\s\S]*Quedan 220 solicitudes/);
    expect(show({ status: 'sin-lecturas', scan: null })).not.toContain('solicitudes');
  });
  it('la evaluación muestra muestra, rango y estado de cada mercado', () => {
    const validation: MatchValidation = { date: '2026-12-27', summary: 'Resumen de prueba.', approved: [], houses: [{ house: 'betplay', market: 'handicap', matches: 72, mean: -0.0835, closing: -0.0837, positiveTime: 0.0065 }], signals: [{ name: 'Goles', matches: 58, clv: [0.034, 0.01, 0.063], falsePositives: 0.38, profit: null, settled: 0, minutes: 3.6, state: 'Experimental' }] };
    const html = show({ status: 'sin-lecturas', validation });
    for (const t of ['Resumen de prueba.', '−8.4%', '72', '+3.4% (entre +1.0% y +6.3%)', '38.0%', '4 min', 'Experimental']) expect(html).toContain(t);
  });
  it('partido empezado, carga, error y falta de lecturas son estados distintos', () => {
    expect(show(data([row({})], true))).toContain('queda como observación');
    expect(show(null)).toContain('Cargando');
    expect(show({ status: 'error', message: 'Sin conexión' })).toContain('Sin conexión');
    expect(show({ status: 'sin-lecturas' })).toContain('Todavía no hay partidos leídos');
  });
  it('un servidor sin el módulo equivale a no tener lecturas', async () => {
    answer(404, { detail: 'Not Found' });
    expect(await loadMatchMarkets()).toEqual({ status: 'sin-lecturas' });
  });
});
