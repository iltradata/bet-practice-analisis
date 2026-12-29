import { useState } from 'react';
import { Marked, gapText } from '../finder/Marked';
import { useExtra, useList } from '../finder/core';
import { active, checkQuery, keyFull, percent, ratio, type Check, type Filters } from './model';
import { useCheck, useLeagues } from './source';
import { FilterBar } from './Filters';
import { PERIODS } from './Performance';
import { Bar, Select, Wait } from './parts';

export function CheckView({ filters, onFilters }: { filters: Filters; onFilters: (f: Filters) => void }) {
  const [days, setDays] = useState(0);
  const leagues = useLeagues();
  const usable = { ...filters, open: false, query: '' };
  const result = useCheck(checkQuery(usable, days));
  return (
    <>
      <p className="rk-lead">Cómo les fue a partidos ya jugados que cumplían estos filtros antes de empezar.</p>
      <FilterBar value={usable} leagues={leagues.data?.items ?? []} onChange={onFilters} />
      <div className="rk-filters"><div className="rk-grid few"><Select label="Período" value={days} options={PERIODS} onChange={v => setDays(Number(v))} /></div></div>
      <Wait of={result} what="la comprobación">{d => <CheckBody d={d} filtered={active(usable) > 0} odds={filters.maxOdds != null} />}</Wait>
    </>
  );
}

const RECENT = 20;
export function CheckBody({ d, filtered, odds }: { d: Check; filtered: boolean; odds: boolean }) {
  const { extra, ...move } = useExtra(d.latest.length, RECENT);
  useList({ items: d.latest, fields: m => [m.home, m.away, m.league, keyFull(m.day)], hit: (m, i) => ({ id: `rk-${m.id}`, place: i + 1, title: m.home, vs: m.away, note: m.league, right: keyFull(m.day) }), ...move });
  const row = (m: Check['latest'][number]) => <Marked as="tr" find={`rk-${m.id}`} key={m.id}><td>{keyFull(m.day)}</td><th scope="row">{m.home} - {m.away}<small>{m.league}</small></th><td>{m.points}</td><td className={m.goal == null ? 'rk-dim' : m.goal ? 'good' : 'bad'}>{m.half ? m.half.join('-') : 'Sin dato'}</td></Marked>;
  if (!d.analysed.n) return <div className="rk-empty"><b>Sin partidos para comprobar</b><span>No hay partidos guardados con esa liga y ese período.</span></div>;
  const gap = d.matched.n ? 100 * (d.matched.hits / d.matched.n - d.analysed.hits / d.analysed.n) : null;
  return (
    <>
      <section className="rk-panel">
        <div className="rk-totals">
          <div><h3>Con estos filtros</h3><p><b>{percent(d.matched, 1)}</b><span>{d.matched.n ? `${ratio(d.matched)} con gol en el 1T` : 'Ningún partido los cumplió'}</span></p><Bar rate={d.matched} /></div>
          <div><h3>Todos los partidos</h3><p><b>{percent(d.analysed, 1)}</b><span>{ratio(d.analysed)} con gol en el 1T</span></p><Bar rate={d.analysed} tone="n" /></div>
        </div>
        <p className="rk-dim">Del {keyFull(d.from!)} al {keyFull(d.to!)}. {filtered && gap != null && `Diferencia: ${gap >= 0 ? '+' : '−'}${Math.abs(gap).toFixed(1).replace('.', ',')} puntos porcentuales. `}{d.matched.n > 0 && d.matched.n < 100 && 'La muestra es chica: el porcentaje puede cambiar mucho. '}{d.matched.unknown > 0 && `${d.matched.unknown} partidos sin primer tiempo verificado quedaron afuera. `}{odds && `Solo ${d.withOdds} partidos del período tienen una cuota previa guardada. `}Lo que pasó antes no asegura lo que va a pasar.</p>
      </section>
      {d.latest.length > 0 && <section className="rk-panel"><h3>Los más recientes que cumplieron</h3><div className="rk-scroll"><table className="rk-recent"><thead><tr><th>Día</th><th>Partido</th><th>Puntos</th><th>1T</th></tr></thead><tbody>
        {d.latest.slice(0, RECENT).map(row)}
        {extra && <><tr className="find-gap"><td colSpan={4}>{gapText(extra)}</td></tr>{d.latest.slice(extra.from, extra.to).map(row)}</>}
      </tbody></table></div></section>}
    </>
  );
}
