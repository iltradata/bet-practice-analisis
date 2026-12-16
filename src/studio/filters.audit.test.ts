// Promedios y filtros con valores derivados de históricos reales (2. Bundesliga 2025-2026).
// Los límites de los filtros son inventados para la prueba: no corresponden a ningún preset.
import { describe, expect, it } from 'vitest';
import { buildTeamIndex, type HistMatch } from './engine';
import { ALL_FILTER_KEYS, EMPTY_FILTERS, blankPreset, parseNum, passes, shown, stateOf, withState, type FilterRow, type FilterState } from './filters';
import { STAT_BY_ID, statFor } from './prematch';

let seq = 0;
/** n partidos de un equipo cuyos goles FT y HT suman exactamente totalFt / totalHt (rivales distintos). */
function teamMatches(team: number, n: number, totalFt: number, totalHt: number): HistMatch[] {
  const out: HistMatch[] = [];
  for (let i = 0; i < n; i++) {
    const ft = Math.floor(totalFt / n) + (i < totalFt % n ? 1 : 0);
    const htg = Math.min(ft, Math.floor(totalHt / n) + (i < totalHt % n ? 1 : 0));
    const d = new Date(Date.UTC(2025, 7, 1) + i * 5 * 86400000).toISOString();
    out.push({ id: ++seq, date: d, t: Date.parse(d), status: 'FT', leagueId: 79, season: 2025 + (i % 2),
      home: { id: team, name: `T${team}`, logo: null }, away: { id: 1000 + seq, name: 'R', logo: null },
      ft: { home: ft, away: 0 }, ht: { home: htg, away: 0 } });
  }
  return out;
}
// Dynamo Dresden: 48 partidos, 149 goles, 75 al descanso. Energie Cottbus: 14 partidos, 48 goles, 20 al descanso.
const idx = buildTeamIndex([...teamMatches(1, 48, 149, 75), ...teamMatches(2, 14, 48, 20)]);
const sub = { sample: 'current_last' as const, homeAs: 'both' as const, awayAs: 'both' as const };
const t = Date.parse('2026-12-12T12:00:00Z');
const gt = statFor(idx, 1, 2, t, 2026, sub, STAT_BY_ID.get('goals_total')!);
const ght = statFor(idx, 1, 2, t, 2026, sub, STAT_BY_ID.get('goals_ht')!);

describe('AVG «Ambos» = (AVG local + AVG visitante) / 2', () => {
  it('Dresden–Cottbus: 3,10 y 3,43 → 3,2664 → «3,27» (antes 3,18 combinado)', () => {
    expect([gt.nHome, gt.nAway]).toEqual([48, 14]);
    expect(shown(gt.home, 2)).toBe(3.10);
    expect(shown(gt.away, 2)).toBe(3.43);
    expect(gt.avg).toBeCloseTo((149 / 48 + 48 / 14) / 2, 10);
    expect(gt.avg!.toFixed(2)).toBe('3.27');
    expect(((149 + 48) / 62).toFixed(2)).toBe('3.18'); // el valor anterior (muestra combinada), ya no se usa
  });
  it('(3,10 + 3,43) / 2 = 3,265 y se presenta 3,27; redondeo solo al presentar', () => {
    expect((3.10 + 3.43) / 2).toBeCloseTo(3.265, 10);
    expect(shown((3.1041666 + 3.4285714) / 2, 2)).toBe(3.27);
  });
  it('goles HT: 1,5625 y 1,4286 → 1,4955 → «1,50», y el filtro compara ese 1,50 mostrado', () => {
    expect(shown(ght.home, 2)).toBe(1.56);
    expect(shown(ght.away, 2)).toBe(1.43);
    expect(ght.avg).toBeCloseTo(1.4955357, 6);
    expect(shown(ght.avg, 2)).toBe(1.5);
  });
  it('muestras distintas pesan igual y un equipo sin muestra no da promedio combinado', () => {
    const one = buildTeamIndex([...teamMatches(5, 20, 60, 30), ...teamMatches(6, 2, 2, 0)]);
    const s = statFor(one, 5, 6, t, 2026, sub, STAT_BY_ID.get('goals_total')!);
    expect(s.avg).toBeCloseTo((3 + 1) / 2);
    const none = statFor(one, 5, 99, t, 2026, sub, STAT_BY_ID.get('goals_total')!);
    expect([none.away, none.avg, none.nAway]).toEqual([null, null, 0]);
  });
});

// Límites inventados para la prueba.
const LIMITS: FilterState = {
  ...EMPTY_FILTERS, active: ALL_FILTER_KEYS, ranges: {
    'm:ht_over05:fair': { min: null, max: parseNum('1,25') }, 'm:ht_over05:n': { min: 30, max: null },
    's:goals_total:avg': { min: parseNum('3,2'), max: null }, 'k:ht_under0.5:any': { min: 1, max: null },
  },
};
const LOOSE: FilterState = { ...LIMITS, ranges: { 'm:ht_over05:fair': LIMITS.ranges['m:ht_over05:fair'], 's:goals_total:avg': LIMITS.ranges['s:goals_total:avg'] } };
const sv = (current: number) => ({ current, max: Math.max(current, 1), n: 20 });
/** Fila con los valores que muestra la tabla el 12/12 (L/V/Ø, cuota real y muestra, rachas actuales). */
const R = (name: string, fair: number, n: number, gtv: [number, number], htv: [number, number], under: [number, number]): FilterRow & { name: string } => ({
  name, ready: true, fair, fairN: n, book: null, value: null, crit: null, scan: null,
  stats: new Map([
    ['goals_total', { home: gtv[0], away: gtv[1], avg: (gtv[0] + gtv[1]) / 2, nHome: n, nAway: n }],
    ['goals_ht', { home: htv[0], away: htv[1], avg: (htv[0] + htv[1]) / 2, nHome: n, nAway: n }],
  ]),
  streaks: new Map([['ht_under0.5', { home: sv(under[0]), away: sv(under[1]) }]]),
});
const DAY = [
  R('Dynamo Dresden vs Energie Cottbus', 1.19, 62, [149 / 48, 48 / 14], [75 / 48, 20 / 14], [2, 0]),
  R('Werder Bremen W vs Eintracht Frankfurt W', 1.18, 72, [3.14, 3.84], [1.43, 1.70], [0, 0]),
  R('FC Saarbrücken vs Würzburger Kickers', 1.25, 70, [3.19, 3.44], [1.52, 2.06], [0, 1]),
  R('Havelse vs Hoffenheim II', 1.15, 106, [3.83, 3.46], [1.48, 1.76], [0, 0]),
  R('Wofoo Tai Po vs Warriors', 1.19, 57, [3.7, 3.6], [1.53, 1.63], [0, 2]),
  R('Tempo Overijse vs Wilrijk', 1.26, 29, [4, 4.07], [2, 1.73], [0, 2]),
  R('Penang vs Johor Darul Takzim', 1.2, 61, [2.66, 5.1], [1.38, 2.42], [0, 0]),
  R('Equipo con cuota alta', 1.45, 80, [3.5, 3.5], [1.6, 1.6], [3, 3]),
  R('Equipo con muestra corta', 1.2, 20, [3.5, 3.5], [1.6, 1.6], [3, 3]),
];
const names = (f: FilterState) => DAY.filter(r => passes(r, f)).map(r => r.name);

describe('varios límites a la vez', () => {
  it('quitar la racha y la muestra deja pasar más partidos; con todos, solo los que cumplen cada uno', () => {
    expect(names(LOOSE)).toEqual([
      'Dynamo Dresden vs Energie Cottbus', 'Werder Bremen W vs Eintracht Frankfurt W', 'FC Saarbrücken vs Würzburger Kickers',
      'Havelse vs Hoffenheim II', 'Wofoo Tai Po vs Warriors', 'Penang vs Johor Darul Takzim', 'Equipo con muestra corta',
    ]);
    expect(names(LIMITS)).toEqual(['Dynamo Dresden vs Energie Cottbus', 'FC Saarbrücken vs Würzburger Kickers', 'Wofoo Tai Po vs Warriors']);
  });
  it('OR solo dentro de «cualquiera de los dos»; AND entre categorías', () => {
    expect(passes(DAY[4], LIMITS)).toBe(true); // Under solo del visitante
    const strict = { ...LIMITS, ranges: { ...LIMITS.ranges, 'k:ht_under0.5:home': { min: 1, max: null } } };
    expect(passes(DAY[4], strict)).toBe(false);
  });
  it('cuota justa y su muestra: máximo y mínimo inclusivos', () => {
    expect(names(LIMITS)).not.toContain('Equipo con cuota alta');
    expect(names(LIMITS)).not.toContain('Equipo con muestra corta');
    const exact = { ...LIMITS, ranges: { ...LIMITS.ranges, 'm:ht_over05:n': { min: 62, max: 62 }, 'm:ht_over05:fair': { min: 1.19, max: 1.19 } } };
    expect(passes(DAY[0], exact)).toBe(true);
  });
  it('el filtro usa el mismo valor que la tabla: sin redondeo compararía 1,4955 < 1,5 (diferencia con la referencia)', () => {
    const ht = DAY[0].stats.get('goals_ht')!;
    expect(ht.avg! < 1.5).toBe(true);
    expect(ht.avg!.toFixed(2)).toBe('1.50');
    expect(passes(DAY[0], { ...EMPTY_FILTERS, active: ['s:goals_ht:avg'], ranges: { 's:goals_ht:avg': { min: 1.5, max: null } } })).toBe(true);
  });
  it('preset guardado con esos límites, recargado y aplicado, elimina los que incumplen', () => {
    const saved = JSON.parse(JSON.stringify(withState(blankPreset('x', 'Prueba'), LIMITS, { sort: 'time', book: 'best', hideNoOdds: false })));
    const st = stateOf(saved);
    expect(st.ranges['m:ht_over05:n']).toEqual({ min: 30, max: null });
    const kept = DAY.filter(r => passes(r, st));
    expect(kept).toHaveLength(3);
    expect(DAY.length - kept.length).toBe(6);
  });
});
