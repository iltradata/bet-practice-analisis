// Análisis de jornada completa (botón ANALIZAR de Pre partido).
// Por cada partido de la fecha se obtienen, sin mezclarlas:
//   A) el análisis del motor original del Escáner (backend, todas las competiciones, 7 frecuencias);
//   B) los históricos de SU competición (league.id) para «solo competición", rachas y cuota justa;
//   C) las cuotas de Más de 0,5 HT (solo partidos por jugar).
// Tres carriles en paralelo, cada uno espaciado para no superar el límite por cliente del backend
// (análisis 15/min, cuotas 30/min, históricos 90/min) ni el global de ≤4 consultas/s de la cola de datos.
// Los trabajos se deduplican (una temporada de liga se pide una sola vez aunque la jueguen 10 partidos),
// las respuestas ya guardadas se reutilizan (memoria, IndexedDB y caché del backend), se reintenta solo
// lo transitorio y todo se puede cancelar (p. ej. al cambiar de fecha).
import { RealApiError } from '../realApi';

/** t = inicio (ms); sirve para no pedir cuotas prematch fuera de la ventana del proveedor (1–14 días antes). */
export type DayFixture = { id: number; leagueId: number | null; season: number | null; status: string; t?: number };
const ODDS_WINDOW_MS = 14 * 86_400_000;
export type CompetitionKind = 'league' | 'cup';

/** Temporadas de la competición del partido: liga = actual + anterior; copa = actual + 4 anteriores. */
export function competitionSeasonsFor(season: number, kind: CompetitionKind = 'league'): number[] {
  const n = kind === 'cup' ? 5 : 2;
  return Array.from({ length: n }, (_, i) => season - i);
}

const NOT_PLAYABLE = new Set(['CANC', 'ABD', 'AWD', 'WO']);
const NOT_STARTED = new Set(['NS', 'TBD']);

export type DayPlan = {
  fixtures: DayFixture[];
  histories: { leagueId: number; season: number }[];
  scans: number[];
  odds: number[];
};

/** Trabajos deduplicados para la jornada. */
export function planDay(fixtures: DayFixture[], kindOf: (leagueId: number) => CompetitionKind, extraSeasons: (season: number) => number[] = () => [], now = Date.now()): DayPlan {
  const valid = fixtures.filter(f => !NOT_PLAYABLE.has(f.status));
  const seen = new Set<string>();
  const histories: { leagueId: number; season: number }[] = [];
  for (const f of valid) {
    if (f.leagueId == null || f.season == null) continue;
    for (const s of new Set([...competitionSeasonsFor(f.season, kindOf(f.leagueId)), ...extraSeasons(f.season)])) {
      const k = `${f.leagueId}:${s}`;
      if (!seen.has(k)) { seen.add(k); histories.push({ leagueId: f.leagueId, season: s }); }
    }
  }
  return {
    fixtures: valid,
    histories,
    scans: [...new Set(valid.map(f => f.id))],
    odds: [...new Set(valid.filter(f => NOT_STARTED.has(f.status) && (f.t == null || !Number.isFinite(f.t) || f.t - now <= ODDS_WINDOW_MS)).map(f => f.id))],
  };
}

// ---------- protección de lo guardado ----------
/** Lo guardado de una jornada: clave → ¿venció? Si la clave no está, no hay registro. */
export type SavedState = { scans: Map<number, boolean>; odds: Map<number, boolean>; histories: Map<string, boolean> };
export type DayWork = { plan: DayPlan; calls: number };
/** Consultas aproximadas por análisis nuevo: H2H y, por equipo, sus temporadas y unas dos temporadas de partidos.
 *  El partido sale de la lista del día ya guardada. */
export const CALLS_PER_SCAN = 7;
const work = (all: DayPlan, scans: number[], histories: DayPlan['histories'], odds: number[]): DayWork => {
  const s = new Set(scans); const o = new Set(odds); const h = new Set(histories.map(x => `${x.leagueId}:${x.season}`));
  return {
    plan: { fixtures: all.fixtures.filter(f => s.has(f.id) || o.has(f.id) || h.has(`${f.leagueId}:${f.season}`)), scans, histories, odds },
    calls: scans.length * CALLS_PER_SCAN + histories.length + odds.length,
  };
};
/** Suma a un trabajo las temporadas de liga guardadas que vencieron (los análisis guardados no se tocan). */
export const withHistories = (w: DayWork, all: DayPlan, histories: DayPlan['histories']): DayWork => work(all, w.plan.scans, [...w.plan.histories, ...histories], w.plan.odds);
/** Une dos trabajos de la misma jornada sin repetir nada. Las cuotas son las del primero. */
export const joinWork = (all: DayPlan, a: DayWork, b: DayWork): DayWork => {
  const seen = new Set(a.plan.histories.map(h => `${h.leagueId}:${h.season}`));
  return work(all, [...new Set([...a.plan.scans, ...b.plan.scans])], [...a.plan.histories, ...b.plan.histories.filter(h => !seen.has(`${h.leagueId}:${h.season}`))], a.plan.odds);
};
/**
 * Separa la jornada en tres trabajos independientes que nunca se mezclan:
 *   missing = solo lo que no está guardado (con las cuotas de los partidos que se analizan por primera vez);
 *   odds    = cuotas vencidas o faltantes de partidos que todavía no empezaron;
 *   recalc  = análisis e históricos guardados que vencieron (requiere confirmación).
 */
export function splitDay(all: DayPlan, saved: SavedState, now = Date.now()): { missing: DayWork; odds: DayWork; recalc: DayWork } {
  const t = new Map(all.fixtures.map(f => [f.id, f.t]));
  const upcoming = all.odds.filter(id => { const k = t.get(id); return (k == null || !Number.isFinite(k) || k > now) && saved.odds.get(id) !== false; });
  const newScans = all.scans.filter(id => !saved.scans.has(id)); const isNew = new Set(newScans);
  return {
    missing: work(all, newScans, all.histories.filter(h => !saved.histories.has(`${h.leagueId}:${h.season}`)), upcoming.filter(id => isNew.has(id))),
    odds: work(all, [], [], upcoming),
    recalc: work(all, all.scans.filter(id => saved.scans.get(id) === true), all.histories.filter(h => saved.histories.get(`${h.leagueId}:${h.season}`) === true), []),
  };
}

export type ItemState = 'pending' | 'ok' | 'partial' | 'empty' | 'error';
export type DayProgress = {
  running: boolean;
  total: number;
  /** Partidos con Escáner, competición y cuotas ya resueltos (bien, parcial o con error). */
  done: number;
  scan: Map<number, ItemState>;
  history: Map<string, ItemState>;
  odds: Map<number, ItemState>;
  errors: string[];
  stopped: string | null;
};

export type DayDeps = {
  loadHistory: (leagueId: number, season: number) => Promise<unknown>;
  loadScanner: (fixtureId: number) => Promise<{ data_status?: string }>;
  loadOdds: (fixtureId: number) => Promise<{ bookmakers: unknown[] }>;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
  /** ¿Ya está en caché local? Esas tareas no consumen el espacio entre consultas. */
  isCached?: (lane: 'history' | 'scan' | 'odds', key: string) => boolean;
  /** Espacio entre inicios por carril (ms). */
  gaps?: { history: number; scan: number; odds: number };
};

const DEFAULT_GAPS = { history: 700, scan: 4200, odds: 2100 };
const abortableSleep = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal.aborted) { reject(new DOMException('cancelado', 'AbortError')); return; }
  const t = setTimeout(() => { signal.removeEventListener('abort', on); resolve(); }, ms);
  const on = () => { clearTimeout(t); reject(new DOMException('cancelado', 'AbortError')); };
  signal.addEventListener('abort', on, { once: true });
});

class StopAll extends Error {}

/** Clasifica un error: transitorio (reintentar tras `wait` ms), definitivo para ese partido, o detener todo. */
export function classify(error: unknown): { action: 'retry'; wait: number } | { action: 'fail' } | { action: 'stop'; message: string } {
  if (error instanceof RealApiError) {
    if (error.kind === 'unauthorized') return { action: 'stop', message: 'La sesión no está autorizada: ingresá de nuevo como propietario.' };
    if (error.kind === 'rate_limit') {
      const s = error.retryAfter ?? 30;
      if (s > 120) return { action: 'stop', message: `Límite del proveedor o diario alcanzado (reintentar en ${Math.round(s / 60)} min). Lo ya analizado se conserva.` };
      return { action: 'retry', wait: s * 1000 + 300 };
    }
    if (error.kind === 'connection') return { action: 'retry', wait: 3000 };
    return { action: 'fail' };
  }
  return { action: 'fail' };
}

/**
 * Ejecuta el plan. `onUpdate` recibe una copia del progreso tras cada cambio. Devuelve el progreso final.
 * Cancelación: abortar `signal`; lo ya obtenido queda en las cachés.
 */
export async function runDay(plan: DayPlan, deps: DayDeps, signal: AbortSignal, onUpdate: (p: DayProgress) => void): Promise<DayProgress> {
  const sleep = deps.sleep ?? abortableSleep;
  const gaps = { ...DEFAULT_GAPS, ...deps.gaps };
  const p: DayProgress = {
    running: true, total: plan.fixtures.length, done: 0,
    scan: new Map(plan.scans.map(id => [id, 'pending' as ItemState])),
    history: new Map(plan.histories.map(h => [`${h.leagueId}:${h.season}`, 'pending' as ItemState])),
    odds: new Map(plan.odds.map(id => [id, 'pending' as ItemState])),
    errors: [], stopped: null,
  };
  const recount = () => {
    p.done = plan.fixtures.filter(f => {
      if (p.scan.get(f.id) === 'pending') return false;
      if (p.odds.get(f.id) === 'pending') return false;
      if (f.leagueId != null && f.season != null && p.history.get(`${f.leagueId}:${f.season}`) === 'pending') return false;
      return true;
    }).length;
  };
  const emit = () => { recount(); onUpdate({ ...p, scan: new Map(p.scan), history: new Map(p.history), odds: new Map(p.odds), errors: [...p.errors] }); };
  const stopper = new AbortController();
  if (signal.aborted) stopper.abort(); else signal.addEventListener('abort', () => stopper.abort(), { once: true });
  const stopSignal = stopper.signal;

  async function attempt<T>(label: string, task: () => Promise<T>): Promise<T | null> {
    for (let tries = 0; ; tries++) {
      if (stopSignal.aborted) throw new DOMException('cancelado', 'AbortError');
      try { return await task(); } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') throw error;
        const c = classify(error);
        if (c.action === 'stop') { p.stopped = c.message; stopper.abort(); throw new StopAll(c.message); }
        if (c.action === 'retry' && tries < 3) { await sleep(c.wait, stopSignal); continue; }
        p.errors.push(`${label}: ${error instanceof Error ? error.message : 'error'}`);
        return null;
      }
    }
  }

  /** Carril: `workers` tareas a la vez, con inicios separados al menos `gap` ms (límite por minuto del backend). */
  async function lane<K>(items: K[], gap: number, run: (k: K) => Promise<void>, workers = 1, cached: (k: K) => boolean = () => false) {
    let next = 0;
    let nextStart = 0;
    const worker = async () => {
      while (!stopSignal.aborted && next < items.length) {
        const item = items[next];
        if (!cached(item)) {
          const wait = nextStart - Date.now();
          nextStart = Math.max(Date.now(), nextStart) + gap;
          if (wait > 0) await sleep(wait, stopSignal);
        }
        if (stopSignal.aborted || next >= items.length) return;
        await run(items[next++]);
        emit();
      }
    };
    await Promise.all(Array.from({ length: Math.min(workers, Math.max(1, items.length)) }, worker));
  }

  const lanes = [
    lane(plan.histories, gaps.history, async h => {
      const k = `${h.leagueId}:${h.season}`;
      const r = await attempt(`Histórico ${k}`, () => deps.loadHistory(h.leagueId, h.season));
      p.history.set(k, r == null ? 'error' : 'ok');
    }, 1, h => !!deps.isCached?.('history', `${h.leagueId}:${h.season}`)),
    lane(plan.scans, gaps.scan, async id => {
      const r = await attempt(`Escáner ${id}`, () => deps.loadScanner(id));
      p.scan.set(id, r == null ? 'error' : r.data_status === 'available' || r.data_status === 'cached' ? 'ok' : r.data_status === 'unavailable' ? 'empty' : 'partial');
    }, 2, id => !!deps.isCached?.('scan', String(id))),
    lane(plan.odds, gaps.odds, async id => {
      const r = await attempt(`Cuotas ${id}`, () => deps.loadOdds(id));
      p.odds.set(id, r == null ? 'error' : r.bookmakers.length ? 'ok' : 'empty');
    }, 1, id => !!deps.isCached?.('odds', String(id))),
  ];
  emit();
  const results = await Promise.allSettled(lanes);
  const cancelled = signal.aborted;
  for (const r of results) {
    if (r.status === 'rejected' && !(r.reason instanceof StopAll) && !(r.reason instanceof DOMException)) p.errors.push(String(r.reason));
  }
  if (cancelled && !p.stopped) p.stopped = 'Análisis cancelado. Lo ya obtenido se conserva.';
  p.running = false;
  emit();
  return { ...p };
}

/** Resumen legible para la barra de progreso. */
export function summarize(p: DayProgress) {
  const count = (m: Map<unknown, ItemState>, ...s: ItemState[]) => [...m.values()].filter(v => s.includes(v)).length;
  return {
    total: p.total, done: p.done, pending: p.total - p.done,
    scanOk: count(p.scan, 'ok', 'partial'), scanPartial: count(p.scan, 'partial'), scanEmpty: count(p.scan, 'empty'), scanError: count(p.scan, 'error'),
    histOk: count(p.history, 'ok'), histError: count(p.history, 'error'),
    oddsOk: count(p.odds, 'ok'), oddsEmpty: count(p.odds, 'empty'), oddsError: count(p.odds, 'error'),
  };
}
