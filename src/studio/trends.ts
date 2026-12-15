// TENDENCIAS: cómo llegan los dos equipos, con sus últimos diez partidos oficiales válidos.
// General = universo del Escáner (todas las competiciones oficiales, sin amistosos), reutilizando el análisis ya pedido.
// Misma competición = históricos de la competición del partido (id exacto). Herramienta independiente: no toca las frecuencias.
import type { RealAnalysis } from '../realApi';
import type { HistMatch, TeamIndex } from './engine';

export const TREND_SIZE = 10;

export type TrendMatch = {
  id: number;
  date: string;
  t: number;
  competition: string | null;
  leagueId: number | null;
  opponent: string;
  venue: 'home' | 'away';
  /** Goles del equipo / del rival al final (null si el proveedor no entregó el FT). */
  gf: number | null;
  ga: number | null;
  /** Goles al descanso (null si no hay HT válido: nunca se convierte en 0-0). */
  hf: number | null;
  ha: number | null;
};

const FRIENDLY = /friendl|amistos/i;

/** Últimos partidos generales de un equipo a partir del análisis del Escáner (indicador «últimos 20» de ese lado). */
export function trendFromAnalysis(a: RealAnalysis | null | undefined, side: 'home' | 'away', teamName: string, size = TREND_SIZE): TrendMatch[] {
  if (!a) return [];
  const ind = a.indicators.find(i => i.key === `${side}_last_20`);
  if (!ind) return [];
  const venueById = new Map<number, 'home' | 'away'>();
  for (const r of a.audit ?? []) if (r.scope === side && r.fixture_id != null && r.venue) venueById.set(r.fixture_id, r.venue);
  const out: TrendMatch[] = [];
  const seen = new Set<number>();
  for (const m of ind.used_matches) {
    if (seen.has(m.fixture_id) || FRIENDLY.test(m.league_name ?? '')) continue;
    seen.add(m.fixture_id);
    const venue = venueById.get(m.fixture_id) ?? (m.home_team === teamName ? 'home' : m.away_team === teamName ? 'away' : null);
    if (!venue) continue;
    const home = venue === 'home';
    const fh = m.fulltime_home ?? null; const fa = m.fulltime_away ?? null;
    out.push({
      id: m.fixture_id, date: m.date, t: Date.parse(m.date), competition: m.league_name ?? null, leagueId: m.league_id ?? null,
      opponent: home ? m.away_team : m.home_team, venue,
      gf: fh == null || fa == null ? null : home ? fh : fa, ga: fh == null || fa == null ? null : home ? fa : fh,
      hf: home ? m.halftime_home : m.halftime_away, ha: home ? m.halftime_away : m.halftime_home,
    });
  }
  return out.sort((x, y) => y.t - x.t).slice(0, size);
}

/** Últimos partidos del equipo en la misma competición (índice de esa competición), antes del partido. */
export function trendFromHistory(index: TeamIndex, teamId: number, before: number, seasons: number[], competition: string | null, size = TREND_SIZE): TrendMatch[] {
  const allowed = new Set(seasons);
  const list = (index.get(teamId) ?? []).filter(m => m.t < before && allowed.has(m.season));
  return list.slice(-size).reverse().map((m: HistMatch) => {
    const home = m.home.id === teamId;
    return {
      id: m.id, date: m.date, t: m.t, competition, leagueId: m.leagueId, opponent: (home ? m.away.name : m.home.name) ?? '—', venue: home ? 'home' : 'away',
      gf: home ? m.ft.home : m.ft.away, ga: home ? m.ft.away : m.ft.home,
      hf: m.ht ? (home ? m.ht.home : m.ht.away) : null, ha: m.ht ? (home ? m.ht.away : m.ht.home) : null,
    };
  });
}

export type TrendStat = { id: string; label: string; kind: 'avg' | 'pct'; value: number | null; hits: number; n: number };
export type TrendSummary = { n: number; stats: TrendStat[]; results: { w: number; d: number; l: number; n: number; form: ('G' | 'E' | 'P')[] } };

export function summarizeTrend(ms: TrendMatch[]): TrendSummary {
  const ft = ms.filter(m => m.gf != null && m.ga != null);
  const ht = ms.filter(m => m.hf != null && m.ha != null);
  const avg = (id: string, label: string, list: TrendMatch[], f: (m: TrendMatch) => number): TrendStat => {
    const s = list.reduce((acc, m) => acc + f(m), 0);
    return { id, label, kind: 'avg', value: list.length ? s / list.length : null, hits: 0, n: list.length };
  };
  const pct = (id: string, label: string, list: TrendMatch[], f: (m: TrendMatch) => boolean): TrendStat => {
    const hits = list.filter(f).length;
    return { id, label, kind: 'pct', value: list.length ? hits / list.length : null, hits, n: list.length };
  };
  const g = (m: TrendMatch) => (m.gf as number) + (m.ga as number);
  const h = (m: TrendMatch) => (m.hf as number) + (m.ha as number);
  const form = ft.map(m => ((m.gf as number) > (m.ga as number) ? 'G' : m.gf === m.ga ? 'E' : 'P') as 'G' | 'E' | 'P');
  return {
    n: ms.length,
    stats: [
      avg('total', 'Promedio de goles totales', ft, g),
      avg('for', 'Promedio de goles a favor', ft, m => m.gf as number),
      avg('against', 'Promedio de goles en contra', ft, m => m.ga as number),
      avg('ht', 'Promedio de goles al primer tiempo', ht, h),
      pct('ht05', 'Más de 0,5 goles HT', ht, m => h(m) > 0),
      pct('ft15', 'Más de 1,5 goles FT', ft, m => g(m) > 1),
      pct('ft25', 'Más de 2,5 goles FT', ft, m => g(m) > 2),
      pct('btts', 'Ambos marcan', ft, m => (m.gf as number) > 0 && (m.ga as number) > 0),
      pct('ht00', 'Partidos sin gol HT', ht, m => h(m) === 0),
    ],
    results: { w: form.filter(x => x === 'G').length, d: form.filter(x => x === 'E').length, l: form.filter(x => x === 'P').length, n: form.length, form },
  };
}
