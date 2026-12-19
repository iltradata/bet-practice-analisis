// Cálculos del Pre partido: estadísticas por equipo, rachas (actual y máxima) y los siete criterios
// del método del Escáner aplicados a los partidos de la liga ya descargados ("solo liga").
// Todo sale de partidos reales finalizados; si falta un dato, ese partido no cuenta (nunca se rellena).
import type { StreakGap } from './completeHistory';
import { competitionSeasonsFor } from './dayAnalysis';
import {
  MARKET_BY_ID, orient, teamSample, type HistMatch, type MarketDef, type Oriented, type SampleMode, type TeamIndex, type VenueSel,
} from './engine';

export type SubSample = { sample: SampleMode; homeAs: VenueSel; awayAs: VenueSel };

// ---------- estadísticas ----------
export type StatDef = { id: string; label: string; short: string; available: boolean; value?: (o: Oriented) => number | null };
export const STATS: StatDef[] = [
  { id: 'goals_total', label: 'Goles totales', short: 'Goles tot.', available: true, value: o => o.h + o.a },
  { id: 'goals_for', label: 'Goles a favor', short: 'G. a favor', available: true, value: o => o.h },
  { id: 'goals_against', label: 'Goles en contra', short: 'G. en contra', available: true, value: o => o.a },
  { id: 'goals_ht', label: 'Goles 1er tiempo', short: 'Goles 1T', available: true, value: o => (o.hh == null || o.ha == null ? null : o.hh + o.ha) },
  { id: 'goals_2h', label: 'Goles 2º tiempo', short: 'Goles 2T', available: true, value: o => (o.hh == null || o.ha == null ? null : o.h - o.hh + o.a - o.ha) },
  { id: 'corners', label: 'Corners (partido)', short: 'Corners', available: false },
  { id: 'shots', label: 'Tiros totales (partido)', short: 'Tiros', available: false },
  { id: 'shots_on', label: 'Tiros al arco (partido)', short: 'Al arco', available: false },
  { id: 'cards', label: 'Tarjetas amarillas (partido)', short: 'Amarillas', available: false },
];
export const STAT_BY_ID = new Map(STATS.map(s => [s.id, s]));
export const DEFAULT_STATS = ['goals_total', 'goals_ht'];

export type StatValue = { home: number | null; away: number | null; avg: number | null; nHome: number; nAway: number };

function mean(sample: HistMatch[], teamId: number, role: 'home' | 'away', stat: StatDef): { v: number | null; n: number; sum: number } {
  let s = 0; let n = 0;
  for (const m of sample) {
    const v = stat.value?.(orient(m, teamId, role));
    if (v == null) continue;
    s += v; n++;
  }
  return { v: n ? s / n : null, n, sum: s };
}

export function statFor(index: TeamIndex, homeId: number, awayId: number, t: number, season: number, sub: SubSample, stat: StatDef): StatValue {
  if (!stat.available) return { home: null, away: null, avg: null, nHome: 0, nAway: 0 };
  const h = mean(teamSample(index, homeId, sub.homeAs, sub.sample, t, season), homeId, 'home', stat);
  const a = mean(teamSample(index, awayId, sub.awayAs, sub.sample, t, season), awayId, 'away', stat);
  // AVG «Ambos» = (AVG local + AVG visitante) / 2, con los promedios individuales sin redondear
  // (metodología de la referencia: 3,1042 y 3,4286 → 3,2664 → «3,27»). Sin muestra válida de
  // uno de los equipos no hay promedio combinado. Las muestras (nHome/nAway) se informan aparte.
  const avg = h.n > 0 && a.n > 0 && h.v != null && a.v != null ? (h.v + a.v) / 2 : null;
  return { home: h.v, away: a.v, avg, nHome: h.n, nAway: a.n };
}

/** Nivel de color para una media (1 = bajo … 4 = alto), por tipo de estadística. */
export function statLevel(statId: string, v: number | null): 0 | 1 | 2 | 3 | 4 {
  if (v == null) return 0;
  const cuts: Record<string, [number, number, number]> = {
    goals_total: [2.2, 2.45, 2.8], goals_for: [1.0, 1.25, 1.6], goals_against: [1.0, 1.25, 1.6],
    goals_ht: [0.9, 1.05, 1.2], goals_2h: [1.2, 1.4, 1.7],
  };
  const c = cuts[statId] ?? [1, 2, 3];
  return v < c[0] ? 1 : v < c[1] ? 2 : v < c[2] ? 3 : 4;
}

// ---------- rachas ----------
const ht = (o: Oriented) => (o.hh == null || o.ha == null ? null : o.hh + o.ha);
const htRes = (o: Oriented) => (o.hh == null || o.ha == null ? null : Math.sign(o.hh - o.ha));
export type StreakKind = { id: string; label: string; group: string; test: (o: Oriented) => boolean | null };
export const STREAK_KINDS: StreakKind[] = [
  { id: 'win', label: 'Gana', group: 'Resultado', test: o => o.h > o.a },
  { id: 'draw', label: 'Empata', group: 'Resultado', test: o => o.h === o.a },
  { id: 'lose', label: 'Pierde', group: 'Resultado', test: o => o.h < o.a },
  { id: 'win_ht', label: 'Gana 1T', group: 'Resultado', test: o => { const r = htRes(o); return r == null ? null : r > 0; } },
  { id: 'draw_ht', label: 'Empata 1T', group: 'Resultado', test: o => { const r = htRes(o); return r == null ? null : r === 0; } },
  { id: 'lose_ht', label: 'Pierde 1T', group: 'Resultado', test: o => { const r = htRes(o); return r == null ? null : r < 0; } },
  { id: 'no_win', label: 'Sin ganar', group: 'Resultado', test: o => o.h <= o.a },
  { id: 'no_lose', label: 'Sin perder', group: 'Resultado', test: o => o.h >= o.a },
  { id: 'no_draw', label: 'Sin empatar', group: 'Resultado', test: o => o.h !== o.a },
  ...[0.5, 1.5, 2.5, 3.5, 4.5].flatMap<StreakKind>(n => [
    { id: `over${n}`, label: `Over ${n}`, group: 'Goles', test: o => o.h + o.a > n },
    { id: `under${n}`, label: `Under ${n}`, group: 'Goles', test: o => o.h + o.a < n },
  ]),
  ...[0.5, 1.5, 2.5].flatMap<StreakKind>(n => [
    { id: `ht_over${n}`, label: `HT Over ${n}`, group: '1er tiempo', test: o => { const g = ht(o); return g == null ? null : g > n; } },
    { id: `ht_under${n}`, label: `HT Under ${n}`, group: '1er tiempo', test: o => { const g = ht(o); return g == null ? null : g < n; } },
  ]),
  { id: 'btts_yes', label: 'Ambos marcan Sí', group: 'Otros', test: o => o.h > 0 && o.a > 0 },
  { id: 'btts_no', label: 'Ambos marcan No', group: 'Otros', test: o => !(o.h > 0 && o.a > 0) },
  { id: 'cs_yes', label: 'Valla invicta Sí', group: 'Otros', test: o => o.a === 0 },
  { id: 'cs_no', label: 'Valla invicta No', group: 'Otros', test: o => o.a > 0 },
  { id: 'wtn_yes', label: 'Gana sin recibir Sí', group: 'Otros', test: o => o.h > o.a && o.a === 0 },
  { id: 'wtn_no', label: 'Gana sin recibir No', group: 'Otros', test: o => !(o.h > o.a && o.a === 0) },
];
export const STREAK_BY_ID = new Map(STREAK_KINDS.map(s => [s.id, s]));

/** Racha por defecto del mercado principal y su contraria (p. ej. HT Over 0.5 / HT Under 0.5). */
const MARKET_STREAKS: Record<string, [string, string]> = {
  ht_over05: ['ht_over0.5', 'ht_under0.5'], ht_over15: ['ht_over1.5', 'ht_under1.5'], ht_over25: ['ht_over2.5', 'ht_under2.5'],
  over05: ['over0.5', 'under0.5'], over15: ['over1.5', 'under1.5'], over25: ['over2.5', 'under2.5'], over35: ['over3.5', 'under3.5'],
  over45: ['over4.5', 'under4.5'], under15: ['under1.5', 'over1.5'], under25: ['under2.5', 'over2.5'], under35: ['under3.5', 'over3.5'],
  home_win: ['win', 'no_win'], away_win: ['win', 'no_win'], draw: ['draw', 'no_draw'], btts_yes: ['btts_yes', 'btts_no'], btts_no: ['btts_no', 'btts_yes'],
  ht_under05: ['ht_under0.5', 'ht_over0.5'], ht_draw: ['draw_ht', 'win_ht'],
};
export function defaultStreaks(mainMarket: string | undefined): string[] {
  return MARKET_STREAKS[mainMarket ?? ''] ?? ['ht_over0.5', 'ht_under0.5'];
}

export type StreakValue = { current: number; max: number; n: number; /** La racha no puede darse por actual: falta un partido reciente o su HT no es verificable. */ incomplete?: StreakGap };
/**
 * Racha de un equipo, siempre desde su propio punto de vista (sus goles = h, los del rival = a),
 * sea local o visitante en el partido analizado. Orden cronológico explícito (no depende del orden de la API).
 * Partido sin resultado válido para la racha (p. ej. sin HT): se excluye, no corta ni suma.
 * Actual = aciertos consecutivos desde el partido válido más reciente; máxima = la mayor secuencia de la muestra.
 */
export function streakOf(matches: HistMatch[], teamId: number, kind: StreakKind): StreakValue {
  const seen = new Set<number>();
  const list = matches.filter(m => (seen.has(m.id) ? false : (seen.add(m.id), true))).sort((x, y) => x.t - y.t || x.id - y.id);
  let run = 0; let max = 0; let n = 0;
  for (const m of list) {
    const r = kind.test(orient(m, teamId, 'home'));
    if (r == null) continue;
    n++;
    run = r ? run + 1 : 0;
    if (run > max) max = run;
  }
  return { current: run, max, n };
}
const FINISHED = new Set(['FT', 'AET', 'PEN']);
/**
 * Racha en el universo «misma competición»: solo partidos finalizados del índice de ESA competición (league.id),
 * de las temporadas indicadas (liga: actual + anterior; copa: actual + 4) y anteriores al partido analizado.
 * Sin HT válido: no cuenta ni corta (streakOf). n = partidos con HT válido del equipo.
 */
export function streakInCompetition(index: TeamIndex, teamId: number, seasons: number[], t: number, kind: StreakKind): StreakValue {
  return streakOf(competitionSample(index, teamId, seasons, t), teamId, kind);
}
/** Partidos del equipo en el universo «misma competición». */
export function competitionSample(index: TeamIndex, teamId: number, seasons: number[], t: number): HistMatch[] {
  const allowed = new Set(seasons);
  return (index.get(teamId) ?? []).filter(m => m.t < t && allowed.has(m.season) && FINISHED.has(m.status));
}
export type HtForm = { hits: number; n: number };
/**
 * HT Over 0,5 del equipo en sus últimos `size` partidos VÁLIDOS de la misma competición (league.id del índice):
 * temporadas indicadas (liga: actual + anterior; copa: criterio de la competición), solo finalizados, anteriores
 * al partido y con marcador HT; 0-0 HT = fallo válido. Si hay menos partidos válidos, se usa la cantidad real.
 */
export function htOverLastN(index: TeamIndex, teamId: number, seasons: number[], t: number, size = 10): HtForm {
  const allowed = new Set(seasons);
  const seen = new Set<number>();
  const list = (index.get(teamId) ?? [])
    .filter(m => m.t < t && allowed.has(m.season) && FINISHED.has(m.status) && m.ht != null && !seen.has(m.id) && (seen.add(m.id), true))
    .sort((x, y) => y.t - x.t || y.id - x.id)
    .slice(0, size);
  return { hits: list.filter(m => m.ht!.home + m.ht!.away > 0).length, n: list.length };
}
export function streakFor(index: TeamIndex, teamId: number, _role: 'home' | 'away', venue: VenueSel, sample: SampleMode, t: number, season: number, kind: StreakKind): StreakValue {
  return streakOf(teamSample(index, teamId, venue, sample, t, season), teamId, kind);
}

// ---------- criterios (método del Escáner, solo con partidos de la liga) ----------
export type CriterionDef = { key: string; label: string; team: 'home' | 'away' | 'h2h'; venue: VenueSel; size: number };
export const CRITERIA: CriterionDef[] = [
  { key: 'home_20', label: 'Local · últ. 20', team: 'home', venue: 'both', size: 20 },
  { key: 'home_10_home', label: 'Local · últ. 10 en casa', team: 'home', venue: 'home', size: 10 },
  { key: 'home_6', label: 'Local · últ. 6', team: 'home', venue: 'both', size: 6 },
  { key: 'away_20', label: 'Visitante · últ. 20', team: 'away', venue: 'both', size: 20 },
  { key: 'away_10_away', label: 'Visitante · últ. 10 fuera', team: 'away', venue: 'away', size: 10 },
  { key: 'away_6', label: 'Visitante · últ. 6', team: 'away', venue: 'both', size: 6 },
  { key: 'h2h_10', label: 'H2H · últ. 10', team: 'h2h', venue: 'both', size: 10 },
];
export type CriteriaSet = { id: string; name: string; active: boolean[]; minPct: number[] };
export const STANDARD_CRITERIA: CriteriaSet = { id: 'standard', name: 'Escáner estándar', active: CRITERIA.map(() => true), minPct: CRITERIA.map(() => 70) };
/** Perfil de siete criterios: los siete indicadores originales, activos y equiponderados (no exige siete aciertos). */
export const SEVEN_CRITERIA: CriteriaSet = { id: 'seven', name: '7 CRITERIOS', active: CRITERIA.map(() => true), minPct: CRITERIA.map(() => 70) };

export type CriterionResult = { key: string; label: string; n: number; hits: number; size: number; rate: number | null; pass: boolean | null; matches: HistMatch[] };
export type CriteriaResult = { items: CriterionResult[]; avg: number | null; min: number | null; allPass: boolean };

/** Temporadas de «solo competición»: liga = la del partido y la anterior; copa = la del partido y las 4 anteriores. */
export function competitionSeasons(season: number, kind: 'league' | 'cup' = 'league'): number[] {
  return competitionSeasonsFor(season, kind);
}

function lastN(index: TeamIndex, teamId: number, venue: VenueSel, before: number, size: number, seasons: Set<number> | null): HistMatch[] {
  const list = index.get(teamId) ?? [];
  const out: HistMatch[] = [];
  for (let i = list.length - 1; i >= 0 && out.length < size; i--) {
    const m = list[i];
    if (m.t >= before) continue;
    if (seasons && !seasons.has(m.season)) continue;
    if (venue === 'home' && m.home.id !== teamId) continue;
    if (venue === 'away' && m.away.id !== teamId) continue;
    out.push(m);
  }
  return out;
}

/**
 * Criterios «solo competición»: los 7 tramos del Escáner con partidos de UNA competición (el índice debe ser
 * el de esa league.id) y, si se indican, solo de esas temporadas. Un partido sin resultado válido para el
 * mercado no cuenta (se busca uno más antiguo, como el Escáner con el HT).
 */
export function criteriaFor(index: TeamIndex, homeId: number, awayId: number, t: number, market: MarketDef, set: CriteriaSet, seasons?: number[]): CriteriaResult {
  const allowed = seasons ? new Set(seasons) : null;
  const items: CriterionResult[] = [];
  CRITERIA.forEach((c, i) => {
    if (!set.active[i]) return;
    let pool: HistMatch[];
    let teamId = homeId;
    let role: 'home' | 'away' = 'home';
    if (c.team === 'h2h') {
      pool = (index.get(homeId) ?? []).filter(m => m.t < t && (m.home.id === awayId || m.away.id === awayId) && (!allowed || allowed.has(m.season))).reverse();
    } else {
      teamId = c.team === 'home' ? homeId : awayId;
      role = c.team;
      pool = lastN(index, teamId, c.venue, t, Infinity, allowed);
    }
    let n = 0; let hits = 0;
    const used: HistMatch[] = [];
    for (const m of pool) {
      if (n >= c.size) break;
      const r = market.test(orient(m, teamId, role));
      if (r == null) continue;
      n++; used.push(m);
      if (r) hits++;
    }
    const rate = n ? hits / n : null;
    // Muestra insuficiente: menos de la mitad del tramo (en H2H basta con un partido).
    const enough = c.team === 'h2h' ? n >= 1 : n >= Math.ceil(c.size / 2);
    items.push({ key: c.key, label: c.label, n, hits, size: c.size, rate, pass: rate == null || !enough ? null : rate * 100 >= set.minPct[i], matches: used });
  });
  const rates = items.map(x => x.rate).filter((v): v is number => v != null);
  return {
    items,
    avg: rates.length ? rates.reduce((s, v) => s + v, 0) / rates.length : null,
    min: rates.length ? Math.min(...rates) : null,
    allPass: items.length > 0 && items.every(x => x.pass === true),
  };
}

export function marketOrDefault(id: string | undefined): MarketDef {
  return MARKET_BY_ID.get(id ?? '') ?? MARKET_BY_ID.get('ht_over05')!;
}

export function ppgLevel(v: number | null): 'lo' | 'mid' | 'hi' | '' {
  if (v == null) return '';
  return v < 1.3 ? 'lo' : v < 2 ? 'mid' : 'hi';
}

// ---------- auditoría interna (depuración) ----------
export type AuditRow = {
  fixtureId: number; date: string; teamId: number; team: string | null; opponent: string | null; leagueId: number; season: number;
  venue: 'home' | 'away'; ht: string; hit: boolean | null; included: boolean; reason: string | null; criteria: string[];
};
/** Partidos de un equipo en la competición, con su inclusión en los criterios «solo competición» y el motivo de exclusión. */
export function competitionAudit(index: TeamIndex, teamId: number, t: number, market: MarketDef, result: CriteriaResult | null, seasons: number[]): AuditRow[] {
  const allowed = new Set(seasons);
  const usedBy = new Map<number, string[]>();
  for (const c of result?.items ?? []) for (const m of c.matches) usedBy.set(m.id, [...(usedBy.get(m.id) ?? []), c.key]);
  return (index.get(teamId) ?? []).slice().sort((x, y) => y.t - x.t).map(m => {
    const isHome = m.home.id === teamId;
    const r = market.test(orient(m, teamId, 'home'));
    const crit = usedBy.get(m.id) ?? [];
    const reason = m.t >= t ? 'not_before_kickoff' : !allowed.has(m.season) ? 'season_out_of_range' : r == null ? 'missing_result_for_market' : crit.length ? null : 'outside_requested_sample';
    return {
      fixtureId: m.id, date: m.date, teamId, team: isHome ? m.home.name : m.away.name, opponent: isHome ? m.away.name : m.home.name,
      leagueId: m.leagueId, season: m.season, venue: isHome ? 'home' : 'away', ht: m.ht ? `${m.ht.home}-${m.ht.away}` : '—',
      hit: r, included: crit.length > 0, reason, criteria: crit,
    };
  });
}

/** Compara las 7 frecuencias del Escáner (todas las competiciones) con las de solo competición, tramo a tramo. */
export const SCANNER_TO_CRITERIA: Record<string, string> = {
  home_last_20: 'home_20', home_last_10_home: 'home_10_home', home_last_6: 'home_6',
  away_last_20: 'away_20', away_last_10_away: 'away_10_away', away_last_6: 'away_6', head_to_head: 'h2h_10',
};
export type SourceComparison = { key: string; label: string; scanner: number | null; scannerN: number; competition: number | null; competitionN: number; diff: number | null };
export function compareSources(indicators: { key: string; label: string; percentage: number | null; sample_size: number }[], result: CriteriaResult | null): SourceComparison[] {
  return indicators.map(i => {
    const c = result?.items.find(x => x.key === SCANNER_TO_CRITERIA[i.key]);
    const comp = c?.rate == null ? null : Math.round(c.rate * 1000) / 10;
    return { key: i.key, label: i.label, scanner: i.percentage, scannerN: i.sample_size, competition: comp, competitionN: c?.n ?? 0, diff: i.percentage != null && comp != null ? Math.round((comp - i.percentage) * 10) / 10 : null };
  });
}
