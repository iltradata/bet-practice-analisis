// RANKING HT. Módulo independiente: datos en source.ts, reglas de pantalla en model.ts y estilos propios (.rk-…).
// Solo lee lo que ya está guardado en el servidor; ninguna acción de esta pestaña consulta a un proveedor.
import { useEffect, useMemo, useState } from 'react';
import { Finder } from '../finder/Finder';
import { useList } from '../finder/core';
import { dateKey, go, longDay, shiftDate, type Route } from '../studio/ui';
import { NO_FILTERS, RANGES, applyFilters, clock, dayMonth, findable, fullDay, keyDay, percent, ratio, type Day, type Filters } from './model';
import { useDay, usePerformance } from './source';
import { FilterBar } from './Filters';
import { MatchCard } from './MatchCard';
import { PerformanceView, Summary } from './Performance';
import { CheckView } from './Check';
import { Method } from './Method';
import { Wait } from './parts';
import './ranking.css';

export const VIEWS = [['partidos', 'PARTIDOS'], ['rendimiento', 'RENDIMIENTO'], ['comprobacion', 'COMPROBACIÓN'], ['metodo', 'CÓMO SE PUNTÚA']] as const;
/** Qué encuentra Ctrl + F en cada vista. */
const FINDS = {
  partidos: { what: 'equipos y competiciones de todos los partidos de la fecha', placeholder: 'Buscar equipo…' },
  rendimiento: { what: 'días, semanas, meses y ligas', placeholder: 'Buscar liga o fecha…' },
  comprobacion: { what: 'equipos y competiciones de los partidos que cumplieron', placeholder: 'Buscar equipo…' },
};
const DATE = /^20\d\d-\d\d-\d\d$/;

export function Ranking({ route }: { route: Route }) {
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const view = VIEWS.find(v => v[0] === route.parts[0])?.[0] ?? 'partidos';
  const today = dateKey(), asked = route.query.get('dia') ?? '';
  const range = { date: DATE.test(asked) ? asked : today, days: route.query.get('hasta') === '7' ? 7 : 1 };
  const show = (date: string, days = 1) => go(`ranking/partidos?dia=${date}${days > 1 ? `&hasta=${days}` : ''}`);
  return (
    <div className="rk">
      <header className="rk-head"><h1>RANKING HT</h1><p>Partidos ordenados por tendencia de gol en el primer tiempo.</p></header>
      <nav className="rk-views" aria-label="Vistas de RANKING HT">{VIEWS.map(([id, label]) => <a key={id} href={`#/ranking/${id}`} className={id === view ? 'on' : undefined} aria-current={id === view ? 'page' : undefined}>{label}</a>)}</nav>
      {view === 'partidos' && <Matches range={range} today={today} filters={filters} onFilters={setFilters} onDate={show} />}
      {view === 'rendimiento' && <PerformanceView onDay={d => show(d)} />}
      {view === 'comprobacion' && <CheckView filters={filters} onFilters={setFilters} />}
      {view === 'metodo' && <Method />}
      {view !== 'metodo' && <Finder key={view} {...FINDS[view]} />}
    </div>
  );
}

type Dates = { range: { date: string; days: number }; today: string; onDate: (date: string, days?: number) => void };
function Matches({ range, today, filters, onFilters, onDate }: Dates & { filters: Filters; onFilters: (f: Filters) => void }) {
  const day = useDay(range.date, range.days), perf = usePerformance(30, null);
  return (
    <>
      <DatePicker range={range} today={today} onDate={onDate} />
      <div className="rk-dash">
        <Wait of={day} what="la jornada">{d => <Status d={d} />}</Wait>
        <Wait of={perf} what="el rendimiento">{d => <Summary d={d} onDay={x => onDate(x)} />}</Wait>
      </div>
      {day.data && <MatchList d={day.data} filters={filters} onFilters={onFilters} onDate={onDate} />}
    </>
  );
}

function DatePicker({ range, today, onDate }: Dates) {
  return (
    <div className="rk-dates">
      {RANGES.map(r => { const x = r.of(today), on = x.date === range.date && x.days === range.days; return <button type="button" key={r.id} className={on ? 'on' : undefined} aria-pressed={on} onClick={() => onDate(x.date, x.days)}>{r.label}</button>; })}
      <span className="rk-pickday"><button type="button" aria-label="Día anterior" onClick={() => onDate(shiftDate(range.date, -1))}>◀</button>
        <input type="date" aria-label="Elegir fecha" value={range.date} onChange={e => { if (e.target.value) onDate(e.target.value); }} />
        <button type="button" aria-label="Día siguiente" onClick={() => onDate(shiftDate(range.date, 1))}>▶</button></span>
    </div>
  );
}

/** Hora de Colombia, al minuto. */
function Now() {
  const [t, setT] = useState(() => Date.now() / 1000);
  useEffect(() => { const id = window.setInterval(() => setT(Date.now() / 1000), 15_000); return () => window.clearInterval(id); }, []);
  return <>{clock(t)}</>;
}

export function Status({ d }: { d: Day }) {
  const s = d.status, r = d.result;
  const facts: [string, number | string][] = [['Partidos', s.scheduled], ['Recomendados', s.recommended], ['Recomendados evaluados', r.recommended.n], ['Aciertos', r.recommended.n ? r.recommended.hits : 'Sin resultados'], ['Pendientes', s.pending], ...(s.missing ? [['Sin confirmar', s.missing] as [string, number]] : []), ...(s.off ? [['Aplazados', s.off] as [string, number]] : [])];
  return (
    <section className="rk-panel rk-status">
      <h2>{d.days > 1 ? `${keyDay(d.date)} al ${keyDay(shiftDate(d.date, d.days - 1))}` : longDay(d.date)} <small><Now /> en Colombia</small></h2>
      <dl>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <p>{r.all.n ? <>Gol en el 1T: <b>{percent(r.recommended)}</b> de los recomendados ({ratio(r.recommended).toLowerCase()}) y <b>{percent(r.all)}</b> de todos ({ratio(r.all)}).</> : 'Todavía no hay resultados definitivos de esta fecha.'}{s.missing > 0 && ' Un resultado se cuenta si se leyó al menos 48 h después del partido.'}</p>
      <p className="rk-dim">Último dato guardado: {d.dataAt ? `${fullDay(d.dataAt)} ${clock(d.dataAt)}` : 'ninguno'}.</p>
    </section>
  );
}

export function MatchList({ d, filters, onFilters, onDate }: { d: Day; filters: Filters; onFilters: (f: Filters) => void; onDate: Dates['onDate'] }) {
  const shown = useMemo(() => applyFilters(d.matches, filters), [d.matches, filters]);
  // Ctrl + F: busca en todos los partidos de la fecha, no en los que se alcanzan a ver.
  const hidden = useMemo(() => { const seen = new Set(shown.map(m => m.id)); return d.matches.filter(m => !seen.has(m.id)); }, [d.matches, shown]);
  useList({
    items: shown, hidden, fields: m => [m.home.name, m.away.name, m.league.name, m.league.country, dayMonth(m.kickoff), clock(m.kickoff), m.recommended ? 'Recomendado' : null],
    hit: (m, i) => { const f = findable(m, i + 1, d.days > 1); return { id: `rk-${m.id}`, place: f.place, title: f.home, vs: f.away, note: f.league, right: f.time }; },
  });
  const leagues = useMemo(() => {
    const map = new Map(d.matches.map(m => [m.league.id, m.league]));
    return [...map.values()].sort((a, b) => (a.country ?? '').localeCompare(b.country ?? '') || a.name.localeCompare(b.name));
  }, [d.matches]);
  const s = d.status, out = Object.values(d.outOfScope).reduce((a, b) => a + b, 0);
  return (
    <>
      {s.unconfirmed > 0 && <p className="rk-warn" role="note"><span><b>{s.unconfirmed === s.scheduled ? 'Ninguna racha está confirmada' : `${s.unconfirmed} de ${s.scheduled} partidos tienen una racha sin confirmar`}.</b> Faltan resultados guardados anteriores a estos partidos. Esas rachas quedan pendientes y no suman puntos.</span>
        {d.lastComplete && d.lastComplete !== d.date && <button type="button" className="rk-btn" onClick={() => onDate(d.lastComplete!)}>Ver la última jornada completa ({keyDay(d.lastComplete)})</button>}</p>}
      <FilterBar day value={filters} leagues={leagues} onChange={onFilters} />
      <p className="rk-count" role="status"><span>Mostrando <b>{shown.length}</b> de {d.matches.length} partidos</span><a href="#/ranking/comprobacion">Comprobar estos filtros con partidos pasados</a>
        <span className="rk-legend"><i className="yes" /> con gol en el 1T <i className="no" /> sin gol <i className="na" /> sin dato</span></p>
      {!shown.length ? <div className="rk-empty"><b>{d.matches.length ? 'Ningún partido cumple estos filtros' : 'No hay partidos guardados de esta fecha'}</b>{!d.matches.length && <span>Se muestran los partidos de las listas y calendarios ya guardados.</span>}{d.matches.length > 0 && <button type="button" className="rk-btn" onClick={() => onFilters({ ...NO_FILTERS, order: filters.order })}>Quitar filtros</button>}</div>
        : <div className="rk-cards">{shown.map(m => <MatchCard key={m.id} m={m} rules={d.rules} long={d.days > 1} />)}</div>}
      {out > 0 && <p className="rk-dim">Hay {out} partidos más ese día que no se clasifican: son copas o ligas sin historial guardado.</p>}
    </>
  );
}
