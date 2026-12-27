// RADAR DE CUOTAS. Módulo independiente: datos normalizados en model.ts, entrada de datos en source.ts y estilos propios (.rq-…).
// Sin proveedor conectado no muestra oportunidades: nunca completa la pantalla con ejemplos.
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Route } from '../studio/ui';
import { NO_FILTERS, TABS, VIEWS, applyFilters, viewOf, type Filters, type Opportunity, type Tab, type View } from './model';
import { loadRadar, loadValues, type EventReading, type Snapshot, type Values } from './source';
import { Audit, TopValue } from './Value';
import { AuditedCoverage, CoverageStatus, OddsPapiPlan } from './Coverage';
import { OddsPapiPanel, ReadEvents, ReadPanel } from './Reading';
import { RadarFilters } from './Filters';
import { OpportunityCard } from './OpportunityCard';
import { MatchMarkets } from './MatchMarkets';
import './radar.css';

/** Qué trae cada tarjeta de la vista, para saber qué esperar mientras no hay datos. */
const CONTENTS: Record<View, string[]> = {
  linea: ['Línea de cada casa', 'Cuota de cada línea', 'Diferencia con el consenso'],
  precio: ['Cuota ofrecida', 'Cuotas de referencia', 'Diferencia de precio', 'Probabilidad implícita'],
  desactualizadas: ['Línea anterior y actual', 'Cuota anterior y actual', 'Hora de la casa y última lectura', 'Estado del mercado', 'Diferencia con el consenso'],
};
const PENDING = [
  ['Mismo partido y mercado en casas colombianas e internacionales', true],
  ['Mismo jugador y misma línea', false],
  ['Reglas de liquidación equivalentes', false],
  ['Proveedor conectado desde el servidor', false],
  ['Motor de consenso, cuota justa y EV', false],
] as const;

export function Radar({ route, load = loadRadar, loadTop = loadValues }: { route: Route; load?: () => Promise<Snapshot>; loadTop?: () => Promise<Values> }) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [values, setValues] = useState<Values | null>(null);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const read = useCallback((quiet = false) => {
    let alive = true;
    if (!quiet) { setSnap(null); setValues(null); }
    loadTop().then(v => { if (alive) setValues(v); }, e => { if (alive) setValues({ status: 'error', message: (e as Error).message }); });
    load().then(s => { if (alive) setSnap(s); }, e => { if (alive) setSnap({ status: 'error', message: (e as Error).message }); });
    return () => { alive = false; };
  }, [load, loadTop]);
  useEffect(() => read(), [read]);
  return <RadarView view={TABS.find(v => v[0] === route.parts[0])?.[0] ?? 'top'} snap={snap} values={values} filters={filters} onFilters={setFilters} onRetry={() => read()} onRead={() => read(true)} now={Date.now()} />;
}

export function RadarView({ view, snap, values = null, filters, onFilters, onRetry, onRead, now }: { view: Tab; snap: Snapshot | null; values?: Values | null; filters: Filters; onFilters: (f: Filters) => void; onRetry: () => void; onRead?: () => void; now: number }) {
  const all = useMemo(() => (snap?.status === 'listo' ? snap.opportunities : []), [snap]);
  const matching = useMemo(() => applyFilters(all, filters), [all, filters]);
  const shown = matching.filter(o => viewOf(o) === view), ready = snap?.status === 'listo';
  return (
    <div className="rq">
      <header className="rq-head">
        <div><h1>RADAR DE CUOTAS</h1><p>INTELIGENCIA DE MERCADO · VALOR, ERRORES DE PRECIO Y DE LÍNEA</p></div>
        <CoverageStatus snap={snap} />
      </header>
      <nav className="rq-views" aria-label="Vistas de RADAR DE CUOTAS">{TABS.map(([id, label]) => (
        <a key={id} href={`#/radar/${id}`} className={id === view ? 'on' : undefined} aria-current={id === view ? 'page' : undefined}>{label}{id === 'top' ? values?.status === 'listo' && <small>{values.signals.length}</small> : id !== 'historial' && id !== 'partido' && ready && <small>{matching.filter(o => viewOf(o) === id).length}</small>}</a>
      ))}</nav>
      {view === 'top' ? <><TopValue values={values} now={now} onRetry={onRetry} /><MatchMarkets only="top" now={now} /></> : view === 'historial' ? <Audit values={values} onRetry={onRetry} /> : view === 'partido' ? <MatchMarkets now={now} /> : <Errors view={view} snap={snap} all={all} shown={shown} filters={filters} onFilters={onFilters} onRetry={onRetry} onRead={onRead} now={now} />}
    </div>
  );
}

/** Las tres vistas de diferencias entre casas. */
function Errors({ view, snap, all, shown, filters, onFilters, onRetry, onRead, now }: { view: View; snap: Snapshot | null; all: Opportunity[]; shown: Opportunity[]; filters: Filters; onFilters: (f: Filters) => void; onRetry: () => void; onRead?: () => void; now: number }) {
  const ready = snap?.status === 'listo';
  return (
    <>
      <p className="rq-lead">{VIEWS.find(v => v[0] === view)![2]}</p>
      {ready && snap.canRead && <ReadPanel credits={snap.credits} onRead={onRead ?? onRetry} />}
      {ready && snap.canRead && snap.oddsPapi && <OddsPapiPanel credits={snap.oddsPapi.credits} onRead={onRead ?? onRetry} />}
      <RadarFilters all={all} value={filters} onChange={onFilters} />
      {snap == null ? <p className="rq-empty" role="status">Cargando…</p>
        : snap.status === 'error' ? <div className="rq-empty" role="alert"><b>No se pudieron leer las cuotas</b><span>{snap.message}</span><button type="button" className="rq-clear" onClick={onRetry}>Reintentar</button></div>
        : snap.status === 'sin-proveedor' ? <NotConnected view={view} />
        : shown.length ? <div className="rq-list">{shown.map(o => <OpportunityCard key={o.id} o={o} now={now} />)}</div>
        : <Empty view={view} filtered={all.some(o => viewOf(o) === view)} events={snap.events} />}
      {ready && <ReadEvents events={snap.events} now={now} />}
      {ready && <OddsPapiPlan snap={snap} />}
      {ready && snap.oddsPapi && <p className="rq-foot">Son diferencias entre casas, no apuestas de valor confirmadas: la referencia incluye el margen de las casas y los proveedores no informan las reglas de liquidación.</p>}
      {ready && !snap.oddsPapi && <p className="rq-foot">Son diferencias entre casas de Estados Unidos, no apuestas de valor confirmadas: la referencia incluye el margen de las casas, la independencia entre casas es desconocida y el proveedor no informa las reglas. Este proveedor no trae casas colombianas.</p>}
    </>
  );
}

/** Por qué no hay tarjetas: cada motivo es distinto y ninguno se confunde con un error. */
function Empty({ view, filtered, events }: { view: View; filtered: boolean; events: EventReading[] }) {
  const again = events.filter(e => e.previousAt), sum = (k: 'moved' | 'comparable') => again.reduce((n, e) => n + e[k], 0);
  const [title, text] = filtered ? ['Ningún resultado con estos filtros']
    : !events.length ? ['Todavía no hay partidos leídos', 'Los partidos que ya empezaron dejan de mostrarse.']
    : view === 'linea' ? ['Sin diferencias de línea comprobadas', 'Estas casas ofrecen varias líneas por jugador, sin una principal. Solo se compara cuando al menos tres grupos de precio publican una línea única.']
    : view === 'precio' ? ['Sin diferencias de precio comprobadas', 'Hacen falta un jugador confirmado y cuotas de la misma apuesta, con horas próximas, en al menos tres grupos de precio.']
    : !again.length ? ['Falta una segunda lectura', 'Una cuota desactualizada solo se reconoce comparando dos lecturas del mismo partido.']
    : ['Ninguna cuota quedó atrás', `Entre las dos últimas lecturas cambiaron ${sum('moved')} de ${sum('comparable')} cuotas comparables, sin un atraso que se pueda demostrar con las horas.`];
  return <div className="rq-empty"><b>{title}</b>{text && <span>{text}</span>}</div>;
}

function NotConnected({ view }: { view: View }) {
  return (
    <>
      <div className="rq-off">
        <section>
          <h2>Todavía no hay cuotas para analizar</h2>
          <p>Ningún proveedor está conectado. Las oportunidades aparecerán acá cuando haya datos reales y validados.</p>
          <h3>Qué vas a ver en cada una</h3>
          <ul className="rq-contents">{CONTENTS[view].map(t => <li key={t}>{t}</li>)}</ul>
        </section>
        <section>
          <h3>Qué falta para activarlo</h3>
          <ul className="rq-pending">{PENDING.map(([t, done]) => <li key={t} className={done ? 'ok' : undefined}><i aria-hidden="true">{done ? '✓' : ''}</i><span>{t}</span><small>{done ? 'Demostrado' : 'Pendiente'}</small></li>)}</ul>
        </section>
      </div>
      <AuditedCoverage />
    </>
  );
}
