// Buscador de la pestaña abierta (Ctrl + F). Módulo independiente: no usa ni modifica el de 1 GOL PRIMER TIEMPO, que sirvió de modelo.
// Cada vista registra sus listas; este archivo busca, cuenta y recuerda cuál está marcada. No consulta a ningún proveedor ni cambia filtros u orden.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

/** Letras que la descomposición Unicode no separa de su base (Brøndby, Łódź, Fußball…). */
const LETTERS: Record<string, string> = { ø: 'o', ł: 'l', đ: 'd', ð: 'd', ß: 'ss', æ: 'ae', œ: 'oe', ı: 'i', þ: 'th' };
export const plain = (s: string): string => s.toLowerCase().replace(/[øłđðßæœıþ]/g, c => LETTERS[c])
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const wordsOf = (query: string): string[] => plain(query).split(' ').filter(w => w && w !== 'vs');

export type Field = string | number | null | undefined;
/** Los campos de un registro listos para buscar, también sin espacios: «alahli» encuentra «Al-Ahli». */
export function blob(fields: Field[]): string {
  const texts = fields.filter(f => f != null && f !== '').map(f => plain(String(f)));
  return [...texts, ...texts.filter(t => t.includes(' ')).map(t => t.replace(/ /g, ''))].join(' | ');
}

/** Resultados que se piden y se dibujan a la vez; el resto se alcanza con las flechas. */
export const PAGE = 30;
export const pageOf = (index: number): number => Math.floor(Math.max(0, index) / PAGE) * PAGE;

/** `id`: el mismo que lleva la fila en `data-find`. `vs`: segundo equipo, cuando el registro es un partido. */
export type Hit = { id: string; place: string | number; title: string; vs?: string; note?: string; right?: string; /** Lo que la vista necesita para llegar a él. */ to?: unknown };
export type Found = { total: number; hits: Hit[] };
export type Source = {
  /** Coincidencias desde la número `from`, con el orden de la vista. */ search: (query: string, from: number) => Found | Promise<Found>;
  /** Deja el registro dibujado: cambia de página, abre la sección o trae su tramo. */ go: (hit: Hit) => void | Promise<unknown>;
  /** Al cerrar: la vista vuelve a quedar como estaba. */ reset?: () => void;
  /** Coincidencias que los filtros activos dejan fuera. */ outside?: (query: string) => number;
  /** Lugar entre las listas de la misma vista. */ order?: number;
  /** La búsqueda la hace el servidor: se espera un poco más entre letras. */ remote?: boolean;
};

// ---------- listas registradas y registro marcado ----------
const sources = new Map<symbol, { current: Source }>();
let version = 0, marked: string | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach(l => l());
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const listed = (): Source[] => [...sources.values()].map(s => s.current).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
export const useVersion = () => useSyncExternalStore(subscribe, () => version, () => 0);
export const mark = (id: string | null) => { if (marked !== id) { marked = id; tell(); } };
/** Atributos de una fila que se puede encontrar. */
export function useMark(id: string | null | undefined): { 'data-find'?: string; 'data-found'?: true } {
  const on = useSyncExternalStore(subscribe, () => id != null && marked === id, () => false);
  return id == null ? {} : { 'data-find': id, ...(on && { 'data-found': true as const }) };
}
/** Registra una lista. `stamp`: cambia cuando cambia lo que se puede encontrar (datos, filtros u orden). */
export function useSource(source: Source | null, stamp: unknown): void {
  const last = useRef(source as Source), on = source != null;
  if (source) last.current = source;
  useEffect(() => {
    if (!on) return;
    const key = Symbol();
    sources.set(key, last); version++; tell();
    return () => { sources.delete(key); version++; tell(); };
  }, [on, stamp]);
}

/** Una lista que la página ya tiene completa, aunque dibuje solo una parte. El índice se arma la primera vez que se busca. */
export function useList<T>({ items, fields, hit, go, reset, hidden, order }: {
  items: readonly T[]; fields: (item: T, index: number) => Field[]; hit: (item: T, index: number) => Hit;
  go?: (index: number, item: T) => void; reset?: () => void; /** Registros que los filtros dejan fuera: solo se cuentan. */ hidden?: readonly T[]; order?: number;
}): void {
  const make = useRef(fields);
  make.current = fields;
  const index = useMemo(() => lazy(() => items.map((x, i) => make.current(x, i)).map(blob)), [items]);
  const out = useMemo(() => lazy(() => (hidden ?? []).map((x, i) => make.current(x, i)).map(blob)), [hidden]);
  const memo = useRef<{ index: unknown; query: string; at: number[] } | null>(null);
  useSource(items.length || hidden?.length ? {
    search: (query, from) => {
      if (memo.current?.index !== index || memo.current.query !== query) memo.current = { index, query, at: matching(index(), query) };
      const at = memo.current.at;
      return { total: at.length, hits: at.slice(from, from + PAGE).map(i => ({ ...hit(items[i], i), to: i })) };
    },
    go: h => go?.(h.to as number, items[h.to as number]), reset, order, outside: query => matching(out(), query).length,
  } : null, index);
}
const lazy = <T,>(make: () => T) => { let done: { value: T } | null = null; return () => (done ??= { value: make() }).value; };
export function matching(texts: string[], query: string): number[] {
  const words = wordsOf(query), out: number[] = [];
  if (words.length) texts.forEach((t, i) => { if (words.every(w => t.includes(w))) out.push(i); });
  return out;
}

// ---------- tramo extra ----------
/** Filas que acompañan al registro buscado cuando está detrás de «Ver más». */
export const AROUND = 3;
/** Tramo de la lista que muestra el puesto `index` sin cargar las filas intermedias. null: ya está entre las primeras `limit`. */
export function extraRange(length: number, limit: number, index: number | null): { from: number; to: number } | null {
  if (index == null || index < limit || index >= length) return null;
  return { from: Math.max(limit, index - AROUND), to: Math.min(length, index + AROUND + 1) };
}
/** Para una lista con «Ver más»: qué puesto se buscó y las filas que hay que dibujar además de las primeras. */
export function useExtra(length: number, limit: number) {
  const [index, setIndex] = useState<number | null>(null);
  return { extra: extraRange(length, limit, index), go: setIndex, reset: () => setIndex(null) };
}

// ---------- una búsqueda ----------
/** Reúne las listas de la vista como si fueran una sola y pide cada tramo una vez. */
export class Search {
  total = 0; outside = 0;
  private parts: { source: Source; from: number; total: number; pages: Map<number, Hit[] | Promise<unknown>> }[] = [];
  constructor(readonly query: string) {}
  async start(from: Source[]): Promise<this> {
    const first = await Promise.all(from.map(s => s.search(this.query, 0)));
    first.forEach((f, i) => { this.parts.push({ source: from[i], from: this.total, total: f.total, pages: new Map([[0, f.hits]]) }); this.total += f.total; });
    this.outside = from.reduce((n, s) => n + (s.outside?.(this.query) ?? 0), 0);
    return this;
  }
  private spot(index: number) {
    const part = this.parts.find(p => index >= p.from && index < p.from + p.total);
    return part && { part, page: pageOf(index - part.from), local: index - part.from };
  }
  peek(index: number): { source: Source; hit: Hit } | null {
    const s = this.spot(index), page = s?.part.pages.get(s.page), hit = s && Array.isArray(page) ? page[s.local - s.page] : undefined;
    return s && hit ? { source: s.part.source, hit } : null;
  }
  /** Trae lo que falte entre dos puestos. Devuelve si trajo algo. */
  async load(from: number, to: number): Promise<boolean> {
    const wait = new Set<Promise<unknown>>();
    for (let i = from; i < Math.min(to, this.total); i++) {
      const s = this.spot(i);
      if (!s) continue;
      let page = s.part.pages.get(s.page);
      if (!page) {
        const { pages, source } = s.part, at = s.page;
        page = Promise.resolve(source.search(this.query, at)).then(f => pages.set(at, f.hits), e => { pages.delete(at); throw e; });
        pages.set(at, page);
      }
      if (!Array.isArray(page)) wait.add(page);
    }
    await Promise.all(wait);
    return wait.size > 0;
  }
}
