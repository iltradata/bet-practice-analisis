// Casos obligatorios de aplicación de filtros/presets, «Por jugar» por hora real y contador de API (sin API real).
import { describe, expect, it } from 'vitest';
import {
  ALL_FILTER_KEYS, EMPTY_FILTERS, SNIPER_ID, builtinPresets, effectiveFilters, isUpcoming, parseNum, passes, scanFigures, stateOf, withState,
  type FilterRow, type FilterState,
} from './filters';
import { parseUsage, usageLevel, usageText } from './usage';

const sv = (current: number, max: number, n = 10) => ({ current, max, n });
const row = (id: number, p: Partial<FilterRow> = {}): FilterRow & { id: number } => ({
  id, ready: true, fair: 1.3, book: 1.4, value: 7.7,
  stats: new Map([['goals_ht', { home: 1.2, away: 0.8, avg: 1.1, nHome: 10, nAway: 5 }]]),
  streaks: new Map([['ht_over0.5', { home: sv(4, 4), away: sv(1, 6) }]]),
  crit: { avg: 0.74, min: 0.6, allPass: false }, scan: { avg: 78, min: 65 }, ...p,
});
const state = (ranges: FilterState['ranges'], active: string[] = ALL_FILTER_KEYS): FilterState => ({ ...EMPTY_FILTERS, active, ranges });
const apply = (rows: ReturnType<typeof row>[], f: FilterState) => rows.filter(r => passes(r, f)).map(r => r.id);
/** Rango tal como lo escribe el usuario en el modal. */
const typed = (min: string, max: string) => ({ min: parseNum(min), max: parseNum(max) });

const three = [row(1, { book: 1.25 }), row(2, { book: 1.45 }), row(3, { book: 1.9 })];

describe('aplicación real de filtros (casos 1-10)', () => {
  it('1 · tres partidos, solo uno cumple', () => {
    expect(apply(three, state({ 'm:ht_over05:book': typed('1.40', '1.60') }))).toEqual([2]);
  });
  it('2 · dos rangos: deben cumplirse ambos (AND)', () => {
    const rows = [row(1, { book: 1.45, scan: { avg: 80, min: 70 } }), row(2, { book: 1.45, scan: { avg: 70, min: 60 } }), row(3, { book: 2, scan: { avg: 90, min: 80 } })];
    expect(apply(rows, state({ 'm:ht_over05:book': typed('1,40', '1,60'), 'e:avg': typed('75', '') }))).toEqual([1]);
  });
  it('3 · solo mínimo (inclusivo)', () => {
    expect(apply(three, state({ 'm:ht_over05:book': typed('1.45', '') }))).toEqual([2, 3]);
  });
  it('4 · solo máximo (inclusivo)', () => {
    expect(apply(three, state({ 'm:ht_over05:book': typed('', '1.45') }))).toEqual([1, 2]);
  });
  it('5 · decimales con punto y con coma; vacío no es 0 y nunca NaN', () => {
    expect(parseNum('1,5')).toBe(1.5);
    expect(parseNum('1.5')).toBe(1.5);
    expect(parseNum(' 1,50 ')).toBe(1.5);
    expect(parseNum('75')).toBe(75);
    expect(parseNum('')).toBeNull();
    expect(parseNum('   ')).toBeNull();
    expect(parseNum('abc')).toBeNull();
    expect(parseNum('1,5,2')).toBeNull();
    expect(parseNum('1.234,5')).toBe(1234.5);
    expect(apply(three, state({ 'm:ht_over05:book': typed('1,4', '1,5') }))).toEqual([2]);
    expect(effectiveFilters(state({ 'm:ht_over05:book': typed('', '') }))).toEqual([]); // ambos vacíos: no se aplica
    expect(effectiveFilters(state({ 'm:ht_over05:book': { min: NaN, max: null } }))).toEqual([]);
  });
  it('6 · filtro activo sin dato excluye el partido (cuota faltante no es 0)', () => {
    const rows = [row(1, { book: null }), row(2, { book: 1.45 }), row(3, { scan: null })];
    expect(apply(rows, state({ 'm:ht_over05:book': typed('', '1.60') }))).toEqual([2, 3]);
    expect(apply(rows, state({ 'e:min': typed('50', '') }))).toEqual([1, 2]);
    expect(apply([row(4, { ready: false })], state({ 'm:ht_over05:book': typed('1', '') }))).toEqual([]);
  });
  it('7 · un filtro desactivado no excluye aunque tenga valores', () => {
    const f = state({ 'm:ht_over05:book': typed('1.40', '1.60'), 'e:avg': typed('99', '') }, ['m:ht_over05:book']);
    expect(apply(three, f)).toEqual([2]);
  });
  it('8 · SNIPER: guardar cambios conserva el mismo id y sobrevive a recargar (JSON/IndexedDB)', () => {
    const sniper = builtinPresets().find(p => p.id === SNIPER_ID)!;
    const edited = withState(sniper, { ...stateOf(sniper), ranges: { 'm:ht_over05:book': typed('1,40', '1,60'), 'e:avg': typed('75', '') } }, { sort: 'book', book: 'best', hideNoOdds: false });
    const reloaded = JSON.parse(JSON.stringify(edited));
    expect(reloaded.id).toBe(SNIPER_ID);
    expect(stateOf(reloaded).ranges).toEqual({ 'm:ht_over05:book': { min: 1.4, max: 1.6 }, 'e:avg': { min: 75, max: null } });
    expect(reloaded.sort).toBe('book');
  });
  it('9 · aplicar SNIPER modificado cambia la lista', () => {
    const sniper = builtinPresets().find(p => p.id === SNIPER_ID)!;
    expect(apply(three, stateOf(sniper))).toEqual([1, 2, 3]); // SNIPER de fábrica: sin límites
    const edited = withState(sniper, { ...stateOf(sniper), ranges: { 'm:ht_over05:book': typed('1.30', '2') } }, { sort: 'time', book: 'best', hideNoOdds: false });
    expect(apply(three, stateOf(JSON.parse(JSON.stringify(edited))))).toEqual([2, 3]);
  });
  it('10 · quitar filtros restaura todos los partidos', () => {
    const applied = state({ 'm:ht_over05:book': typed('1.40', '1.60') });
    expect(apply(three, applied)).toEqual([2]);
    expect(apply(three, EMPTY_FILTERS)).toEqual([1, 2, 3]);
  });
  it('Escáner: promedio descriptivo y criterio más bajo salen del análisis, sin inventar', () => {
    const ind = (percentage: number | null) => ({ percentage });
    expect(scanFigures({ descriptive_average: 72.5, indicators: [ind(80), ind(65), ind(null), ind(70)] })).toEqual({ avg: 72.5, min: 65 });
    expect(scanFigures({ descriptive_average: null, indicators: [ind(null)] })).toEqual({ avg: null, min: null });
    expect(scanFigures(null)).toBeNull();
  });
});

describe('«Por jugar» según la hora real (America/Bogota, UTC-5 sin horario de verano)', () => {
  const now = Date.parse('2026-12-15T15:00:00-05:00');
  const at = (minutes: number) => new Date(now + minutes * 60_000).toISOString();
  it('aparecen los que empiezan en 2 h y en 5 min', () => {
    expect(isUpcoming('NS', at(120), now)).toBe(true);
    expect(isUpcoming('NS', at(5), now)).toBe(true);
    expect(isUpcoming('TBD', at(30), now)).toBe(true);
  });
  it('desaparece al pasar la hora de inicio aunque el proveedor siga en NS', () => {
    expect(isUpcoming('NS', at(-1), now)).toBe(false);
    expect(isUpcoming('NS', at(0), now)).toBe(false);
  });
  it('en juego, terminados, cancelados, aplazados y suspendidos nunca son «por jugar»', () => {
    for (const s of ['1H', 'HT', '2H', 'ET', 'P', 'LIVE', 'FT', 'AET', 'PEN', 'CANC', 'PST', 'ABD', 'AWD', 'WO', 'SUSP', 'INT']) expect(isUpcoming(s, at(60), now)).toBe(false);
  });
  it('una fecha pasada no tiene partidos por jugar; hora inválida tampoco', () => {
    const fixtures = ['2026-12-14T19:00:00-05:00', '2026-12-14T23:30:00-05:00'];
    expect(fixtures.filter(d => isUpcoming('NS', d, now))).toEqual([]);
    expect(isUpcoming('NS', 'sin hora', now)).toBe(false);
  });
  it('compara instantes reales: 20:30 UTC = 15:30 Bogotá (por jugar); Europa con horario de verano también', () => {
    expect(isUpcoming('NS', '2026-12-15T20:30:00+00:00', now)).toBe(true);
    expect(isUpcoming('NS', '2026-12-15T20:30:00+01:00', now)).toBe(false); // 14:30 Bogotá
    const summer = Date.parse('2026-07-10T12:00:00-05:00');
    expect(isUpcoming('NS', '2026-07-10T19:30:00+02:00', summer)).toBe(true); // CEST 19:30 = 12:30 Bogotá
    expect(isUpcoming('NS', '2026-07-10T18:30:00+02:00', summer)).toBe(false); // 11:30 Bogotá
  });
});

describe('contador de API', () => {
  it('formato con los valores reales del backend', () => {
    const u = parseUsage({ used: 745, limit: 7500, remaining: 6755, source: 'provider', period: 'daily', reset_timezone: 'UTC', provider_updated_at: null });
    expect(u).toMatchObject({ used: 745, limit: 7500, source: 'provider' });
    expect(usageText(u)).toBe('API 745 / 7.500');
  });
  it('colores: verde normal, naranja cerca del límite, rojo crítico', () => {
    expect(usageLevel({ used: 745, limit: 7500 })).toBe('ok');
    expect(usageLevel({ used: 5625, limit: 7500 })).toBe('warn');
    expect(usageLevel({ used: 6750, limit: 7500 })).toBe('crit');
  });
  it('error o respuesta inválida: «API —», nunca un número inventado', () => {
    expect(usageText(null)).toBe('API —');
    expect(parseUsage(null)).toBeNull();
    expect(parseUsage({ detail: 'No autorizado' })).toBeNull();
    expect(parseUsage({ used: '745', limit: 7500, remaining: 1 })).toBeNull();
    expect(parseUsage({ used: 1, limit: 0, remaining: 0 })).toBeNull();
    expect(usageLevel(null)).toBe('na');
  });
});
