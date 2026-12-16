// Tarjetas de los equipos reconstruidas con lo ya guardado: los partidos de la auditoría del análisis (marcador al
// descanso) y los marcadores finales del propio análisis o de los históricos de liga. Cálculo puro: no consulta, no
// escribe y no estima. Mismas reglas y fórmulas que el backend (fixture_stats._team_stats): temporada del partido y la
// anterior, finalizados antes del inicio, sin amistosos. Lo que falta queda en null («—»).
import type { RealAnalysis, RealAuditRow, RealFixtureStats, RealTeamStats } from '../realApi';

export type Score = { home: number; away: number };
export type Finals = Map<number, Score>;
export type RebuiltTeam = RealTeamStats & { /** Partidos sin marcador final guardado: impiden los promedios de goles. */ missing_finals: number };
export type RebuiltStats = {
  kind: 'complete' | 'partial';
  stats: Omit<RealFixtureStats, 'teams'> & { teams: RebuiltTeam[] };
  /** Fecha original del análisis usado. */
  analyzedAt: string;
};
type TeamRef = { id: number | null; name: string };
type Side = 'home' | 'away';

const FINISHED = new Set(['FT', 'AET', 'PEN']);
const FRIENDLY = ['friendly', 'friendlies', 'amistoso', 'amistosos'];
const NOT_ELIGIBLE = new Set(['invalid_date', 'not_before_kickoff', 'not_finished', 'team_not_in_fixture', 'friendly']);
const score = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

/** Redondeo a dos decimales igual al del backend (los empates exactos van al par: 1,125 → 1,12). */
export function round2(x: number): number {
  if (Math.abs(x * 8) % 2 !== 1) return Number(x.toFixed(2));
  const low = Math.floor(x * 100);
  return (low % 2 === 0 ? low : low + 1) / 100;
}

/** Partidos del equipo que entran en su tarjeta, del más reciente al más antiguo. null = falta una de las dos temporadas. */
function teamRows(a: RealAnalysis, side: Side, team: TeamRef): { rows: RealAuditRow[]; seasons: number[] } | null {
  const ref = Number(a.requested_season);
  const own = (a.audit ?? []).filter(r => r.scope === side);
  if (team.id == null || !Number.isInteger(ref) || own.some(r => r.team_id !== team.id)) return null;
  const seasons = new Set(own.map(r => Number(r.league_season)).filter(s => Number.isInteger(s) && s > 0));
  const before = [...seasons].filter(s => s < ref);
  if (!seasons.has(ref) || !before.length) return null;
  const used = [ref, Math.max(...before)];
  const byId = new Map<number, RealAuditRow>();
  for (const r of own) {
    const league = `${r.league_name ?? ''} ${r.league_type ?? ''}`.toLowerCase();
    if (r.fixture_id == null || !r.date || !FINISHED.has(r.status ?? '') || NOT_ELIGIBLE.has(r.reason ?? '') || !used.includes(Number(r.league_season))
      || !r.venue || FRIENDLY.some(t => league.includes(t)) || byId.has(r.fixture_id)) continue;
    byId.set(r.fixture_id, r);
  }
  return { rows: [...byId.values()].sort((x, y) => (x.date! < y.date! ? 1 : x.date! > y.date! ? -1 : 0)), seasons: used };
}

/** Marcadores finales que ya trae el análisis (los partidos de sus siete muestras). */
export function analysisFinals(a: RealAnalysis): Finals {
  const out: Finals = new Map();
  for (const i of a.indicators) for (const m of i.used_matches ?? []) {
    if (score(m.fulltime_home) && score(m.fulltime_away)) out.set(m.fixture_id, { home: m.fulltime_home, away: m.fulltime_away });
  }
  return out;
}

/** Temporadas de liga (`liga:temporada`) donde están los marcadores finales que faltan. Vacío si no se puede reconstruir. */
export function missingFinals(a: RealAnalysis, home: TeamRef, away: TeamRef, finals: Finals): string[] {
  const sides = [teamRows(a, 'home', home), teamRows(a, 'away', away)];
  if (sides.some(s => !s)) return [];
  const keys = sides.flatMap(s => s!.rows).filter(r => !finals.has(r.fixture_id!) && r.league_id != null).map(r => `${r.league_id}:${r.league_season}`);
  return [...new Set(keys)];
}

function teamCard(a: RealAnalysis, side: Side, team: TeamRef, finals: Finals): RebuiltTeam | null {
  const found = teamRows(a, side, team);
  if (!found) return null;
  const { rows, seasons } = found;
  const valid = rows.filter(r => score(r.halftime_home) && score(r.halftime_away));
  const goals = valid.map(r => r.halftime_home! + r.halftime_away!);
  const hit = goals.map(g => g > 0);
  const longest = (kind: boolean) => { let run = 0, best = 0; for (const h of hit) { run = h === kind ? run + 1 : 0; best = Math.max(best, run); } return best; };
  const change = hit.findIndex(h => h !== hit[0]);
  const hits = hit.filter(Boolean).length;
  const sum = (v: number[]) => v.reduce((t, x) => t + x, 0);
  const full = rows.flatMap(r => { const f = finals.get(r.fixture_id!); return f ? [r.venue === 'home' ? [f.home, f.away] : [f.away, f.home]] : []; });
  const missing = rows.length - full.length;
  // Un promedio con partidos de menos sería otro número: con un solo marcador final ausente no se muestra.
  const average = (pick: (x: number[]) => number) => (missing || !full.length ? null : round2(sum(full.map(pick)) / full.length));
  return {
    team_id: team.id!, team_name: team.name, availability_status: valid.length ? 'available' : 'no_history',
    sample_size: valid.length, missing_ht: rows.length - valid.length,
    goals_ht_hits: hits, goals_ht_percentage: valid.length ? round2(hits * 100 / valid.length) : null,
    current_streak_type: !hit.length ? 'unavailable' : hit[0] ? 'with_goal' : 'without_goal',
    current_streak: change < 0 ? hit.length : change, last_10_ht: hit.slice(0, 10),
    goal_record: longest(true), no_goal_record: longest(false),
    average_total_goals: average(x => x[0] + x[1]), average_goals_for: average(x => x[0]), average_goals_against: average(x => x[1]),
    average_ht_goals: valid.length ? round2(sum(goals) / valid.length) : null,
    seasons, warning: null, updated_at: a.updated_at, missing_finals: missing,
  };
}

/** null = información insuficiente: a algún equipo le falta la temporada del partido o la anterior. */
export function rebuildStats(a: RealAnalysis, home: TeamRef, away: TeamRef, finals: Finals): RebuiltStats | null {
  const teams = [teamCard(a, 'home', home, finals), teamCard(a, 'away', away, finals)];
  if (!teams[0] || !teams[1]) return null;
  const both = [teams[0], teams[1]];
  return {
    kind: both.some(t => t.missing_finals) ? 'partial' : 'complete', analyzedAt: a.updated_at,
    stats: { fixture_id: a.fixture_id, market: a.market, teams: both },
  };
}
