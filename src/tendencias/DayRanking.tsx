// PARTIDOS DEL DÍA: solo los partidos de la lista guardada de la fecha elegida, con las tendencias de los dos equipos.
// Todas las muestras terminan a las 00:00 de ese día (hora de Colombia): ningún resultado de ese día ni posterior. Sin consultas a la API.
import { Fragment, useMemo, useState } from 'react';
import { Marked } from '../finder/Marked';
import { useList } from '../finder/core';
import type { StudioFixture } from '../studio/data';
import { competitionEs, countryEs, fold } from '../studio/competitions';
import { Logo, dateTime, hour, longDay, shortDate } from '../studio/ui';
import { WINDOWS, type Freq } from './model';
import { ALIGN_FLOOR, COMBO_WINDOW, FAMILIES, LINES, MIN_GAMES, alignMin, cardLabel, dayFixtures, otherAligned, pairOf, rankDay, trendOf, type Dir, type DayRow, type Family, type Line, type Pool, type Trend } from './ranking';
import { Count, MINS, PER_PAGE, usePages, type RankState } from './Rankings';
import { Empty, Seg, plural } from './views';

export type DayList = { items: StudioFixture[]; loading: boolean; updatedAt: string | null };
const SIDE = ['Local', 'Visitante'] as const;
const nice = (date: string) => shortDate(`${date}T12:00:00-05:00`);

/** Lo que se mide en cada lado: en las complementarias, el equipo principal lleva la tendencia y el otro la contraparte. */
const sideLabel = (row: DayRow, trend: Trend, i: 0 | 1) => (trend.kind === 'shared' || row.best.main === i ? trend.label : trend.rivalLabel);
const sideTest = (row: DayRow, trend: Trend, i: 0 | 1) => (trend.kind === 'shared' || row.best.main === i ? trend.test : trend.rivalTest);
/** El lado cumple por sí solo la tendencia que se le muestra. */
const sideHit = (row: DayRow, trend: Trend, i: 0 | 1) => (trend.kind === 'shared' ? row.sides[i].trend : row.best.main === i);
/** Quién tiene la tendencia individual: en las compartidas, el lado que cumple (o los dos); en las complementarias, el principal. */
const who = (row: DayRow, trend: Trend) => {
  if (trend.kind !== 'shared') return SIDE[row.best.main].toLowerCase();
  const [h, a] = row.sides.map(s => s.trend);
  return h && a ? 'los dos, sin alinear' : SIDE[h ? 0 : 1].toLowerCase();
};

export function DayRanking({ pool, loading, read, total, day, date, state, onState, onOpen }: {
  pool: Pool | null; loading: boolean; read: number; total: number; day: DayList; date: string; state: RankState; onState: (s: RankState) => void; onOpen: (f: StudioFixture) => void;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const set = (change: Partial<RankState>) => { keep(); setOpen(null); onState({ ...state, page: 0, ...change }); };
  const { family, line, dir, size, min, full, only } = state;
  const fam = FAMILIES.find(f => f.id === family)!;
  const trend = useMemo(() => trendOf(family, line, dir), [family, line, dir]);
  const fixtures = useMemo(() => dayFixtures(day.items, date), [day.items, date]);
  /** Solo las competiciones que juegan ese día. */
  const leagues = useMemo(() => {
    const seen = new Map<number, { id: number; name: string; country: string }>();
    for (const f of fixtures.list) if (f.league_id != null && !seen.has(f.league_id)) seen.set(f.league_id, { id: f.league_id, name: competitionEs(f.league_id, f.competition), country: countryEs(f.country === 'World' ? null : f.country) });
    const groups = new Map<string, { id: number; name: string }[]>();
    for (const l of seen.values()) groups.set(l.country, [...groups.get(l.country) ?? [], l]);
    return [...groups].sort((a, b) => a[0].localeCompare(b[0], 'es')).map(([c, list]) => [c, list.sort((a, b) => a.name.localeCompare(b.name, 'es'))] as const);
  }, [fixtures]);
  const league = state.league != null && fixtures.list.some(f => f.league_id === state.league) ? state.league : null;
  const result = useMemo(() => (pool ? rankDay(pool, fixtures.list, trend, { size, min, full, league }) : null), [pool, fixtures, trend, size, min, full, league]);
  const rows = useMemo(() => (result ? (only ? result.rows.filter(r => r.aligned) : result.rows) : []), [result, only]);
  const words = fold(state.q);
  const shown = useMemo(() => (words ? rows.filter(r => fold(`${r.fixture.home_team.name} ${r.fixture.away_team.name}`).includes(words)) : rows), [rows, words]);
  const pages = Math.max(1, Math.ceil(shown.length / state.per)), page = Math.min(state.page, pages - 1), from = page * state.per;
  const need = alignMin(min);
  const { keep, ...move } = usePages(state, page, onState);
  const hidden = useMemo(() => { const seen = new Set(shown.map(r => r.fixture.id)); return result ? fixtures.list.filter(f => !seen.has(f.id)).map(fixture => ({ fixture }) as DayRow) : []; }, [fixtures, shown, result]);
  const comp = (f: StudioFixture) => `${competitionEs(f.league_id, f.competition)}${f.country ? ` · ${countryEs(f.country === 'World' ? null : f.country)}` : ''}`;
  useList({
    items: shown, hidden, fields: ({ fixture: f }) => [f.home_team.name, f.away_team.name, comp(f), f.competition, f.league_season, hour(f.date)],
    hit: ({ fixture: f, place, aligned }) => ({ id: `td:${f.id}`, place, title: f.home_team.name, vs: f.away_team.name, note: `${comp(f)}${aligned ? ' · alineada' : ''}`, right: hour(f.date) }), ...move,
  });
  const c = result?.coverage;
  const leagueName = league != null ? leagues.flatMap(g => g[1]).find(l => l.id === league)?.name : null;

  return (
    <>
      <section className="td-card td-filters">
        <label className="td-in"><span>Mercado</span><select value={family} onChange={e => set({ family: e.target.value as Family })}>{FAMILIES.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}</select></label>
        {fam.lines && <label className="td-in s"><span>Línea</span><select value={line} onChange={e => set({ line: Number(e.target.value) as Line })}>{LINES.map(l => <option key={l} value={l}>{String(l).replace('.', ',')}</option>)}</select></label>}
        <Seg label={fam.lines ? 'Sentido' : family === 'btts' ? 'Marcan' : 'Resultado'} value={dir} onChange={(d: Dir) => set({ dir: d })} options={[['over', fam.dirs[0]], ['under', fam.dirs[1]]]} />
        <Seg label="Últimos" value={size} onChange={n => set({ size: n })} options={WINDOWS.map(n => [n, String(n)] as const)} />
        <label className="td-in w"><span>Competición</span><select value={league ?? ''} onChange={e => set({ league: e.target.value ? Number(e.target.value) : null })}>
          <option value="">Todas las de este día</option>{leagues.map(([country, list]) => <optgroup key={country} label={country}>{list.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</optgroup>)}</select></label>
        <label className="td-in"><span>Porcentaje mínimo</span><select value={min} onChange={e => set({ min: Number(e.target.value) })}>{MINS.map(m => <option key={m} value={m}>{m ? `${m}%` : 'Sin mínimo'}</option>)}</select></label>
        <label className="td-check"><input type="checkbox" checked={full || size === MIN_GAMES} disabled={size === MIN_GAMES} onChange={e => set({ full: e.target.checked })} /> Solo muestra completa ({size} de {size})</label>
        <Seg label="Partidos" value={only ? 'only' : 'all'} onChange={v => set({ only: v === 'only' })} options={[['all', 'Todos con tendencias'], ['only', 'Solo alineados']]} />
        <input className="td-search" value={state.q} onChange={e => set({ q: e.target.value })} placeholder="Buscar equipo…" aria-label="Buscar equipo en los partidos del día" />
        <p className="td-rule">Partidos del {nice(date)}. <b>Tendencia individual</b>: un equipo llega a {min ? `${min}%` : 'cualquier porcentaje'} en «{trend.label}» en sus últimos {size}{full ? '' : ` (desde ${MIN_GAMES} partidos)`}. <b>Alineada</b>: {trend.kind === 'shared' ? `los dos cumplen «${trend.label}»` : `uno cumple «${trend.label}» y el rival «${trend.rivalLabel}»`}, cada uno en {need}% o más de sus últimos {size}, con la muestra completa.</p>
      </section>
      {day.loading ? <Empty title="Buscando la lista guardada de esta fecha…" />
        : !fixtures.list.length ? <Empty title={day.items.length ? `La lista guardada no tiene partidos programados el ${nice(date)}` : `No hay una lista guardada para el ${nice(date)}`}>
          TENDENCIAS no consulta a la API: abrí esta fecha en 1 GOL PRIMER TIEMPO y después volvé. Acá solo se muestran partidos de esta fecha; el ranking general sigue en su apartado.
          {fixtures.moved + fixtures.off > 0 ? ` (${plural(fixtures.moved, 'partido figura', 'partidos figuran')} en la lista con otra fecha y ${plural(fixtures.off, 'está aplazado o cancelado', 'están aplazados o cancelados')}.)` : ''}</Empty>
        : loading || !result ? <Empty title="Leyendo los históricos guardados…">{total ? `${read} de ${total} temporadas` : 'Buscando competiciones'}</Empty>
        : <>
          <section className="td-card td-cov" aria-label="Cobertura de los partidos del día">
            <div><b>{c!.scheduled}</b><span>Partidos programados</span></div>
            <div><b>{c!.history}</b><span>Con históricos disponibles</span></div>
            <div><b>{c!.full}</b><span>Con muestras completas ({size} y {size})</span></div>
            <div className="ind"><b>{c!.individual}</b><span>Con tendencias individuales</span></div>
            <div className="ok"><b>{c!.aligned}</b><span>Con tendencias alineadas</span></div>
            <p>Mercado «{trend.label}», últimos {size}{leagueName ? ` · ${leagueName}` : ''}. Los alineados también cuentan como individuales. Partidos terminados antes de las 00:00 del {nice(date)} (hora de Colombia).{fixtures.off ? ` ${plural(fixtures.off, 'aplazado o cancelado no se cuenta', 'aplazados o cancelados no se cuentan')}.` : ''}{day.updatedAt ? ` Lista guardada el ${dateTime(day.updatedAt)}.` : ''}</p>
          </section>
          <section className="td-card">
            <h3>{trend.label}: partidos del {nice(date)}{leagueName ? ` · ${leagueName}` : ''}</h3>
            <p className="td-sub" role="status">{shown.length ? `${from + 1}–${Math.min(from + state.per, shown.length)} de ${plural(shown.length, 'partido', 'partidos')}` : only ? 'Ningún partido de esta fecha tiene la tendencia alineada con estos filtros' : 'Ningún partido de esta fecha tiene tendencias con estos filtros'}{words ? ` (la búsqueda mira ${rows.length})` : ''} · primero los alineados, después los individuales</p>
            {shown.length > 0 && <div className="td-scroll"><table className="td-rk td-day">
              <thead><tr><th>#</th><th>Hora</th><th>Partido</th><th>Local</th><th>Visitante</th><th>Tendencia</th><th aria-label="Detalle" /></tr></thead>
              <tbody>{shown.slice(from, from + state.per).map(r => {
                const f = r.fixture, pair = pairOf(r.best), isOpen = open === f.id;
                const extra = otherAligned(r, trend);
                return (
                  <Fragment key={f.id}>
                    <Marked as="tr" find={`td:${f.id}`} className={`${isOpen ? 'open ' : ''}${r.aligned ? 'al' : 'iv'}`}>
                      <td>{r.place}</td>
                      <td><b>{hour(f.date)}</b></td>
                      <td><span className="td-pair"><span><Logo src={f.home_team.logo} alt="" size={16} /> <b>{f.home_team.name}</b></span><span><Logo src={f.away_team.logo} alt="" size={16} /> <b>{f.away_team.name}</b></span>
                        <small className="td-comp">{competitionEs(f.league_id, f.competition)}{f.country ? ` · ${countryEs(f.country === 'World' ? null : f.country)}` : ''}</small></span></td>
                      {([0, 1] as const).map(i => <td key={i} className={sideHit(r, trend, i) ? (r.aligned ? 'hit ok' : 'hit') : ''}><small className="td-lab">{sideLabel(r, trend, i)}</small><Count f={pair[i]} size={size} /></td>)}
                      <td>{r.aligned ? <span className="td-st ok">✓ Alineada <small>{trend.kind === 'shared' ? 'compartida' : 'complementaria'}</small></span>
                        : <span className="td-st ind">Tendencia individual <small>{who(r, trend)}</small></span>}
                        {extra.length > 0 && <small className="td-also" title={extra.map(cardLabel).join(' · ')}>También alineado (últ. {COMBO_WINDOW}): {extra.slice(0, 2).map(cardLabel).join(' · ')}{extra.length > 2 ? ` · +${extra.length - 2}` : ''}</small>}</td>
                      <td><button type="button" className="td-open" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : f.id)}>{isOpen ? 'Cerrar' : 'Ver partidos'}</button></td>
                    </Marked>
                    {isOpen && <tr className="td-det"><td colSpan={7}><DaySamples row={r} trend={trend} size={size} pair={pair} date={date} /><button type="button" className="td-more" onClick={() => onOpen(f)}>Abrir el análisis de {f.home_team.name} – {f.away_team.name}</button></td></tr>}
                  </Fragment>
                );
              })}</tbody>
            </table></div>}
            {shown.length > 25 && <div className="td-pages">
              <button type="button" disabled={!page} onClick={() => { keep(); setOpen(null); onState({ ...state, page: page - 1 }); }}>◀ Anterior</button><span>Página {page + 1} de {pages}</span>
              <button type="button" disabled={page >= pages - 1} onClick={() => { keep(); setOpen(null); onState({ ...state, page: page + 1 }); }}>Siguiente ▶</button>
              <Seg label="Por página" value={state.per} onChange={per => set({ per })} options={PER_PAGE.map(n => [n, String(n)] as const)} />
            </div>}
          </section>
          <details className="td-foot"><summary>Cómo se arma «Partidos del día»</summary>
            <p>Solo entran los partidos de la lista guardada del {longDay(date)}, según su hora real en Colombia; cada partido aparece una vez. Los que figuran en la lista con otra fecha, los aplazados y los cancelados no entran. Equipos sin partido ese día no aparecen.</p>
            <p>Cada equipo se mide con sus últimos partidos de esa misma competición terminados antes de las 00:00 del {nice(date)}: el mismo corte para todos los partidos del día. Dos equipos con el mismo nombre en competiciones distintas se cuentan por separado.</p>
            <p>«También alineado» usa la regla del aviso de las tarjetas: últimos {COMBO_WINDOW} de la competición, {ALIGN_FLOOR}% o más en los dos y muestra completa.</p>
            <p>Son frecuencias de partidos ya jugados: no son probabilidades ni pronósticos. Sin consultas a la API.</p></details>
        </>}
    </>
  );
}

function DaySamples({ row, trend, size, pair, date }: { row: DayRow; trend: Trend; size: number; pair: [Freq, Freq]; date: string }) {
  return <><div className="td-two">{([0, 1] as const).map(i => {
    const e = row.sides[i].entry, test = sideTest(row, trend, i), f = pair[i];
    return <div key={i}><h4>{SIDE[i]}: {e.name} · {sideLabel(row, trend, i)}{f.n ? `: ${f.hits} de ${f.n}` : ''}</h4>
      <ol className="td-sample">{e.games.slice(0, size).map(g => { const ok = test(g); return <li key={g.id} className={ok ? 'y' : ''}><span>{shortDate(g.date)}</span><span>{g.home ? 'vs.' : 'en'} {g.opponent}</span><b>{g.gf}-{g.ga}</b><i aria-label={ok ? 'cumplió' : 'no cumplió'}>{ok ? '✓' : '–'}</i></li>; })}</ol></div>;
  })}</div><p className="td-sub">Marcador leído desde cada equipo: primero sus goles. Del más reciente al más antiguo. Todos terminados antes del {nice(date)}.</p></>;
}
