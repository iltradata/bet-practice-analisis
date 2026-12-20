// ANALIZAR SOLO LOS PARTIDOS DE ESTA VISTA: qué necesita exactamente un conjunto de partidos y qué pasó al procesarlo.
// No consulta ni escribe nada. Usa el mismo plan, la misma separación y el mismo ejecutor que el análisis de la jornada (dayAnalysis.ts),
// pero armados solo con los partidos elegidos: lo que no está en la selección no puede entrar en el trabajo.
import { RealApiError } from '../realApi';
import { CALLS_PER_SCAN, joinWork, splitDay, type DayPlan, type DayProgress, type DayWork, type SavedState } from './dayAnalysis';

/** Estado de un dato guardado: vigente, vencido o sin guardar. `none` = el partido no informa su competición. */
export type DataState = 'valid' | 'expired' | 'missing' | 'none';
export type SelectionItem = { id: number; scan: DataState; comp: DataState; /** Temporadas compartidas que usa este partido (`liga:temporada`). */ seasons: string[] };
export type Selection = {
  /** Partidos de la vista. Los cancelados o abandonados no se analizan. */
  total: number; unplayable: number;
  items: SelectionItem[];
  leagues: number;
  seasons: { missing: number; expired: number };
  expiredSeasons: ReadonlySet<string>;
  /** Trabajo con la casilla de vencidos desactivada y activada. */
  missing: DayWork; withExpired: DayWork;
};

/** `plan` debe venir de planDay con los partidos de la vista; `total` es cuántos tiene la vista. */
export function planSelection(plan: DayPlan, total: number, saved: SavedState, now = Date.now()): Selection {
  const split = splitDay(plan, saved, now);
  const byLeague = new Map<number, number[]>();
  for (const h of plan.histories) byLeague.set(h.leagueId, [...(byLeague.get(h.leagueId) ?? []), h.season]);
  const state = (expired: boolean | undefined): DataState => (expired === undefined ? 'missing' : expired ? 'expired' : 'valid');
  const items = plan.fixtures.map((f): SelectionItem => {
    const seasons = f.leagueId == null || f.season == null ? [] : (byLeague.get(f.leagueId) ?? []).map(s => `${f.leagueId}:${s}`);
    const states = seasons.map(k => state(saved.histories.get(k)));
    return { id: f.id, seasons, scan: state(saved.scans.get(f.id)),
      comp: !seasons.length ? 'none' : states.includes('missing') ? 'missing' : states.includes('expired') ? 'expired' : 'valid' };
  });
  return {
    total, unplayable: total - plan.fixtures.length, items,
    leagues: new Set(plan.fixtures.flatMap(f => f.leagueId ?? [])).size,
    seasons: { missing: split.missing.plan.histories.length, expired: split.recalc.plan.histories.length },
    expiredSeasons: new Set(split.recalc.plan.histories.map(h => `${h.leagueId}:${h.season}`)),
    missing: split.missing, withExpired: joinWork(plan, split.missing, split.recalc),
  };
}

/** Consultas de un trabajo: las seguras cuestan una cada una; las de los análisis dependen del historial de cada equipo. */
export function selectionCost(w: DayWork) {
  const exact = w.plan.histories.length + w.plan.odds.length;
  return { exact, scans: w.plan.scans.length, scanCalls: w.plan.scans.length * CALLS_PER_SCAN, total: w.calls };
}

/** Consultas que deben quedar libres. 'reading' = todavía sin leer; 'failed' = no se pudo leer; null = no hay reserva. */
export type Reserve = number | null | 'reading' | 'failed';
/** Por qué no se puede ejecutar, o null. `remaining` null = cuota todavía desconocida. */
export function selectionBlock(w: DayWork, remaining: number | null, failed = false, reserve: Reserve = null): string | null {
  const n = (x: number) => x.toLocaleString('es-CO');
  if (!w.calls) return 'No hay nada para analizar en esta selección.';
  if (remaining == null) return failed ? 'No se pudo leer la cuota disponible. Cerrá esta ventana y volvé a intentar.' : 'Leyendo la cuota disponible…';
  if (w.calls > remaining) return `No entra en la cuota: hacen falta unas ${n(w.calls)} consultas y quedan ${n(remaining)} hoy. Elegí menos países o ligas.`;
  if (reserve === 'reading') return 'Leyendo la reserva de consultas…';
  if (reserve === 'failed') return 'No se pudo leer la reserva de consultas. Cerrá esta ventana y volvé a intentar.';
  if (reserve != null && remaining - w.calls <= reserve) return `No entra en la reserva establecida: quedarían unas ${n(remaining - w.calls)} consultas y deben quedar más de ${n(reserve)}. Son las que necesitan las apuestas automáticas para no pausarse. Elegí menos países o ligas.`;
  return null;
}

export type SelectionResult = {
  total: number; unplayable: number;
  /** Cada partido cuenta en un solo grupo de estos seis. `untouched` = tiene datos vencidos que no se pidió renovar. */
  analyzed: number; already: number; untouched: number; noData: number; errors: number; unprocessed: number;
  /** De los analizados, los que tienen una muestra menor a la pedida. */
  partial: number;
  /** Siguen sin análisis o sin alguna temporada de su competición. */
  withoutInfo: number;
  /** Conservan algún dato vencido (casilla desactivada o renovación fallida). */
  expiredLeft: number;
  seasons: number; odds: number;
  stopped: string | null; messages: string[];
  /** Diferencia del contador de la cuenta; null si no se pudo medir. */
  used: number | null; estimated: number;
};

/** Qué pasó con cada partido. Solo cuenta como analizado si todo lo que necesitaba terminó bien. */
export function selectionResult(s: Selection, work: DayWork, p: DayProgress, used: number | null): SelectionResult {
  const r: SelectionResult = { total: s.total, unplayable: s.unplayable, analyzed: 0, already: 0, untouched: 0, noData: 0, errors: 0, unprocessed: 0, partial: 0, withoutInfo: 0, expiredLeft: 0,
    seasons: [...p.history.values()].filter(v => v === 'ok').length, odds: [...p.odds.values()].filter(v => v === 'ok').length,
    stopped: p.stopped, messages: p.errors, used, estimated: work.calls };
  const scans = new Set(work.plan.scans); const histories = new Set(work.plan.histories.map(h => `${h.leagueId}:${h.season}`));
  for (const i of s.items) {
    const scan = scans.has(i.id) ? p.scan.get(i.id) ?? 'pending' : null;
    const shared = i.seasons.filter(k => histories.has(k)).map(k => p.history.get(k) ?? 'pending');
    const all = [...(scan ? [scan] : []), ...shared];
    if (!all.length) r[i.scan === 'valid' && (i.comp === 'valid' || i.comp === 'none') ? 'already' : 'untouched']++;
    else if (all.includes('error')) r.errors++;
    else if (all.includes('pending')) r.unprocessed++;
    else if (scan === 'empty') r.noData++;
    else { r.analyzed++; if (scan === 'partial') r.partial++; }
    const lacks = i.seasons.some(k => histories.has(k) && !s.expiredSeasons.has(k) && p.history.get(k) !== 'ok');
    if ((i.scan === 'missing' && scan !== 'ok' && scan !== 'partial') || lacks) r.withoutInfo++;
    const scanOld = i.scan === 'expired' && scan !== 'ok' && scan !== 'partial';
    const compOld = i.comp !== 'none' && i.seasons.some(k => s.expiredSeasons.has(k) && p.history.get(k) !== 'ok');
    if (scanOld || compOld) r.expiredLeft++;
  }
  return r;
}

/** Consultas reales entre dos lecturas del contador de la cuenta; null si no son comparables (cambió el día UTC o la fuente). */
export function usedBetween(before: { used: number; source: string } | null, after: { used: number; source: string } | null): number | null {
  return before && after && before.source === after.source && after.used >= before.used ? after.used - before.used : null;
}

/** Reserva de BET PRACTICE cuando el servidor no informa la suya a esta cuenta. */
export const DEFAULT_RESERVE = 2000;
/** Lo máximo que puede costar cada solicitud: temporada y cuotas, una. Un análisis, el partido, el H2H y, por equipo, la lista y hasta 20 temporadas. */
export const MAX_CALLS = { history: 1, odds: 1, scan: 44 } as const;
/** Margen para lo que otras funciones consuman entre dos lecturas del contador. */
const OTHERS = 10;
const REREAD = 15_000;

/**
 * Freno de la reserva: cada solicitud pasa por acá antes de salir y aparta su costo máximo. Si con eso quedaran `reserve` consultas
 * o menos, espera las que están en curso y vuelve a leer el contador; si sigue sin entrar, no sale ninguna más.
 */
export function reserveGuard(o: { reserve: number; read: () => Promise<{ remaining: number } | null>; signal: AbortSignal; sleep?: (ms: number) => Promise<void>; now?: () => number }) {
  const sleep = o.sleep ?? (ms => new Promise<void>(r => setTimeout(r, ms)));
  const now = o.now ?? Date.now;
  const active = new Set<{ cost: number; end: Promise<unknown> }>();
  let free = 0; let readAt = -Infinity; let stopped: string | null = null; let turn: Promise<unknown> = Promise.resolve();

  async function reread() {
    const owed = [...active].reduce((s, a) => s + a.cost, 0); // pueden no figurar todavía en el contador
    for (let tries = 0; tries < 3; tries++) {
      if (tries) await sleep(5000);
      if (o.signal.aborted) return;
      const at = now(); const u = await o.read().catch(() => null);
      if (u) { free = u.remaining - o.reserve - OTHERS - owed; readAt = at; return; }
    }
    stopped = 'Análisis detenido: no se pudo leer la cuota y no se hacen más consultas sin verificarla. Lo ya analizado se conserva.';
  }
  async function admit(cost: number) {
    const check = () => {
      if (o.signal.aborted) throw new DOMException('cancelado', 'AbortError');
      if (stopped) throw new RealApiError(stopped, 'rate_limit', 86_400); // runDay lo trata como límite largo: detiene todo
    };
    check();
    if (now() - readAt >= REREAD) { await reread(); check(); }
    if (free < cost) {
      await Promise.allSettled([...active].map(a => a.end));
      check(); await reread(); check();
      if (free < cost) stopped = `Análisis detenido para no usar la reserva de ${o.reserve.toLocaleString('es-CO')} consultas. Lo ya analizado se conserva.`;
      check();
    }
    free -= cost;
  }
  return {
    /** Motivo por el que se detuvo, o null. */
    stopped: () => stopped,
    async run<T>(cost: number, task: () => Promise<T>): Promise<T> {
      const job = { cost, end: Promise.resolve() as Promise<unknown> };
      // De a una por vez: ninguna solicitud puede salir mientras otra está leyendo el contador.
      const admitted = turn.then(async () => { await admit(cost); const r = task(); job.end = r.catch(() => undefined).then(() => { active.delete(job); }); active.add(job); return { r }; });
      turn = admitted.catch(() => undefined);
      return (await admitted).r;
    },
  };
}
