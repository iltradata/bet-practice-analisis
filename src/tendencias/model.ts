// TENDENCIAS DE LOS EQUIPOS: cálculos propios del módulo. No usa ni modifica los de 1 GOL PRIMER TIEMPO.
// Todo sale de partidos finalizados ya guardados. Lo que falta se excluye y se informa: nunca se rellena ni se toma como cero.
// Son frecuencias históricas (aciertos / partidos), no probabilidades.
import type { RealAnalysis } from '../realApi';
import type { HistMatch, TeamIndex } from '../studio/engine';

export const WINDOWS = [5, 10, 20] as const;
export type Window = (typeof WINDOWS)[number];
export const DEFAULT_WINDOW: Window = 20;
/** Partidos mínimos de la competición para mostrar su promedio. */
export const MIN_LEAGUE = 30;
/** Para el puesto en la competición: partidos mínimos por equipo y equipos mínimos comparables. */
export const MIN_RANK_GAMES = 8;
export const MIN_RANK_TEAMS = 6;
export const ROLLING = 5;

export type Side = 'home' | 'away';
/** `fixture`: cada equipo en la condición que tiene en el partido elegido. */
export type Condition = 'all' | 'fixture' | 'home' | 'away';
export const CONDITIONS: [Condition, string][] = [['all', 'General'], ['fixture', 'Según el partido'], ['home', 'De local'], ['away', 'De visitante']];

/** Un partido visto desde un equipo. */
export type Row = {
  id: number; t: number; date: string; home: boolean; opponent: string; competition: string | null;
  gf: number; ga: number;
  /** Goles del equipo y del rival al descanso; null si el dato falta o contradice al resultado final. */
  hf: number | null; ha: number | null;
  ht: 'ok' | 'missing' | 'bad';
};

type Pair = { home: number | null; away: number | null } | null;
export function makeRow(m: { id: number; t: number; date: string; competition: string | null }, home: boolean, opponent: string | null, ft: { home: number; away: number }, ht: Pair): Row {
  const [gf, ga] = home ? [ft.home, ft.away] : [ft.away, ft.home];
  const known = ht?.home != null && ht.away != null;
  const bad = known && (ht.home! > ft.home || ht.away! > ft.away); // más goles al descanso que al final: no se usa
  const ok = known && !bad;
  return { id: m.id, t: m.t, date: m.date, competition: m.competition, home, opponent: opponent ?? '—', gf, ga,
    hf: ok ? (home ? ht.home : ht.away) : null, ha: ok ? (home ? ht.away : ht.home) : null, ht: ok ? 'ok' : bad ? 'bad' : 'missing' };
}

/** Partidos del equipo en la competición, anteriores a `before`. Del más reciente al más antiguo. */
export function rowsFromHistory(index: TeamIndex, teamId: number, before: number, competition: string | null = null): Row[] {
  return (index.get(teamId) ?? []).filter(m => m.t < before).sort((a, b) => b.t - a.t || b.id - a.id).map(m => {
    const home = m.home.id === teamId;
    return makeRow({ id: m.id, t: m.t, date: m.date, competition }, home, home ? m.away.name : m.home.name, m.ft, m.ht);
  });
}

const FRIENDLY = /friendl|amistos/i;
/** Partidos de todas las competiciones según el análisis guardado del Escáner: sus últimos 20 generales y sus últimos 10
 *  en la condición que el equipo tiene en ese partido. Los 10 solo completan esa condición; no entran en «General». */
export function rowsFromAnalysis(a: RealAnalysis | null | undefined, side: Side, teamName: string, unverified: (id: number) => boolean = () => false): { all: Row[]; home: Row[]; away: Row[] } {
  const venue = new Map<number, Side>();
  for (const r of a?.audit ?? []) if (r.scope === side && r.fixture_id != null && r.venue) venue.set(r.fixture_id, r.venue as Side);
  const read = (key: string): Row[] => {
    const out = new Map<number, Row>();
    for (const m of a?.indicators.find(i => i.key === key)?.used_matches ?? []) {
      const v = venue.get(m.fixture_id) ?? (m.home_team === teamName ? 'home' : m.away_team === teamName ? 'away' : null);
      if (!v || out.has(m.fixture_id) || FRIENDLY.test(m.league_name ?? '') || m.fulltime_home == null || m.fulltime_away == null) continue;
      out.set(m.fixture_id, makeRow({ id: m.fixture_id, t: Date.parse(m.date), date: m.date, competition: m.league_name ?? null }, v === 'home',
        v === 'home' ? m.away_team : m.home_team, { home: m.fulltime_home, away: m.fulltime_away }, unverified(m.fixture_id) ? null : { home: m.halftime_home, away: m.halftime_away }));
    }
    return [...out.values()].sort((x, y) => y.t - x.t);
  };
  const all = read(`${side}_last_20`);
  const own = read(side === 'home' ? 'home_last_10_home' : 'away_last_10_away');
  const at = (home: boolean) => [...new Map([...all, ...own].filter(r => r.home === home).map(r => [r.id, r])).values()].sort((x, y) => y.t - x.t);
  return { all, home: at(true), away: at(false) };
}

export const venueOf = (c: Condition, side: Side): 'all' | Side => (c === 'fixture' ? side : c);
export const byVenue = (rows: Row[], v: 'all' | Side) => (v === 'all' ? rows : rows.filter(r => r.home === (v === 'home')));

// ---------- indicadores ----------
export type Freq = { hits: number; n: number };
export type Mean = { sum: number; n: number };
export function freq(rows: Row[], test: (r: Row) => boolean | null): Freq {
  let hits = 0, n = 0;
  for (const r of rows) { const v = test(r); if (v == null) continue; n++; if (v) hits++; }
  return { hits, n };
}
export function mean(rows: Row[], value: (r: Row) => number | null): Mean {
  let sum = 0, n = 0;
  for (const r of rows) { const v = value(r); if (v == null) continue; n++; sum += v; }
  return { sum, n };
}
export const rate = (f: Freq) => (f.n ? f.hits / f.n : null);
export const avg = (m: Mean) => (m.n ? m.sum / m.n : null);

export const total = (r: Row) => r.gf + r.ga;
export const first = (r: Row) => (r.hf == null || r.ha == null ? null : r.hf + r.ha);
export const second = (r: Row) => { const h = first(r); return h == null ? null : total(r) - h; };
const over = (v: number | null, line: number) => (v == null ? null : v > line);

/** `match`: depende de los dos equipos; `team`: depende de quién se mira, y su promedio se toma en la misma condición. */
export type Market = { id: string; label: string; group: 'Goles del partido' | 'Goles del equipo' | 'Por tiempos' | 'Resultado'; scope: 'match' | 'team'; test: (r: Row) => boolean | null };
export const MARKETS: Market[] = [
  { id: 'o15', label: 'Más de 1,5 goles', group: 'Goles del partido', scope: 'match', test: r => total(r) > 1 },
  { id: 'o25', label: 'Más de 2,5 goles', group: 'Goles del partido', scope: 'match', test: r => total(r) > 2 },
  { id: 'o35', label: 'Más de 3,5 goles', group: 'Goles del partido', scope: 'match', test: r => total(r) > 3 },
  { id: 'u25', label: 'Menos de 2,5 goles', group: 'Goles del partido', scope: 'match', test: r => total(r) < 3 },
  { id: 'btts', label: 'Ambos marcan', group: 'Goles del partido', scope: 'match', test: r => r.gf > 0 && r.ga > 0 },
  { id: 'for05', label: 'Marca al menos 1', group: 'Goles del equipo', scope: 'team', test: r => r.gf > 0 },
  { id: 'for15', label: 'Marca 2 o más', group: 'Goles del equipo', scope: 'team', test: r => r.gf > 1 },
  { id: 'ag05', label: 'Recibe al menos 1', group: 'Goles del equipo', scope: 'team', test: r => r.ga > 0 },
  { id: 'ag15', label: 'Recibe 2 o más', group: 'Goles del equipo', scope: 'team', test: r => r.ga > 1 },
  { id: 'clean', label: 'Valla invicta', group: 'Goles del equipo', scope: 'team', test: r => r.ga === 0 },
  { id: 'ht05', label: 'Gol en el 1.er tiempo', group: 'Por tiempos', scope: 'match', test: r => over(first(r), 0) },
  { id: 'ht15', label: '2 o más en el 1.er tiempo', group: 'Por tiempos', scope: 'match', test: r => over(first(r), 1) },
  { id: 'st05', label: 'Gol en el 2.º tiempo', group: 'Por tiempos', scope: 'match', test: r => over(second(r), 0) },
  { id: 'st15', label: '2 o más en el 2.º tiempo', group: 'Por tiempos', scope: 'match', test: r => over(second(r), 1) },
  { id: 'win', label: 'Gana', group: 'Resultado', scope: 'team', test: r => r.gf > r.ga },
  { id: 'draw', label: 'Empata', group: 'Resultado', scope: 'match', test: r => r.gf === r.ga },
  { id: 'nolose', label: 'No pierde', group: 'Resultado', scope: 'team', test: r => r.gf >= r.ga },
];
export const MARKET = new Map(MARKETS.map(m => [m.id, m]));

export type Average = { id: string; label: string; scope: 'match' | 'team'; better?: 'high' | 'low'; value: (r: Row) => number | null };
export const AVERAGES: Average[] = [
  { id: 'gf', label: 'Goles a favor', scope: 'team', better: 'high', value: r => r.gf },
  { id: 'ga', label: 'Goles en contra', scope: 'team', better: 'low', value: r => r.ga },
  { id: 'tot', label: 'Goles por partido', scope: 'match', value: total },
  { id: 'ht', label: 'Goles en el 1.er tiempo', scope: 'match', value: first },
  { id: 'st', label: 'Goles en el 2.º tiempo', scope: 'match', value: second },
  { id: 'pts', label: 'Puntos por partido', scope: 'team', better: 'high', value: r => (r.gf > r.ga ? 3 : r.gf === r.ga ? 1 : 0) },
];
export const AVERAGE = new Map(AVERAGES.map(a => [a.id, a]));

// ---------- promedio de la competición ----------
/** Cada partido una vez (desde el local) y una vez desde cada condición. */
export type League = { matches: number; home: Row[]; away: Row[] };
export function leagueRows(matches: HistMatch[], before: number): League {
  const seen = new Map<number, HistMatch>();
  for (const m of matches) if (m.t < before) seen.set(m.id, m);
  const list = [...seen.values()];
  const at = (home: boolean) => list.map(m => makeRow({ id: m.id, t: m.t, date: m.date, competition: null }, home, null, m.ft, m.ht));
  return { matches: list.length, home: at(true), away: at(false) };
}
const leagueSide = (l: League, scope: 'match' | 'team', v: 'all' | Side) => (scope === 'match' || v === 'home' ? l.home : v === 'away' ? l.away : [...l.home, ...l.away]);
const enough = (n: number, scope: 'match' | 'team', v: 'all' | Side) => n >= MIN_LEAGUE * (scope === 'team' && v === 'all' ? 2 : 1);
/** null = la competición no tiene partidos suficientes guardados. */
export function leagueFreq(l: League | null, m: Market, v: 'all' | Side): Freq | null {
  if (!l) return null;
  const f = freq(leagueSide(l, m.scope, v), m.test);
  return enough(f.n, m.scope, v) ? f : null;
}
export function leagueMean(l: League | null, a: Average, v: 'all' | Side): Mean | null {
  if (!l) return null;
  const x = mean(leagueSide(l, a.scope, v), a.value);
  return enough(x.n, a.scope, v) ? x : null;
}

// ---------- fortalezas y debilidades ----------
type Indicator = { id: string; label: string; kind: 'avg' | 'pct'; better: 'high' | 'low'; value: (rows: Row[]) => { v: number | null; n: number } };
const ofAvg = (label: string, better: 'high' | 'low', value: (r: Row) => number | null, id: string): Indicator => ({ id, label, kind: 'avg', better, value: rows => { const x = mean(rows, value); return { v: avg(x), n: x.n }; } });
const ofFreq = (label: string, id: string): Indicator => ({ id, label, kind: 'pct', better: 'high', value: rows => { const x = freq(rows, MARKET.get(id)!.test); return { v: rate(x), n: x.n }; } });
export const INDICATORS: Indicator[] = [
  ofAvg('Goles a favor', 'high', r => r.gf, 'gf'), ofAvg('Goles en contra', 'low', r => r.ga, 'ga'),
  ofAvg('Puntos por partido', 'high', AVERAGE.get('pts')!.value, 'pts'),
  ofFreq('Partidos marcando', 'for05'), ofFreq('Vallas invictas', 'clean'),
  ofAvg('Goles a favor en el 1.er tiempo', 'high', r => r.hf, 'hf'), ofAvg('Goles en contra en el 1.er tiempo', 'low', r => r.ha, 'ha'),
  ofAvg('Goles a favor en el 2.º tiempo', 'high', r => (r.hf == null ? null : r.gf - r.hf), 'sf'), ofAvg('Goles en contra en el 2.º tiempo', 'low', r => (r.ha == null ? null : r.ga - r.ha), 'sa'),
];
export type Rank = { id: string; label: string; kind: 'avg' | 'pct'; value: number; n: number; /** Puesto, 1 = mejor; los empates comparten puesto. */ place: number; /** Equipos con un valor igual o mejor. */ upTo: number; teams: number };
/** Puesto del equipo entre los de la competición, todos con la misma ventana y condición. [] = sin comparación posible. */
export function ranking(teams: Map<number, Row[]>, teamId: number): Rank[] {
  const out: Rank[] = [];
  for (const ind of INDICATORS) {
    const values = new Map<number, number>(); let n = 0;
    for (const [id, rows] of teams) {
      const x = ind.value(rows);
      if (x.v == null || x.n < MIN_RANK_GAMES) continue;
      values.set(id, x.v); if (id === teamId) n = x.n;
    }
    const own = values.get(teamId);
    if (own == null || values.size < MIN_RANK_TEAMS) continue;
    const sign = ind.better === 'high' ? 1 : -1, eps = 1e-9;
    const all = [...values.values()];
    out.push({ id: ind.id, label: ind.label, kind: ind.kind, value: own, n, teams: values.size,
      place: all.filter(v => sign * (v - own) > eps).length + 1, upTo: all.filter(v => sign * (v - own) > -eps).length });
  }
  return out;
}
/** Mejor o peor tercio de la competición. Con empates numerosos no se afirma nada. */
export function strengths(ranks: Rank[]) {
  return {
    strong: ranks.filter(r => r.upTo <= r.teams / 3).sort((a, b) => a.place / a.teams - b.place / b.teams),
    weak: ranks.filter(r => r.place > (r.teams * 2) / 3).sort((a, b) => b.place / b.teams - a.place / a.teams),
  };
}

// ---------- rachas y evolución ----------
export type Streak = { /** El último partido con dato cumplió. */ on: boolean; current: number; best: number; n: number; /** La racha actual llega al primer partido disponible. */ open: boolean };
/** `rows` del más reciente al más antiguo. Los partidos sin dato no cuentan ni cortan. */
export function streak(rows: Row[], test: (r: Row) => boolean | null): Streak {
  const seq = rows.map(test).filter((v): v is boolean => v != null);
  if (!seq.length) return { on: false, current: 0, best: 0, n: 0, open: false };
  const cut = seq.findIndex(v => v !== seq[0]);
  let best = 0, run = 0;
  for (const v of seq) { run = v ? run + 1 : 0; best = Math.max(best, run); }
  return { on: seq[0], current: cut < 0 ? seq.length : cut, best, n: seq.length, open: cut < 0 };
}
export type Point = { row: Row; value: number };
/** Promedio móvil de ROLLING partidos, del más antiguo al más reciente; hasta `size` puntos. */
export function rolling(rows: Row[], value: (r: Row) => number | null, size: number): Point[] {
  const list = rows.map(row => ({ row, v: value(row) })).filter((x): x is { row: Row; v: number } => x.v != null).slice(0, size + ROLLING - 1).reverse();
  const out: Point[] = [];
  for (let i = ROLLING - 1; i < list.length; i++) out.push({ row: list[i].row, value: list.slice(i - ROLLING + 1, i + 1).reduce((s, x) => s + x.v, 0) / ROLLING });
  return out;
}

/** Datos de los partidos de una ventana que no pudieron usarse en los indicadores por tiempo. */
export const gaps = (rows: Row[]) => ({ missing: rows.filter(r => r.ht === 'missing').length, bad: rows.filter(r => r.ht === 'bad').length });
