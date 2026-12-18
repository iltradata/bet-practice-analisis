// Estado de navegación de TENDENCIAS en la dirección: sección, fechas, filtros, partido y vista.
// Leer y escribir son funciones puras: recargar o compartir el enlace reconstruye la misma pantalla.
import { shiftDate } from '../studio/ui';
import { CONDITIONS, DEFAULT_WINDOW, WINDOWS, type Condition, type Window } from './model';
import { FAMILIES, LINES, type Dir } from './ranking';
import { MINS, PER_PAGE, RANK_DEFAULT, type RankState } from './Rankings';
import { VIEWS, type View } from './views';

export type Section = 'partidos' | 'rankings';
export type Universe = 'competition' | 'all';
export type Nav = {
  sec: Section;
  /** Fecha de la lista de partidos y fecha de la clasificación: cada sección guarda la suya. */
  date: string; rdate: string;
  q: string; combo: string;
  /** Partido abierto y el día en que se juega (puede no ser el de la lista, si se abrió desde el ranking). */
  fixture: number | null; fday: string | null;
  view: View | null; size: Window; cond: Condition; data: Universe;
  rank: RankState;
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const day = (v: string | null) => (v && DAY.test(v) ? v : null);
/** Devuelve el valor solo si es una de las opciones válidas. */
const pick = <T extends string | number>(v: string | null, ok: readonly T[], map: (s: string) => string | number = s => s): T | null => {
  if (v == null || v === '') return null;
  const x = map(v);
  return ok.find(o => o === x) ?? null;
};
const int = (v: string | null) => (v && /^\d+$/.test(v) ? Number(v) : null);
const flag = (v: string | null, base: boolean) => (v === '1' ? true : v === '0' ? false : base);
/** Partidos del día admite fechas futuras con lista guardada (hasta dos semanas); el ranking general, hasta hoy. */
export const DAY_AHEAD = 14;
export const maxRankDate = (sub: RankState['sub'], today: string) => (sub === 'general' ? today : shiftDate(today, DAY_AHEAD));

export function readNav(query: URLSearchParams, today: string): Nav {
  const g = (k: string) => query.get(k);
  const rdate = day(g('rdate'));
  const fixture = int(g('fixture'));
  const date = day(g('date')) ?? today;
  const sub: RankState['sub'] = g('rver') === 'general' ? 'general' : 'dia';
  return {
    sec: g('ver') === 'rankings' ? 'rankings' : 'partidos',
    date,
    rdate: rdate && rdate <= maxRankDate(sub, today) ? rdate : today,
    q: g('q') ?? '',
    combo: g('combo') ?? '',
    fixture,
    fday: fixture ? day(g('fday')) ?? date : null,
    view: pick(g('vista'), VIEWS.map(v => v[0])),
    size: pick(g('n'), WINDOWS, Number) ?? DEFAULT_WINDOW,
    cond: pick(g('cond'), CONDITIONS.map(c => c[0])) ?? 'all',
    data: g('datos') === 'todas' ? 'all' : 'competition',
    rank: {
      sub,
      family: pick(g('rm'), FAMILIES.map(f => f.id)) ?? RANK_DEFAULT.family,
      line: pick(g('rl'), LINES, Number) ?? RANK_DEFAULT.line,
      dir: pick<Dir>(g('rs'), ['over', 'under']) ?? RANK_DEFAULT.dir,
      size: pick(g('rn'), WINDOWS, Number) ?? RANK_DEFAULT.size,
      league: int(g('rliga')),
      min: pick(g('rmin'), MINS, Number) ?? RANK_DEFAULT.min,
      full: flag(g('rcompleta'), RANK_DEFAULT.full),
      aligned: flag(g('ralineado'), RANK_DEFAULT.aligned),
      only: flag(g('rsolo'), RANK_DEFAULT.only),
      q: g('rq') ?? '',
      per: pick(g('rpor'), PER_PAGE, Number) ?? RANK_DEFAULT.per,
      page: int(g('rpag')) ?? 0,
    },
  };
}

/** Solo escribe lo que difiere del valor inicial, para que el enlace sea corto. */
export function writeNav(n: Nav, today: string): string {
  const q = new URLSearchParams();
  const put = (k: string, v: string | number | null, base: string | number | null) => { if (v != null && v !== '' && v !== base) q.set(k, String(v)); };
  if (n.sec === 'rankings') q.set('ver', 'rankings');
  q.set('date', n.date);
  put('rdate', n.rdate, today);
  put('q', n.q, '');
  put('combo', n.combo, '');
  if (n.fixture) {
    q.set('fixture', String(n.fixture));
    put('fday', n.fday, n.date);
    put('vista', n.view, null);
    put('n', n.size, DEFAULT_WINDOW);
    put('cond', n.cond, 'all');
    put('datos', n.data === 'all' ? 'todas' : null, null);
  }
  const r = n.rank, d = RANK_DEFAULT;
  put('rver', r.sub, d.sub);
  put('rm', r.family, d.family); put('rl', r.line, d.line); put('rs', r.dir, d.dir); put('rn', r.size, d.size);
  put('rliga', r.league, d.league); put('rmin', r.min, d.min);
  put('rcompleta', r.full === d.full ? null : r.full ? '1' : '0', null);
  put('ralineado', r.aligned === d.aligned ? null : r.aligned ? '1' : '0', null);
  put('rsolo', r.only === d.only ? null : r.only ? '1' : '0', null);
  put('rq', r.q, d.q); put('rpor', r.per, d.per); put('rpag', r.page, d.page);
  return q.toString();
}

/** Abrir o cerrar un partido, cambiar de sección o de vista agrega un paso al historial; lo demás lo reemplaza. */
export function isStep(prev: Nav, next: Nav): boolean {
  return prev.sec !== next.sec || prev.fixture !== next.fixture || (next.fixture != null && prev.view !== next.view);
}

export const queryOf = (hash: string) => new URLSearchParams(hash.replace(/^#\/?/, '').split('?')[1] ?? '');
