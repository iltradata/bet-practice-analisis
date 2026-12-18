// TENDENCIAS DE LOS EQUIPOS: clasificaciones y oponente alineado. Cálculo puro: no lee ni guarda datos.
// Un equipo se clasifica dentro de cada competición, con sus últimos partidos anteriores a la fecha de referencia.
// Son frecuencias de partidos ya jugados (aciertos / partidos), no probabilidades.
import type { HistMatch } from '../studio/engine';
import type { LeagueHistory, StudioFixture } from '../studio/data';
import { MIN_LEAGUE, type Freq, type Window } from './model';

// ---------- tendencias ----------
/** Goles a favor y en contra, vistos desde un equipo. */
export type Score = { gf: number; ga: number };
export type Test = (s: Score) => boolean;
export type Family = 'goals' | 'for' | 'against' | 'btts' | 'result';
export type Dir = 'over' | 'under';
export const LINES = [0.5, 1.5, 2.5, 3.5] as const;
export type Line = (typeof LINES)[number];
/** `shared`: se exige lo mismo a los dos. `mirror`: al rival se le exige la tendencia complementaria. */
export type Kind = 'shared' | 'mirror';
export type Trend = { family: Family; line: Line; dir: Dir; kind: Kind; label: string; test: Test; rivalLabel: string; rivalTest: Test };

export const FAMILIES: { id: Family; label: string; lines: boolean; dirs: [string, string] }[] = [
  { id: 'goals', label: 'Goles del partido', lines: true, dirs: ['Más de', 'Menos de'] },
  { id: 'for', label: 'Goles que marca el equipo', lines: true, dirs: ['Más de', 'Menos de'] },
  { id: 'against', label: 'Goles que recibe el equipo', lines: true, dirs: ['Más de', 'Menos de'] },
  { id: 'btts', label: 'Ambos equipos marcan', lines: false, dirs: ['Sí', 'No'] },
  { id: 'result', label: 'Resultados', lines: false, dirs: ['Gana', 'Pierde'] },
];
const dot = (line: number) => String(line).replace('.', ',');
/** «Marca 2 o más», «Recibe 1 o menos», «No marca». */
const goalsLabel = (verb: 'Marca' | 'Recibe', line: Line, dir: Dir) => {
  const n = line + 0.5;
  if (dir === 'over') return n === 1 ? `${verb} al menos 1` : `${verb} ${n} o más`;
  return n === 1 ? (verb === 'Marca' ? 'No marca' : 'No recibe goles') : `${verb} ${n - 1} o menos`;
};
export function trendOf(family: Family, line: Line, dir: Dir): Trend {
  const over = dir === 'over', cmp = (v: number) => (over ? v > line : v < line);
  const base = { family, line, dir };
  const shared = (label: string, test: Test): Trend => ({ ...base, kind: 'shared', label, test, rivalLabel: label, rivalTest: test });
  if (family === 'goals') return shared(`${over ? 'Más' : 'Menos'} de ${dot(line)} goles`, s => cmp(s.gf + s.ga));
  if (family === 'btts') return shared(over ? 'Ambos marcan' : 'No marcan los dos', s => (s.gf > 0 && s.ga > 0) === over);
  const win: Test = s => s.gf > s.ga, lose: Test = s => s.gf < s.ga, scores: Test = s => cmp(s.gf), concedes: Test = s => cmp(s.ga);
  if (family === 'result') return { ...base, kind: 'mirror', label: over ? 'Gana' : 'Pierde', test: over ? win : lose, rivalLabel: over ? 'Pierde' : 'Gana', rivalTest: over ? lose : win };
  const own = goalsLabel(family === 'for' ? 'Marca' : 'Recibe', line, dir), other = goalsLabel(family === 'for' ? 'Recibe' : 'Marca', line, dir);
  return { ...base, kind: 'mirror', label: own, test: family === 'for' ? scores : concedes, rivalLabel: other, rivalTest: family === 'for' ? concedes : scores };
}

/** Frecuencia en los primeros `size` de una lista ordenada del más reciente al más antiguo. */
export function hitsIn(list: readonly Score[], size: number, test: Test): Freq {
  const used = list.slice(0, size);
  return { hits: used.filter(test).length, n: used.length };
}
/** Comparación con enteros: 7 de 10 es 70%, sin errores de decimales. */
export const reaches = (f: Freq, min: number) => f.n > 0 && f.hits * 100 >= min * f.n;

// ---------- alineación ----------
/** Por debajo de este porcentaje no se llama «alineado» a nadie, aunque el mínimo del listado sea menor. */
export const ALIGN_FLOOR = 70;
export const alignMin = (min: number) => Math.max(min, ALIGN_FLOOR);
/** `short`: a alguno de los dos le faltan partidos para completar la ventana. `none`: no hay próximo partido guardado. */
export type Status = 'aligned' | 'not' | 'short' | 'none';
/** Los dos deben tener la ventana completa y llegar cada uno por su lado al porcentaje exigido. */
export function statusOf(own: Freq, rival: Freq | null, size: number, min: number): Status {
  if (!rival) return 'none';
  if (own.n < size || rival.n < size) return 'short';
  return reaches(own, min) && reaches(rival, min) ? 'aligned' : 'not';
}

/** Coincidencias que se buscan en un partido. `mirror` se mira en los dos sentidos. */
export type Combo = { id: string; label: string; trend: Trend };
export const COMBOS: Combo[] = [
  { id: 'win', label: 'Uno gana y el rival pierde', trend: trendOf('result', 0.5, 'over') },
  { id: 'score2', label: 'Uno marca 2 o más y el rival recibe 2 o más', trend: trendOf('for', 1.5, 'over') },
  { id: 'over25', label: 'Los dos con más de 2,5 goles', trend: trendOf('goals', 2.5, 'over') },
  { id: 'btts', label: 'Los dos con ambos marcan', trend: trendOf('btts', 0.5, 'over') },
  { id: 'under25', label: 'Los dos con menos de 2,5 goles', trend: trendOf('goals', 2.5, 'under') },
];
export const COMBO_WINDOW: Window = 10;
export type Coincidence = { id: string; trend: Trend; /** 0 = el local tiene la tendencia principal; 1 = el visitante. */ main: 0 | 1; own: Freq; rival: Freq; status: Status };
export function coincidences(home: readonly Score[], away: readonly Score[], size: number = COMBO_WINDOW, min = ALIGN_FLOOR, combos: readonly Combo[] = COMBOS): Coincidence[] {
  const pair = [home, away] as const;
  return combos.flatMap(({ id, trend }) => (trend.kind === 'shared' ? [0] as const : [0, 1] as const).map(main => {
    const own = hitsIn(pair[main], size, trend.test), rival = hitsIn(pair[1 - main], size, trend.rivalTest);
    return { id, trend, main, own, rival, status: statusOf(own, rival, size, min) };
  }));
}

// ---------- base ----------
export const MAX_WINDOW = 20;
export type Game = Score & { id: number; t: number; date: string; home: boolean; opponent: string };
export type Next = { fixture: StudioFixture; home: boolean; rivalKey: string };
export type Entry = { key: string; teamId: number; leagueId: number; name: string; logo: string | null; /** Hasta 20, del más reciente al más antiguo. */ games: Game[]; next: Next | null };
export type LeaguePool = { id: number; name: string; country: string | null; matches: Score[]; teams: number };
export type Pool = { ref: number; entries: Map<string, Entry>; leagues: Map<number, LeaguePool>; /** Partido → equipos. */ fixtures: Map<number, [string, string]>; matches: number; first: number | null; last: number | null };

/** Partidos que no se juegan en la fecha que indica la lista. */
export const NOT_PLAYED = new Set(['PST', 'CANC', 'ABD', 'AWD', 'WO', 'SUSP', 'INT']);
export const entryKey = (leagueId: number, teamId: number) => `${leagueId}:${teamId}`;
/** Amistosos: se comparan rivales y planteles sin relación entre sí; no se clasifican. */
export const isFriendly = (name: string | null | undefined) => /friendl|amistos/i.test(name ?? '');

/** Todo lo que ocurre desde `ref` en adelante queda afuera de las muestras: solo sirve para saber quién es el próximo rival. */
export function buildPool(histories: Iterable<LeagueHistory>, fixtures: Iterable<StudioFixture>, ref: number): Pool {
  const pool: Pool = { ref, entries: new Map(), leagues: new Map(), fixtures: new Map(), matches: 0, first: null, last: null };
  const byLeague = new Map<number, { name: string; country: string | null; season: number; matches: Map<number, HistMatch> }>();
  for (const h of histories) {
    if (!h.matches.length || isFriendly(h.name)) continue; // una temporada vacía se guarda sin nombre
    const l = byLeague.get(h.leagueId) ?? { name: h.name ?? '—', country: h.country, season: -Infinity, matches: new Map<number, HistMatch>() };
    byLeague.set(h.leagueId, l);
    for (const m of h.matches) {
      if (!(m.t < ref) || m.ft?.home == null || m.ft.away == null) continue;
      l.matches.set(m.id, m); // el mismo partido cuenta una sola vez
      l.season = Math.max(l.season, m.season);
    }
  }
  const next = new Map<string, Next>();
  for (const f of fixtures) {
    const t = Date.parse(f.date), l = f.league_id, h = f.home_team.id, a = f.away_team.id;
    if (l == null || h == null || a == null || !byLeague.has(l) || NOT_PLAYED.has(f.status.short)) continue;
    const keys = [entryKey(l, h), entryKey(l, a)] as [string, string];
    pool.fixtures.set(f.id, keys);
    if (!(t >= ref)) continue;
    keys.forEach((k, i) => { const old = next.get(k); if (!old || t < Date.parse(old.fixture.date)) next.set(k, { fixture: f, home: i === 0, rivalKey: keys[1 - i] }); });
  }
  for (const [leagueId, l] of byLeague) {
    const list = [...l.matches.values()].sort((x, y) => y.t - x.t || y.id - x.id);
    if (!list.length) continue;
    const teams = new Map<number, { games: Game[]; name: string; logo: string | null; current: boolean }>();
    for (const m of list) for (const home of [true, false]) {
      const me = home ? m.home : m.away, other = home ? m.away : m.home;
      let e = teams.get(me.id);
      if (!e) teams.set(me.id, e = { games: [], name: me.name?.trim() || '—', logo: me.logo, current: m.season === l.season });
      if (e.games.length < MAX_WINDOW) e.games.push({ id: m.id, t: m.t, date: m.date, home, opponent: other.name?.trim() || '—', gf: home ? m.ft.home : m.ft.away, ga: home ? m.ft.away : m.ft.home });
    }
    let n = 0;
    for (const [teamId, e] of teams) {
      const key = entryKey(leagueId, teamId), nx = next.get(key) ?? null;
      // Quien solo jugó temporadas anteriores ya no está en la competición, salvo que tenga un próximo partido.
      if (!e.current && !nx) continue;
      n++; pool.entries.set(key, { key, teamId, leagueId, name: e.name, logo: e.logo, games: e.games, next: nx });
    }
    pool.leagues.set(leagueId, { id: leagueId, name: l.name, country: l.country, teams: n, matches: list.map(m => ({ gf: m.ft.home, ga: m.ft.away })) });
    pool.matches += list.length;
    pool.first = Math.min(pool.first ?? Infinity, list[list.length - 1].t); pool.last = Math.max(pool.last ?? -Infinity, list[0].t);
  }
  return pool;
}

/** Frecuencia media de la competición, con cada partido visto desde los dos equipos. null = muy pocos partidos guardados. */
export function leagueAverage(l: LeaguePool | undefined, test: Test): Freq | null {
  if (!l || l.matches.length < MIN_LEAGUE) return null;
  let hits = 0;
  for (const s of l.matches) { if (test(s)) hits++; if (test({ gf: s.ga, ga: s.gf })) hits++; }
  return { hits, n: l.matches.length * 2 };
}

// ---------- clasificación ----------
/** Sin «muestra completa» se aceptan muestras parciales, pero no menores que esta. */
export const MIN_GAMES = 5;
export type Filters = { size: Window; min: number; full: boolean; aligned: boolean; league: number | null };
export type RankRow = { place: number; entry: Entry; own: Freq; rival: Entry | null; rivalFreq: Freq | null; status: Status };
const ratio = (f: Freq) => f.hits / f.n;
/** Orden: porcentaje, después la muestra mayor y después el nombre. El puesto no cambia al buscar un equipo. */
export function rankTeams(pool: Pool, trend: Trend, f: Filters): RankRow[] {
  const out: RankRow[] = [], need = f.full ? f.size : MIN_GAMES;
  for (const entry of pool.entries.values()) {
    if (f.league != null && entry.leagueId !== f.league) continue;
    const own = hitsIn(entry.games, f.size, trend.test);
    if (own.n < need || !reaches(own, f.min)) continue;
    const rival = entry.next ? pool.entries.get(entry.next.rivalKey) ?? null : null;
    // Próximo partido conocido pero rival sin historial guardado: muestra de cero partidos, nunca alineado.
    const rivalFreq = entry.next ? hitsIn(rival?.games ?? [], f.size, trend.rivalTest) : null;
    const status = statusOf(own, rivalFreq, f.size, alignMin(f.min));
    if (f.aligned && status !== 'aligned') continue;
    out.push({ place: 0, entry, own, rival, rivalFreq, status });
  }
  out.sort((a, b) => ratio(b.own) - ratio(a.own) || b.own.n - a.own.n || a.entry.name.localeCompare(b.entry.name, 'es') || a.entry.leagueId - b.entry.leagueId);
  out.forEach((r, i) => { r.place = i + 1; });
  return out;
}

/** Coincidencias de un partido de la lista, con los datos anteriores a la fecha de referencia. */
export function fixtureCoincidences(pool: Pool, fixtureId: number, combos: readonly Combo[] = COMBOS): Coincidence[] {
  const keys = pool.fixtures.get(fixtureId);
  if (!keys) return [];
  return coincidences(pool.entries.get(keys[0])?.games ?? [], pool.entries.get(keys[1])?.games ?? [], COMBO_WINDOW, ALIGN_FLOOR, combos).filter(c => c.status === 'aligned');
}

// ---------- aviso en las tarjetas de la lista de partidos ----------
/** Lo que se busca para las tarjetas: las coincidencias del filtro y además más de 1,5, más de 3,5 y «no marcan los dos».
 *  Mismas reglas: últimos 10 de la competición, anteriores al día, muestra completa y 70% o más en los dos. */
export const CARD_COMBOS: Combo[] = [
  ...COMBOS,
  { id: 'over15', label: 'Los dos con más de 1,5 goles', trend: trendOf('goals', 1.5, 'over') },
  { id: 'over35', label: 'Los dos con más de 3,5 goles', trend: trendOf('goals', 3.5, 'over') },
  { id: 'bttsno', label: 'Los dos con «no marcan los dos»', trend: trendOf('btts', 0.5, 'under') },
];
const SIDE = ['local', 'visitante'] as const;
/** Nombre del mercado en la tarjeta. En las complementarias, `main` dice quién tiene la tendencia principal. */
export function cardLabel(c: Coincidence): string {
  const [a, b] = [SIDE[c.main], SIDE[1 - c.main]];
  switch (c.id) {
    case 'over15': return 'Over 1.5 goles totales';
    case 'over25': return 'Over 2.5 goles totales';
    case 'over35': return 'Over 3.5 goles totales';
    case 'under25': return 'Under 2.5 goles totales';
    case 'btts': return 'Ambos marcan — SÍ';
    case 'bttsno': return 'Ambos marcan — NO';
    case 'win': return `Victoria del ${a} / derrota del ${b}`;
    case 'score2': return `${a[0].toUpperCase()}${a.slice(1)} marca 2+ / ${b} recibe 2+`;
    default: return c.trend.label;
  }
}
/** Muestra de cada equipo en su lado de la coincidencia: [local, visitante]. */
export const sides = (c: Coincidence): [Freq, Freq] => (c.main === 0 ? [c.own, c.rival] : [c.rival, c.own]);
/** Más de 1,5 queda implícito si también se alinea más de 2,5 o 3,5; más de 2,5, si se alinea más de 3,5. */
const IMPLIED: Record<string, string[]> = { over15: ['over25', 'over35'], over25: ['over35'] };
/** Orden de relevancia: primero las que no repiten a otra más exigente; después, la del equipo más flojo de los dos
 *  (el porcentaje menor manda), después la suma y por último el orden de la lista. Solo ordena: no agrega ni quita. */
export function cardOrder(list: readonly Coincidence[]): Coincidence[] {
  const ids = new Set(list.map(c => c.id));
  const implied = (c: Coincidence) => (IMPLIED[c.id] ?? []).some(x => ids.has(x)) ? 1 : 0;
  const r = (f: Freq) => f.hits / f.n;
  const pos = (c: Coincidence) => CARD_COMBOS.findIndex(x => x.id === c.id) * 2 + c.main;
  return [...list].sort((x, y) => implied(x) - implied(y)
    || Math.min(r(y.own), r(y.rival)) - Math.min(r(x.own), r(x.rival))
    || r(y.own) + r(y.rival) - r(x.own) - r(x.rival) || pos(x) - pos(y));
}
/** Cuántas se ven en la tarjeta sin abrir el detalle. */
export const CARD_SHOWN = 2;

// ---------- partidos del día ----------
// Solo los partidos de la lista guardada de esa fecha. Todos con el mismo corte: las 00:00 de ese día en Colombia (el `ref` del pool).
/** Fecha de Colombia (UTC−5, sin horario de verano) de un instante ISO. */
export const bogotaDay = (iso: string) => new Date(Date.parse(iso) - 5 * 3600_000).toISOString().slice(0, 10);
/** Partidos que se juegan ese día según su hora real: cada uno una vez, sin aplazados ni cancelados. */
export function dayFixtures(items: readonly StudioFixture[], date: string): { list: StudioFixture[]; moved: number; off: number } {
  const byId = new Map<number, StudioFixture>();
  let moved = 0, off = 0;
  for (const f of items) {
    if (byId.has(f.id)) continue;
    if (bogotaDay(f.date) !== date) { moved++; continue; }
    if (NOT_PLAYED.has(f.status.short)) { off++; continue; }
    byId.set(f.id, f);
  }
  return { list: [...byId.values()], moved, off };
}
export type DayFilters = { size: Window; min: number; full: boolean; league: number | null };
/** Lo de cada equipo en el mercado elegido: su tendencia (`own`), la complementaria (`rival`) y si cumple por sí solo. */
export type DaySide = { entry: Entry; own: Freq; rival: Freq; trend: boolean };
export type DayRow = { place: number; fixture: StudioFixture; sides: [DaySide, DaySide]; /** La coincidencia que se muestra: alineada o, si no hay, la del equipo que cumple. */ best: Coincidence; aligned: boolean };
export type DayCoverage = { scheduled: number; history: number; full: number; individual: number; aligned: number };
const share = (f: Freq) => (f.n ? f.hits / f.n : 0);
/** [local, visitante] de una coincidencia, el orden de la fila. */
export const pairOf = (c: Coincidence): [Freq, Freq] => (c.main === 0 ? [c.own, c.rival] : [c.rival, c.own]);
/** Clave de orden: alineado; consistencia (los dos con la ventana completa); porcentaje más bajo de los dos; muestra total; porcentaje más alto. */
const weight = (c: Coincidence, size: number) => { const [x, y] = pairOf(c); return [c.status === 'aligned' ? 1 : 0, x.n >= size && y.n >= size ? 1 : 0, Math.min(share(x), share(y)), x.n + y.n, Math.max(share(x), share(y))]; };
const compare = (p: number[], q: number[]) => { for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) return q[i] - p[i]; return 0; };
/** Primero los alineados; dentro de cada grupo, primero los que tienen las dos muestras completas, después el porcentaje
 *  más bajo de los dos, la muestra mayor, el más alto, la hora y por último el número de partido. Cada partido aparece una sola vez. */
export function rankDay(pool: Pool, fixtures: readonly StudioFixture[], trend: Trend, f: DayFilters): { rows: DayRow[]; coverage: DayCoverage } {
  const coverage: DayCoverage = { scheduled: 0, history: 0, full: 0, individual: 0, aligned: 0 };
  const rows: DayRow[] = [], seen = new Set<number>(), need = f.full ? f.size : MIN_GAMES;
  const combo: Combo[] = [{ id: 'elegido', label: trend.label, trend }];
  for (const fx of fixtures) {
    const l = fx.league_id, h = fx.home_team.id, a = fx.away_team.id;
    if (seen.has(fx.id) || (f.league != null && l !== f.league)) continue;
    seen.add(fx.id);
    coverage.scheduled++;
    if (l == null || h == null || a == null) continue;
    const home = pool.entries.get(entryKey(l, h)), away = pool.entries.get(entryKey(l, a));
    if (!home?.games.length || !away?.games.length) continue;
    coverage.history++;
    if (home.games.length >= f.size && away.games.length >= f.size) coverage.full++;
    const side = (e: Entry): DaySide => { const own = hitsIn(e.games, f.size, trend.test); return { entry: e, own, rival: hitsIn(e.games, f.size, trend.rivalTest), trend: own.n >= need && reaches(own, f.min) }; };
    const sides: [DaySide, DaySide] = [side(home), side(away)];
    if (!sides[0].trend && !sides[1].trend) continue;
    coverage.individual++;
    // Compartida: una sola coincidencia para los dos. Complementaria: la de cada sentido en que el equipo principal cumple.
    const options = coincidences(home.games, away.games, f.size, alignMin(f.min), combo)
      .filter(c => c.status === 'aligned' || trend.kind === 'shared' || sides[c.main].trend);
    const best = options.reduce((b, c) => (compare(weight(c, f.size), weight(b, f.size)) < 0 ? c : b));
    const aligned = best.status === 'aligned';
    if (aligned) coverage.aligned++;
    rows.push({ place: 0, fixture: fx, sides, best, aligned });
  }
  rows.sort((p, q) => compare(weight(p.best, f.size), weight(q.best, f.size)) || Date.parse(p.fixture.date) - Date.parse(q.fixture.date) || p.fixture.id - q.fixture.id);
  rows.forEach((r, i) => { r.place = i + 1; });
  return { rows, coverage };
}
/** Otras coincidencias alineadas del partido (las del aviso de las tarjetas: últimos 10, 70%), sin repetir el mercado elegido. */
export function otherAligned(row: DayRow, trend: Trend): Coincidence[] {
  return cardOrder(coincidences(row.sides[0].entry.games, row.sides[1].entry.games, COMBO_WINDOW, ALIGN_FLOOR, CARD_COMBOS)
    .filter(c => c.status === 'aligned' && !(c.trend.family === trend.family && c.trend.line === trend.line && c.trend.dir === trend.dir)));
}
