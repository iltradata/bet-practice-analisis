// RADAR DE CUOTAS dentro de BET PRACTICE: muestra RADAR PERSONAL, que tiene su propio servidor, sus datos y su ingreso.
// Esta página no recibe claves, sesiones ni cuotas: solo un aviso de que RADAR ya se ve.
import { useEffect, useRef, useState } from 'react';
import './radarIntegrado.css';

export const RADAR_ORIGIN: string = import.meta.env.VITE_RADAR_ORIGIN ?? 'https://radar-personal-production-29f9f391.up.railway.app';
/** El servidor se apaga sin uso y tarda en despertar: se vuelve a cargar la página (nunca un análisis) antes de avisar que falló. */
export const TRIES = 3, PATIENCE = 15_000;

/** El único mensaje aceptado: el aviso de RADAR, desde su dirección exacta y desde este marco. */
export function isReady(e: Pick<MessageEvent, 'origin' | 'source' | 'data'>, frame: unknown): boolean {
  const d = e.data as { source?: unknown; type?: unknown } | null;
  return !!frame && e.origin === RADAR_ORIGIN && e.source === frame && typeof d === 'object' && d !== null && d.source === 'radar-personal' && d.type === 'listo';
}

/** `shown`: la pestaña está a la vista. Al cambiar de pestaña queda oculto y conserva lo que se estaba mirando. */
export function RadarIntegrado({ shown }: { shown: boolean }) {
  const [load, setLoad] = useState(1), [state, setState] = useState<'cargando' | 'listo' | 'error'>('cargando');
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const on = (e: MessageEvent) => { if (isReady(e, frame.current?.contentWindow)) setState('listo'); };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, []);
  useEffect(() => {
    if (state !== 'cargando') return;
    const t = window.setTimeout(() => (load % TRIES ? setLoad(load + 1) : setState('error')), PATIENCE);
    return () => window.clearTimeout(t);
  }, [state, load]);
  return (
    <section className="ri" hidden={!shown} aria-label="RADAR DE CUOTAS" aria-busy={state === 'cargando'}>
      {state === 'cargando' && <p className="ri-note" role="status"><i aria-hidden="true" />Iniciando RADAR DE CUOTAS…</p>}
      {state === 'error' && (
        <div className="ri-note" role="alert">
          <p>No se pudo conectar con RADAR DE CUOTAS. El resto de BET PRACTICE funciona normalmente.</p>
          <button type="button" onClick={() => { setLoad(load + 1); setState('cargando'); }}>Reintentar</button>
        </div>
      )}
      <iframe key={load} ref={frame} src={`${RADAR_ORIGIN}/integrado`} title="RADAR DE CUOTAS" className={state === 'listo' ? undefined : 'ri-off'}
        sandbox="allow-scripts allow-same-origin allow-forms" allow="" referrerPolicy="no-referrer" />
    </section>
  );
}
