// Ciclos del historial de FAVORITOS. Los lleva el servidor (altas, liquidaciones y retiros); acá solo se leen y se muestran.
import { REAL_API_BASE } from '../realApi';
import type { StudioFixture } from './data';

export type CycleCounts = { id: string; starts_at: string | null; added: number; active: number; settled: number; results: number; with_goal: number; without_goal: number; void: number; removed: number;
  /** Cuenta que recibe la copia: sus favoritos propios no los liquida el servidor y pasan al historial al terminar. */ own_ends_on_finish?: boolean };
export type CycleItem = {
  key: string; reason: 'liquidado' | 'quitado'; added_at: string; added_basis: string; ended_at: string; settled_at: string | null;
  result: 'GANADA' | 'PERDIDA' | 'ANULADA' | 'NO APOSTADA' | null; half: [number, number] | null;
  fixture: StudioFixture | null; match: { home: string | null; away: string | null; competition: string | null; kickoff: string | null } | null;
};
export type CycleHistory = CycleCounts & { items: CycleItem[]; total: number };
export type CycleId = 'actual' | 'anterior';

export const parseCycle = (x: unknown): CycleCounts | null => {
  const c = x as Partial<CycleCounts> | null | undefined;
  return c && typeof c.id === 'string' && typeof c.settled === 'number' && typeof c.active === 'number' ? c as CycleCounts : null;
};
export async function loadCycle(cycle: CycleId): Promise<CycleHistory> {
  const r = await fetch(`${REAL_API_BASE}/api/v1/betpractice/favorites/history?cycle=${cycle}`, { credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error(`Estado ${r.status}`);
  const b = await r.json() as CycleHistory;
  if (!parseCycle(b) || !Array.isArray(b.items)) throw new Error('Respuesta no válida');
  return b;
}

/** Liquidados que conservan todos sus datos: se dibujan con la tabla de siempre, con lo registrado al seleccionarlos. */
export const settledFixtures = (h: CycleHistory): { item: CycleItem; f: StudioFixture }[] =>
  h.items.flatMap(item => (item.reason === 'liquidado' && item.fixture ? [{ item, f: { ...item.fixture, archived: true } }] : []));
/** El resto del archivo: quitados a mano y registros anteriores sin sus datos. */
export const otherItems = (h: CycleHistory) => h.items.filter(i => i.reason !== 'liquidado' || !i.fixture);

/** Resultado del favorito en su mercado (gol antes del descanso), con el marcador oficial de la liquidación. */
export function outcomeOf(i: CycleItem): 'won' | 'lost' | 'noalert' | 'void' {
  if (i.result === 'ANULADA' || !i.half) return 'void';
  if (!i.fixture?.pick?.odd) return 'noalert';
  return i.half[0] + i.half[1] > 0 ? 'won' : 'lost';
}
/** También está en la lista de los propietarios: lo cierra la liquidación del servidor. */
export const isCopied = (f: StudioFixture) => !!f.origins?.some(o => o.presetId?.startsWith('compartido:'));
export const hitRate = (c: CycleCounts) => (c.results ? `${((100 * c.with_goal) / c.results).toFixed(1).replace('.', ',')} %` : 'Sin resultados');
