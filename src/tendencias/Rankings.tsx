// Clasificaciones de tendencias y oponente alineado. Dibuja lo que calcula ranking.ts con los datos guardados que entrega data.ts.
import { Fragment, useMemo, useRef, useState } from 'react';
import { Marked } from '../finder/Marked';
import { useList } from '../finder/core';
import type { StudioFixture } from '../studio/data';
import { competitionEs, countryEs, fold } from '../studio/competitions';
import { Logo, dateTime, shortDate } from '../studio/ui';
import { WINDOWS, type Freq, type Window } from './model';
import { FAMILIES, LINES, MIN_GAMES, alignMin, leagueAverage, rankTeams, trendOf, type Dir, type Entry, type Family, type Line, type Pool, type RankRow, type Status, type Test, type Trend } from './ranking';
import { DayRanking, type DayList } from './DayRanking';
import { Empty, Seg, plural } from './views';

/** `sub`: Partidos del día (predeterminado) o ranking general. `only`: en Partidos del día, solo los alineados. */
export type RankState = { sub: 'dia' | 'general'; only: boolean; family: Family; line: Line; dir: Dir; size: Window; league: number | null; min: number; full: boolean; aligned: boolean; q: string; per: number; page: number };
export const RANK_DEFAULT: RankState = { sub: 'dia', only: false, family: 'goals', line: 2.5, dir: 'over', size: 10, league: null, min: 70, full: true, aligned: false, q: '', per: 25, page: 0 };
export const MINS = [0, 50, 60, 70, 80, 90, 100];
export const PER_PAGE = [25, 50, 100];
export const pc = (f: Freq) => `${Math.round((f.hits / f.n) * 100)}%`;

export function StatusTag({ status, trend }: { status: Status; trend: Trend }) {
  if (status === 'aligned') return <span className="td-st ok">✓ Alineado <small>{trend.kind === 'shared' ? 'compartida' : 'complementaria'}</small></span>;
  if (status === 'none') return <em>Sin próximo partido</em>;
  return <span className="td-st">{status === 'not' ? 'No alineado' : 'Muestra incompleta'}</span>;
}
export const Count = ({ f, size }: { f: Freq; size: number }) => (f.n ? <><b>{pc(f)}</b> <small className={f.n < size ? 'part' : ''}>{f.hits}/{f.n}{f.n < size ? ` de ${size}` : ''}</small></> : <em>sin partidos</em>);

/** Ctrl + F en una clasificación por páginas: abre la página del resultado y, al cerrar, vuelve a la que estaba. */
export function usePages(state: RankState, page: number, onState: (s: RankState) => void) {
  const was = useRef<number | null>(null), to = (p: number) => { if (p !== state.page) onState({ ...state, page: p }); };
  return {
    go: (index: number) => { was.current ??= page; to(Math.floor(index / state.per)); },
    reset: () => { if (was.current != null) { to(was.current); was.current = null; } },
    /** La persona cambió de página o de filtro: esa es la vista que se conserva. */ keep: () => { was.current = null; },
  };
}

const SUBS = [['dia', 'PARTIDOS DEL DÍA'], ['general', 'RANKING GENERAL']] as const;
/** Dos apartados: Partidos del día (solo los partidos de esa fecha) y el ranking general, que queda como estaba. */
export function Rankings({ day, date, ...props }: GeneralProps & { day: DayList; date: string }) {
  const { state, onState } = props;
  return (
    <>
      <div className="td-subs" role="tablist" aria-label="Tipo de ranking">
        {SUBS.map(([id, label]) => <button type="button" role="tab" key={id} aria-selected={state.sub === id} className={state.sub === id ? 'on' : ''} onClick={() => { if (state.sub !== id) onState({ ...state, sub: id, page: 0 }); }}>{label}</button>)}
      </div>
      {state.sub === 'general' ? <General {...props} />
        : <DayRanking pool={props.pool} loading={props.loading} read={props.read} total={props.total} day={day} date={date} state={state} onState={onState} onOpen={props.onOpen} />}
    </>
  );
}

type GeneralProps = { pool: Pool | null; loading: boolean; read: number; total: number; days: string[]; state: RankState; onState: (s: RankState) => void; onOpen: (f: StudioFixture) => void };
function General({ pool, loading, read, total, days, state, onState, onOpen }: GeneralProps) {
  const [open, setOpen] = useState<string | null>(null);
  const set = (change: Partial<RankState>) => { keep(); setOpen(null); onState({ ...state, page: 0, ...change }); };
  const { family, line, dir, size, min, full, aligned } = state;
  const fam = FAMILIES.find(f => f.id === family)!;
  const trend = useMemo(() => trendOf(family, line, dir), [family, line, dir]);
  const league = state.league != null && pool?.leagues.has(state.league) ? state.league : null;
  const rows = useMemo(() => (pool ? rankTeams(pool, trend, { size, min, full, aligned, league }) : []), [pool, trend, size, min, full, aligned, league]);
  const averages = useMemo(() => { const cache = new Map<number, Freq | null>(); return (id: number) => { if (!cache.has(id)) cache.set(id, leagueAverage(pool?.leagues.get(id), trend.test)); return cache.get(id) ?? null; }; }, [pool, trend]);
  const leagues = useMemo(() => {
    const groups = new Map<string, { id: number; name: string }[]>();
    for (const l of pool?.leagues.values() ?? []) { const c = countryEs(l.country === 'World' ? null : l.country); groups.set(c, [...groups.get(c) ?? [], { id: l.id, name: competitionEs(l.id, l.name) }]); }
    return [...groups].sort((a, b) => a[0].localeCompare(b[0], 'es')).map(([c, list]) => [c, list.sort((a, b) => a.name.localeCompare(b.name, 'es'))] as const);
  }, [pool]);
  const words = fold(state.q);
  const shown = useMemo(() => (words ? rows.filter(r => fold(r.entry.name).includes(words)) : rows), [rows, words]);
  const pages = Math.max(1, Math.ceil(shown.length / state.per)), page = Math.min(state.page, pages - 1), from = page * state.per;
  const leagueName = (id: number) => { const l = pool?.leagues.get(id); return l ? competitionEs(id, l.name) : '—'; };
  const need = alignMin(min);
  const { keep, ...move } = usePages(state, page, onState);
  const rival = (e: Entry) => { const f = e.next?.fixture; return f && (e.next?.home ? f.away_team.name : f.home_team.name); };
  const hidden = useMemo(() => { const seen = new Set(shown.map(r => r.entry.key)); return [...pool?.entries.values() ?? []].filter(e => !seen.has(e.key)).map(entry => ({ entry }) as RankRow); }, [pool, shown]);
  useList({
    items: shown, hidden, fields: ({ entry: e }) => [e.name, rival(e), leagueName(e.leagueId), countryEs(pool?.leagues.get(e.leagueId)?.country === 'World' ? null : pool?.leagues.get(e.leagueId)?.country), e.next?.fixture.league_season, e.next && shortDate(e.next.fixture.date)],
    hit: ({ entry: e, place, own }) => ({ id: `td:${e.key}`, place, title: e.name, note: `${leagueName(e.leagueId)}${rival(e) ? ` · próximo rival: ${rival(e)}` : ''}`, right: pc(own) }), ...move,
  });

  return (
    <>
      <section className="td-card td-filters">
        <label className="td-in"><span>Mercado</span><select value={family} onChange={e => set({ family: e.target.value as Family })}>{FAMILIES.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}</select></label>
        {fam.lines && <label className="td-in s"><span>Línea</span><select value={line} onChange={e => set({ line: Number(e.target.value) as Line })}>{LINES.map(l => <option key={l} value={l}>{String(l).replace('.', ',')}</option>)}</select></label>}
        <Seg label={fam.lines ? 'Sentido' : family === 'btts' ? 'Marcan' : 'Resultado'} value={dir} onChange={(d: Dir) => set({ dir: d })} options={[['over', fam.dirs[0]], ['under', fam.dirs[1]]]} />
        <Seg label="Últimos" value={size} onChange={n => set({ size: n })} options={WINDOWS.map(n => [n, String(n)] as const)} />
        <label className="td-in w"><span>Competición</span><select value={league ?? ''} onChange={e => set({ league: e.target.value ? Number(e.target.value) : null })}>
          <option value="">Todas las guardadas</option>{leagues.map(([c, list]) => <optgroup key={c} label={c}>{list.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</optgroup>)}</select></label>
        <label className="td-in"><span>Porcentaje mínimo</span><select value={min} onChange={e => set({ min: Number(e.target.value) })}>{MINS.map(m => <option key={m} value={m}>{m ? `${m}%` : 'Sin mínimo'}</option>)}</select></label>
        <label className="td-check"><input type="checkbox" checked={full || size === MIN_GAMES} disabled={size === MIN_GAMES} onChange={e => set({ full: e.target.checked })} /> Solo muestra completa ({size} de {size})</label>
        <label className="td-check"><input type="checkbox" checked={aligned} onChange={e => set({ aligned: e.target.checked })} /> <b>Solo oponente alineado</b></label>
        <input className="td-search" value={state.q} onChange={e => set({ q: e.target.value })} placeholder="Buscar equipo…" aria-label="Buscar equipo en el ranking" />
        <p className="td-rule">Equipo: <b>{trend.label}</b> · Próximo rival: <b>{trend.rivalLabel}</b>. {trend.kind === 'shared' ? 'Alineación compartida: los dos cumplen lo mismo' : 'Alineación complementaria: el rival cumple la contraparte'}, cada uno en {need}% o más de sus últimos {size}.</p>
      </section>
      {loading ? <Empty title="Leyendo los históricos guardados…">{total ? `${read} de ${total} temporadas` : 'Buscando competiciones'}</Empty> : !pool?.entries.size ? <Empty title="No hay históricos guardados alrededor de esta fecha">TENDENCIAS no consulta a la API: usa lo que ya se abrió en 1 GOL PRIMER TIEMPO.</Empty> : (
        <section className="td-card">
          <h3>{trend.label}: últimos {size} partidos{league != null ? ` · ${leagueName(league)}` : ''}</h3>
          <p className="td-sub" role="status">{shown.length ? `${from + 1}–${Math.min(from + state.per, shown.length)} de ${plural(shown.length, 'equipo', 'equipos')}` : 'Ningún equipo cumple estos filtros'}{words ? ` (la búsqueda mira ${rows.length})` : ''} · datos anteriores al {dateTime(new Date(pool.ref).toISOString())}{!full && size > MIN_GAMES ? ` · incluye muestras parciales desde ${MIN_GAMES} partidos` : ''}</p>
          {shown.length > 0 && <div className="td-scroll"><table className="td-rk">
            <thead><tr><th>#</th><th>Equipo</th><th>Frecuencia</th><th title="Promedio de la competición para la misma tendencia">Comp.</th><th>Próximo partido</th><th>Rival: {trend.rivalLabel.toLowerCase()}</th><th>Alineación</th><th aria-label="Detalle" /></tr></thead>
            <tbody>{shown.slice(from, from + state.per).map(r => {
              const { entry: e } = r, base = averages(e.leagueId), isOpen = open === e.key, f = e.next?.fixture, opp = f && (e.next?.home ? f.away_team : f.home_team);
              return (
                <Fragment key={e.key}>
                  <Marked as="tr" find={`td:${e.key}`} className={isOpen ? 'open' : ''}>
                    <td>{r.place}</td>
                    <td><span className="tm"><Logo src={e.logo} alt="" size={22} /><span><b>{e.name}</b><small>{leagueName(e.leagueId)} · {countryEs(pool.leagues.get(e.leagueId)?.country === 'World' ? null : pool.leagues.get(e.leagueId)?.country)}</small></span></span></td>
                    <td><Count f={r.own} size={size} /></td>
                    <td>{base ? pc(base) : <em>s/d</em>}</td>
                    <td>{f && opp ? <span className="tm"><Logo src={opp.logo} alt="" size={18} /><span>{opp.name}<small>{dateTime(f.date)} · {e.next?.home ? 'de local' : 'de visitante'}</small></span></span> : <em>—</em>}</td>
                    <td>{r.rivalFreq ? <Count f={r.rivalFreq} size={size} /> : <em>—</em>}</td>
                    <td><StatusTag status={r.status} trend={trend} /></td>
                    <td><button type="button" className="td-open" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : e.key)}>{isOpen ? 'Cerrar' : 'Ver partidos'}</button></td>
                  </Marked>
                  {isOpen && <tr className="td-det"><td colSpan={8}><Samples row={r} trend={trend} size={size} />{f && <button type="button" className="td-more" onClick={() => onOpen(f)}>Abrir el análisis de {f.home_team.name} – {f.away_team.name}</button>}</td></tr>}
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
      )}
      {!loading && pool && pool.entries.size > 0 && <details className="td-foot"><summary>Qué datos incluye «Todas las guardadas»</summary>
        <p>{pool.leagues.size} competiciones, {pool.entries.size.toLocaleString('es-CO')} equipos y {pool.matches.toLocaleString('es-CO')} partidos terminados, del {shortDate(new Date(pool.first ?? 0).toISOString())} al {shortDate(new Date(pool.last ?? 0).toISOString())}. No son todas las del mundo: solo las que ya se guardaron y aparecen en las listas cercanas a la fecha elegida. Sin amistosos.</p>
        <p>Cada equipo se cuenta por separado en cada competición y no se mezclan. Se usan la temporada actual y la anterior; en copas, las últimas cinco. Los partidos que todavía no se guardaron no están.</p>
        <p>El próximo partido sale de {plural(days.length, 'lista guardada', 'listas guardadas')}{days.length ? `, hasta el ${shortDate(`${days[days.length - 1]}T12:00:00-05:00`)}` : ''}. Si el partido es de otra fecha, figura como «Sin próximo partido».</p>
        <p>Son frecuencias de partidos ya jugados: no son probabilidades ni pronósticos. Sin consultas a la API.</p></details>}
    </>
  );
}

function Samples({ row, trend, size }: { row: RankRow; trend: Trend; size: number }) {
  const list = (name: string, e: Entry | null, label: string, test: Test, f: Freq | null) => (
    <div><h4>{name} · {label}{f?.n ? `: ${f.hits} de ${f.n}` : ''}</h4>
      {e?.games.length ? <ol className="td-sample">{e.games.slice(0, size).map(g => { const ok = test(g); return <li key={g.id} className={ok ? 'y' : ''}><span>{shortDate(g.date)}</span><span>{g.home ? 'vs.' : 'en'} {g.opponent}</span><b>{g.gf}-{g.ga}</b><i aria-label={ok ? 'cumplió' : 'no cumplió'}>{ok ? '✓' : '–'}</i></li>; })}</ol> : <p className="td-sub">Sin partidos guardados en esta competición.</p>}</div>
  );
  const f = row.entry.next?.fixture, opp = f && (row.entry.next?.home ? f.away_team.name : f.home_team.name);
  return <><div className="td-two">{list(row.entry.name, row.entry, trend.label, trend.test, row.own)}{opp && list(opp, row.rival, trend.rivalLabel, trend.rivalTest, row.rivalFreq)}</div><p className="td-sub">Marcador leído desde cada equipo: primero sus goles. Del más reciente al más antiguo.</p></>;
}
