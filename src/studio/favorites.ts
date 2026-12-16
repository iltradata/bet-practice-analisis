// Favoritos: con qué estrategia se seleccionó cada partido y qué datos había en ese momento.
// Puro y serializable (IndexedDB y respaldo JSON). Nada de lo registrado al seleccionar se sobrescribe después.
import { MARKET_BY_ID, type MarketEstimate } from './engine';
import type { RealAnalysis } from '../realApi';
import { HOUSE_BY_ID, type House, type HouseId } from './bookmakers';
import type { CriteriaResult, HtForm, StatValue, StreakValue } from './prematch';
import { effectiveFilters, passes, stateOf, type FilterRow, type FilterState } from './filters';
import type { CouponPreset } from './store';
import type { StudioFixture } from './data';

export const DEFAULT_MARKET = 'ht_over05';
export const CUSTOM = 'PERSONALIZADO';
export const LEGACY = 'ORIGEN ANTERIOR NO REGISTRADO';

/** Valores de la fila de la tabla (los que el motor necesita para volver a dibujarla). */
export type TableRow = {
  fx: StudioFixture;
  ready: boolean;
  est: Map<string, MarketEstimate>;
  ppgH: number | null;
  ppgA: number | null;
  /** HT Over 0,5 en los últimos 10 válidos de la misma competición (por equipo). */
  htf: { home: HtForm; away: HtForm } | null;
  stats: Map<string, StatValue>;
  streaks: Map<string, { home: StreakValue; away: StreakValue }>;
  /** Partidos con HT válido de cada equipo en el universo de las rachas. */
  htN: { home: number; away: number } | null;
  crit: CriteriaResult | null;
  /** Dibujada con los datos guardados al seleccionar: no hay históricos cargados para abrir «Partidos» o «Muestra». */
  saved?: boolean;
};

export type FavSnapshot = {
  ready: boolean;
  est: Record<string, Omit<MarketEstimate, 'market'>>;
  ppgH: number | null; ppgA: number | null;
  htf: TableRow['htf'];
  stats: Record<string, StatValue>;
  streaks: Record<string, { home: StreakValue; away: StreakValue }>;
  htN: TableRow['htN'];
  crit: CriteriaResult | null;
  scan: Pick<RealAnalysis, 'fixture_id' | 'market' | 'descriptive_average' | 'indicators_with_data' | 'indicator_count' | 'data_status' | 'historical_warning' | 'indicators' | 'updated_at'> | null;
  quote: { house: HouseId; odd: number } | null;
};

export type FavOrigin = {
  /** Identificador del preset; null = selección sin preset. */
  presetId: string | null;
  /** Etiqueta visible: SNIPER, 7 CRITERIOS, RACHA SIN GOL HT 2+, el nombre de un preset propio o PERSONALIZADO. */
  strategy: string;
  presetName: string | null;
  /** Copia del preset tal como estaba y de los filtros que había en pantalla (pueden tener cambios sin guardar). */
  preset: CouponPreset | null;
  filters: FilterState | null;
  /** ¿Los filtros estaban aplicados a la lista? */
  applied: boolean;
  profile: string | null;
  selectedAt: string;
  fixtureId: number;
  match: string;
  competition: string;
  leagueId: number | null;
  marketId: string;
  snapshot: FavSnapshot | null;
};

export const strategyLabel = (p: CouponPreset) => (p.role === 'sniper-params' ? 'SNIPER' : p.name.trim().toUpperCase());

/**
 * Estrategia de una selección: la del preset cargado solo si sus filtros están tal como se guardaron Y el partido los
 * cumple (o el preset no tiene límites, como 7 CRITERIOS). En cualquier otro caso es PERSONALIZADO.
 */
export function strategyFor(preset: CouponPreset | null, dirty: boolean, row: FilterRow): string {
  if (!preset || dirty) return CUSTOM;
  const filters = stateOf(preset);
  return !effectiveFilters(filters).length || passes(row, filters) ? strategyLabel(preset) : CUSTOM;
}

export function takeSnapshot(r: TableRow, scan: RealAnalysis | null, quote: { house: House; odd: number } | null): FavSnapshot {
  return {
    ready: r.ready,
    est: Object.fromEntries([...r.est].map(([id, { market: _market, ...rest }]) => [id, rest])),
    ppgH: r.ppgH, ppgA: r.ppgA, htf: r.htf,
    stats: Object.fromEntries(r.stats), streaks: Object.fromEntries(r.streaks), htN: r.htN,
    // Sin la lista de partidos de cada tramo: alcanza con aciertos, muestra y porcentaje.
    crit: r.crit && { ...r.crit, items: r.crit.items.map(c => ({ ...c, matches: [] })) },
    scan: scan && {
      fixture_id: scan.fixture_id, market: scan.market, descriptive_average: scan.descriptive_average, indicators_with_data: scan.indicators_with_data,
      indicator_count: scan.indicator_count, data_status: scan.data_status, historical_warning: scan.historical_warning, updated_at: scan.updated_at,
      indicators: scan.indicators.map(i => ({ ...i, used_matches: [] })),
    },
    quote: quote && { house: quote.house.id, odd: quote.odd },
  };
}

export const emptyRow = (fx: StudioFixture): TableRow => ({ fx, ready: false, est: new Map(), ppgH: null, ppgA: null, htf: null, stats: new Map(), streaks: new Map(), htN: null, crit: null });

export function rowFromSnapshot(fx: StudioFixture, s: FavSnapshot): TableRow {
  return {
    fx, ready: s.ready, saved: true, ppgH: s.ppgH, ppgA: s.ppgA, htf: s.htf, htN: s.htN, crit: s.crit,
    est: new Map(Object.entries(s.est).flatMap(([id, e]) => { const market = MARKET_BY_ID.get(id); return market ? [[id, { ...e, market }] as [string, MarketEstimate]] : []; })),
    stats: new Map(Object.entries(s.stats)), streaks: new Map(Object.entries(s.streaks)),
  };
}
export const snapshotQuote = (s: FavSnapshot | null | undefined): { house: House; odd: number } | null => {
  const house = s?.quote ? HOUSE_BY_ID.get(s.quote.house) : undefined;
  return house && s?.quote ? { house, odd: s.quote.odd } : null;
};

const isOrigin = (o: unknown): o is FavOrigin => !!o && typeof o === 'object' && typeof (o as FavOrigin).strategy === 'string' && typeof (o as FavOrigin).selectedAt === 'string';
export const originsOf = (f: StudioFixture): FavOrigin[] => (Array.isArray(f.origins) ? f.origins.filter(isOrigin) : []);
/** Etiquetas del favorito: todas sus estrategias; los anteriores a este registro muestran LEGACY. */
export function strategiesOf(f: StudioFixture): string[] {
  const names = [...new Set(originsOf(f).map(o => o.strategy))];
  return f.legacyOrigin || !names.length ? [LEGACY, ...names] : names;
}
/** Última captura con datos calculados (la más reciente de sus orígenes). */
export function lastSnapshot(f: StudioFixture): FavSnapshot | null {
  const all = originsOf(f).map(o => o.snapshot).filter(s => s != null).reverse();
  return all.find(s => s.ready) ?? all[0] ?? null;
}

const marketOf = (f: StudioFixture) => f.pick?.marketId ?? DEFAULT_MARKET;
const sameFav = (a: StudioFixture, b: StudioFixture) => a.id === b.id && marketOf(a) === marketOf(b);
// PERSONALIZADO es una sola estrategia aunque parta de presets distintos; un preset renombrado sigue siendo el mismo.
const originKey = (o: FavOrigin) => (o.strategy === CUSTOM || o.presetId == null ? CUSTOM : o.presetId);
const addOrigins = (list: FavOrigin[], more: FavOrigin[]) => more.reduce((out, o) => (out.some(x => originKey(x) === originKey(o)) ? out : [...out, o]), list);

/** ¿Esta selección ya está registrada? (decide si la estrella agrega una estrategia o quita el favorito). */
export const hasOrigin = (f: StudioFixture, o: FavOrigin) => originsOf(f).some(x => originKey(x) === originKey(o));

/** Un favorito por partido y mercado. Si ya existe, suma la estrategia sin tocar la selección anterior (cuota, fecha y datos). */
export function addSelection(list: StudioFixture[], fx: StudioFixture, origin: FavOrigin): StudioFixture[] {
  const i = list.findIndex(f => sameFav(f, fx));
  if (i < 0) return [...list, { ...fx, origins: [origin] }];
  const old = list[i];
  const before = originsOf(old);
  const next = { ...old, origins: addOrigins(before, [origin]), ...(before.length ? {} : { legacyOrigin: true }) };
  return list.map((f, k) => (k === i ? next : f));
}

/** Une repetidos del mismo partido y mercado (p. ej. de un respaldo) conservando la primera selección y todos los orígenes. */
export function mergeDuplicates(list: StudioFixture[]): StudioFixture[] {
  const out: StudioFixture[] = [];
  for (const f of list) {
    const i = out.findIndex(x => sameFav(x, f));
    if (i < 0) { out.push(f); continue; }
    const a = out[i]; const oa = originsOf(a); const ob = originsOf(f);
    if (!oa.length && !ob.length) continue;
    out[i] = { ...a, pick: a.pick ?? f.pick, origins: addOrigins(oa, ob), ...(a.legacyOrigin || f.legacyOrigin || !oa.length || !ob.length ? { legacyOrigin: true } : {}) };
  }
  return out.length === list.length ? list : out;
}

/** Actualiza horario, estado y marcador sin tocar lo registrado al seleccionar. */
export function refreshFixtures(list: StudioFixture[], fresh: Map<number, StudioFixture>): StudioFixture[] {
  return list.map(f => {
    const n = fresh.get(f.id);
    return n ? { ...f, ...n, pick: f.pick, origins: f.origins, legacyOrigin: f.legacyOrigin } : f;
  });
}

/** Origen para un favorito marcado fuera de Pre partido (Explorador, En vivo): sin preset ni cálculo asociado. */
export function manualOrigin(fx: StudioFixture): FavOrigin {
  return makeOrigin(fx, { strategy: CUSTOM, preset: null, filters: null, applied: false, profile: null, snapshot: null });
}
export function makeOrigin(fx: StudioFixture, x: Pick<FavOrigin, 'strategy' | 'preset' | 'filters' | 'applied' | 'profile' | 'snapshot'>): FavOrigin {
  return {
    ...x, presetId: x.preset?.id ?? null, presetName: x.preset?.name ?? null, selectedAt: new Date().toISOString(),
    fixtureId: fx.id, match: `${fx.home_team.name} vs ${fx.away_team.name}`, competition: fx.competition, leagueId: fx.league_id ?? null, marketId: marketOf(fx),
  };
}
