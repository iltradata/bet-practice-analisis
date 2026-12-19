// Regreso a 1 GOL PRIMER TIEMPO desde la evaluación abierta con el indicador TENDENCIAS ALINEADAS.
// Solo en memoria: no se guarda nada en el navegador ni en el servidor. Al recargar la página se pierde, como cualquier filtro sin guardar.
import type { FilterState } from './filters';
import type { SortKey } from './store';

export type TableView = {
  date: string; tab: 'all' | 'pending'; applied: boolean; countries: string[]; leagues: number[]; sort: SortKey;
  filters: FilterState; presetId: string; limit: number; calcVisible: boolean; sideOpen: boolean; target: { id: number; n: number } | null;
  /** Indicadores ya leídos: al volver no se leen de nuevo. */ aligned: { key: string; date: string; map: Map<number, string[]> } | null;
};
export type TableReturn = { /** Partido desde el que se salió. */ fixture: number; /** Dirección de la tabla al salir. */ hash: string; /** Dónde estaba esa fila en la pantalla. */ top: number; left: number; view: TableView };

let kept: TableReturn | null = null;
export const keepTable = (r: TableReturn) => { kept = r; };
export const forgetTable = () => { kept = null; };
/** Lo guardado, si se vuelve a la tabla por la misma dirección o por la pestaña. Un enlace a otra fecha manda. */
export const tableFor = (hash: string): TableReturn | null => (kept && (hash === kept.hash || /^#?\/?(prepartido)?$/.test(hash)) ? kept : null);
/** Dirección para volver a la tabla, solo mientras se mira el partido desde el que se salió. */
export const backToTable = (fixture: number | null): string | null => (kept && fixture === kept.fixture ? kept.hash || '#/prepartido' : null);
/** La misma evaluación que abre «Ver detalle» en la tarjeta de TENDENCIAS: partido por su ID y vista Mercados. */
export const evaluationHash = (date: string, fixtureId: number) => `#/tendencias?date=${date}&fixture=${fixtureId}&vista=mercados`;
