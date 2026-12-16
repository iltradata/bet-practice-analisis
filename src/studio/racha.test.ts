// RACHA SIN GOL HT 2+, migración de presets y universo «misma competición».
import { describe, expect, it } from 'vitest';
import { buildLeagueIndexes, leagueIndex, type HistMatch } from './engine';
import {
  builtinPresets, passes, RACHA_HT00_ID, stateOf,
  type FilterRow, type FilterState,
} from './filters';
import { competitionSeasons, STREAK_BY_ID, streakInCompetition, type StreakValue } from './prematch';

const sv = (current: number, max: number, n = 40): StreakValue => ({ current, max, n });
const row = (home: StreakValue, away: StreakValue, htN = { home: 40, away: 40 }): FilterRow => ({
  ready: true, fair: null, book: null, value: null, htN, stats: new Map(), crit: null, scan: null,
  streaks: new Map([['ht_under0.5', { home, away }]]),
});
const racha = () => stateOf(builtinPresets().find(p => p.id === RACHA_HT00_ID)!);

describe('preset RACHA SIN GOL HT 2+', () => {
  it('carga solo Under 0,5 cualquiera ≥ 2, racha máxima «cualquiera», muestra HT ≥ 30 por equipo y misma competición', () => {
    const p = builtinPresets().find(x => x.id === RACHA_HT00_ID)!;
    expect(p.name).toBe('RACHA SIN GOL HT 2+');
    const st = stateOf(p);
    expect(st.active).toEqual(['k:ht_under0.5:any', 'k:ht_under0.5:atmax', 'q:ht:each']);
    expect(st.ranges).toEqual({ 'k:ht_under0.5:any': { min: 2, max: null }, 'q:ht:each': { min: 30, max: null } });
    expect(st.atMax).toEqual({ 'k:ht_under0.5:atmax': 'any' });
    expect(st.universe).toBe('competition');
  });
  it('el máximo se comprueba en el MISMO equipo que cumple la racha actual', () => {
    const f = racha();
    expect(passes(row(sv(2, 2), sv(0, 3)), f)).toBe(true);          // local 2 = su máx 2
    expect(passes(row(sv(0, 4), sv(3, 3)), f)).toBe(true);          // visitante 3 = su máx 3
    expect(passes(row(sv(3, 5), sv(1, 1)), f)).toBe(false);         // local ≥2 pero no en su máx; visitante en su máx pero < 2
    expect(passes(row(sv(1, 1), sv(1, 1)), f)).toBe(false);         // en su máx pero < 2
  });
  it('la muestra HT de 30 es POR equipo, no la suma', () => {
    const f = racha();
    expect(passes(row(sv(2, 2), sv(0, 3), { home: 30, away: 30 }), f)).toBe(true);
    expect(passes(row(sv(2, 2), sv(0, 3), { home: 45, away: 29 }), f)).toBe(false); // suma 74, visitante < 30
    expect(passes(row(sv(2, 2), sv(0, 3), { home: 29, away: 60 }), f)).toBe(false);
    expect(passes({ ...row(sv(2, 2), sv(0, 3)), htN: null }, f)).toBe(false);
  });
  it('sin la muestra por equipo activa, el SNIPER sigue usando su «Cualquiera» de siempre', () => {
    const f: FilterState = { active: ['k:ht_under0.5:any'], ranges: { 'k:ht_under0.5:any': { min: 2, max: null } }, allCriteria: false, atMax: {} };
    expect(passes(row(sv(3, 5), sv(0, 1)), f)).toBe(true);
  });
});

describe('rachas en misma competición', () => {
  const T = Date.parse('2026-12-12T15:00:00Z');
  let id = 0;
  const m = (day: string, season: number, hh: number | null, ha: number | null, extra: Partial<HistMatch> = {}): HistMatch => ({
    id: ++id, date: day, t: Date.parse(day), status: 'FT', home: { id: 1, name: 'A', logo: null }, away: { id: 2, name: 'B', logo: null },
    ft: { home: (hh ?? 0) + 1, away: ha ?? 0 }, ht: hh == null || ha == null ? null : { home: hh, away: ha }, leagueId: 79, season, ...extra,
  });
  const matches = [
    m('2023-09-01', 2023, 0, 0),                 // temporada fuera de liga actual + anterior
    m('2025-09-01', 2025, 1, 0),
    m('2025-10-01', 2025, 0, 0),
    m('2025-11-01', 2025, 0, 0),
    m('2026-01-01', 2025, 2, 1),
    m('2026-09-01', 2026, 0, 0),
    m('2026-10-01', 2026, null, null),           // sin HT: no cuenta ni corta
    m('2026-11-01', 2026, 0, 0),
    m('2026-11-20', 2026, 0, 0, { status: 'PST' }), // no finalizado: excluido
    m('2026-12-20', 2026, 1, 0),                 // posterior al partido analizado: excluido
    m('2026-08-01', 2026, 0, 0, { leagueId: 81 }), // otra competición (copa): no se mezcla
  ];
  const index = leagueIndex(buildLeagueIndexes(matches), 79);
  const under = STREAK_BY_ID.get('ht_under0.5')!;
  it('liga: temporada actual + anterior, solo finalizados con HT válido; 0-0 cuenta para Under', () => {
    const s = streakInCompetition(index, 1, competitionSeasons(2026, 'league'), T, under);
    expect(s).toEqual({ current: 2, max: 2, n: 6 });
  });
  it('copa: actual + 4 anteriores', () => {
    expect(competitionSeasons(2026, 'cup')).toEqual([2026, 2025, 2024, 2023, 2022]);
    const s = streakInCompetition(index, 1, competitionSeasons(2026, 'cup'), T, under);
    expect(s.n).toBe(7); // ahora entra el 0-0 de 2023
  });
});

import { htOverLastN } from './prematch';
describe('HT Over 0,5 por equipo · últimos 10 de la misma competición', () => {
  const T = Date.parse('2026-12-12T15:00:00Z');
  let id = 1000;
  const g = (day: string, season: number, hh: number | null, ha: number | null, extra: Partial<HistMatch> = {}): HistMatch => ({
    id: ++id, date: day, t: Date.parse(day), status: 'FT', home: { id: 7, name: 'A', logo: null }, away: { id: 8, name: 'B', logo: null },
    ft: { home: 1, away: 1 }, ht: hh == null || ha == null ? null : { home: hh, away: ha }, leagueId: 40, season, ...extra,
  });
  it('cuenta los 10 válidos más recientes; 0-0 es fallo; sin HT, no finalizados, posteriores y otra competición quedan fuera', () => {
    const ms = [
      ...Array.from({ length: 12 }, (_, i) => g(`2026-0${(i % 9) + 1}-1${i % 10}`, 2026, i % 3 === 0 ? 0 : 1, 0)),
      g('2026-11-30', 2026, null, null),
      g('2026-12-01', 2026, 2, 0, { status: 'PST' }),
      g('2026-12-20', 2026, 1, 0),
      g('2026-12-05', 2026, 1, 0, { leagueId: 45 }),
    ];
    const idx = leagueIndex(buildLeagueIndexes(ms), 40);
    const v = htOverLastN(idx, 7, competitionSeasons(2026, 'league'), T);
    expect(v.n).toBe(10);
    const valid = ms.filter(m => m.leagueId === 40 && m.status === 'FT' && m.ht && m.t < T).sort((x, y) => y.t - x.t).slice(0, 10);
    expect(v.hits).toBe(valid.filter(m => m.ht!.home + m.ht!.away > 0).length);
  });
  it('con menos de 10 válidos usa la cantidad real', () => {
    const idx = leagueIndex(buildLeagueIndexes([g('2026-10-01', 2026, 0, 0), g('2026-10-08', 2026, 1, 1), g('2026-10-15', 2025, 0, 1)]), 40);
    expect(htOverLastN(idx, 7, competitionSeasons(2026, 'league'), T)).toEqual({ hits: 2, n: 3 });
    expect(htOverLastN(idx, 99, competitionSeasons(2026, 'league'), T)).toEqual({ hits: 0, n: 0 });
  });
});

describe('HT Over 0,5 por equipo · casos de presentación', () => {
  const T = Date.parse('2026-12-12T15:00:00Z');
  let id = 5000;
  const g = (i: number, hh: number | null, ha: number | null): HistMatch => ({
    id: ++id, date: '', t: Date.parse('2026-08-01') + i * 86400000 * 7, status: 'FT', home: { id: 7, name: 'A', logo: null }, away: { id: 8, name: 'B', logo: null },
    ft: { home: 1, away: 1 }, ht: hh == null || ha == null ? null : { home: hh, away: ha }, leagueId: 40, season: 2026,
  });
  const run = (ms: HistMatch[]) => htOverLastN(leagueIndex(buildLeagueIndexes(ms), 40), 7, competitionSeasons(2026, 'league'), T);
  it('10/10 cuando todos los válidos tienen gol en el 1T', () => expect(run(Array.from({ length: 12 }, (_, i) => g(i, 1, 0)))).toEqual({ hits: 10, n: 10 }));
  it('8/10 con dos 0-0 HT entre los 10 más recientes', () => expect(run(Array.from({ length: 10 }, (_, i) => g(i, i < 2 ? 0 : 0, i < 2 ? 0 : 1)))).toEqual({ hits: 8, n: 10 }));
  it('muestra parcial: 6 válidos (los sin HT no cuentan)', () => expect(run([...Array.from({ length: 6 }, (_, i) => g(i, 0, 1)), g(7, null, null), g(8, null, null)])).toEqual({ hits: 6, n: 6 }));
  it('sin HT válido: 0 partidos (se muestra «No disponible»)', () => expect(run([g(1, null, null), g(2, null, null)])).toEqual({ hits: 0, n: 0 }));
});
