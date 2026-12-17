// Ventana del buscador de partidos. Vive aparte de la tabla: escribir no vuelve a dibujar las filas.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKey } from 'react';
import { PAGE, findMatches, pageOf, type Findable } from '../matchFinder';

export interface FindItem extends Findable { place: number; time: string; league: string }

export function MatchFinder({ items, hidden, onGo, onClose }: {
  /** Partidos de la tabla, con sus filtros y su orden. */ items: FindItem[];
  /** Partidos de la fecha que los filtros dejaron fuera: solo se cuentan. */ hidden: Findable[];
  onGo: (id: number) => void; onClose: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [listed, setListed] = useState(true);
  const [gone, setGone] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const found = useMemo(() => (open ? findMatches(items, query) : []), [open, items, query]);
  const out = useMemo(() => (open ? findMatches(hidden, query).length : 0), [open, hidden, query]);
  const at = Math.min(active, Math.max(0, found.length - 1));
  const typed = query.trim() !== '';

  const close = () => { setOpen(false); setQuery(''); setActive(0); setGone(null); setListed(true); onClose(); };
  const type = (q: string) => { setQuery(q); setActive(0); setGone(null); setListed(true); };
  const goTo = (i: number) => { const m = found[i]; if (!m) return; setActive(i); setGone(m.id); setListed(false); onGo(m.id); input.current?.focus({ preventScroll: true }); };

  // Ctrl + F abre este buscador. Con él ya abierto, o con una ventana delante, la combinación queda para el navegador.
  const shortcut = useRef<(e: KeyboardEvent) => void>(() => undefined);
  shortcut.current = e => {
    const modal = !!document.querySelector('.bp-modal-bg,.st-modal-bg');
    if (e.key.toLowerCase() === 'f' && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
      if (modal) return;
      if (open) { close(); return; }
      e.preventDefault();
      setOpen(true);
    } else if (e.key === 'Escape' && open && !modal) { e.preventDefault(); close(); }
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => shortcut.current(e);
    window.addEventListener('keydown', on, true);
    return () => window.removeEventListener('keydown', on, true);
  }, []);
  useEffect(() => { if (open) input.current?.focus(); }, [open]);
  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [at, listed, query]);

  if (!open) return null;
  const move = (d: number) => { if (found.length) { setListed(true); setActive((at + d + found.length) % found.length); } };
  const step = (d: number) => goTo((at + d + found.length) % found.length);
  const keys = (e: ReactKey) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (!found.length) return;
      // Primer Enter: va al resultado marcado. Los siguientes recorren los demás.
      if (gone === found[at].id) step(e.shiftKey ? -1 : 1); else goTo(at);
    }
  };
  const from = pageOf(at);
  return (
    <div className="bp-find" role="search" aria-label="Buscar partidos de la fecha">
      <div className="bp-find-bar">
        <input ref={input} value={query} onChange={e => type(e.target.value)} onKeyDown={keys} onClick={() => setListed(true)} placeholder="Buscar equipo…" aria-label="Buscar equipo"
          role="combobox" aria-expanded={listed && found.length > 0} aria-controls="bp-find-list" aria-activedescendant={listed && found.length ? `bp-find-${found[at].id}` : undefined} autoComplete="off" spellCheck={false} />
        <span className="bp-find-n" role="status">{typed ? (found.length ? `${at + 1} de ${found.length}` : '0') : ''}</span>
        {typed && <button type="button" onClick={() => { type(''); input.current?.focus(); }} title="Limpiar la búsqueda">Limpiar</button>}
        <button type="button" disabled={!found.length} onClick={() => step(-1)} aria-label="Resultado anterior" title="Resultado anterior (Mayús + Enter)">↑</button>
        <button type="button" disabled={!found.length} onClick={() => step(1)} aria-label="Resultado siguiente" title="Resultado siguiente (Enter)">↓</button>
        <button type="button" onClick={close} aria-label="Cerrar el buscador" title="Cerrar (Esc)">✕</button>
      </div>
      {listed && found.length > 0 && (
        <ul id="bp-find-list" role="listbox" aria-label="Resultados" ref={list}>
          {found.slice(from, from + PAGE).map((m, i) => (
            <li key={m.id} id={`bp-find-${m.id}`} role="option" aria-selected={from + i === at} onMouseDown={e => e.preventDefault()} onClick={() => goTo(from + i)}>
              <span className="p" title="Puesto en la tabla">{m.place}</span>
              <span className="t"><b>{m.home} <i>vs</i> {m.away}</b><small>{m.league}</small></span>
              <span className="h">{m.time}</span>
            </li>
          ))}
        </ul>
      )}
      {listed && found.length > PAGE && <p>Resultados {from + 1} a {Math.min(found.length, from + PAGE)} de {found.length}. Seguí escribiendo o usá las flechas.</p>}
      {!typed && <p>Busca en los {items.length} partidos de la tabla, también en los que no están a la vista. Ctrl + F otra vez abre el del navegador.</p>}
      {typed && !found.length && !out && <p>Ningún equipo de esta fecha coincide.</p>}
      {out > 0 && (listed || !found.length) && <p className="out">{out} {out === 1 ? 'coincidencia queda' : 'coincidencias quedan'} fuera por los filtros activos.</p>}
    </div>
  );
}
