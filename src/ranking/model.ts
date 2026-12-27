// RANKING HT: formas de los datos, filtros, orden y textos. Funciones puras; los puntajes los calcula el servidor.
import { shiftDate } from '../studio/ui';

export type Rate = { hits: number; n: number; unknown: number };
export type StreakState = 'cerca' | 'igualando' | 'superando' | 'lejos';
/** `record`: la racha más larga ANTES de la vigente. `exact` falso: un dato ausente podría esconder una mayor. */
export type Streak = { length: number; record: number; exact: boolean; state: StreakState };
export type Stale = 'partido_sin_resultado' | 'temporada_ausente' | 'copia_atrasada' | 'sin_partidos';
export type Team = {
  id: number; name: string; logo: string | null;
  /** «1» con gol, «0» sin gol, vacío si el último partido no tiene primer tiempo verificado. */
  kind: '1' | '0' | ''; length: number; cut: boolean; streaks: { with: Streak; without: Streak };
  /** Últimos cinco, del más viejo al más reciente. «x»: sin dato. */
  last: string; sample: number; verified: number; seasons: number[]; stale: Stale | null; at: number | null;
  venue: { kind: '1' | '0' | ''; length: number; cut: boolean; sample: number };
  episodes: { size: number; after: string; unknown: number } | null;
};
export type CriterionKey = 'cuota' | 'racha' | 'probabilidad' | 'record';
export type Criterion = { key: CriterionKey; met: boolean | null; points: number; top: number; reason: string | null;
  /** cuota: precio; racha: [local, visitante]; probabilidad: valor; récord: [vigente, récord] de cada equipo. Nulo: no se conoce. */
  observed: number | null | (number | null | [number, number])[]; needed: number | number[]; source: string | null };
export type Data = 'APTO' | 'PARCIAL' | 'DESCRIPTIVO' | 'AUSENTE' | 'CONTRADICTORIO';
export type Match = {
  id: number; kickoff: number; state: 'jugado' | 'pendiente' | 'sin_resultado' | 'aplazado'; status: string; season: number;
  league: { id: number; name: string; country: string | null; flag: string | null };
  result: { half: [number, number] | null; full: [number, number] | null; goal: boolean | null; early?: [number, number] | null };
  points: number; criteria: Criterion[]; recommended: boolean | null; reasons: { rule: 'racha' | 'record'; team: number }[]; near: boolean;
  probability: { value: number | null; home: [number, number]; away: [number, number]; base: [number, number]; reason: string | null };
  odds: { price: number; house: string; houses: number; read: number; published: number | null } | null;
  home: Team; away: Team; data: Data;
};
export type Rules = { version: string; maxPoints: number; oddsSteps: [number, number][]; oddsMaxAgeHours: number; streakWith: number; probability: number; prior: number; minVenue: number; recordMin: number; recordHistory: number; near: number; seasons: number };
export type Day = {
  date: string; days: number; now: number; today: string; dataAt: number | null; rules: Rules; listed: string[]; lastComplete: string | null; matches: Match[]; outOfScope: Record<string, number>;
  status: { scheduled: number; recommended: number; played: number; pending: number; missing: number; off: number; unconfirmed: number };
  result: { recommended: Rate; all: Rate };
};
export type Pair = { recommended: Rate; all: Rate };
export type Performance = {
  from: string | null; to: string | null; days: number; league: number | null; dataAt: number | null; total: Pair;
  daily: ({ day: string } & Pair)[]; weekly: ({ from: string } & Pair)[]; monthly: ({ month: string } & Pair)[];
  leagues: ({ id: number; name: string; country: string | null } & Pair)[]; scores: ({ points: number; withOdds: number } & Rate)[];
  criteria: ({ key: CriterionKey; points: number } & Rate)[]; reasons: ({ key: 'racha' | 'record' } & Rate)[];
  calibration: { from: number; to: number; n: number; hits: number; expected: number | null }[]; coverage: { leagues: number; matches: number; withOdds: number };
};
export type Check = { from: string | null; to: string | null; analysed: Rate; matched: Rate; leagues: number; withOdds: number;
  latest: { id: number; day: string; league: string; home: string; away: string; points: number; goal: boolean | null; half: [number, number] | null }[] };
export type Sums = { n: number; known: number; hits: number; goals: number; half: number; scored: number; conceded: number };
export type Table = Record<'home' | 'away' | 'homeAll' | 'awayAll' | 'homeLast' | 'awayLast', Sums> & { league: { hits: number; known: number }; from: number | null; to: number | null };
export type Past = { id: number; t: number; season: number; home: string; away: string; half: [number, number] | null; full: [number, number]; mark: string; broken: boolean };
export type Detail = { id: number; season: number; stored: number[]; tables: { current: Table; both: Table };
  teams: { id: number; name: string; seasons: Record<string, { n: number; hits: number; known: number; with: number; without: number }>; reach: { kind: '1' | '0'; size: number; after: string; unknown: number }[]; matches: Past[] }[] };
export type LeagueItem = { id: number; name: string; country: string | null; seasons: number[]; matches: number; verified: number; dataAt: number };
export type Leagues = { items: LeagueItem[]; skipped: Record<string, number>; matches: number; verified: number };

// ---------- filtros ----------
export type Order = 'mejores' | 'hora' | 'probabilidad';
export type Filters = {
  open: boolean; league: number | null; minWith: number; minWithout: number; minProbability: number; minVenue: number; maxOdds: number | null;
  near: boolean; recommended: boolean; query: string; order: Order;
};
export const NO_FILTERS: Filters = { open: false, league: null, minWith: 0, minWithout: 0, minProbability: 0, minVenue: 0, maxOdds: null, near: false, recommended: false, query: '', order: 'mejores' };
export const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
/** Una racha sin confirmar no cumple un filtro de racha: se desconoce, no vale cero ni lo guardado. */
const best = (m: Match, side: 'with' | 'without') => Math.max(...[m.home, m.away].map(t => (t.stale ? 0 : t.streaks[side].length)));
export const usableOdds = (m: Match) => (m.odds && !m.criteria.find(c => c.key === 'cuota')?.reason ? m.odds.price : null);

export function accepts(m: Match, f: Filters): boolean {
  const odds = usableOdds(m), q = plain(f.query);
  return (!f.open || m.state === 'pendiente') && (f.league == null || m.league.id === f.league)
    && (!f.minWith || best(m, 'with') >= f.minWith) && (!f.minWithout || best(m, 'without') >= f.minWithout)
    && (!f.minProbability || (m.probability.value ?? 0) >= f.minProbability) && Math.min(m.probability.home[1], m.probability.away[1]) >= f.minVenue
    && (f.maxOdds == null || (odds != null && odds < f.maxOdds)) && (!f.near || m.near) && (!f.recommended || m.recommended === true)
    && (!q || [m.home.name, m.away.name, m.league.name, m.league.country ?? ''].some(s => plain(s).includes(q)));
}
const byPoints = (a: Match, b: Match) => b.points - a.points || Number(b.recommended === true) - Number(a.recommended === true) || (b.probability.value ?? 0) - (a.probability.value ?? 0) || a.kickoff - b.kickoff || a.id - b.id;
export const ORDERS: Record<Order, (a: Match, b: Match) => number> = {
  mejores: byPoints, hora: (a, b) => a.kickoff - b.kickoff || byPoints(a, b), probabilidad: (a, b) => (b.probability.value ?? -1) - (a.probability.value ?? -1) || byPoints(a, b),
};
export const applyFilters = (list: Match[], f: Filters) => list.filter(m => accepts(m, f)).sort(ORDERS[f.order]);
/** Fila del buscador Ctrl + F. */
export const findable = (m: Match, place: number, long: boolean) => ({
  id: m.id, home: m.home.name, away: m.away.name, place, time: `${long ? `${dayMonth(m.kickoff)} ` : ''}${clock(m.kickoff)}`, league: [m.league.country, m.league.name].filter(Boolean).join(' · '),
});
/** Cuántos filtros cambian qué partidos se ven (el orden no cuenta). */
export const active = (f: Filters) => (Object.keys(NO_FILTERS) as (keyof Filters)[]).filter(k => k !== 'order' && f[k] !== NO_FILTERS[k]).length;
/** Los filtros que también se pueden comprobar con partidos pasados. */
export function checkQuery(f: Filters, days: number): string {
  const q = new URLSearchParams({ days: String(days) });
  if (f.league != null) q.set('league', String(f.league));
  for (const [k, v] of [['min_with', f.minWith], ['min_without', f.minWithout], ['min_probability', f.minProbability], ['min_venue', f.minVenue]] as const) if (v) q.set(k, String(v));
  if (f.maxOdds != null) q.set('max_odds', String(f.maxOdds));
  if (f.near) q.set('near', 'true');
  if (f.recommended) q.set('recommended', 'true');
  return q.toString();
}

// ---------- fechas ----------
export type Range = { date: string; days: number };
export const RANGES: { id: string; label: string; of: (today: string) => Range }[] = [
  { id: 'ayer', label: 'Ayer', of: t => ({ date: shiftDate(t, -1), days: 1 }) },
  { id: 'hoy', label: 'Hoy', of: t => ({ date: t, days: 1 }) },
  { id: 'manana', label: 'Mañana', of: t => ({ date: shiftDate(t, 1), days: 1 }) },
  { id: 'proximos', label: 'Próximos días', of: t => ({ date: shiftDate(t, 1), days: 7 }) },
];
const ZONE = { timeZone: 'America/Bogota' } as const;
const fmt = (o: Intl.DateTimeFormatOptions) => { const f = new Intl.DateTimeFormat('es-CO', { ...ZONE, ...o }); return (t: number) => f.format(new Date(t * 1000)); };
export const clock = fmt({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const dayMonth = fmt({ day: '2-digit', month: '2-digit' });
export const fullDay = fmt({ day: '2-digit', month: '2-digit', year: 'numeric' });
export const keyDay = (key: string) => key.split('-').reverse().slice(0, 2).join('/');
export const keyFull = (key: string) => key.split('-').reverse().join('/');

// ---------- textos ----------
export const NONE = '—';
/** Sin partidos evaluados no hay porcentaje: nunca 0 %. */
export const percent = (r: { hits: number; n: number }, digits = 0) => (r.n ? `${((100 * r.hits) / r.n).toFixed(digits).replace('.', ',')} %` : NONE);
export const ratio = (r: { hits: number; n: number }) => (r.n ? `${r.hits} de ${r.n}` : 'Sin resultados');
export const decimal = (v: number, digits = 2) => v.toFixed(digits).replace('.', ',');
export const kindText = (k: string, n: number) => (k === '1' ? `${n} con gol 1T` : k === '0' ? `${n} sin gol 1T` : 'Sin dato');
export const STALE: Record<Stale, string> = {
  partido_sin_resultado: 'falta el resultado de un partido', temporada_ausente: 'falta la temporada actual', copia_atrasada: 'los datos guardados no llegan a este partido', sin_partidos: 'sin partidos guardados',
};
export const REASONS: Record<string, string> = {
  ...STALE, sin_cuota: 'no hay cuota guardada', cuota_vencida: 'la cuota guardada es vieja', cuota_posterior: 'la cuota es posterior al inicio', dato_ausente: 'falta un primer tiempo verificado',
  historial_corto: 'historial corto', muestra_equipos: 'muestra insuficiente', muestra_competicion: 'muestra insuficiente de la competición',
};
export const NAMES: Record<CriterionKey, string> = { cuota: 'Cuota de más de 2,5', racha: 'Racha con gol', probabilidad: 'Probabilidad', record: 'Récord sin gol' };
/** El criterio cumplido, con el dato que lo hizo cumplir. */
export function metText(c: Criterion, m: Match, r: Rules): string {
  if (c.key === 'cuota') return `Cuota +2,5 menor a ${decimal(r.oddsSteps.find(s => s[1] === c.points)?.[0] ?? 0)}`;
  if (c.key === 'racha') return c.points > 1 ? `Los dos con ${r.streakWith} o más con gol` : `Uno con ${r.streakWith} o más con gol`;
  if (c.key === 'probabilidad') return `Probabilidad de ${Math.round(r.probability * 100)} % o más`;
  const team = m.reasons.find(x => x.rule === 'record')?.team;
  return `${[m.home, m.away].find(t => t.id === team)?.name ?? 'Un equipo'} iguala su récord sin gol`;
}
export function whyRecommended(m: Match): string {
  const name = (id: number) => (m.home.id === id ? m.home : m.away);
  return m.reasons.map(x => { const t = name(x.team); return x.rule === 'racha' ? `${t.name} viene de ${t.streaks.with.length} con gol` : `${t.name} iguala su récord de ${t.streaks.without.length} sin gol`; }).join(' · ');
}
const shown = (v: number | null | [number, number]) => (v == null ? 'sin confirmar' : Array.isArray(v) ? `${v[0]} sin gol, récord ${v[1]}` : String(v));
/** Lo observado, lo necesario y la fuente de un criterio, en palabras. */
export function auditText(c: Criterion, m: Match): [string, string, string] {
  const league = 'Partidos guardados de la liga', o = c.observed;
  if (c.key === 'cuota') return [typeof o === 'number' ? decimal(o) : 'Sin cuota', `Menor a ${(c.needed as number[]).map(v => decimal(v)).join(' o a ')}`, c.source && m.odds ? `${c.source}, ${dayMonth(m.odds.read)} ${clock(m.odds.read)}` : NONE];
  if (c.key === 'probabilidad') return [typeof o === 'number' ? `${decimal(o * 100, 1)} %` : 'No disponible', `${Math.round((c.needed as number) * 100)} % o más`, league];
  const pair = Array.isArray(o) ? o : [null, null];
  return [`Local ${shown(pair[0])} · Visitante ${shown(pair[1])}`, c.key === 'racha' ? `${c.needed as number} o más con gol` : `Igualar el récord, de ${c.needed as number} o más`, league];
}
/** Cuota justa = 1 / probabilidad estimada, con el valor sin redondear. */
export const fair = (p: number | null) => (p ? decimal(1 / p) : NONE);
export function chip(s: Streak, t: Team, r: Rules): string | null {
  if (t.stale || t.verified < r.recordHistory || !s.exact) return null;
  return s.state === 'superando' ? 'NUEVO RÉCORD' : s.state === 'igualando' ? 'IGUALA SU RÉCORD' : s.state === 'cerca' && s.record >= r.recordMin ? 'A 1 DEL RÉCORD' : null;
}

/** Texto para compartir: solo lo que se sabe, sin prometer un resultado. */
export function shareText(m: Match, r: Rules): string {
  const met = m.criteria.filter(c => c.points), odds = usableOdds(m);
  const line = (t: Team) => `${t.name}: ${t.stale || !t.kind ? 'racha pendiente de confirmar' : `${kindText(t.kind, t.length)} seguidos`}`;
  return [
    `${m.home.name} vs ${m.away.name}`, `${[m.league.country, m.league.name].filter(Boolean).join(' · ')} · ${fullDay(m.kickoff)} ${clock(m.kickoff)} (Colombia)`, '',
    `RANKING HT: ${m.points} ${m.points === 1 ? 'punto' : 'puntos'}${m.recommended ? ' · Recomendado' : ''}`, ...met.map(c => `+${c.points} ${metText(c, m, r)}`), '',
    line(m.home), line(m.away),
    ...(m.home.at && m.away.at ? [`Datos hasta el ${fullDay(Math.min(m.home.at, m.away.at))}`] : []),
    ...(m.probability.value == null ? [] : [`Probabilidad estimada de gol en el 1T: ${Math.round(m.probability.value * 100)} %`]),
    ...(odds == null || !m.odds ? [] : [`Cuota de más de 2,5 goles: ${decimal(odds)} (${m.odds.house}, ${dayMonth(m.odds.read)} ${clock(m.odds.read)})`]),
    ...(m.result.goal == null ? [] : [`Resultado: ${m.result.goal ? 'hubo' : 'no hubo'} gol en el 1T (${m.result.half!.join('-')})`]), '',
    'BET PRACTICE ANÁLISIS · Son estadísticas de partidos anteriores, no una garantía.',
  ].join('\n');
}
