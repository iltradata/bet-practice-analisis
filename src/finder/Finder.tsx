// Ventana del buscador (Ctrl + F) de la pestaña abierta: el mismo aspecto y el mismo manejo que la de 1 GOL PRIMER TIEMPO, con sus mismos estilos (.bp-find).
import { useEffect, useRef, useState, type KeyboardEvent as ReactKey } from 'react';
import { PAGE, Search, listed, mark, pageOf, useVersion, wordsOf, type Hit } from './core';
import './finder.css';

const WAIT = 140, WAIT_REMOTE = 350, REVEAL = 12_000;
const MODAL = '.bp-modal-bg,.st-modal-bg';
const rowOf = (id: string) => document.querySelector<HTMLElement>(`[data-find="${CSS.escape(id)}"]`);

/** Lleva la vista hasta el registro apenas esté dibujado, abriendo las secciones que lo contienen. Devuelve cómo dejar de esperar. */
export function reveal(id: string, opened: Set<HTMLDetailsElement>): () => void {
  const until = Date.now() + REVEAL;
  let calm = 0, timer = 0;
  const stop = () => { window.clearTimeout(timer); for (const g of ['wheel', 'touchmove', 'pointerdown']) window.removeEventListener(g, stop); };
  const look = () => {
    const row = rowOf(id);
    if (row) {
      for (let d = row.closest('details') ?? null; d; d = d.parentElement?.closest('details') ?? null) if (!d.open) { d.open = true; opened.add(d); }
      const box = row.getBoundingClientRect(), middle = box.top + box.height / 2, tall = window.innerHeight;
      // Lo que se dibuja recién al acercarse cambia de altura: se ajusta hasta que queda quieto.
      if (middle < tall * .25 || middle > tall * .75) row.scrollIntoView({ block: box.height > tall * .8 ? 'start' : 'center', inline: 'nearest' });
      if (++calm > 6) { stop(); return; }
    }
    if (Date.now() < until) timer = window.setTimeout(look, row ? 60 : 40); else stop();
  };
  for (const g of ['wheel', 'touchmove', 'pointerdown']) window.addEventListener(g, stop, { passive: true });
  look();
  return stop;
}

/** Alguna lista de la vista todavía se está cargando. */
const loading = () => [...document.querySelectorAll('[role="status"]')].some(e => /^\s*(Cargando|Iniciando)/.test(e.textContent ?? '') && e.getClientRects().length > 0);

/** `what`: qué se busca en esta vista, para la ayuda. `active`: si la pestaña está a la vista. */
export function Finder({ what, placeholder = 'Buscar…', active: shown = true }: { what: string; placeholder?: string; active?: boolean }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [list, setList] = useState(true);
  const [gone, setGone] = useState<string | null>(null);
  const [result, setResult] = useState<Search | null>(null);
  const [failed, setFailed] = useState(false);
  const [, redraw] = useState(0);
  const input = useRef<HTMLInputElement>(null), ul = useRef<HTMLUListElement>(null);
  const version = useVersion();
  const typed = wordsOf(query).length > 0, waiting = typed && result?.query !== query && !failed;
  const total = result?.total ?? 0, at = Math.min(active, Math.max(0, total - 1)), from = pageOf(at);
  /** Lo que hay que deshacer al cerrar. */
  const trip = useRef({ y: null as number | null, last: null as string | null, opened: new Set<HTMLDetailsElement>(), stop: () => {}, enter: 0, turn: 0 });

  const back = () => {
    const t = trip.current, was = t.last, y = t.y;
    t.stop(); t.turn++; t.enter = 0;
    mark(null);
    for (const s of listed()) s.reset?.();
    for (const d of t.opened) d.open = false;
    t.opened.clear(); t.y = null; t.last = null;
    // Si el registro estaba en un tramo que se cierra, la pantalla vuelve a donde estaba antes de buscar.
    if (was != null && y != null) window.setTimeout(() => { const row = rowOf(was); if (!row || !row.getClientRects().length) window.scrollTo({ top: y }); }, 60);
  };
  const close = () => { setOpen(false); setQuery(''); setActive(0); setGone(null); setList(true); setResult(null); setFailed(false); back(); };
  const type = (q: string) => { trip.current.enter = 0; trip.current.turn++; setQuery(q); setActive(0); setGone(null); setList(true); setFailed(false); };
  const clear = () => { back(); type(''); setResult(null); input.current?.focus(); };
  const goTo = async (i: number, search = result) => {
    if (!search?.total) return;
    const t = trip.current, turn = ++t.turn;
    setActive(i); setList(false);
    input.current?.focus({ preventScroll: true });
    try { if (!search.peek(i)) await search.load(i, i + 1); } catch { setFailed(true); return; }
    const got = search.peek(i);
    if (!got || turn !== t.turn) return;
    t.y ??= window.scrollY;
    t.stop();
    setGone(got.hit.id);
    t.last = got.hit.id;
    mark(got.hit.id);
    try { await got.source.go(got.hit); } catch { setFailed(true); return; }
    if (turn === t.turn) t.stop = reveal(got.hit.id, t.opened);
  };

  // Busca un momento después de la última tecla. También vuelve a buscar si cambian los filtros o llegan más datos.
  useEffect(() => {
    if (!open || !typed) return;
    let alive = true;
    const t = window.setTimeout(() => {
      new Search(query).start(listed()).then(s => {
        if (!alive) return;
        setResult(s); setFailed(false);
        const step = trip.current.enter;
        trip.current.enter = 0;
        if (step) void goTo(step > 0 ? 0 : s.total - 1, s);
      }, () => { if (alive) setFailed(true); });
    }, listed().some(s => s.remote) ? WAIT_REMOTE : WAIT);
    return () => { alive = false; window.clearTimeout(t); };
  }, [open, query, typed, version]); // eslint-disable-line react-hooks/exhaustive-deps
  // Una lista que termina de cargar sin ningún registro no avisa: se vuelve a mirar hasta que deje de cargar.
  useEffect(() => {
    if (!open || !result || result.total || !loading()) return;
    const t = window.setInterval(() => { redraw(n => n + 1); if (!loading()) window.clearInterval(t); }, 400);
    return () => window.clearInterval(t);
  }, [open, result]);
  useEffect(() => {
    if (!open || !result) return;
    let alive = true;
    result.load(from, from + PAGE).then(more => { if (alive && more) redraw(n => n + 1); }, () => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [open, result, from]);

  // Ctrl + F (Cmd + F en Mac) abre este buscador. Con él ya abierto, o con una ventana delante, la combinación queda para el navegador.
  const shortcut = useRef<(e: KeyboardEvent) => void>(() => undefined);
  shortcut.current = e => {
    if (!shown) return;
    const modal = !!document.querySelector(MODAL);
    if (e.key.toLowerCase() === 'f' && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
      if (modal) return;
      if (open) { close(); return; }
      e.preventDefault();
      setOpen(true);
    } else if (e.key === 'Escape' && open && !modal) { e.preventDefault(); e.stopPropagation(); close(); }
  };
  const last = useRef(close);
  last.current = close;
  useEffect(() => {
    const on = (e: KeyboardEvent) => shortcut.current(e), ask = () => setOpen(true);
    window.addEventListener('keydown', on, true);
    window.addEventListener(OPEN, ask);
    return () => { window.removeEventListener('keydown', on, true); window.removeEventListener(OPEN, ask); trip.current.stop(); mark(null); };
  }, []);
  useEffect(() => { if (!shown) last.current(); }, [shown]);
  useEffect(() => { if (open) input.current?.focus(); }, [open]);
  useEffect(() => { ul.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [at, list, result]);

  if (!open || !shown) return null;
  const move = (d: number) => { if (total) { setList(true); setActive((at + d + total) % total); } };
  const step = (d: number) => { if (total) void goTo((at + d + total) % total); };
  const keys = (e: ReactKey) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (waiting) { trip.current.enter = e.shiftKey ? -1 : 1; return; }
      if (!total) return;
      // Primer Enter: va al resultado marcado. Los siguientes recorren los demás.
      if (gone != null && gone === result?.peek(at)?.hit.id) step(e.shiftKey ? -1 : 1); else void goTo(at);
    }
  };
  const page = Array.from({ length: Math.min(PAGE, Math.max(0, total - from)) }, (_, i) => result?.peek(from + i)?.hit).filter((h): h is Hit => !!h);
  const none = typed && !waiting && !failed && !total, wait = none && loading();
  return (
    <div className="bp-find" role="search" aria-label="Buscar en esta vista" aria-busy={waiting}>
      <div className="bp-find-bar">
        <input ref={input} value={query} onChange={e => type(e.target.value)} onKeyDown={keys} onClick={() => setList(true)} placeholder={placeholder} aria-label="Buscar en esta vista"
          role="combobox" aria-expanded={list && total > 0} aria-controls="bp-find-list" aria-activedescendant={list && page.length ? `bp-find-${at}` : undefined} autoComplete="off" spellCheck={false} maxLength={80} />
        <span className="bp-find-n" role="status">{typed ? (total ? `${at + 1} de ${total}` : waiting || wait ? '…' : '0') : ''}</span>
        {query && <button type="button" onClick={clear} title="Limpiar la búsqueda">Limpiar</button>}
        <button type="button" disabled={!total} onClick={() => step(-1)} aria-label="Resultado anterior" title="Resultado anterior (Mayús + Enter)">↑</button>
        <button type="button" disabled={!total} onClick={() => step(1)} aria-label="Resultado siguiente" title="Resultado siguiente (Enter)">↓</button>
        <button type="button" onClick={close} aria-label="Cerrar el buscador" title="Cerrar (Esc)">✕</button>
      </div>
      {list && typed && page.length > 0 && (
        <ul id="bp-find-list" role="listbox" aria-label="Resultados" ref={ul}>
          {page.map((h, i) => (
            <li key={`${from + i}:${h.id}`} id={`bp-find-${from + i}`} role="option" aria-selected={from + i === at} onMouseDown={e => e.preventDefault()} onClick={() => void goTo(from + i)}>
              <span className="p" title="Puesto en la lista">{h.place}</span>
              <span className="t"><b>{h.title}{h.vs && <> <i>vs</i> {h.vs}</>}</b>{h.note && <small>{h.note}</small>}</span>
              <span className="h">{h.right}</span>
            </li>
          ))}
        </ul>
      )}
      {list && typed && total > PAGE && <p>Resultados {from + 1} a {Math.min(total, from + PAGE)} de {total}. Seguí escribiendo o usá las flechas.</p>}
      {!typed && <p>Busca {what}, también en lo que no está a la vista. No consulta a ningún proveedor. Ctrl + F otra vez abre el del navegador.</p>}
      {failed && <p className="out">No se pudo completar la búsqueda. Seguí escribiendo para probar de nuevo.</p>}
      {wait && <p>La lista todavía se está cargando. La búsqueda se completa sola.</p>}
      {none && !wait && <p>SIN RESULTADOS{result?.outside ? '' : ' en esta vista'}.</p>}
      {typed && !waiting && !!result?.outside && (list || !total) && <p className="out">{result.outside} {result.outside === 1 ? 'coincidencia queda' : 'coincidencias quedan'} fuera por los filtros activos.</p>}
    </div>
  );
}
/** Abre el buscador desde afuera (la página que contiene a RADAR). */
export const OPEN = 'bp-buscar';
