// Indicador TENDENCIAS ALINEADAS y su ventana: un solo componente para 1 GOL PRIMER TIEMPO y FAVORITOS. No calcula nada: muestra los nombres que recibe.
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';

/** Sin pantalla (pruebas) no hay nada que ubicar. */
const useLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect;
/** Demora para abrir (evita aperturas al pasar) y para cerrar (deja llevar el cursor hasta la ventana; más si quedó lejos del indicador). */
const OPEN_MS = 250, CLOSE_MS = 280, FAR_MS = 600, EDGE = 8, GAP = 4;
type Box = { top: number; bottom: number; left: number };
/**
 * Lugar de la ventana: fuera de la fila del partido, del lado más cercano al indicador, para no tapar sus datos.
 * Si de ese lado no entra, del otro; si no entra en ninguno, dentro de la pantalla. Nunca se sale por los costados.
 */
export function placeTip(badge: Box, row: { top: number; bottom: number }, tip: { width: number; height: number }, view: { width: number; height: number; top: number }): { left: number; top: number } {
  const left = Math.max(EDGE, Math.min(badge.left, view.width - tip.width - EDGE));
  const below = row.bottom + GAP, above = row.top - GAP - tip.height;
  const fits = { below: below + tip.height <= view.height - EDGE, above: above >= view.top + GAP };
  const near = row.bottom - badge.bottom <= badge.top - row.top ? 'below' : 'above', far = near === 'below' ? 'above' : 'below';
  const side = fits[near] ? near : fits[far] ? far : null;
  return { left, top: side === 'below' ? below : side === 'above' ? above : Math.max(EDGE, Math.min(below, view.height - EDGE - tip.height)) };
}

/** Contenido de la ventana. Los mercados son siempre los de la lista recibida, en su orden. */
export function AlignedTip({ names, href, onOpen }: { names: string[]; href: string; onOpen?: (e: MouseEvent) => void }) {
  const one = names.length === 1;
  return (
    <>
      <b className="bp-tip-title">{names.length} {one ? 'TENDENCIA ALINEADA' : 'TENDENCIAS ALINEADAS'}</b>
      <span className="bp-tip-sub">{one ? 'COINCIDENCIA DETECTADA' : 'COINCIDENCIAS DETECTADAS'}</span>
      <ul>{names.map(n => <li key={n}><i aria-hidden="true">✓</i>{n}</li>)}</ul>
      <a className="bp-tip-go" href={href} tabIndex={-1} onClick={onOpen}>ABRIR EVALUACIÓN COMPLETA <span aria-hidden="true">→</span></a>
    </>
  );
}

/** La ventana abierta en la pantalla: abrir otra cierra la anterior. */
let closeCurrent: (() => void) | null = null;

/** Solo aparece con coincidencias confirmadas. La cantidad y los nombres son los de la tarjeta de TENDENCIAS. */
export function AlignedBadge({ names, href, onOpen }: { names: string[] | undefined; href: string; onOpen?: () => void }) {
  const [open, setOpen] = useState(false);
  const badge = useRef<HTMLAnchorElement>(null), tip = useRef<HTMLDivElement>(null);
  const timer = useRef(0), touch = useRef(false), wait = useRef(CLOSE_MS);
  const id = useId();
  const close = useCallback(() => { window.clearTimeout(timer.current); if (closeCurrent === close) closeCurrent = null; setOpen(false); }, []);
  const show = useCallback(() => { window.clearTimeout(timer.current); if (closeCurrent !== close) closeCurrent?.(); closeCurrent = close; setOpen(true); }, [close]);
  const later = (task: () => void, ms: number) => { window.clearTimeout(timer.current); timer.current = window.setTimeout(task, ms); };
  useEffect(() => () => { window.clearTimeout(timer.current); if (closeCurrent === close) closeCurrent = null; }, [close]);

  useLayout(() => {
    if (!open) return;
    const place = () => {
      const a = badge.current, t = tip.current;
      if (!a || !t) return;
      const b = a.getBoundingClientRect(), row = (a.closest('.bp-fav') ?? a.closest('.bp-mrow') ?? a).getBoundingClientRect();
      const top = Math.max(0, a.closest('.bp-table')?.querySelector('.bp-head')?.getBoundingClientRect().bottom ?? 0);
      if (b.bottom < 0 || b.top > window.innerHeight) { close(); return; }
      const p = placeTip(b, { top: row.top, bottom: row.bottom }, { width: t.offsetWidth, height: t.offsetHeight }, { width: document.documentElement.clientWidth, height: window.innerHeight, top });
      wait.current = p.top - b.bottom > 30 || b.top - (p.top + t.offsetHeight) > 30 ? FAR_MS : CLOSE_MS;
      t.style.left = `${p.left}px`; t.style.top = `${p.top}px`;
    };
    place();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    const outside = (e: PointerEvent) => { const n = e.target as Node; if (!badge.current?.contains(n) && !tip.current?.contains(n)) close(); };
    window.addEventListener('scroll', place, { capture: true, passive: true });
    window.addEventListener('resize', place);
    window.addEventListener('keydown', key, true); // antes que el indicador, que no deja pasar sus teclas a la fila
    window.addEventListener('pointerdown', outside, true);
    return () => {
      window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place);
      window.removeEventListener('keydown', key, true); window.removeEventListener('pointerdown', outside, true);
    };
  }, [open, names, close]);

  if (!names?.length) return null;
  const one = names.length === 1;
  const leave = (e: MouseEvent) => { e.stopPropagation(); if (!e.ctrlKey && !e.metaKey && !e.shiftKey) { onOpen?.(); close(); } };
  const host = open ? badge.current?.closest('.studio') : null;
  return (
    <>
      {/* title vacío: sin él, el navegador mostraría la ventana blanca de la tarjeta. */}
      <a ref={badge} className="bp-aligned" href={href} title="" aria-label={`${one ? 'Tendencia alineada' : `${names.length} tendencias alineadas`}: ${names.join(', ')}. Abrir la evaluación completa`}
        aria-describedby={open ? id : undefined}
        onPointerEnter={e => { if (e.pointerType === 'mouse') later(show, OPEN_MS); }} onPointerLeave={e => { if (e.pointerType === 'mouse') later(close, open ? wait.current : 0); }}
        onPointerDown={e => { touch.current = e.pointerType !== 'mouse'; }}
        onFocus={e => { if (e.currentTarget.matches(':focus-visible')) show(); }} onBlur={() => { if (!touch.current) close(); }}
        onClick={e => {
          // Con el dedo no hay cursor: el primer toque muestra las coincidencias; el segundo, o el enlace de la ventana, abre la evaluación.
          const finger = touch.current; touch.current = false;
          if (finger && !open) { e.preventDefault(); e.stopPropagation(); show(); return; }
          leave(e);
        }} onKeyDown={e => e.stopPropagation()}>{one ? 'TENDENCIA ALINEADA' : 'TENDENCIAS ALINEADAS'}</a>
      {host && createPortal(
        <div ref={tip} id={id} role="tooltip" className="bp-tip" onClick={e => e.stopPropagation()} onPointerEnter={() => window.clearTimeout(timer.current)}
          onPointerLeave={e => { if (e.pointerType === 'mouse') later(close, CLOSE_MS); }}><AlignedTip names={names} href={href} onOpen={leave} /></div>, host)}
    </>
  );
}
