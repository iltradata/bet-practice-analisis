// Catálogo único de filtros de «1 GOL PRIMER TIEMPO», presets predeterminados (SNIPER y 7 CRITERIOS) y orden.
// Todos los presets usan el mismo catálogo: cambia solo qué controles activa cada uno y sus rangos (vacíos por defecto).
import type { StatValue, StreakValue } from './prematch';
import type { CouponPreset, Range, SortKey } from './store';

export type AtMax = 'none' | 'home' | 'away' | 'any';
export const AT_MAX_LABELS: Record<AtMax, string> = { none: 'Sin filtro', home: 'Local', away: 'Visitante', any: 'Cualquiera de los dos' };

export type FilterItem = { key: string; label: string; kind: 'range' | 'check' | 'atmax'; hint?: string };
export type FilterGroup = { id: 'm' | 's' | 'k' | 'c'; tab: string; title: string; items: FilterItem[] };

const MK = 'ht_over05';
const statItems = (id: string): FilterItem[] => [
  { key: `s:${id}:avg`, label: 'Ambos equipos (AVG)', kind: 'range', hint: '(AVG local + AVG visitante) / 2, con los promedios sin redondear; se compara el valor mostrado (2 decimales).' },
  { key: `s:${id}:home`, label: 'Local', kind: 'range' },
  { key: `s:${id}:away`, label: 'Visitante', kind: 'range' },
  { key: `s:${id}:n`, label: 'Muestra', kind: 'range', hint: 'Partidos válidos sumando local y visitante.' },
];
const streakItems = (id: string): FilterItem[] => [
  { key: `k:${id}:home`, label: 'Racha local', kind: 'range' },
  { key: `k:${id}:away`, label: 'Racha visitante', kind: 'range' },
  { key: `k:${id}:any`, label: 'Cualquiera de los dos', kind: 'range', hint: 'Se cumple si la racha actual de al menos un equipo está en el rango.' },
  { key: `k:${id}:atmax`, label: 'Llega a su racha máxima', kind: 'atmax', hint: 'Racha actual igual a la máxima del período evaluado (y mayor que 0).' },
];

export const FILTER_GROUPS: FilterGroup[] = [
  { id: 'm', tab: 'Mercado', title: 'Más de 0,5 goles al primer tiempo', items: [
    { key: `m:${MK}:fair`, label: 'Cuota justa', kind: 'range' },
    { key: `m:${MK}:book`, label: 'Cuota casa', kind: 'range' },
    { key: `m:${MK}:value`, label: 'Valor %', kind: 'range' },
    { key: `m:${MK}:n`, label: 'Muestra de la cuota justa', kind: 'range', hint: 'Partidos usados para la cuota justa: el número entre paréntesis junto a la Prob. estimada.' },
  ] },
  { id: 's', tab: 'Estadísticas', title: 'Goles totales', items: statItems('goals_total') },
  { id: 's', tab: 'Estadísticas', title: 'Goles primer tiempo', items: statItems('goals_ht') },
  { id: 'k', tab: 'Rachas', title: 'HT Over 0,5', items: streakItems('ht_over0.5') },
  { id: 'k', tab: 'Rachas', title: 'HT Under 0,5', items: streakItems('ht_under0.5') },
  { id: 'k', tab: 'Rachas', title: 'Muestra por equipo (universo de las rachas)', items: [
    { key: 'q:ht:each', label: 'Muestra HT válida por equipo', kind: 'range', hint: 'Partidos finalizados con marcador HT válido de CADA equipo en el universo de las rachas (no es la suma). Local y visitante deben cumplir el rango por separado. Distinta de la muestra de la cuota justa, de goles HT, del Escáner y de Solo competición.' },
  ] },
  { id: 'c', tab: 'Criterios', title: 'Escáner · todas las competiciones (el % ESCÁNER de la tabla)', items: [
    { key: 'e:avg', label: 'Promedio descriptivo %', kind: 'range', hint: 'Promedio de las siete frecuencias del Escáner. Requiere el análisis del Escáner (ANALIZAR).' },
    { key: 'e:min', label: 'Criterio más bajo %', kind: 'range', hint: 'La menor de las siete frecuencias del Escáner con datos.' },
  ] },
  { id: 'c', tab: 'Criterios', title: 'Solo competición (el % MISMA COMP. de la tabla)', items: [
    { key: 'c:all', label: 'Cumple todos los criterios activos', kind: 'check' },
    { key: 'c:avg', label: 'Promedio descriptivo %', kind: 'range' },
    { key: 'c:min', label: 'Criterio más bajo %', kind: 'range' },
  ] },
];
export const ALL_FILTER_KEYS = FILTER_GROUPS.flatMap(g => g.items.map(i => i.key));
const KNOWN = new Set(ALL_FILTER_KEYS);

/** Universo de las rachas: el período del perfil del usuario o la misma competición (liga: actual + anterior; copa: actual + 4 anteriores). */
export type StreakUniverse = 'profile' | 'competition';
export const UNIVERSE_LABELS: Record<StreakUniverse, string> = { profile: 'Ventana histórica del perfil', competition: '2 temporadas (5 en copas)' };
export type FilterState = { active: string[]; ranges: Record<string, Range>; allCriteria: boolean; atMax: Record<string, AtMax>; universe?: StreakUniverse };
export const EMPTY_FILTERS: FilterState = { active: [], ranges: {}, allCriteria: false, atMax: {} };

/** Valores de una fila que pueden filtrarse. */
export type FilterRow = {
  ready: boolean;
  fair: number | null | undefined;
  book: number | null | undefined;
  value: number | null | undefined;
  /** Muestra de la cuota justa (partidos usados). */
  fairN?: number | null;
  /** Partidos con HT válido de cada equipo en el universo de las rachas. */
  htN?: { home: number; away: number } | null;
  stats: Map<string, StatValue>;
  streaks: Map<string, { home: StreakValue; away: StreakValue }>;
  crit: { avg: number | null; min: number | null; allPass: boolean } | null;
  /** Escáner general: promedio descriptivo y frecuencia más baja, en % (0-100). */
  scan?: { avg: number | null; min: number | null } | null;
};

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const hasBound = (r: Range | undefined) => !!r && (finite(r.min) || finite(r.max));
/** Rango inclusivo (valor >= mínimo y <= máximo). Extremo vacío = sin restricción; sin dato con un límite activo = no cumple. */
export const inRange = (v: number | null | undefined, r: Range | undefined) =>
  !hasBound(r) || (finite(v) && (!finite(r!.min) || v >= r!.min) && (!finite(r!.max) || v <= r!.max));

/** Número escrito por el usuario: acepta coma o punto decimal («1,5» = 1.5); vacío o inválido = null (nunca 0 ni NaN). */
export function parseNum(text: string | null | undefined): number | null {
  const t = String(text ?? '').trim().replace(/\s/g, '');
  if (!t) return null;
  let s = t;
  if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else s = s.replace(',', '.');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Escáner general de una fila: promedio descriptivo y frecuencia más baja (%), sin inventar si no hay análisis. */
export function scanFigures(a: { descriptive_average: number | null; indicators: { percentage: number | null }[] } | null | undefined): { avg: number | null; min: number | null } | null {
  if (!a) return null;
  const ps = a.indicators.map(i => i.percentage).filter(finite);
  return { avg: finite(a.descriptive_average) ? a.descriptive_average : null, min: ps.length ? Math.min(...ps) : null };
}

/**
 * «Por jugar»: solo partidos que aún no empezaron según el estado del proveedor Y la hora real.
 * Un partido cuya hora de inicio ya pasó no es «por jugar» aunque el proveedor no haya actualizado el estado.
 */
export const NOT_STARTED = new Set(['NS', 'TBD']);
export function isUpcoming(status: string, kickoffIso: string, now: number): boolean {
  const t = Date.parse(kickoffIso);
  return NOT_STARTED.has(status) && Number.isFinite(t) && t > now;
}
/** Una racha incompleta no es un dato: no cumple ningún límite (igual que cualquier otro valor ausente). */
const known = (s: StreakValue | undefined) => (s && !s.incomplete ? s : undefined);
/** Racha actual igual a la máxima del período (con al menos un acierto). */
export const atItsMax = (s: StreakValue | undefined) => !!s && !s.incomplete && s.n > 0 && s.max > 0 && s.current === s.max;

/** Filtros que realmente restringen: activos y con un límite (o la casilla / el selector marcados). */
export function effectiveFilters(f: FilterState): string[] {
  return f.active.filter(k => {
    if (k === 'c:all') return f.allCriteria;
    if (k.endsWith(':atmax')) return (f.atMax[k] ?? 'none') !== 'none';
    return hasBound(f.ranges[k]);
  });
}

/** Texto del botón de filtros: controles activos en este momento (el detalle de límites se ve al abrir el panel). */
export function filtersLabel(f: FilterState): string {
  const n = f.active.length;
  return n ? `FILTROS (${n} ${n === 1 ? 'ACTIVO' : 'ACTIVOS'})` : 'FILTROS';
}

/**
 * El filtro compara exactamente el valor que muestra la tabla: cuotas y estadísticas con 2 decimales,
 * valor % con 1 decimal y porcentajes de criterios enteros. Los cálculos se hacen sin redondear;
 * solo se redondea al presentar y al comparar con ese mismo valor presentado.
 */
export function shown(v: number | null | undefined, decimals: number): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  return Number(v.toFixed(decimals));
}

export function passes(row: FilterRow, f: FilterState): boolean {
  const keys = effectiveFilters(f);
  if (!keys.length) return true;
  if (!row.ready) return false;
  for (const key of keys) {
    const [kind, id, side] = key.split(':');
    const rg = f.ranges[key];
    if (kind === 'm') {
      const v = side === 'fair' ? shown(row.fair, 2) : side === 'book' ? shown(row.book, 2) : side === 'n' ? row.fairN : shown(row.value, 1);
      if (!inRange(v, rg)) return false;
    } else if (kind === 's') {
      const s = row.stats.get(id);
      const v = !s ? null : side === 'home' ? shown(s.home, 2) : side === 'away' ? shown(s.away, 2) : side === 'n' ? s.nHome + s.nAway : shown(s.avg, 2);
      if (!inRange(v, rg)) return false;
    } else if (kind === 'k') {
      const pair = row.streaks.get(id);
      const s = { home: known(pair?.home), away: known(pair?.away) };
      if (side === 'atmax') {
        const mode = f.atMax[key] ?? 'none';
        const h = atItsMax(s.home); const a = atItsMax(s.away);
        // «Cualquiera» junto con la racha «Cualquiera de los dos»: el MISMO equipo debe cumplir el rango y estar en su máximo
        // (no se combina la racha actual del local con la máxima del visitante).
        const anyKey = `k:${id}:any`;
        const anyRg = keys.includes(anyKey) ? f.ranges[anyKey] : undefined;
        if (mode === 'any' && anyRg) {
          if (!((h && inRange(s.home?.current, anyRg)) || (a && inRange(s.away?.current, anyRg)))) return false;
        } else if (mode === 'home' ? !h : mode === 'away' ? !a : !(h || a)) return false;
      } else if (side === 'any') {
        if (!(inRange(s.home?.current, rg) || inRange(s.away?.current, rg))) return false;
      } else if (!inRange(side === 'home' ? s.home?.current : s.away?.current, rg)) return false;
    } else if (kind === 'q') {
      if (!row.htN || !inRange(row.htN.home, rg) || !inRange(row.htN.away, rg)) return false;
    } else if (kind === 'e') {
      if (!inRange(shown(id === 'avg' ? row.scan?.avg : row.scan?.min, 0), rg)) return false;
    } else if (kind === 'c') {
      if (id === 'all') { if (!row.crit?.allPass) return false; continue; }
      const v = id === 'avg' ? row.crit?.avg : row.crit?.min;
      if (!inRange(v == null ? null : shown(v * 100, 0), rg)) return false;
    }
  }
  return true;
}

// ---------- orden ----------
export const SORT_OPTIONS: { id: SortKey; label: string }[] = [
  { id: 'scanner', label: 'Mayor porcentaje ESCÁNER' },
  { id: 'crit_avg', label: 'Mayor porcentaje MISMA COMP.' },
  { id: 'time', label: 'Por hora' },
  { id: 'book', label: 'Cuota de la casa (mayor primero)' },
  { id: 'fair', label: 'Cuota justa (mayor primero)' },
];
export const normalizeSort = (s: SortKey | string | undefined): SortKey => (SORT_OPTIONS.some(o => o.id === s) ? s as SortKey : 'time');

/** Los dos porcentajes se desempatan entre sí; nunca se promedian ni se combinan. */
const TIE_BREAK: Partial<Record<SortKey, SortKey>> = { scanner: 'crit_avg', crit_avg: 'scanner' };
/** Porcentaje entero, tal como se ve en la tarjeta: dos partidos que muestran 84% empatan. Sin dato sigue siendo null, nunca 0. */
export const cardPct = (fraction: number | null | undefined): number | null => (fraction != null && Number.isFinite(fraction) ? Math.round(fraction * 100) : null);

/**
 * Orden descendente por la métrica; sin dato comparable al final; empates y «por hora» por horario (orden estable).
 * En los dos porcentajes, los empates se resuelven antes con el otro porcentaje y, si todo coincide, por horario e id.
 */
export function sortRows<T>(rows: T[], sort: SortKey, time: (r: T) => number, metric: (r: T, s: SortKey) => number | null | undefined, id?: (r: T) => number): T[] {
  const s = normalizeSort(sort);
  const ok = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);
  const tie = TIE_BREAK[s];
  return rows.map((r, i) => ({ r, i, t: time(r), v: s === 'time' ? null : metric(r, s), w: tie ? metric(r, tie) : null, id: tie && id ? id(r) : 0 }))
    .sort((a, b) => {
      if (s !== 'time') {
        if (ok(a.v) !== ok(b.v)) return ok(a.v) ? -1 : 1;
        if (ok(a.v) && ok(b.v) && a.v !== b.v) return b.v - a.v;
        if (ok(a.w) !== ok(b.w)) return ok(a.w) ? -1 : 1;
        if (ok(a.w) && ok(b.w) && a.w !== b.w) return b.w - a.w;
      }
      return a.t - b.t || a.id - b.id || a.i - b.i;
    })
    .map(x => x.r);
}

// ---------- presets ----------
export const SNIPER_ID = 'builtin-sniper';
export const SEVEN_ID = 'builtin-7-criterios';
export const SEVEN_CRITERIA_ID = 'seven';
export const SNIPER_PARAMS_ID = 'builtin-parametros-sniper';
export const RACHA_HT00_ID = 'builtin-racha-sin-gol-ht-2';
export const SNIPER_PARAMS_NAME = 'PARÁMETROS SNIPER';
export const RACHA_HT00_NAME = 'RACHA SIN GOL HT 2+';
/** Retirados del selector; se conservan guardados como respaldo. */
export const HIDDEN_PRESETS = new Set([SNIPER_ID]);
const CRIT_KEYS = ['c:all', 'c:avg', 'c:min'];

export function builtinPresets(now = new Date().toISOString()): CouponPreset[] {
  const base = { markets: [MK], leagues: [], statFilters: [], minValue: null, createdAt: now, book: 'best', hideNoOdds: false, ranges: {}, allCriteria: false, atMax: {} };
  return [
    { ...base, id: SEVEN_ID, name: '7 CRITERIOS', builtin: true, sort: 'time', active: [...CRIT_KEYS], criteriaId: SEVEN_CRITERIA_ID },
    // Racha sin gol HT 2+: misma competición; Under 0,5 «cualquiera» ≥ 2 en su máximo (mismo equipo) y ≥ 30 HT válidos POR equipo.
    { ...base, id: RACHA_HT00_ID, name: RACHA_HT00_NAME, builtin: true, sort: 'time', active: ['k:ht_under0.5:any', 'k:ht_under0.5:atmax', 'q:ht:each'], streakUniverse: 'competition',
      ranges: { 'k:ht_under0.5:any': { min: 2, max: null }, 'q:ht:each': { min: 30, max: null } }, atMax: { 'k:ht_under0.5:atmax': 'any' } },
  ];
}

export const foldName = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase();
/** Orden del selector: 7 CRITERIOS, PARÁMETROS SNIPER, RACHA SIN GOL HT 2+ y después los personales. */
export function presetRank(p: CouponPreset): number {
  return p.id === SEVEN_ID ? 0 : p.role === 'sniper-params' ? 1 : p.id === RACHA_HT00_ID ? 2 : 3;
}
/** Presets visibles en los selectores (el antiguo «SNIPER · predeterminado» queda guardado como respaldo). */
export function visiblePresets(list: CouponPreset[]): CouponPreset[] {
  return list.filter(p => !HIDDEN_PRESETS.has(p.id)).map((p, i) => ({ p, i })).sort((a, b) => presetRank(a.p) - presetRank(b.p) || a.i - b.i).map(x => x.p);
}

/** Agrega los presets iniciales que falten, sin tocar los guardados. Los privados no se crean acá: ver privatePresets.ts. */
export function seedPresets(saved: CouponPreset[]): { presets: CouponPreset[]; changed: boolean } {
  const missing = builtinPresets().filter(b => !saved.some(p => p.id === b.id || foldName(p.name) === foldName(b.name)));
  return missing.length ? { presets: [...missing, ...saved], changed: true } : { presets: saved, changed: false };
}

/** Estado de filtros de un preset (los presets anteriores al catálogo activan los rangos que tenían). */
export function stateOf(p: CouponPreset): FilterState {
  const ranges = Object.fromEntries(Object.entries(p.ranges ?? {}).filter(([k]) => KNOWN.has(k)));
  const legacy = [...Object.keys(ranges), ...(p.allCriteria ? ['c:all'] : [])];
  const active = (p.active ?? legacy).filter(k => KNOWN.has(k));
  return { active: [...new Set(active)], ranges, allCriteria: !!p.allCriteria, atMax: { ...(p.atMax ?? {}) }, universe: p.streakUniverse ?? 'profile' };
}

export function withState(p: CouponPreset, f: FilterState, extra: { sort: SortKey; book: string; hideNoOdds: boolean }): CouponPreset {
  const ranges = Object.fromEntries(Object.entries(f.ranges).filter(([k, r]) => KNOWN.has(k) && hasBound(r)));
  const atMax = Object.fromEntries(Object.entries(f.atMax).filter(([k, v]) => KNOWN.has(k) && v !== 'none'));
  return { ...p, active: f.active.filter(k => KNOWN.has(k)), ranges, allCriteria: f.allCriteria, atMax, streakUniverse: f.universe ?? 'profile', sort: normalizeSort(extra.sort), book: extra.book, hideNoOdds: extra.hideNoOdds };
}

export const sameState = (a: FilterState, b: FilterState) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
function canon(f: FilterState) {
  return {
    active: [...f.active].sort(),
    ranges: Object.entries(f.ranges).filter(([, r]) => hasBound(r)).sort(([a], [b]) => a.localeCompare(b)),
    all: f.allCriteria,
    universe: f.universe ?? 'profile',
    atMax: Object.entries(f.atMax).filter(([, v]) => v !== 'none').sort(([a], [b]) => a.localeCompare(b)),
  };
}

/** Preset nuevo, vacío: ningún control activo (se activan desde «Añadir filtros»). */
export function blankPreset(id: string, name: string): CouponPreset {
  return { id, name, markets: [MK], leagues: [], statFilters: [], minValue: null, sort: 'time', createdAt: new Date().toISOString(), book: 'best', hideNoOdds: false, active: [], ranges: {}, allCriteria: false, atMax: {} };
}
