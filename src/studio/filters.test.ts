// Catálogo de filtros, presets SNIPER / 7 CRITERIOS, orden, AVG combinado, rachas y Tendencias (datos simulados, sin API).
import { describe, expect, it } from 'vitest';
import { buildTeamIndex, type HistMatch } from './engine';
import {
  ALL_FILTER_KEYS, EMPTY_FILTERS, SEVEN_CRITERIA_ID, SEVEN_ID, RACHA_HT00_ID, SORT_OPTIONS, blankPreset, builtinPresets, cardPct, effectiveFilters,
  normalizeSort, passes, sameState, seedPresets, sortRows, stateOf, withState, type FilterRow, type FilterState,
} from './filters';
import { SEVEN_CRITERIA, STAT_BY_ID, STREAK_BY_ID, statFor, streakOf } from './prematch';
import { summarizeTrend, trendFromAnalysis, trendFromHistory } from './trends';
import type { RealAnalysis } from '../realApi';
import { DEFAULT_SORT } from './pages/PrePartido';
import type { SortKey } from './store';

let seq = 0;
const hm = (date: string, home: number, away: number, ft: [number, number], ht: [number, number] | null, season = 2026): HistMatch => ({
  id: ++seq, date, t: Date.parse(date), status: 'FT', leagueId: 39, season,
  home: { id: home, name: `T${home}`, logo: null }, away: { id: away, name: `T${away}`, logo: null },
  ft: { home: ft[0], away: ft[1] }, ht: ht ? { home: ht[0], away: ht[1] } : null,
});
const sv = (current: number, max: number, n = 10) => ({ current, max, n });
const row = (p: Partial<FilterRow> = {}): FilterRow => ({
  ready: true, fair: 1.3, book: 1.4, value: 7.7,
  stats: new Map([['goals_total', { home: 3, away: 2, avg: 2.6, nHome: 10, nAway: 5 }], ['goals_ht', { home: 1.2, away: 0.8, avg: 1.1, nHome: 10, nAway: 5 }]]),
  streaks: new Map([['ht_over0.5', { home: sv(4, 4), away: sv(1, 6) }], ['ht_under0.5', { home: sv(0, 2), away: sv(0, 1) }]]),
  crit: { avg: 0.74, min: 0.6, allPass: false }, ...p,
});
const f = (p: Partial<FilterState>): FilterState => ({ ...EMPTY_FILTERS, active: ALL_FILTER_KEYS, ...p });

describe('presets predeterminados', () => {
  it('catálogo completo de filtros; 7 CRITERIOS solo criterios y el perfil de siete; ningún preset privado de fábrica', () => {
    const [seven] = builtinPresets();
    expect(builtinPresets().map(p => p.id)).toEqual([SEVEN_ID, RACHA_HT00_ID]);
    expect(ALL_FILTER_KEYS).toEqual(expect.arrayContaining([
      'm:ht_over05:fair', 'm:ht_over05:book', 'm:ht_over05:value',
      's:goals_total:avg', 's:goals_total:home', 's:goals_total:away', 's:goals_total:n',
      's:goals_ht:avg', 's:goals_ht:home', 's:goals_ht:away', 's:goals_ht:n',
      'k:ht_over0.5:home', 'k:ht_over0.5:away', 'k:ht_over0.5:any', 'k:ht_over0.5:atmax',
      'k:ht_under0.5:home', 'k:ht_under0.5:away', 'k:ht_under0.5:any', 'k:ht_under0.5:atmax',
      'c:all', 'c:avg', 'c:min',
    ]));
    expect(ALL_FILTER_KEYS.some(k => k.startsWith('v:'))).toBe(false); // sin «Varios» redundantes
    expect(seven.name).toBe('7 CRITERIOS');
    expect(seven.criteriaId).toBe(SEVEN_CRITERIA_ID);
    expect(stateOf(seven).active).toEqual(['c:all', 'c:avg', 'c:min']);
    expect(effectiveFilters(stateOf(seven))).toEqual([]); // no fuerza siete aciertos
    expect(SEVEN_CRITERIA.active).toEqual([true, true, true, true, true, true, true]);
  });
  it('se agregan si faltan y nunca sobrescriben los guardados', () => {
    const first = seedPresets([]);
    expect(first.changed).toBe(true);
    expect(first.presets.map(p => p.id)).toEqual([SEVEN_ID, RACHA_HT00_ID]); // los privados no se crean solos
    const edited = first.presets.map(p => (p.id === RACHA_HT00_ID ? { ...p, ranges: { 'm:ht_over05:fair': { min: 1.2, max: null } } } : p));
    const again = seedPresets(edited);
    expect(again.changed).toBe(false);
    expect(again.presets).toBe(edited);
  });
  it('guardar cambios actualiza el mismo preset (no duplica) y no toca el otro; los rangos vacíos se conservan vacíos', () => {
    const list = builtinPresets();
    const st = f({ ranges: { 'm:ht_over05:book': { min: 1.3, max: 1.6 }, 's:goals_ht:avg': { min: null, max: null } } });
    const saved = list.map(p => (p.id === RACHA_HT00_ID ? withState(p, st, { sort: 'book', book: 'best', hideNoOdds: false }) : p));
    expect(saved).toHaveLength(2);
    const changed = saved.find(p => p.id === RACHA_HT00_ID)!;
    expect(changed.ranges).toEqual({ 'm:ht_over05:book': { min: 1.3, max: 1.6 } });
    expect(changed.sort).toBe('book');
    expect(saved.find(p => p.id === SEVEN_ID)).toEqual(list[0]);
    expect(sameState(stateOf(changed), st)).toBe(true);
    // sobrevive a JSON (IndexedDB)
    expect(stateOf(JSON.parse(JSON.stringify(changed)))).toEqual(stateOf(changed));
  });
  it('preset nuevo vacío y presets anteriores al catálogo', () => {
    expect(stateOf(blankPreset('x', 'Mío')).active).toEqual([]);
    const legacy = { ...blankPreset('y', 'Viejo'), active: undefined, ranges: { 'c:avg': { min: 70, max: null }, 'v:ppg_home': { min: 1, max: null } }, allCriteria: true };
    expect(stateOf(legacy)).toMatchObject({ active: ['c:avg', 'c:all'], ranges: { 'c:avg': { min: 70, max: null } } });
  });
});

describe('aplicación de cada filtro', () => {
  it('mercado: cuota real, casa y valor con mínimo y máximo', () => {
    expect(passes(row(), f({ ranges: { 'm:ht_over05:fair': { min: 1.2, max: 1.35 } } }))).toBe(true);
    expect(passes(row(), f({ ranges: { 'm:ht_over05:fair': { min: 1.31, max: null } } }))).toBe(false);
    expect(passes(row(), f({ ranges: { 'm:ht_over05:book': { min: null, max: 1.39 } } }))).toBe(false);
    expect(passes(row(), f({ ranges: { 'm:ht_over05:value': { min: 5, max: 10 } } }))).toBe(true);
    expect(passes(row({ book: null }), f({ ranges: { 'm:ht_over05:book': { min: 1, max: null } } }))).toBe(false); // sin dato no cumple
  });
  it('estadísticas: AVG, local, visitante y muestra n', () => {
    expect(passes(row(), f({ ranges: { 's:goals_total:avg': { min: 2.5, max: 2.7 } } }))).toBe(true);
    expect(passes(row(), f({ ranges: { 's:goals_ht:away': { min: 1, max: null } } }))).toBe(false);
    expect(passes(row(), f({ ranges: { 's:goals_ht:n': { min: 15, max: 15 } } }))).toBe(true);
    expect(passes(row(), f({ ranges: { 's:goals_ht:n': { min: 16, max: null } } }))).toBe(false);
  });
  it('rachas: local, visitante, cualquiera y «llega a su racha máxima»', () => {
    expect(passes(row(), f({ ranges: { 'k:ht_over0.5:home': { min: 3, max: 5 } } }))).toBe(true);
    expect(passes(row(), f({ ranges: { 'k:ht_over0.5:away': { min: 3, max: null } } }))).toBe(false);
    expect(passes(row(), f({ ranges: { 'k:ht_over0.5:any': { min: 3, max: null } } }))).toBe(true);
    expect(passes(row(), f({ ranges: { 'k:ht_over0.5:any': { min: 5, max: null } } }))).toBe(false);
    expect(passes(row(), f({ atMax: { 'k:ht_over0.5:atmax': 'home' } }))).toBe(true);
    expect(passes(row(), f({ atMax: { 'k:ht_over0.5:atmax': 'away' } }))).toBe(false);
    expect(passes(row(), f({ atMax: { 'k:ht_over0.5:atmax': 'any' } }))).toBe(true);
    expect(passes(row(), f({ atMax: { 'k:ht_under0.5:atmax': 'any' } }))).toBe(false); // racha 0: no «llega»
  });
  it('criterios: todos activos, promedio y mínimo en %', () => {
    expect(passes(row(), f({ allCriteria: true }))).toBe(false);
    expect(passes(row(), f({ allCriteria: true, active: ['c:avg'] }))).toBe(true); // casilla sin activar no filtra
    expect(passes(row(), f({ ranges: { 'c:avg': { min: 70, max: 80 } } }))).toBe(true);
    expect(passes(row(), f({ ranges: { 'c:min': { min: 65, max: null } } }))).toBe(false);
  });
  it('un control desactivado no filtra aunque tenga rango; fila sin calcular solo pasa sin filtros', () => {
    expect(passes(row(), { ...EMPTY_FILTERS, active: [], ranges: { 'c:avg': { min: 99, max: null } } })).toBe(true);
    expect(passes(row({ ready: false }), f({}))).toBe(true);
    expect(passes(row({ ready: false }), f({ ranges: { 'c:avg': { min: 1, max: null } } }))).toBe(false);
  });
});

describe('ordenar', () => {
  const rows = [
    { id: 'a', t: 3, book: 1.5, fair: 1.2, avg: 0.7 },
    { id: 'b', t: 1, book: null, fair: 1.6, avg: null },
    { id: 'c', t: 2, book: 1.5, fair: null, avg: 0.9 },
    { id: 'd', t: 0, book: 1.9, fair: 1.3, avg: 0.7 },
  ];
  const run = (s: string) => sortRows(rows, normalizeSort(s), r => r.t, (r, k) => (k === 'book' ? r.book : k === 'fair' ? r.fair : k === 'crit_avg' ? r.avg : null)).map(r => r.id).join('');
  it('cinco opciones; mayor primero, sin dato al final y empates por hora', () => {
    expect(SORT_OPTIONS.map(o => o.id)).toEqual(['scanner', 'crit_avg', 'time', 'book', 'fair']);
    expect(run('time')).toBe('dbca');
    expect(run('book')).toBe('dcab');
    expect(run('fair')).toBe('bdac');
    expect(run('crit_avg')).toBe('cdab');
    expect(run('ppg_home')).toBe('dbca'); // opción retirada → por hora
  });
});

describe('ordenar por porcentaje', () => {
  type P = { id: number; t: number; s: number | null; m: number | null };
  const p = (id: number, t: number, s: number | null, m: number | null): P => ({ id, t, s, m });
  const by = (rows: P[], k: SortKey) => sortRows(rows, k, r => r.t, (r, x) => cardPct(x === 'scanner' ? r.s : x === 'crit_avg' ? r.m : null), r => r.id).map(r => r.id);
  const rows = [p(1, 5, 0.84, 0.70), p(2, 4, 0.91, null), p(3, 3, null, 0.99), p(4, 2, 0.84, 0.88), p(5, 1, 0.84, null), p(6, 6, 0, 0.5), p(7, 7, null, null), p(8, 8, 0.91, 0.6)];
  it('ESCÁNER: descendente y empates por MISMA COMP.; sin dato al final y 0% real antes que un ausente', () => {
    expect(by(rows, 'scanner')).toEqual([8, 2, 4, 1, 5, 6, 3, 7]);
  });
  it('MISMA COMP.: descendente y empates por ESCÁNER; sin dato al final', () => {
    expect(by(rows, 'crit_avg')).toEqual([3, 4, 1, 8, 6, 2, 5, 7]);
    expect(by([p(1, 1, 0.7, 0.9), p(2, 2, 0.8, 0.9), p(3, 0, null, 0.9)], 'crit_avg')).toEqual([2, 1, 3]);
  });
  it('no promedia ni combina: el principal manda aunque el otro sea muy superior', () => {
    expect(by([p(1, 1, 0.80, 1), p(2, 2, 0.81, 0.1)], 'scanner')).toEqual([2, 1]);
    expect(by([p(1, 1, 1, 0.80), p(2, 2, 0.1, 0.81)], 'crit_avg')).toEqual([2, 1]);
  });
  it('empatan los porcentajes que se ven iguales en la tarjeta', () => {
    expect(by([p(1, 1, 0.844, 0.5), p(2, 2, 0.836, 0.9)], 'scanner')).toEqual([2, 1]);
    expect(cardPct(null)).toBeNull(); expect(cardPct(undefined)).toBeNull(); expect(cardPct(NaN)).toBeNull(); expect(cardPct(0)).toBe(0);
  });
  it('determinista: mismo resultado con cualquier orden de entrada; empate total por hora y después id; no pierde ni cambia filas', () => {
    const same = [p(9, 1, 0.8, 0.8), p(33, 1, 0.8, 0.8), p(55, 0, 0.8, 0.8), ...rows];
    const want = by(same, 'scanner');
    expect(want.filter(i => [9, 33, 55].includes(i))).toEqual([55, 9, 33]);
    for (let k = 0; k < same.length; k++) {
      const turned = [...same.slice(k), ...same.slice(0, k)]; const copy = JSON.stringify(turned);
      expect(by(turned, 'scanner')).toEqual(want); expect(by([...turned].reverse(), 'scanner')).toEqual(want);
      expect(JSON.stringify(turned)).toBe(copy);
    }
    expect([...want].sort()).toEqual(same.map(r => r.id).sort());
  });
  it('predeterminado ESCÁNER; un preset guardado con cualquiera de los órdenes se sigue leyendo', () => {
    expect(DEFAULT_SORT).toBe('scanner');
    for (const s of ['scanner', 'crit_avg', 'time', 'book', 'fair']) expect(normalizeSort(s)).toBe(s);
    expect(normalizeSort(undefined)).toBe('time');
  });
});

describe('estadísticas y rachas', () => {
  it('AVG combinado = (AVG local + AVG visitante) / 2; HT faltante no es 0-0', () => {
    const ms = [
      hm('2026-01-01T12:00:00Z', 1, 9, [3, 1], [1, 0]),
      hm('2026-01-08T12:00:00Z', 9, 1, [1, 1], null),
      hm('2026-01-02T12:00:00Z', 2, 8, [0, 0], [0, 0]),
      hm('2026-01-09T12:00:00Z', 8, 2, [2, 0], [1, 0]),
      hm('2026-01-16T12:00:00Z', 2, 7, [1, 0], [0, 0]),
    ];
    const idx = buildTeamIndex(ms);
    const sub = { sample: 'current' as const, homeAs: 'both' as const, awayAs: 'both' as const };
    const tot = statFor(idx, 1, 2, Date.parse('2026-02-01'), 2026, sub, STAT_BY_ID.get('goals_total')!);
    expect([tot.nHome, tot.nAway]).toEqual([2, 3]);
    expect(tot.avg).toBeCloseTo((3 + 1) / 2); // media de las dos medias (no 9/5 = 1,8 combinado)
    const ht = statFor(idx, 1, 2, Date.parse('2026-02-01'), 2026, sub, STAT_BY_ID.get('goals_ht')!);
    expect([ht.nHome, ht.nAway]).toEqual([1, 3]); // el HT faltante se excluye
    expect(ht.avg).toBeCloseTo((1 + 1 / 3) / 2);
  });
  it('HT 0-0 falla Over 0,5 y acierta Under 0,5; HT no disponible no corta la secuencia', () => {
    const ms = [
      hm('2026-01-01T12:00:00Z', 1, 9, [1, 0], [1, 0]),
      hm('2026-01-08T12:00:00Z', 1, 9, [0, 0], [0, 0]),
      hm('2026-01-15T12:00:00Z', 1, 9, [2, 0], [1, 0]),
      hm('2026-01-22T12:00:00Z', 1, 9, [1, 1], null),
      hm('2026-01-29T12:00:00Z', 9, 1, [0, 1], [0, 1]),
    ];
    expect(streakOf(ms, 1, STREAK_BY_ID.get('ht_over0.5')!)).toEqual({ current: 2, max: 2, n: 4 });
    expect(streakOf(ms, 1, STREAK_BY_ID.get('ht_under0.5')!)).toEqual({ current: 0, max: 1, n: 4 });
  });
});

describe('tendencias', () => {
  const used = (id: number, date: string, home: string, away: string, ft: [number, number] | null, ht: [number, number], league = 'Liga') => ({
    fixture_id: id, date, home_team: home, away_team: away, halftime_home: ht[0], halftime_away: ht[1], had_goal: ht[0] + ht[1] > 0,
    fulltime_home: ft?.[0] ?? null, fulltime_away: ft?.[1] ?? null, league_id: 1, league_name: league, league_season: 2026,
  });
  const analysis = {
    fixture_id: 99, market: 'x', descriptive_average: 70, indicators_with_data: 7, indicator_count: 7, data_status: 'available', historical_warning: null, updated_at: '',
    indicators: [{
      key: 'home_last_20', label: '', hits: 0, sample_size: 0, requested_size: 20, percentage: null,
      used_matches: [
        ...Array.from({ length: 11 }, (_, i) => used(100 + i, `2026-0${1 + (i % 9)}-1${i % 9}T12:00:00Z`, i % 2 ? 'Rival' : 'Equipo', i % 2 ? 'Equipo' : 'Rival', [2, 1], [1, 0])),
        used(200, '2026-09-30T12:00:00Z', 'Equipo', 'Amigo', [5, 0], [3, 0], 'Club Friendlies'),
        used(201, '2026-09-29T12:00:00Z', 'Equipo', 'Rival', null, [0, 0]),
      ],
    }],
  } as unknown as RealAnalysis;
  it('últimos diez oficiales del universo del Escáner: sin amistosos, local/visitante y FT faltante como no disponible', () => {
    const ms = trendFromAnalysis(analysis, 'home', 'Equipo');
    expect(ms).toHaveLength(10);
    expect(ms.some(m => m.id === 200)).toBe(false);
    expect(ms[0]).toMatchObject({ id: 201, gf: null, ga: null, hf: 0, ha: 0, venue: 'home', opponent: 'Rival' });
    const away = ms.find(m => m.venue === 'away')!;
    expect([away.gf, away.ga, away.hf, away.ha]).toEqual([1, 2, 0, 1]);
    const s = summarizeTrend(ms);
    const by = Object.fromEntries(s.stats.map(x => [x.id, x]));
    expect(by.ht05.n).toBe(10);
    expect(by.total.n).toBe(9); // el FT faltante no se cuenta como 0
    expect(by.ht00).toMatchObject({ hits: 1, n: 10 });
    expect(s.results.n).toBe(9);
    expect(summarizeTrend([]).stats.every(x => x.value == null)).toBe(true); // sin datos → NO DISPONIBLE
  });
  it('misma competición: solo el índice de esa competición y sus temporadas, antes del partido', () => {
    const ms = [hm('2025-03-01T12:00:00Z', 1, 2, [1, 0], [0, 0], 2024), ...Array.from({ length: 12 }, (_, i) => hm(`2026-02-${String(i + 1).padStart(2, '0')}T12:00:00Z`, 1, 3, [1, 1], [1, 0]))];
    const tr = trendFromHistory(buildTeamIndex(ms), 1, Date.parse('2026-02-11T00:00:00Z'), [2026, 2025], 'Liga X');
    expect(tr).toHaveLength(10);
    expect(tr.every(m => m.competition === 'Liga X' && m.t < Date.parse('2026-02-11T00:00:00Z'))).toBe(true);
  });
});

describe('estado sin bucles', () => {
  it('mergeMap devuelve el mismo Map si no hay cambios (evita re-render en bucle)', async () => {
    const { mergeMap } = await import('./pages/PrePartido');
    const a = { x: 1 };
    const prev = new Map([[1, a]]);
    expect(mergeMap(prev, new Map([[1, a]]))).toBe(prev);
    const next = mergeMap(prev, new Map([[2, a]]));
    expect(next).not.toBe(prev);
    expect([...next.keys()]).toEqual([1, 2]);
  });
});
