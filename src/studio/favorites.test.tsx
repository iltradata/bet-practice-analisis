// Favoritos: estrategia de origen, captura de datos, duplicados, registros anteriores y columnas de la tabla.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CUSTOM, LEGACY, addSelection, hasOrigin, lastSnapshot, makeOrigin, manualOrigin, mergeDuplicates, originsOf, refreshFixtures, rowFromSnapshot, snapshotQuote, strategiesOf, strategyFor, takeSnapshot, type FavOrigin } from './favorites';
import { RACHA_HT00_ID, SEVEN_ID, blankPreset, seedPresets, stateOf, type FilterRow } from './filters';
import { DEFAULT_PROFILE, buildLeagueIndexes, leagueIndex, type HistMatch } from './engine';
import { DEFAULT_USER_PROFILE, type CouponPreset } from './store';
import { HOUSE_BY_ID } from './bookmakers';
import { STANDARD_CRITERIA } from './prematch';
import { MatchRow, TABLE_COLS, TABLE_HEADERS, TABLE_STATS, TABLE_STREAKS, computeRow } from './pages/PrePartido';
import { StrategyTags, favAnalysis, rowFor, savedQuote } from './pages/FavTable';
import { evaluate, favoritesPlan } from './pages/Favorites';
import { AnalyzeDialog } from './pages/PrePartido';
import { splitDay, type DayWork } from './dayAnalysis';
import type { RealAnalysis } from '../realApi';
import { buildStudioBackup, validateStudioBackup } from './backup';
import type { StudioFixture } from './data';

const presets = seedPresets([]).presets;
// Preset privado de mentira: sus límites no son los reales.
const sniper: CouponPreset = { ...blankPreset('privado', 'PARÁMETROS SNIPER'), role: 'sniper-params', active: ['k:ht_under0.5:home'], ranges: { 'k:ht_under0.5:home': { min: 2, max: null } } };
const seven = presets.find(p => p.id === SEVEN_ID)!;
const racha = presets.find(p => p.id === RACHA_HT00_ID)!;

const T = Date.parse('2026-12-20T20:00:00Z');
const team = (id: number) => ({ id, name: `Equipo ${id}`, logo: null });
const fx = (id = 1): StudioFixture => ({
  id, date: new Date(T).toISOString(), status: { short: 'NS', long: 'Not Started', elapsed: null }, competition: 'Premier League', country: 'England', country_code: 'GB', round: null,
  home_team: team(10), away_team: team(20), goals: { home: null, away: null }, league_id: 39, league_season: 2026,
});
const matches: HistMatch[] = Array.from({ length: 40 }, (_, i) => {
  const t = T - (i + 1) * 4 * 86_400_000; const [h, a] = [[10, 30], [20, 40], [30, 10], [40, 20]][i % 4];
  const ht = i % 3 ? 1 : 0;
  return { id: 100 + i, date: new Date(t).toISOString(), t, status: 'FT', home: team(h), away: team(a), ft: { home: ht + 1, away: 1 }, ht: { home: ht, away: 0 }, leagueId: 39, season: 2026 } as HistMatch;
});
const live = (f: StudioFixture) => computeRow(f, {
  index: leagueIndex(buildLeagueIndexes(matches), 39), status: new Map([['39:2026', 'ready'], ['39:2025', 'error']]),
  profile: { ...DEFAULT_PROFILE, minSample: 1 }, user: DEFAULT_USER_PROFILE, kind: 'league', universe: 'profile', critSet: STANDARD_CRITERIA,
});
const quote = { house: HOUSE_BY_ID.get('betano')!, odd: 1.4 };
const origin = (f: StudioFixture, strategy: string, preset: CouponPreset | null): FavOrigin =>
  makeOrigin(f, { strategy, preset, filters: preset ? stateOf(preset) : null, applied: true, profile: 'PRINCIPAL', snapshot: takeSnapshot(live(f), null, quote) });
const pick = (strategy: string, o: number | null = 1.4) => ({ marketId: 'ht_over05', odd: o, bookmaker: 'Betano', strategy, savedAt: '2026-12-15T12:00:00Z' });
const render = (f: StudioFixture, r = rowFor(f, live(f))) => renderToStaticMarkup(
  <MatchRow r={r} cols={TABLE_COLS} markets={['ht_over05']} stats={TABLE_STATS} streaks={TABLE_STREAKS} htMin={null} universe="profile" fav onFav={() => {}} best={() => savedQuote(f)} scanner={null}
    onScanner={() => {}} inScope pending={false} onMatches={() => {}} onSample={() => {}} onComp={() => {}} onOpen={() => {}} show={{ ppg: true, book: true, value: true }} noOdds="not_requested" />);

describe('con qué estrategia se seleccionó', () => {
  const row = (under: number): FilterRow => ({ ready: true, fair: 1.3, fairN: 40, book: 1.4, value: 5, htN: { home: 35, away: 35 }, crit: null, scan: null, stats: new Map(),
    streaks: new Map([['ht_under0.5', { home: { current: under, max: under, n: 35 }, away: { current: 0, max: 3, n: 35 } }]]) });
  it('usa el preset cargado si el partido cumple sus límites', () => {
    expect(strategyFor(sniper, false, row(2))).toBe('SNIPER');
    expect(strategyFor(racha, false, row(2))).toBe('RACHA SIN GOL HT 2+');
    expect(strategyFor(seven, false, row(0))).toBe('7 CRITERIOS'); // sin límites: vale para cualquier partido
    expect(strategyFor(blankPreset('x', 'Mi preset'), false, row(0))).toBe('MI PRESET');
  });
  it('es PERSONALIZADO si no los cumple, si hay cambios sin guardar o si no hay preset', () => {
    expect(strategyFor(sniper, false, row(1))).toBe(CUSTOM);
    expect(strategyFor(sniper, true, row(2))).toBe(CUSTOM);
    expect(strategyFor(null, false, row(2))).toBe(CUSTOM);
  });
});

describe('registro del origen', () => {
  it('guarda preset, configuración, fecha, partido, competición, mercado y datos', () => {
    const o = originsOf(addSelection([], { ...fx(), pick: pick('SNIPER') }, origin(fx(), 'SNIPER', sniper))[0])[0];
    expect(o).toMatchObject({ presetId: sniper.id, strategy: 'SNIPER', presetName: 'PARÁMETROS SNIPER', fixtureId: 1, match: 'Equipo 10 vs Equipo 20', competition: 'Premier League', leagueId: 39, marketId: 'ht_over05', applied: true });
    expect(o.preset).toEqual(sniper);
    expect(Number.isNaN(Date.parse(o.selectedAt))).toBe(false);
    expect(o.snapshot?.est.ht_over05.fair).toBeGreaterThan(1);
    expect(snapshotQuote(o.snapshot)?.house.label).toBe('Betano');
  });
  it('una segunda estrategia se suma sin duplicar el partido ni cambiar la primera selección', () => {
    const one = addSelection([], { ...fx(), pick: pick('SNIPER') }, origin(fx(), 'SNIPER', sniper));
    const two = addSelection(one, { ...fx(), pick: pick('7 CRITERIOS', 1.9) }, origin(fx(), '7 CRITERIOS', seven));
    expect(two).toHaveLength(1);
    expect(strategiesOf(two[0])).toEqual(['SNIPER', '7 CRITERIOS']);
    expect(two[0].pick).toEqual(one[0].pick);
    expect(originsOf(two[0])[0]).toEqual(originsOf(one[0])[0]);
    expect(hasOrigin(two[0], origin(fx(), '7 CRITERIOS', seven))).toBe(true);
    expect(hasOrigin(two[0], origin(fx(), 'RACHA SIN GOL HT 2+', racha))).toBe(false);
  });
  it('los favoritos anteriores muestran que su origen no se registró, también si después se suman estrategias', () => {
    const old = { ...fx(), pick: pick('PRINCIPAL') };
    expect(strategiesOf(old)).toEqual([LEGACY]);
    const [next] = addSelection([old], fx(), origin(fx(), 'SNIPER', sniper));
    expect(strategiesOf(next)).toEqual([LEGACY, 'SNIPER']);
    expect(next.pick).toEqual(old.pick);
  });
  it('une repetidos del mismo partido y mercado conservando todo; otros partidos no se tocan', () => {
    const a = addSelection([], fx(), origin(fx(), 'SNIPER', sniper))[0];
    const b = addSelection([], fx(), origin(fx(), '7 CRITERIOS', seven))[0];
    const merged = mergeDuplicates([a, b, fx(2)]);
    expect(merged.map(f => f.id)).toEqual([1, 2]);
    expect(strategiesOf(merged[0])).toEqual(['SNIPER', '7 CRITERIOS']);
    const clean = [a, fx(2)];
    expect(mergeDuplicates(clean)).toBe(clean);
  });
  it('actualizar el marcador no pierde estrategia, cuota ni datos', () => {
    const saved = addSelection([], { ...fx(), pick: pick('SNIPER') }, origin(fx(), 'SNIPER', sniper));
    const done = { ...fx(), status: { short: 'FT', long: 'Finished', elapsed: 90 }, goals: { home: 2, away: 1 }, halftime: { home: 1, away: 0 } };
    const [f] = refreshFixtures(saved, new Map([[1, done]]));
    expect(f.status.short).toBe('FT');
    expect(f.origins).toEqual(saved[0].origins);
    expect(evaluate(f)).toMatchObject({ outcome: 'won', strategies: ['SNIPER'] });
    expect(evaluate(f).units).toBeCloseTo(0.4);
  });
  it('sobrevive al respaldo JSON', () => {
    const favFixtures = addSelection([], fx(), origin(fx(), 'SNIPER', sniper));
    const json = JSON.parse(JSON.stringify(buildStudioBackup({ favFixtures } as never)));
    json.data = { favFixtures: json.data.favFixtures };
    const res = validateStudioBackup(json);
    expect(res.ok && res.data.favFixtures).toEqual(JSON.parse(JSON.stringify(favFixtures)));
  });
  it('marcado fuera de Pre partido: PERSONALIZADO, sin datos inventados', () => {
    expect(manualOrigin(fx())).toMatchObject({ strategy: CUSTOM, presetId: null, snapshot: null });
    expect(lastSnapshot(addSelection([], fx(), manualOrigin(fx()))[0])).toBeNull();
  });
});

describe('ACTUALIZAR con protección', () => {
  const now = T - 3_600_000;
  const league = () => 'league' as const;
  const done = (id: number) => ({ ...fx(id), status: { short: 'FT', long: 'Finished', elapsed: 90 }, goals: { home: 2, away: 1 } });
  const captured = (f: StudioFixture) => addSelection([], f, origin(fx(f.id), 'SNIPER', sniper))[0];
  const none = { scans: new Map(), odds: new Map(), histories: new Map() };
  it('planea solo los por jugar; los terminados no se vuelven a pedir', () => {
    const started = { ...captured(fx(3)), date: new Date(T - 2 * 3_600_000).toISOString() };
    const p = favoritesPlan([captured(fx(1)), captured(done(2)), started], league, 'current_last', now);
    expect(p.plan.scans).toEqual([1]);
    expect(p.plan.odds).toEqual([1]);
    expect(p.plan.histories).toEqual([{ leagueId: 39, season: 2026 }, { leagueId: 39, season: 2025 }]);
    expect(p.open.map(f => f.id)).toEqual([1, 3]); // el empezado espera su marcador
    expect(p.dates).toHaveLength(1);
    expect(p.extra).toEqual([]);
  });
  it('un terminado sin datos registrados solo suma sus históricos', () => {
    const p = favoritesPlan([done(2)], league, 'current_last', now);
    expect([p.plan.scans, p.plan.odds, p.open]).toEqual([[], [], []]);
    expect(p.extra).toHaveLength(2);
  });
  it('la ventana muestra partidos, consultas, solo cuotas y usar lo guardado; recalcular pide confirmación', () => {
    const { plan, open, dates } = favoritesPlan([captured(fx(1)), captured(fx(2))], league, 'current_last', now);
    const split = splitDay(plan, { scans: new Map([[1, true], [2, true]]), odds: new Map([[1, true]]), histories: new Map([['39:2026', true], ['39:2025', false]]) }, now);
    expect(split.missing.calls).toBe(0);
    expect(split.odds.plan).toMatchObject({ scans: [], histories: [], odds: [1, 2] });
    const dialog = (startConfirm: boolean) => renderToStaticMarkup(<AnalyzeDialog o={{ ...split, all: plan, saved: 2, remaining: 100 }} listCall={0} title="Actualizar favoritos" startConfirm={startConfirm}
      results={{ matches: open.length, calls: dates.length, run: () => {} }} onRun={(_w: DayWork) => { throw new Error('no debe ejecutarse al dibujar'); }} onClose={() => {}} />);
    const html = dialog(false);
    for (const t of ['Actualizar favoritos', 'Usar lo guardado', 'Actualizar solo cuotas (≈ 2 consultas)', 'Actualizar resultados y horarios (≈ 1 consulta)', 'Recalcular lo vencido… (≈ 15 consultas)', 'Te quedan 100 consultas']) expect(html).toContain(t);
    expect(dialog(true)).toContain('<b>2 partidos</b>: vas a volver a calcular <b>2 análisis</b>');
    expect(splitDay(plan, none, now).recalc.calls).toBe(0);
  });
  it('análisis mostrado: abierto = el guardado con su fecha; terminado = el registrado al seleccionar', () => {
    const snap = { fixture_id: 1, updated_at: '2026-12-10T00:00:00Z' } as RealAnalysis;
    const stored = { ...snap, updated_at: '2026-12-12T00:00:00Z' } as RealAnalysis;
    const withScan = (f: StudioFixture) => { const c = captured(f); return { ...c, origins: [{ ...c.origins![0] as FavOrigin, snapshot: { ...(c.origins![0] as FavOrigin).snapshot!, scan: snap } }] } as StudioFixture; };
    expect(favAnalysis(withScan(fx(1)), { data: stored, at: 0, expired: true })).toEqual({ data: stored, savedAt: stored.updated_at });
    expect(favAnalysis(withScan(done(1)), { data: stored, at: 0, expired: true })).toEqual({ data: snap, savedAt: null });
    expect(favAnalysis(withScan(done(1)), { data: stored, at: 0, expired: false })).toEqual({ data: stored, savedAt: null });
    expect(favAnalysis(withScan(fx(1)), undefined)).toEqual({ data: snap, savedAt: null });
  });
});

describe('tabla de Favoritos', () => {
  it('la fila guardada se dibuja igual que la calculada, con las siete columnas', () => {
    const f = { ...addSelection([], { ...fx(), pick: pick('SNIPER') }, origin(fx(), 'SNIPER', sniper))[0], status: { short: 'FT', long: 'Finished', elapsed: 90 }, goals: { home: 2, away: 1 } };
    const saved = JSON.parse(JSON.stringify(f)) as StudioFixture;
    const r = rowFor(saved, { ...live(f), ready: false });
    expect(r.saved).toBe(true);
    const normal = (html: string) => html.replace(/ disabled=""/g, '');
    expect(normal(render(saved, r))).toBe(normal(render(f, live(f))));
    expect(TABLE_HEADERS).toHaveLength(7);
    const html = render(saved, r);
    expect(html.match(/class="bp-stat"/g)).toHaveLength(2);
    expect(html.match(/class="bp-stk"/g)).toHaveLength(2);
    for (const c of ['bp-card"', 'bp-mk"', 'bp-crit"', 'alt="Betano"', 'Equipo 10', 'Equipo 20']) expect(html).toContain(c);
  });
  it('por jugar usa el cálculo actual; sin históricos, lo guardado', () => {
    const f = addSelection([], fx(), origin(fx(), 'SNIPER', sniper))[0];
    expect(rowFor(f, live(f)).saved).toBeUndefined();
    expect(rowFor(f, { ...live(f), ready: false }).saved).toBe(true);
    expect(rowFromSnapshot(f, lastSnapshot(f)!).stats.get('goals_total')).toEqual(live(f).stats.get('goals_total'));
  });
  it('muestra una etiqueta por estrategia', () => {
    const f = addSelection(addSelection([], fx(), origin(fx(), 'SNIPER', sniper)), fx(), origin(fx(), '7 CRITERIOS', seven))[0];
    const html = renderToStaticMarkup(<StrategyTags f={f} />);
    expect(html.match(/class="bp-tag /g)).toHaveLength(2);
    expect(html).toContain('>SNIPER<');
    expect(html).toContain('>7 CRITERIOS<');
    expect(renderToStaticMarkup(<StrategyTags f={fx()} />)).toContain(LEGACY);
  });
});
