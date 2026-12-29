import { useMemo, useRef, useState } from 'react';
import { Marked } from '../finder/Marked';
import { useList } from '../finder/core';
import { NAMES, decimal, keyDay, keyFull, percent, ratio, type Pair, type Performance as Perf } from './model';
import { useLeagues, usePerformance } from './source';
import { Bar, Cell, Select, Wait } from './parts';

export const PERIODS = [[7, '7 días'], [30, '30 días'], [90, '90 días'], [0, 'Todo lo guardado']] as const;
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const VIEWS = [['daily', 'Día'], ['weekly', 'Semana'], ['monthly', 'Mes'], ['leagues', 'Liga']] as const;
type View = (typeof VIEWS)[number][0];

export function Totals({ total }: { total: Pair }) {
  return <div className="rk-totals">{([['Recomendados', total.recommended, 'o'], ['Todos los partidos', total.all, 'n']] as const).map(([name, r, tone]) => (
    <div key={name}><h3>{name}</h3><p><b>{percent(r, 1)}</b><span>{r.n ? `${ratio(r)} con gol en el 1T` : 'Sin resultados'}</span></p><Bar rate={r} tone={tone} />{r.unknown > 0 && <small>{r.unknown} sin primer tiempo verificado, fuera del cálculo</small>}</div>))}</div>;
}

export function PairTable({ head, rows, onPick, find = '' }: { head: string; /** Prefijo de las filas para el buscador. */ find?: string; rows: { key: string; name: string; note?: string; pair: Pair }[]; onPick?: (key: string) => void }) {
  return <div className="rk-scroll"><table><thead><tr><th>{head}</th><th>Recomendados</th><th>Todos</th></tr></thead><tbody>
    {rows.map(r => <Marked as="tr" find={find + r.key} key={r.key}><th scope="row">{onPick ? <button type="button" className="rk-link" onClick={() => onPick(r.key)}>{r.name}</button> : r.name}{r.note && <small>{r.note}</small>}</th><td><Cell rate={r.pair.recommended} /></td><td><Cell rate={r.pair.all} /></td></Marked>)}
  </tbody></table></div>;
}

const rowsOf = (d: Perf, view: View) => view === 'daily' ? d.daily.map(x => ({ key: x.day, name: keyFull(x.day), pair: x }))
  : view === 'weekly' ? d.weekly.map(x => ({ key: x.from, name: `Semana del ${keyFull(x.from)}`, pair: x }))
  : view === 'monthly' ? d.monthly.map(x => ({ key: x.month, name: `${MONTHS[Number(x.month.slice(5)) - 1]} ${x.month.slice(0, 4)}`, pair: x }))
  : d.leagues.map(x => ({ key: String(x.id), name: x.name, note: x.country ?? undefined, pair: x }));

export function PerformanceView({ onDay }: { onDay: (day: string) => void }) {
  const [days, setDays] = useState(0);
  const [league, setLeague] = useState<number | null>(null);
  const data = usePerformance(days, league), leagues = useLeagues();
  return (
    <>
      <div className="rk-filters"><div className="rk-grid few">
        <Select label="Período" value={days} options={PERIODS} onChange={v => setDays(Number(v))} />
        <Select label="Liga" value={league ?? 0} disabled={!leagues.data} options={[[0, 'Todas las ligas'], ...(leagues.data?.items ?? []).map(l => [l.id, [l.country, l.name].filter(Boolean).join(' · ')] as const)]} onChange={v => setLeague(Number(v) || null)} />
      </div></div>
      <Wait of={data} what="el rendimiento">{d => <PerformanceBody d={d} onDay={onDay} />}</Wait>
    </>
  );
}

export function PerformanceBody({ d, onDay }: { d: Perf; onDay: (day: string) => void }) {
  const [view, setView] = useState<View>('daily');
  const [more, setMore] = useState(false);
  // Ctrl + F: las cuatro agrupaciones, primero la que está a la vista. Al cerrar vuelve la que estaba, igual de desplegada.
  const was = useRef<{ view: View; more: boolean } | null>(null);
  const all = useMemo(() => [view, ...VIEWS.map(v => v[0]).filter(v => v !== view)].flatMap(v => rowsOf(d, v).map((r, i) => ({ ...r, view: v, place: i + 1 }))), [d, was.current ? was.current.view : view]); // eslint-disable-line react-hooks/exhaustive-deps
  useList({
    items: all, fields: r => [r.name, 'note' in r ? r.note as string : null, r.key],
    hit: r => ({ id: `rk-${r.view}:${r.key}`, place: r.place, title: r.name, note: ['note' in r ? r.note as string : null, `Por ${VIEWS.find(v => v[0] === r.view)![1].toLowerCase()}`].filter(Boolean).join(' · '), right: percent(r.pair.recommended) }),
    go: (_, r) => { was.current ??= { view, more }; setView(r.view); setMore(was.current.more && was.current.view === r.view || r.place > 12); },
    reset: () => { if (was.current) { setView(was.current.view); setMore(was.current.more); was.current = null; } },
  });
  if (!d.from || !d.to) return <div className="rk-empty"><b>Sin resultados</b><span>Esa liga no tiene partidos evaluables: hace falta también su temporada anterior.</span></div>;
  const list = rowsOf(d, view), shown = more ? list : list.slice(0, 12);
  return (
    <>
      <p className="rk-lead">Del {keyFull(d.from)} al {keyFull(d.to)}: {d.coverage.matches.toLocaleString('es-CO')} partidos de {d.coverage.leagues} {d.coverage.leagues === 1 ? 'liga' : 'ligas'}. Es una reconstrucción: cada partido se evaluó con los datos anteriores a su inicio, no con un registro hecho ese día.</p>
      <section className="rk-panel"><Totals total={d.total} /></section>
      <section className="rk-panel">
        <div className="rk-tabs" role="group" aria-label="Agrupar por">{VIEWS.map(([id, t]) => <button type="button" key={id} className={view === id ? 'on' : undefined} aria-pressed={view === id} onClick={() => { was.current = null; setView(id); setMore(false); }}>{t}</button>)}</div>
        <PairTable find={`rk-${view}:`} head={VIEWS.find(v => v[0] === view)![1]} rows={shown} onPick={view === 'daily' ? onDay : undefined} />
        {list.length > 12 && <button type="button" className="rk-btn" onClick={() => { was.current = null; setMore(!more); }}>{more ? 'Ver menos' : `Ver los ${list.length}`}</button>}
      </section>
      <div className="rk-two">
        <section className="rk-panel"><h3>Por puntaje</h3>
          <div className="rk-scroll"><table><thead><tr><th>Puntos</th><th>Con gol en el 1T</th><th>Con cuota</th></tr></thead><tbody>{d.scores.map(s => <tr key={s.points}><th scope="row">{s.points}</th><td><Cell rate={s} /></td><td>{s.withOdds}</td></tr>)}</tbody></table></div>
          <p className="rk-dim">Solo {d.coverage.withOdds} de {d.coverage.matches.toLocaleString('es-CO')} partidos tenían una cuota previa guardada. Los demás no pueden pasar de 4 puntos.</p></section>
        <section className="rk-panel"><h3>Por criterio</h3>
          <div className="rk-scroll"><table><thead><tr><th>Criterio</th><th>Suma</th><th>Con gol en el 1T</th></tr></thead><tbody>{d.criteria.map(c => <tr key={c.key + c.points}><th scope="row">{NAMES[c.key]}</th><td>{c.points ? `+${c.points}` : 'No suma'}</td><td><Cell rate={c} /></td></tr>)}</tbody></table></div></section>
      </div>
      <section className="rk-panel"><h3>Probabilidad estimada contra lo que pasó</h3>
        <div className="rk-scroll"><table><thead><tr><th>Estimación</th><th>Promedio estimado</th><th>Con gol en el 1T</th></tr></thead><tbody>{d.calibration.map(c => <tr key={c.from}><th scope="row">{c.from ? c.to === 1 ? `${Math.round(c.from * 100)} % o más` : `${Math.round(c.from * 100)} a ${Math.round(c.to * 100)} %` : `Menos de ${Math.round(c.to * 100)} %`}</th><td>{c.expected == null ? '—' : `${decimal(100 * c.expected, 1)} %`}</td><td><Cell rate={{ ...c, unknown: 0 }} /></td></tr>)}</tbody></table></div>
        <p className="rk-dim">Si la estimación es buena, las dos columnas se parecen.</p></section>
    </>
  );
}

/** Resumen para la vista de partidos: los últimos 30 días y sus siete jornadas más recientes. */
export function Summary({ d, onDay }: { d: Perf; onDay: (day: string) => void }) {
  return (
    <>
      <section className="rk-panel"><h2>Rendimiento <small>{d.from && d.to ? `${keyDay(d.from)} al ${keyDay(d.to)}` : ''}</small></h2><Totals total={d.total} /></section>
      <section className="rk-panel"><h2>Día por día</h2><PairTable head="Día" rows={rowsOf(d, 'daily').slice(0, 5).map(r => ({ ...r, name: keyDay(r.key) }))} onPick={onDay} find="resumen:" /></section>
    </>
  );
}
