// RADAR DE CUOTAS dentro de BET PRACTICE: muestra su página, que tiene su propio servidor, con la misma sesión de BET PRACTICE.
// RADAR pide un pase; esta página se lo pide al servidor de BET PRACTICE con la sesión abierta y se lo entrega solo a la dirección exacta de RADAR.
// El pase sirve una vez, dura un minuto y no se guarda ni va en la dirección. Qué puede hacer cada cuenta lo deciden los servidores.
import { useEffect, useRef, useState } from 'react';
import { REAL_API_BASE } from '../realApi';
import './radarIntegrado.css';

export const RADAR_ORIGIN: string = import.meta.env.VITE_RADAR_ORIGIN ?? 'https://radar-personal-production-29f9f391.up.railway.app';
/** El servidor se apaga sin uso y tarda en despertar: se vuelve a cargar la página (nunca un análisis) antes de avisar que falló. */
export const TRIES = 3, PATIENCE = 15_000, ENTRY = 45_000;

/** Los dos únicos mensajes aceptados, desde la dirección exacta de RADAR y desde este marco: «listo» (ya se ve) y «pase» (pide entrar). */
export function saidBy(e: Pick<MessageEvent, 'origin' | 'source' | 'data'>, frame: unknown): 'listo' | 'pase' | null {
  const d = e.data as { source?: unknown; type?: unknown } | null;
  if (!frame || e.origin !== RADAR_ORIGIN || e.source !== frame || typeof d !== 'object' || d === null || d.source !== 'radar-personal') return null;
  return d.type === 'listo' || d.type === 'pase' ? d.type : null;
}

export type Reply = { source: 'bet-practice'; type: 'pase'; ticket: string } | { source: 'bet-practice'; type: 'sin-acceso' | 'fallo' };
/** El pase de esta sesión. `sin-acceso`: el servidor dice que la sesión terminó; `fallo`: no se pudo preguntar. */
export async function passReply(): Promise<Reply> {
  const source = 'bet-practice' as const;
  try {
    const answer = await fetch(`${REAL_API_BASE}/api/v1/betpractice/radar-pass`, { method: 'POST', credentials: 'include', cache: 'no-store', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(15_000) });
    if (answer.status === 401 || answer.status === 403) return { source, type: 'sin-acceso' };
    const ticket = answer.ok ? (await answer.json() as { ticket?: unknown }).ticket : null;
    return typeof ticket === 'string' ? { source, type: 'pase', ticket } : { source, type: 'fallo' };
  } catch { return { source, type: 'fallo' }; }
}

/** `shown`: la pestaña está a la vista. Al cambiar de pestaña queda oculto y conserva lo que se estaba mirando. */
export function RadarIntegrado({ shown }: { shown: boolean }) {
  const [load, setLoad] = useState(1), [state, setState] = useState<'cargando' | 'entrando' | 'listo' | 'error'>('cargando');
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const on = (e: MessageEvent) => {
      const from = frame.current?.contentWindow, said = saidBy(e, from);
      if (said === 'listo') setState('listo');
      if (said !== 'pase' || !from) return;
      setState(s => (s === 'cargando' ? 'entrando' : s)); // ya respondió: no hace falta volver a cargarlo
      void passReply().then(reply => from.postMessage(reply, RADAR_ORIGIN));
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, []);
  // Ctrl + F (Cmd + F en Mac) con el foco fuera del marco: lo abre RADAR, que es quien tiene los datos. No lleva ningún dato.
  useEffect(() => {
    if (!shown || state !== 'listo') return;
    const on = (e: KeyboardEvent) => {
      const radar = frame.current;
      if (!radar?.contentWindow || e.key.toLowerCase() !== 'f' || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || document.querySelector('.bp-modal-bg,.st-modal-bg')) return;
      e.preventDefault();
      radar.focus();
      radar.contentWindow.postMessage({ source: 'bet-practice', type: 'buscar' }, RADAR_ORIGIN);
    };
    window.addEventListener('keydown', on, true);
    return () => window.removeEventListener('keydown', on, true);
  }, [shown, state]);
  useEffect(() => {
    if (state === 'entrando') { const t = window.setTimeout(() => setState('error'), ENTRY); return () => window.clearTimeout(t); }
    if (state !== 'cargando') return;
    const t = window.setTimeout(() => (load % TRIES ? setLoad(load + 1) : setState('error')), PATIENCE);
    return () => window.clearTimeout(t);
  }, [state, load]);
  return (
    <section className="ri" hidden={!shown} aria-label="RADAR DE CUOTAS" aria-busy={state === 'cargando' || state === 'entrando'}>
      {(state === 'cargando' || state === 'entrando') && <p className="ri-note" role="status"><i aria-hidden="true" />Iniciando RADAR DE CUOTAS…</p>}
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
