// TENDENCIAS DE LOS EQUIPOS. Módulo independiente: cálculos en model.ts, lectura en data.ts, vistas en views.tsx y estilos propios (.td-…).
// Muestra frecuencias históricas de partidos guardados. No consulta a API-Football ni tiene botones que lo hagan.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Finder } from '../finder/Finder';
import { Marked, gapText } from '../finder/Marked';
import { useExtra, useList } from '../finder/core';
import { savedEvidence, type StudioFixture } from '../studio/data';
import { analysisGap, streakGap } from '../studio/completeHistory';
import { RefreshHistory, StreakNotice } from '../studio/RefreshHistory';
import { refreshTarget, reportFor } from '../studio/historyRefresh';
import { buildTeamIndex } from '../studio/engine';
import { competitionEs, countryEs } from '../studio/competitions';
import { backToFavorites, backToTable } from '../studio/tableReturn';
import { Logo, dateKey, dateTime, hour, shiftDate, shortDate, type Route } from '../studio/ui';
import { useAllSaved, useCompetition, useSavedAnalysis, useSavedDay, type SavedDay } from './data';
import { CONDITIONS, WINDOWS, byVenue, leagueRows, ranking, rowsFromAnalysis, rowsFromHistory, venueOf, type Condition, type Side, type Window } from './model';
import { CARD_COMBOS, CARD_SHOWN, COMBOS, COMBO_WINDOW, ALIGN_FLOOR, buildPool, cardLabel, cardOrder, coincidences, sides, type Coincidence } from './ranking';
import { alignmentReader, alignmentRef } from './aligned';
import { Rankings } from './Rankings';
import { isStep, maxRankDate, queryOf, readNav, writeNav, type Nav, type Universe } from './nav';
import { Empty, Form, Seg, VIEWS, Views, Warnings, plural, type Alignment, type Team, type View } from './views';
import './tendencias.css';

const startOf = (date: string) => Date.parse(`${date}T00:00:00-05:00`);
const SECTIONS = [['partidos', 'Partidos'], ['rankings', 'Rankings y oponente alineado']] as const;
const hrefOf = (n: Nav, today: string) => { const q = writeNav(n, today); return `#/tendencias${q ? `?${q}` : ''}`; };

export function Tendencias({ route }: { route: Route }) {
  const [today] = useState(() => dateKey());
  const [nav, setNav] = useState<Nav>(() => readNav(route.query, today));
  const current = useRef(nav);
  /** Cambia el estado y la dirección. Abrir o cerrar un partido, cambiar de sección o de vista agrega un paso al historial. */
  const update = useCallback((change: Partial<Nav>) => {
    const prev = current.current, next = { ...prev, ...change };
    current.current = next;
    setNav(next);
    const href = hrefOf(next, today);
    if (href !== window.location.hash) window.history[isStep(prev, next) ? 'pushState' : 'replaceState'](null, '', href);
  }, [today]);
  // Atrás, adelante, recarga o un enlace: la dirección manda.
  useEffect(() => {
    const sync = () => {
      if (!/^#\/?tendencias(\?|$)/.test(window.location.hash)) return;
      const next = readNav(queryOf(window.location.hash), today);
      current.current = next;
      setNav(next);
    };
    sync();
    window.history.replaceState(null, '', hrefOf(current.current, today));
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => { window.removeEventListener('popstate', sync); window.removeEventListener('hashchange', sync); };
  }, [today]);

  const { sec, date, rdate, q, combo, fixture } = nav;
  const day = useSavedDay(date);
  // El partido abierto desde el ranking puede ser de otro día: se lee ese día sin cambiar la lista.
  const other = useSavedDay(fixture && nav.fday && nav.fday !== date ? nav.fday : null);
  const fx = fixture == null ? null : (nav.fday && nav.fday !== date ? other : day).items.find(f => f.id === fixture) ?? null;
  const fxLoading = fixture != null && !fx && (nav.fday && nav.fday !== date ? other : day).loading;
  const ranking = sec === 'rankings';
  /** Partidos del día: solo la lista de esa fecha, con el corte a las 00:00 de ese día. */
  const daily = ranking && nav.rank.sub === 'dia';
  const rday = useSavedDay(daily ? rdate : null);
  const rmax = maxRankDate(nav.rank.sub, today);
  // Clasificaciones y coincidencias: solo se leen los históricos cuando hacen falta.
  const center = ranking ? rdate : date;
  // La lista de partidos también los lee, para el aviso de tendencia alineada de cada tarjeta.
  const saved = useAllSaved(center, ranking || !!combo || fixture == null);
  const pool = useMemo(() => {
    if (!ranking || saved.loading || !saved.days.length) return null;
    // Hoy, hasta este momento; en una fecha pasada, solo lo anterior a ese día. En la lista de partidos, siempre lo anterior al día.
    // Partidos del día: siempre las 00:00 de esa fecha en Colombia, igual para todos los partidos (también hoy y en fechas futuras).
    const ref = daily ? startOf(center) : ranking && center === dateKey() ? Date.now() : Math.min(Date.now(), startOf(center));
    return buildPool(saved.histories, saved.fixtures, ref);
  }, [saved.loading, saved.days, saved.histories, saved.fixtures, ranking, daily, center]);
  /** Aviso de cada tarjeta: las coincidencias confirmadas del partido, las mismas que el indicador de la tabla principal y la evaluación. */
  const { aligned, pending } = useMemo(() => {
    const out = new Map<number, Coincidence[]>(), unknown = new Set<number>();
    if (saved.loading || !saved.days.length || ranking) return { aligned: null, pending: unknown };
    const { confirmed, unsure } = alignmentReader(saved.histories, saved.reviews, saved.fixtures, alignmentRef(date));
    for (const f of day.items) { if (unsure(f)) unknown.add(f.id); else { const c = confirmed(f); if (c.length) out.set(f.id, c); } }
    return { aligned: out, pending: unknown };
  }, [saved.loading, saved.days, saved.histories, saved.reviews, saved.fixtures, ranking, date, day.items]); // eslint-disable-line react-hooks/exhaustive-deps
  /** El filtro sale de la misma lista que el aviso. */
  const matched = useMemo(() => {
    if (!combo || !aligned) return null;
    return new Map([...aligned].map(([id, l]) => [id, l.filter(x => combo === 'any' || x.id === combo)] as const).filter(([, l]) => l.length));
  }, [combo, aligned]);
  const list = useMemo(() => {
    const words = q.trim().toLowerCase();
    return [...day.items].sort((a, b) => Date.parse(a.date) - Date.parse(b.date))
      .filter(f => !words || `${f.home_team.name} ${f.away_team.name} ${f.competition} ${competitionEs(f.league_id, f.competition)} ${countryEs(f.country ?? '')}`.toLowerCase().includes(words))
      .filter(f => !matched || matched.has(f.id));
  }, [day.items, q, matched]);
  const move = (d: string) => { if (!d) return; update(ranking ? { rdate: d > rmax ? rmax : d, fixture: null, fday: null } : { date: d, fixture: null, fday: null }); };
  const open = (f: StudioFixture) => update({ fixture: f.id, fday: dateKey(new Date(f.date)) });
  const shownDate = ranking ? rdate : date;
  const first: View = ranking || combo ? 'mercados' : 'resumen';
  /** Se llegó con el indicador de la tabla principal: se puede volver a ella tal como estaba. */
  const table = backToTable(fixture), favorites = backToFavorites(fixture);
  const back = ranking ? 'Volver al ranking' : 'Volver a partidos';
  return (
    <>
    <Finder placeholder="Buscar equipo…" what={fixture != null ? 'el partido y lo que muestra esta vista del análisis: rivales, competiciones y mercados' : ranking && !daily ? 'equipos, rivales y competiciones de toda la clasificación' : 'equipos, competiciones y temporadas de todos los partidos de esta vista'} />
    <div className="td">
      <div className="td-modes" role="tablist" aria-label="Sección">
        {SECTIONS.map(([id, label]) => <button type="button" role="tab" key={id} aria-selected={sec === id} className={sec === id ? 'on' : ''} onClick={() => update({ sec: id, fixture: null, fday: null })}>{label}</button>)}
      </div>
      <div className="td-pick">
        <span className="td-date">
          <button type="button" aria-label="Día anterior" onClick={() => move(shiftDate(shownDate, -1))}>◀</button>
          <input type="date" value={shownDate} max={ranking ? rmax : undefined} aria-label="Fecha" onChange={e => move(e.target.value)} />
          <button type="button" aria-label="Día siguiente" disabled={ranking && rdate >= rmax} onClick={() => move(shiftDate(shownDate, 1))}>▶</button>
        </span>
        {daily ? <span className="td-note">Partidos programados para esta fecha · tendencias con partidos terminados antes de las 00:00 de ese día (hora de Colombia)</span>
          : ranking ? <span className="td-note">{rdate === today ? 'Clasificación de hoy' : 'Clasificación como se veía ese día, sin usar resultados posteriores'} · La fecha es el corte de los datos: los partidos de estos equipos pueden ser de otros días</span>
          : !fixture && <><input className="td-search" value={q} onChange={e => update({ q: e.target.value })} placeholder="Buscar equipo, liga o país…" aria-label="Buscar partido" />
            <label className="td-in"><span>Tendencias alineadas</span><select value={combo} onChange={e => update({ combo: e.target.value })}><option value="">Todos los partidos</option><option value="any">Con alguna coincidencia</option>{COMBOS.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label></>}
      </div>
      {fixture != null && (fx || fxLoading) && <nav className="td-crumb" aria-label="Ubicación">
        <span><button type="button" className="td-link" onClick={() => update({ fixture: null, fday: null })}>{ranking ? 'Rankings' : 'Partidos'}</button> › {shortDate(`${nav.fday ?? date}T12:00:00`)} › <b>{fx ? `${fx.home_team.name} – ${fx.away_team.name}` : 'Buscando el partido…'}</b></span>
        <span className="td-crumb-go">
          {table && <button type="button" className="td-back" onClick={() => { window.location.hash = table; }}>◀ Volver a 1 GOL PRIMER TIEMPO</button>}
          {favorites && <button type="button" className="td-back" onClick={() => { window.location.hash = favorites; }}>◀ Volver a FAVORITOS</button>}
          <button type="button" className="td-back" onClick={() => update({ fixture: null, fday: null })}>◀ {back}</button>
          <button type="button" className="td-back" onClick={() => update({ sec: ranking ? 'partidos' : 'rankings', fixture: null, fday: null })}>{ranking ? 'Ir a partidos' : 'Ir a rankings'}</button>
        </span>
      </nav>}
      {!fx && saved.unsure && <p className="td-warn">La copia central no respondió a tiempo: pueden faltar competiciones o próximos partidos. Recargá la página en un minuto.</p>}
      {fx ? <Analysis key={fx.id} fx={fx} nav={nav} first={first} onNav={update} />
        : fxLoading ? <Empty title="Buscando el partido guardado…" />
        : ranking ? <Rankings pool={pool} loading={saved.loading} read={saved.read} total={saved.total} days={saved.days} state={nav.rank} day={rday} date={rdate}
          onState={rank => update({ rank, ...(rdate > maxRankDate(rank.sub, today) ? { rdate: today } : {}) })} onOpen={open} />
        : combo && saved.loading ? <Empty title="Buscando coincidencias en los históricos guardados…">{saved.total ? `${saved.read} de ${saved.total} temporadas` : null}</Empty>
        : <MatchList list={list} day={day} searching={!!q.trim()} wanted={fixture != null} matched={matched} aligned={aligned} pending={pending} reading={saved.loading ? `${saved.read} de ${saved.total}` : null}
          onPick={(id, detail) => { const f = day.items.find(x => x.id === id); if (f) update({ fixture: f.id, fday: dateKey(new Date(f.date)), ...(detail ? { view: 'mercados' as View } : {}) }); }} />}
    </div>
    </>
  );
}

const STEP = 60;
function MatchList({ list, day, searching, wanted, matched, aligned, pending, reading, onPick }: { list: StudioFixture[]; day: SavedDay; searching: boolean; wanted: boolean; matched: Map<number, Coincidence[]> | null;
  aligned: Map<number, Coincidence[]> | null; /** Partidos con histórico incompleto: no se sabe si hay coincidencias. */ pending: ReadonlySet<number>; reading: string | null; onPick: (id: number, detail?: boolean) => void }) {
  const [limit, setLimit] = useState(STEP);
  // Ctrl + F: todos los partidos que dejan los filtros, también los que siguen en «Ver más».
  const { extra, ...move } = useExtra(list.length, limit);
  const hidden = useMemo(() => { const seen = new Set(list.map(f => f.id)); return day.items.filter(f => !seen.has(f.id)); }, [list, day.items]);
  useList({
    items: list, hidden, fields: f => [f.home_team.name, f.away_team.name, competitionEs(f.league_id, f.competition), f.competition, f.country ? countryEs(f.country) : null, f.league_season, hour(f.date)],
    hit: (f, i) => ({ id: `td:${f.id}`, place: i + 1, title: f.home_team.name, vs: f.away_team.name, note: `${competitionEs(f.league_id, f.competition)}${f.country ? ` · ${countryEs(f.country)}` : ''}`, right: hour(f.date) }), ...move,
  });
  const draw = (f: StudioFixture) => {
    const found = aligned?.get(f.id), unsure = pending.has(f.id);
    const card = (find?: string) => (
      <Marked as="button" type="button" find={find} key={found || unsure ? undefined : f.id} onClick={() => onPick(f.id)}>
        <time>{hour(f.date)}</time>
        <span><b><Logo src={f.home_team.logo} alt="" size={16} /> {f.home_team.name}</b><b><Logo src={f.away_team.logo} alt="" size={16} /> {f.away_team.name}</b></span>
        <small>{competitionEs(f.league_id, f.competition)}{f.country ? ` · ${countryEs(f.country)}` : ''}</small>
      </Marked>
    );
    // Que falten datos no es lo mismo que no tener coincidencias: se avisa.
    if (unsure) return <Marked find={`td:${f.id}`} className="td-fx" key={f.id}>{card()}<UnsureNote onDetail={() => onPick(f.id, true)} /></Marked>;
    // Sin coincidencias la tarjeta queda igual que antes.
    return found ? <Marked find={`td:${f.id}`} className="td-fx" key={f.id}>{card()}<AlignedNote list={found} onDetail={() => onPick(f.id, true)} /></Marked> : card(`td:${f.id}`);
  };
  if (!day.items.length) return <Empty title={day.loading ? 'Buscando la lista guardada…' : 'Esta fecha no está guardada'}>{day.loading ? null : 'TENDENCIAS no consulta a la API. Abrí esta fecha en 1 GOL PRIMER TIEMPO y después volvé acá.'}</Empty>;
  return (
    <section className="td-card">
      <h3>Elegí un partido</h3>
      <p className="td-sub">{plural(list.length, 'partido', 'partidos')}{searching || matched ? ` de ${day.items.length}` : ''}{day.updatedAt ? ` · lista guardada el ${dateTime(day.updatedAt)}` : ''}{wanted && !day.loading ? ' · el partido del enlace no está en la lista guardada' : ''}</p>
      {matched && <p className="td-sub">Los dos equipos llegan a {ALIGN_FLOOR}% o más en sus últimos {COMBO_WINDOW} partidos de la misma competición, antes de este día. Describe el pasado: no es un pronóstico.</p>}
      {matched && pending.size > 0 && <p className="td-sub td-unsure" role="note">{plural(pending.size, 'partido queda', 'partidos quedan')} fuera del filtro por histórico incompleto: no se sabe si {pending.size === 1 ? 'tiene' : 'tienen'} coincidencias.</p>}
      {reading && <p className="td-sub" role="status">Buscando tendencias alineadas en los históricos guardados… {reading} temporadas</p>}
      {!list.length && <p className="td-sub">{matched ? 'Ningún partido cumple ese filtro con los datos guardados.' : 'Ningún partido coincide con la búsqueda.'}</p>}
      <div className="td-list">
        {list.slice(0, limit).map(draw)}
      </div>
      {extra && <><p className="find-gap">{gapText(extra)}</p><div className="td-list">{list.slice(extra.from, extra.to).map(draw)}</div></>}
      {list.length > limit && <button type="button" className="td-more" onClick={() => setLimit(n => n + STEP)}>Ver más ({list.length - limit})</button>}
    </section>
  );
}

/** Aviso de la tarjeta cuando al histórico del partido le faltan datos: no confirma ni descarta coincidencias. */
export const UnsureNote = ({ onDetail }: { onDetail: () => void }) => (
  <div className="td-alnote unsure" role="note">
    <p className="td-alhead">HISTÓRICO INCOMPLETO <small>coincidencias sin confirmar</small></p>
    <p className="td-alfoot"><button type="button" className="td-link" onClick={onDetail}>Ver detalle</button></p>
  </div>
);

/** Aviso de tendencia alineada dentro de la tarjeta: las más relevantes y, a pedido, el resto. */
function AlignedNote({ list, onDetail }: { list: Coincidence[]; onDetail: () => void }) {
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, CARD_SHOWN), rest = list.length - CARD_SHOWN;
  return (
    <div className="td-alnote">
      <p className="td-alhead"><i aria-hidden="true">✓</i> TENDENCIA ALINEADA <small>últ. {COMBO_WINDOW} · misma comp.</small></p>
      <ul>
        {shown.map(c => { const [h, a] = sides(c); return (
          <li key={`${c.id}${c.main}`} title={`${c.trend.kind === 'shared' ? 'Compartida' : 'Complementaria'}: los dos llegan a ${ALIGN_FLOOR}% o más en sus últimos ${COMBO_WINDOW} partidos de la competición, antes de este día.`}>
            <b>{cardLabel(c)}</b><small>Local: {h.hits}/{h.n} · Visitante: {a.hits}/{a.n}{all ? ` · ${c.trend.kind === 'shared' ? 'compartida' : 'complementaria'}` : ''}</small>
          </li>); })}
      </ul>
      <p className="td-alfoot">
        {rest > 0 && <button type="button" className="td-link" aria-expanded={all} onClick={() => setAll(v => !v)}>{all ? 'Ver menos' : `+${rest} ${rest === 1 ? 'tendencia' : 'tendencias'}`}</button>}
        <button type="button" className="td-link" onClick={onDetail}>Ver detalle</button>
      </p>
    </div>
  );
}

function Analysis({ fx, nav, first, onNav }: { fx: StudioFixture; nav: Nav; first: View; onNav: (change: Partial<Nav>) => void }) {
  // Vista, ventana, condición y datos viven en la dirección: se conservan al cambiar de partido, al volver atrás y al recargar.
  const view = nav.view ?? first, size = nav.size, cond = nav.cond, universe = nav.data;
  const setView = (v: View) => { if (v !== view) onNav({ view: v }); };
  const setSize = (n: Window) => onNav({ size: n });
  const setCond = (c: Condition) => onNav({ cond: c });
  const setUniverse = (u: Universe) => onNav({ data: u });
  const own = { home: fx.home_team.id ?? null, away: fx.away_team.id ?? null };
  const [ids, setIds] = useState<Record<Side, number | null>>(own);
  const [now] = useState(Date.now);
  const comp = useCompetition(fx);
  const saved = useSavedAnalysis(fx.id, universe === 'all');
  const before = Math.min(Date.parse(fx.date), now);
  const compName = competitionEs(fx.league_id, fx.competition);
  const swapped = ids.home !== own.home || ids.away !== own.away;
  const self = useMemo(() => [fx], [fx]);
  useList({ items: self, order: -1, fields: f => [f.home_team.name, f.away_team.name, compName, f.competition, f.country ? countryEs(f.country) : null, f.league_season, shortDate(f.date), hour(f.date)], hit: f => ({ id: `td-vs:${f.id}`, place: '', title: f.home_team.name, vs: f.away_team.name, note: compName, right: 'Partido' }) });

  const index = useMemo(() => buildTeamIndex(comp.matches), [comp.matches]);
  const league = useMemo(() => (universe === 'competition' ? leagueRows(comp.matches, before) : null), [comp.matches, before, universe]);
  /** Equipos de la temporada del partido: los que se pueden comparar. */
  const names = useMemo(() => {
    const out = new Map<number, { name: string; logo: string | null }>();
    for (const m of comp.matches) if (m.season === fx.league_season) for (const t of [m.home, m.away]) out.set(t.id, { name: t.name ?? '—', logo: t.logo });
    for (const t of [fx.home_team, fx.away_team]) if (t.id != null) out.set(t.id, { name: t.name, logo: t.logo ?? null });
    return out;
  }, [comp.matches, fx]);
  const teams = useMemo(() => {
    const team = (side: Side): Team => {
      const orig = side === 'home' ? fx.home_team : fx.away_team;
      const id = ids[side] ?? -1, known = names.get(id), venue = venueOf(cond, side);
      const base = { side, id, venue, name: known?.name ?? orig.name, logo: known?.logo ?? orig.logo ?? null };
      if (universe === 'competition') {
        const every = rowsFromHistory(index, id, before, compName), at = { home: byVenue(every, 'home'), away: byVenue(every, 'away') };
        return { ...base, every, at, rows: venue === 'all' ? every : at[venue], gap: streakGap(index.get(id) ?? [], id, before, comp.reviews) };
      }
      const r = rowsFromAnalysis(saved.a, side, orig.name, x => savedEvidence().unverified(x));
      return { ...base, every: r.all, at: { home: r.home, away: r.away }, rows: venue === 'all' ? r.all : r[venue], gap: analysisGap(savedEvidence(), saved.a, side, id, before) };
    };
    return [team('home'), team('away')] as const;
  }, [fx, index, saved.a, ids, cond, universe, names, before, compName, comp.reviews]);
  const incomplete = teams.filter(t => t.gap);
  /** Recuadro «Oponente alineado». Con los filtros iniciales es exactamente la lista del indicador; con otros, la misma regla sobre los partidos elegidos. */
  const alignment = useMemo((): Alignment => {
    const custom = swapped || cond !== 'all' || universe !== 'competition';
    if (custom) return { custom, unsure: teams.some(t => t.gap), list: cardOrder(coincidences(teams[0].rows, teams[1].rows, COMBO_WINDOW, ALIGN_FLOOR, CARD_COMBOS).filter(c => c.status === 'aligned')) };
    const reader = alignmentReader(comp.histories, comp.notes, [fx], alignmentRef(dateKey(new Date(fx.date)), now), now);
    return { custom, unsure: reader.unsure(fx), list: reader.confirmed(fx) };
  }, [teams, swapped, cond, universe, comp.histories, comp.notes, fx, now]);
  const ranks = useMemo(() => teams.map(t => (universe !== 'competition' ? []
    : ranking(new Map([...names.keys()].map(id => [id, byVenue(rowsFromHistory(index, id, before), t.venue).slice(0, size)])), t.id))), [teams, names, index, before, size, universe]);

  const loading = universe === 'competition' ? comp.loading : saved.loading;
  const empty = teams.every(t => !t.every.length);
  const options = [...names].sort((a, b) => a[1].name.localeCompare(b[1].name, 'es'));
  const head = (t: Team) => (
    <div className={`td-team ${t.side}`}>
      <span className="td-logo"><Logo src={t.logo} alt="" size={34} /></span>
      <div>
        <span className="td-tag">{t.side === 'home' ? 'LOCAL' : 'VISITANTE'}</span>
        {universe === 'competition' && options.length > 2
          ? <select value={t.id} aria-label={`Equipo ${t.side === 'home' ? 'local' : 'visitante'}`} onChange={e => setIds(s => ({ ...s, [t.side]: Number(e.target.value) }))}>
            {options.map(([id, o]) => <option key={id} value={id} disabled={id === ids[t.side === 'home' ? 'away' : 'home']}>{o.name}</option>)}</select>
          : <b className="td-name">{t.name}</b>}
        <Form rows={t.rows.slice(0, 5)} />
      </div>
    </div>
  );
  return (
    <>
      <Marked find={`td-vs:${fx.id}`} className="td-vs">
        {head(teams[0])}
        <div className="td-mid"><b>{hour(fx.date)}</b><small>{shortDate(fx.date)}</small><small>{compName}</small>
          {swapped && <button type="button" className="td-link" onClick={() => setIds(own)}>Volver a los equipos del partido</button>}</div>
        {head(teams[1])}
      </Marked>
      <div className="td-bar">
        {view !== 'mercados' && <Seg label="Partidos" value={size} onChange={setSize} options={WINDOWS.map(n => [n, String(n)] as const)} />}
        {view !== 'condicion' && <Seg label="Condición" value={cond} onChange={setCond} options={CONDITIONS} />}
        <Seg label="Datos" value={universe} onChange={(u: Universe) => { setUniverse(u); if (u === 'all') setIds(own); }} options={[['competition', 'Esta competición'], ['all', 'Todas']]} />
      </div>
      <div className="td-tabs" role="tablist" aria-label="Vistas">
        {VIEWS.map(([id, label]) => <button type="button" role="tab" key={id} aria-selected={view === id} className={view === id ? 'on' : ''} onClick={() => setView(id)}>{label}</button>)}
      </div>
      {loading ? <Empty title="Leyendo los datos guardados…" />
        : empty ? <Empty title="Sin partidos guardados para estos equipos">{universe === 'all' ? 'Este partido no tiene un análisis guardado del Escáner. Probá con «Esta competición».' : 'Esta competición no tiene partidos guardados de estos equipos. Probá con «Todas».'}</Empty>
          : <>
            {(incomplete.length > 0 || (universe === 'competition' && !swapped && reportFor(fx.id))) && <div className="bp-incomplete td-notice" role="note">
              <StreakNotice items={incomplete.map(t => ({ name: t.name, lastValid: t.gap?.lastValid ?? null }))} />
              {universe === 'competition' && !swapped && <RefreshHistory target={refreshTarget(fx)} sides={incomplete.map(t => ({ side: t.side === 'home' ? 'Local' as const : 'Visitante' as const, team: t.id, name: t.name, gap: t.gap! }))} />}
            </div>}
            <Warnings teams={teams} size={view === 'mercados' ? 20 : size} view={view} seasons={universe === 'competition' ? comp.missing : []} league={league} cup={comp.kind === 'cup'} />
            <Views view={view} teams={teams} size={size} league={league} ranks={ranks} alignment={alignment} />
          </>}
      {!loading && !empty && <p className="td-foot">
        Frecuencias de partidos ya jugados: describen el pasado y no son probabilidades ni pronósticos. {universe === 'competition'
          ? `Fuente: ${league?.matches ?? 0} partidos guardados de ${compName}, ${comp.seasons.length === 1 ? 'temporada' : 'temporadas'} ${[...comp.seasons].sort().join(', ')}${comp.savedAt ? `; copia del ${dateTime(comp.savedAt)}` : ''}${comp.savedAt && Date.parse(comp.savedAt) < before ? ' (los jugados después todavía no están)' : ''}.`
          : `Fuente: análisis guardado del Escáner${saved.a ? ` del ${dateTime(saved.a.updated_at)}` : ''}, sin amistosos y con hasta 20 partidos por equipo.`} Sin consultas a la API.
      </p>}
    </>
  );
}
