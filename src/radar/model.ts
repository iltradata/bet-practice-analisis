// RADAR DE CUOTAS: forma normalizada de los datos. No calcula nada: las comparaciones llegan hechas del servidor (services/odds_errors),
// que todavía no entrega cuota justa ni EV, y todo valor que falte es null (en pantalla «—»). No comparte nada con los cálculos de las demás pestañas.

export const TABS = [
  ['top', 'TOP VALUE BETS DEL DÍA'], ['precio', 'ERRORES DE PRECIO'], ['linea', 'ERRORES DE LÍNEA'], ['desactualizadas', 'DESACTUALIZADAS'], ['partido', 'MERCADOS DE PARTIDO'], ['historial', 'HISTORIAL Y AUDITORÍA'],
] as const;
export type Tab = (typeof TABS)[number][0];
export const VIEWS = [
  ['linea', 'ERRORES DE LÍNEA', 'Casas con una línea principal distinta a la del resto para el mismo jugador y mercado.'],
  ['precio', 'ERRORES DE PRECIO', 'Casas que pagan más que la referencia del mercado por la misma línea y selección. Es una diferencia, no una apuesta de valor.'],
  ['desactualizadas', 'DESACTUALIZADAS', 'Casas cuya hora quedó atrás después de un movimiento del mercado. Una cuota que solo se mantuvo estable no entra acá.'],
] as const;
export type View = (typeof VIEWS)[number][0];

/** Solo mercados de jugador, en orden de prioridad. */
export const MARKETS = [
  ['remates', 'Remates totales'],
  ['remates-arco', 'Remates al arco'],
  ['asistencias', 'Asistencias'],
  ['faltas', 'Faltas cometidas'],
  ['tarjetas', 'Tarjetas'],
  ['pases', 'Pases'],
  ['roja', 'Tarjeta roja'],
] as const;
export type MarketId = (typeof MARKETS)[number][0];
export const marketName = (id: MarketId) => MARKETS.find(m => m[0] === id)![1];

export type Period = 'partido' | '1t' | '2t';
export const PERIODS: Record<Period, string> = { partido: 'Partido completo', '1t': '1.er tiempo', '2t': '2.º tiempo' };
export type Side = 'over' | 'under';

export type EventRef = { id: string; competition: string; home: string; away: string; kickoff: string };
/** `confirmada`: mismo nombre completo, equipo y partido en los dos proveedores. `id` sigue en null hasta que haya un identificador. */
export type Identity = 'confirmada' | 'probable' | 'ambigua' | 'sin-correspondencia';
export type PlayerRef = { id: string | null; name: string; team: string | null; identity: Identity };
/** `platform`: quién opera la tecnología, con fuente pública. `group`: casas que publican las mismas cuotas; es un hecho sobre los precios, no prueba
 * quién los provee. Dos casas del mismo grupo no son dos confirmaciones, y dos grupos distintos tampoco prueban independencia. null = no se sabe. */
export type House = { id: string; name: string; jurisdiction: string; colombian: boolean; platform: string | null; group?: string | null };
/** Reglas de liquidación. `key` identifica un conjunto de reglas ya revisado; dos cuotas son equivalentes solo con la misma clave. */
export type Rules = { key: string; summary: string };

export type Quote = {
  event: EventRef; player: PlayerRef; market: MarketId; period: Period;
  line: number | null; side: Side; odds: number | null;
  house: House;
  /** Hora que informa la casa y hora en que el proveedor la leyó. */
  sourceAt: string | null; capturedAt: string | null;
  /** Último cambio de precio, si el proveedor lo informa. Una cuota quieta sigue vigente: no es la hora de la lectura. */
  changedAt?: string | null;
  /** Límite de apuesta que publica la casa. */
  limit?: number | null;
  /** Proveedores que trajeron este precio. Dos proveedores con la misma casa son un solo precio. */
  providers?: string[];
  available: boolean | null;
  rules: Rules | null;
};

/** El servidor no envía las comparaciones «no comparable»: solo informa cuántas descartó. */
export type Comparability = 'comparable' | 'con-reservas';
type Base = { id: string; event: EventRef; player: PlayerRef; market: MarketId; period: Period; comparability: Comparability; reasons: string[] };
export type LineError = Base & { kind: 'linea'; offered: Quote; quotes: Quote[]; consensusLine: number | null; /** La línea del resto en la misma casa. */ alternativeOdds: number | null; probability: number | null; ev: number | null };
export type PriceError = Base & { kind: 'precio'; offered: Quote; quotes: Quote[]; /** Mediana de los demás grupos de precio. No es una cuota justa: incluye el margen de las casas. */ referenceOdds: number | null; implied: number | null; fairProbability: number | null; fairOdds: number | null; ev: number | null };
export type MarketStatus = 'abierto' | 'suspendido' | 'cerrado';
export type StaleQuote = Base & {
  kind: 'desactualizada'; offered: Quote; quotes: Quote[];
  previousLine: number | null; previousOdds: number | null; consensusLine: number | null; consensusOdds: number | null;
  /** Hora de la primera casa que se movió. Sin este dato no se puede llamar desactualizada a una cuota. */
  marketMovedAt: string; status: MarketStatus | null;
};
export type Opportunity = LineError | PriceError | StaleQuote;
export const viewOf = (o: Opportunity): View => (o.kind === 'desactualizada' ? 'desactualizadas' : o.kind);

const plain = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// ---------- equivalencia ----------
export type Check = { label: string; state: 'ok' | 'no' | 'sin-dato'; note?: string };
const state = (same: (boolean | null)[]): Check['state'] => (same.includes(false) ? 'no' : !same.length || same.includes(null) ? 'sin-dato' : 'ok');
const eq = <T,>(a: T | null | undefined, b: T | null | undefined) => (a == null || b == null ? null : a === b);

const near = (a: string | null, b: string | null) => (a && b ? Math.abs(Date.parse(a) - Date.parse(b)) <= 600_000 : null);

/** Qué está confirmado entre la cuota señalada y las de referencia. En los errores de línea, la línea difiere a propósito y no se exige. */
export function checks(o: Opportunity): Check[] {
  const refs = o.quotes.filter(q => q.house.id !== o.offered.house.id), a = o.offered;
  const all = (f: (q: Quote) => boolean | null) => state(refs.map(f));
  return [
    { label: 'Mismo partido', state: all(q => eq(a.event.id, q.event.id)) },
    { label: 'Mismo jugador', ...(refs.length && [a, ...refs].every(q => q.player.identity === 'confirmada' && plain(q.player.name) === plain(a.player.name)) ? { state: 'ok' as const, note: 'nombre, equipo y partido' } : { state: 'sin-dato' as const }) },
    { label: 'Mismo mercado', state: all(q => a.market === q.market) },
    { label: 'Mismo período', state: all(q => a.period === q.period) },
    ...(o.kind === 'precio' ? [{ label: 'Misma línea', state: all(q => eq(a.line, q.line)) }, { label: 'Misma selección', state: all(q => a.side === q.side) }, { label: 'Horas próximas', state: all(q => near(a.sourceAt, q.sourceAt)) }] : []),
    { label: 'Mismas reglas', state: all(q => eq(a.rules?.key, q.rules?.key)) },
  ];
}

/** Grupos de precio distintos al de la casa señalada. Los desconocidos no se cuentan. */
export function priceGroups(o: Opportunity): number {
  return new Set(o.quotes.map(q => q.house.group).filter(g => g != null && g !== o.offered.house.group)).size;
}

// ---------- filtros ----------
export type Filters = { competition: string; event: string; player: string; market: '' | MarketId; colombian: string; international: string };
export const NO_FILTERS: Filters = { competition: '', event: '', player: '', market: '', colombian: '', international: '' };
export const activeFilters = (f: Filters) => Object.values(f).filter(v => v.trim()).length;

const housesOf = (o: Opportunity) => [o.offered, ...o.quotes].map(q => q.house);

export function applyFilters(list: Opportunity[], f: Filters): Opportunity[] {
  const player = plain(f.player);
  return list.filter(o => (!f.competition || o.event.competition === f.competition) && (!f.event || o.event.id === f.event)
    && (!player || plain(o.player.name).includes(player)) && (!f.market || o.market === f.market)
    && [f.colombian, f.international].every(id => !id || housesOf(o).some(h => h.id === id)));
}

export type Option = { id: string; label: string };
const options = (pairs: [string, string][]): Option[] => [...new Map(pairs)].map(([id, label]) => ({ id, label })).sort((a, b) => a.label.localeCompare(b.label, 'es'));
/** Las opciones salen de los datos recibidos: sin datos, no hay opciones. Los partidos dependen de la competición elegida. */
export function filterOptions(list: Opportunity[], competition: string) {
  const houses = list.flatMap(housesOf);
  return {
    competitions: options(list.map(o => [o.event.competition, o.event.competition])),
    events: options(list.filter(o => !competition || o.event.competition === competition).map(o => [o.event.id, `${o.event.home} – ${o.event.away}`])),
    colombian: options(houses.filter(h => h.colombian).map(h => [h.id, h.name])),
    international: options(houses.filter(h => !h.colombian).map(h => [h.id, h.name])),
  };
}
