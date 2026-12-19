// Históricos de competición completados con lo que BET PRACTICE ya tiene guardado: listas diarias y análisis del Escáner.
// Cálculo puro: no consulta, no escribe y no estima. Los registros se relacionan SOLO por fixture ID; los equipos, la
// competición y la temporada salen de sus IDs. Si un dato no se puede verificar, queda sin valor y con su motivo.
import type { RealAnalysis } from '../realApi';
import type { HistMatch, HistTeam } from './engine';

export type HtIssue = 'missing' | 'conflict' | 'over_ft';
type Source = 'historico' | 'lista' | 'escaner';
type Reading = { source: Source; at: number; home: number; away: number };
type Score = { home: number; away: number };
type Listed = {
  id: number; date: string; round?: string | null; competition?: string | null; league_id?: number | null; league_season?: number | null;
  status: { short: string }; goals: { home: number | null; away: number | null }; halftime?: { home: number | null; away: number | null } | null;
  home_team: { id: number | null; name: string; logo?: string | null }; away_team: { id: number | null; name: string; logo?: string | null };
};
type Known = {
  id: number; date: string; t: number; leagueId: number; season: number; competition: string;
  /** Estado informado por el registro más reciente. */
  status: string; statusAt: number;
  /** Equipos con ID: los dos desde una lista, o cada uno desde el análisis de ese equipo (que dice si fue local). */
  home: HistTeam | null; away: HistTeam | null; teams: Set<number>; round: string | null;
  ft: Score | null; readings: Reading[];
};
/** Partido que ya debería contar y no se pudo incorporar. */
export type HistoryGap = { id: number; date: string; t: number; teams: number[]; reason: 'sin_resultado' | 'sin_marcador' };
export type HistoryReview = {
  gaps: HistoryGap[]; added: number; filled: number; conflicts: number[]; overFt: number[];
  /** Primer día (AAAA-MM-DD) entre la última copia y `before` sin ninguna lista guardada: ahí podría faltar un partido. */
  uncovered: (teamId: number, before: number) => string | null;
};

export const FINISHED = new Set(['FT', 'AET', 'PEN']);
const OFF = new Set(['CANC', 'ABD', 'AWD', 'WO', 'PST', 'SUSP', 'INT']);
const DAY = 86_400_000;
/** Demora máxima observada del proveedor para publicar un resultado, con margen. */
const LATE = 3 * DAY;
/** Del inicio a un resultado final publicado (mismo margen que el servidor). */
export const SPAN = 3 * 3_600_000;
const goal = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const pair = (home: unknown, away: unknown): Score | null => (goal(home) && goal(away) ? { home, away } : null);
const FRIENDLY = /friendl|amistos/i;
/** Día de la lista: las jornadas se guardan por fecha de Colombia (UTC−5, sin horario de verano). */
const dayOf = (t: number) => new Date(t - 5 * 3_600_000).toISOString().slice(0, 10);

/** Todo lo guardado que puede completar un histórico, indexado por fixture ID. */
export class Evidence {
  readonly known = new Map<number, Known>();
  /** Partidos cuyo HT resultó no verificable al revisar un histórico. */
  readonly unverifiable = new Set<number>();
  private byLeague = new Map<string, Set<number>>();
  private byTeam = new Map<number, Set<number>>();
  private days = new Map<string, number>();
  /** Último análisis del Escáner de cada equipo: trae todos sus partidos hasta esa fecha. */
  private checked = new Map<number, number>();

  private touch(id: number, date: string, leagueId: number, season: number, competition: string, status: string, at: number): Known {
    let k = this.known.get(id);
    if (!k) {
      k = { id, date, t: Date.parse(date), leagueId, season, competition, status, statusAt: at, home: null, away: null, teams: new Set(), round: null, ft: null, readings: [] };
      this.known.set(id, k);
      const key = `${leagueId}:${season}`;
      (this.byLeague.get(key) ?? this.byLeague.set(key, new Set()).get(key)!).add(id);
    } else if (at > k.statusAt) { k.status = status; k.statusAt = at; k.date = date; k.t = Date.parse(date); }
    return k;
  }
  private team(k: Known, id: number) { k.teams.add(id); (this.byTeam.get(id) ?? this.byTeam.set(id, new Set()).get(id)!).add(k.id); }
  private read(k: Known, source: Source, at: number, ht: Score | null) {
    if (!ht) return;
    // Cada origen vale por su lectura más reciente: así se incorpora un HT publicado o corregido después.
    const i = k.readings.findIndex(r => r.source === source);
    if (i < 0) k.readings.push({ source, at, ...ht }); else if (at > k.readings[i].at) k.readings[i] = { source, at, ...ht };
  }

  /** Devuelve false si esa copia de la lista ya estaba incorporada. */
  addList(date: string, items: readonly Listed[], at: number): boolean {
    if (!Number.isFinite(at) || at <= (this.days.get(date) ?? 0)) return false;
    this.days.set(date, at);
    for (const f of items) {
      if (f.league_id == null || f.league_season == null || f.home_team.id == null || f.away_team.id == null) continue;
      const k = this.touch(f.id, f.date, f.league_id, f.league_season, f.competition ?? '', f.status.short, at);
      k.home = { id: f.home_team.id, name: f.home_team.name, logo: f.home_team.logo ?? null };
      k.away = { id: f.away_team.id, name: f.away_team.name, logo: f.away_team.logo ?? null };
      k.round = f.round ?? k.round;
      this.team(k, f.home_team.id); this.team(k, f.away_team.id);
      if (!FINISHED.has(f.status.short)) continue;
      // Con prórroga o penales, los goles de la lista no son el marcador de los 90 minutos: no se usan como final.
      const ft = f.status.short === 'FT' ? pair(f.goals.home, f.goals.away) : null;
      if (ft) k.ft = ft;
      this.read(k, 'lista', at, pair(f.halftime?.home, f.halftime?.away));
    }
    return true;
  }

  addScan(a: RealAnalysis | null | undefined): void {
    const at = Date.parse(a?.updated_at ?? '');
    if (!a?.audit || !Number.isFinite(at)) return;
    const finals = new Map<number, Score>();
    for (const i of a.indicators) for (const m of i.used_matches ?? []) { const ft = pair(m.fulltime_home, m.fulltime_away); if (ft) finals.set(m.fixture_id, ft); }
    for (const r of a.audit) {
      const season = Number(r.league_season);
      if (r.fixture_id == null || !r.date || r.league_id == null || !Number.isInteger(season) || season <= 0 || !r.status) continue;
      const k = this.touch(r.fixture_id, r.date, r.league_id, season, r.league_name ?? '', r.status, at);
      if (r.team_id != null && (r.scope === 'home' || r.scope === 'away')) {
        this.team(k, r.team_id);
        // Sin nombre: se completa desde el histórico por ID. El rival solo figura por nombre y no se usa para identificar.
        if (r.venue) k[r.venue] ??= { id: r.team_id, name: null, logo: null };
        if (at > (this.checked.get(r.team_id) ?? 0)) this.checked.set(r.team_id, at);
      }
      if (!FINISHED.has(r.status)) continue;
      const ft = finals.get(r.fixture_id);
      if (ft && !k.ft) k.ft = ft;
      this.read(k, 'escaner', at, pair(r.halftime_home, r.halftime_away));
    }
  }

  /** ¿El HT de este partido está en conflicto entre fuentes o supera al final? */
  unverified(id: number): boolean {
    if (this.unverifiable.has(id)) return true;
    const k = this.known.get(id);
    const issue = k ? verifyHt(k.readings, k.ft).issue : null;
    return issue === 'conflict' || issue === 'over_ft';
  }
  inLeague(leagueId: number, season: number): Known[] { return [...this.byLeague.get(`${leagueId}:${season}`) ?? []].map(id => this.known.get(id)!); }
  ofTeam(teamId: number): Known[] { return [...this.byTeam.get(teamId) ?? []].map(id => this.known.get(id)!); }
  /** Primer día sin lista guardada desde `from` (copia más reciente del equipo) hasta `to`. */
  firstUncovered(teamId: number, from: number, to: number): string | null {
    const start = Math.max(from, this.checked.get(teamId) ?? 0);
    for (let t = start; dayOf(t) <= dayOf(to) && start < to; t += DAY) if (!this.days.has(dayOf(t))) return dayOf(t);
    return null;
  }
}

/** Marcador al descanso verificado entre fuentes guardadas. Si dos discrepan no se elige ninguna: queda sin verificar. */
export function verifyHt(readings: readonly Reading[], ft: Score | null): { ht: Score | null; issue: HtIssue | null } {
  if (!readings.length) return { ht: null, issue: 'missing' };
  const ht = { home: readings[0].home, away: readings[0].away };
  if (readings.some(r => r.home !== ht.home || r.away !== ht.away)) return { ht: null, issue: 'conflict' };
  // Nadie puede tener más goles al descanso que al final: alguno de los dos marcadores está mal y no se sabe cuál.
  if (ft && (ht.home > ft.home || ht.away > ft.away)) return { ht: null, issue: 'over_ft' };
  return { ht, issue: null };
}

type Base = { leagueId: number; season: number; savedAt: string; closed: boolean; matches: HistMatch[] };
/** Histórico + partidos terminados que faltaban, con cada HT verificado. Lo que no se pudo incorporar queda en `gaps`. */
export function completeHistory<T extends Base>(h: T, ev: Evidence, now = Date.now()): { history: T; review: HistoryReview } {
  const savedAt = Date.parse(h.savedAt);
  const ids = new Set<number>();
  const review: HistoryReview = { gaps: [], added: 0, filled: 0, conflicts: [], overFt: [],
    uncovered: (teamId, before) => (h.closed ? null : ev.firstUncovered(teamId, savedAt, Math.min(before, now))) };
  let changed = false;
  const note = (id: number, issue: HtIssue | null) => { if (issue === 'conflict') review.conflicts.push(id); else if (issue === 'over_ft') review.overFt.push(id); else return; ev.unverifiable.add(id); };
  const matches: HistMatch[] = [];
  for (const m of h.matches) {
    if (ids.has(m.id)) { changed = true; continue; }
    ids.add(m.id);
    const readings = [...(m.ht ? [{ source: 'historico' as const, at: savedAt, ...m.ht }] : []), ...(ev.known.get(m.id)?.readings ?? [])];
    const { ht, issue } = verifyHt(readings, m.ft);
    note(m.id, issue);
    const equal = m.ht ? ht?.home === m.ht.home && ht?.away === m.ht.away : !ht;
    if (equal && (!issue || issue === 'missing')) { matches.push(m); continue; }
    if (!m.ht && ht) review.filled++;
    changed = true;
    matches.push({ ...m, ht, htIssue: issue ?? undefined });
  }
  const missing = ev.inLeague(h.leagueId, h.season).filter(k => !ids.has(k.id));
  const names = new Map<number, HistTeam>();
  if (missing.length) for (const m of h.matches) { names.set(m.home.id, m.home); names.set(m.away.id, m.away); }
  const named = (t: HistTeam) => (t.name ? t : names.get(t.id) ?? t);
  for (const k of missing) {
    if (OFF.has(k.status) || !Number.isFinite(k.t)) continue;
    const gap = (reason: HistoryGap['reason']) => review.gaps.push({ id: k.id, date: k.date, t: k.t, teams: [...k.teams], reason });
    if (FINISHED.has(k.status)) {
      if (!k.home || !k.away || !k.ft) { gap('sin_marcador'); continue; }
      const { ht, issue } = verifyHt(k.readings, k.ft);
      note(k.id, issue);
      matches.push({ id: k.id, date: k.date, t: k.t, round: k.round, status: k.status, home: named(k.home), away: named(k.away), ft: k.ft, ht, htIssue: issue ?? undefined, leagueId: h.leagueId, season: h.season });
      review.added++; changed = true;
    } else if (k.t + SPAN <= now && savedAt < k.t + SPAN + LATE) gap('sin_resultado'); // ya debería haber terminado; una copia muy posterior que no lo trae indica que no se jugó
  }
  return { history: changed ? { ...h, matches: matches.sort((a, b) => a.t - b.t || a.id - b.id) } : h, review };
}

export const INCOMPLETE_STREAK = 'RACHA INCOMPLETA — HISTÓRICO PENDIENTE DE ACTUALIZACIÓN';
export type StreakGap = { /** Fecha del último partido con HT verificado que sí cuenta. */ lastValid: string | null; /** Partidos que impiden dar la racha por actual. */ unresolved: { id: number; date: string }[]; uncovered: string | null };
/**
 * ¿La racha actual puede presentarse como actual? No, si hay un partido sin resultado o sin HT verificable más nuevo que el
 * partido que cortó la racha (podría cambiarla), o si quedaron días sin ninguna lista guardada. `sample` = partidos del
 * equipo que usa la racha. null = completa.
 */
export function streakGap(sample: readonly HistMatch[], teamId: number, before: number, reviews: readonly (HistoryReview | undefined)[]): StreakGap | null {
  const list = sample.filter(m => m.t < before).sort((a, b) => b.t - a.t || b.id - a.id);
  const valid = list.filter(m => m.ht);
  const hit = (m: HistMatch) => m.ht!.home + m.ht!.away > 0;
  const cut = valid.find(m => hit(m) !== hit(valid[0]))?.t ?? -Infinity;
  const gaps = reviews.flatMap(r => r?.gaps ?? []).filter(g => g.teams.includes(teamId) && g.t < before && g.t > cut);
  if (!valid.length && !gaps.length) return null; // sin ningún HT no hay racha que aclarar
  const unresolved = [...list.filter(m => !m.ht && m.t > cut), ...gaps].sort((a, b) => b.t - a.t).map(m => ({ id: m.id, date: m.date }));
  const uncovered = reviews.map(r => r?.uncovered(teamId, before) ?? null).find(Boolean) ?? null;
  return unresolved.length || uncovered ? { lastValid: valid[0]?.date ?? null, unresolved, uncovered } : null;
}

/** Partidos oficiales de los equipos, ya jugados, que el análisis guardado del Escáner todavía no incluye. */
export function scannerMissing(ev: Evidence, a: RealAnalysis | null | undefined, teams: (number | null)[], before: number, now = Date.now()): { id: number; date: string }[] {
  const at = Date.parse(a?.updated_at ?? '');
  if (!a?.audit || !Number.isFinite(at)) return [];
  const has = new Set(a.audit.filter(r => FINISHED.has(r.status ?? '')).map(r => r.fixture_id));
  const out = new Map<number, Known>();
  for (const id of teams) if (id != null) for (const k of ev.ofTeam(id)) {
    if (k.id === a.fixture_id || has.has(k.id) || k.t >= before || k.t + SPAN < at || OFF.has(k.status) || FRIENDLY.test(k.competition)) continue;
    if (FINISHED.has(k.status) || k.t + SPAN <= now) out.set(k.id, k);
  }
  return [...out.values()].sort((x, y) => y.t - x.t).map(k => ({ id: k.id, date: k.date }));
}

/** Partidos que el análisis guardado del Escáner usa en sus frecuencias y cuyo HT no es verificable. No cambia el análisis. */
export function scannerUnverified(ev: Evidence, a: RealAnalysis | null | undefined): { id: number; date: string }[] {
  const out = new Map<number, string>();
  for (const i of a?.indicators ?? []) for (const m of i.used_matches ?? []) if (!out.has(m.fixture_id) && ev.unverified(m.fixture_id)) out.set(m.fixture_id, m.date);
  return [...out].map(([id, date]) => ({ id, date }));
}

/** Lo mismo que `streakGap`, para las rachas armadas con un análisis del Escáner (todas las competiciones, sin amistosos). */
export function analysisGap(ev: Evidence, a: RealAnalysis | null | undefined, side: 'home' | 'away', teamId: number, before: number, now = Date.now()): StreakGap | null {
  const at = Date.parse(a?.updated_at ?? '');
  if (!a?.audit || !Number.isFinite(at)) return null;
  const none = { id: 0, name: null, logo: null };
  const rows = new Map<number, HistMatch>();
  for (const r of a.audit) {
    if (r.scope !== side || r.fixture_id == null || r.fixture_id === a.fixture_id || !r.date || !FINISHED.has(r.status ?? '') || FRIENDLY.test(`${r.league_name ?? ''} ${r.league_type ?? ''}`)) continue;
    const ht = ev.unverified(r.fixture_id) ? null : pair(r.halftime_home, r.halftime_away);
    rows.set(r.fixture_id, { id: r.fixture_id, date: r.date, t: Date.parse(r.date), status: r.status!, home: none, away: none, ft: { home: 0, away: 0 }, ht, leagueId: r.league_id ?? 0, season: Number(r.league_season) });
  }
  const gaps = scannerMissing(ev, a, [teamId], before, now).map(m => ({ ...m, t: Date.parse(m.date), teams: [teamId], reason: 'sin_resultado' as const }));
  return streakGap([...rows.values()], teamId, before, [{ gaps, added: 0, filled: 0, conflicts: [], overFt: [], uncovered: () => ev.firstUncovered(teamId, at, Math.min(before, now)) }]);
}
