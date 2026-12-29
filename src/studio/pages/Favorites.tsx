// Favoritos: próximos partidos guardados e historial con su resultado real en el mercado elegido al guardarlos.
// Cada favorito cuenta como 1U a la cuota de la casa que había al marcarlo; sin cuota guardada no suma ni resta.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Finder } from '../../finder/Finder';
import { Marked } from '../../finder/Marked';
import { useList } from '../../finder/core';
import { realApi, statusKind } from '../../realApi';
import { inspectPlan, isCachedLocally, loadFixtures, loadOdds, loadScanner, renewHistory, type StudioFixture } from '../data';
import { planDay, runDay, splitDay, withHistories, type CompetitionKind, type DayPlan, type DayWork } from '../dayAnalysis';
import { lastSnapshot, refreshFixtures, strategiesOf } from '../favorites';
import { parseUsage, refreshUsage } from '../usage';
import { MARKET_BY_ID, orientFixture, seasonsFor, type HistMatch, type SampleMode } from '../engine';
import { useStudio } from '../store';
import { competitionEs } from '../competitions';
import { dateKey, go, odd } from '../ui';
import { FavTable } from './FavTable';
import { SimulatedHistory } from './SimulatedHistory';
import { historyMode, loadSimulated } from '../simulated';
import { isCopied, loadCycle, otherItems, outcomeOf, settledFixtures, type CycleHistory } from '../favCycle';
import { ArchivedList, CyclePanel } from './FavCycle';
import { favoritesFor, forgetFavorites, keepFavorites, type FavReturn, type FavRow } from '../tableReturn';
import { AnalyzeDialog, historyKeys, useLeagueKinds, widest, type AnalyzeOptions } from './PrePartido';

type Outcome = 'won' | 'lost' | 'noalert' | 'pending' | 'void';
type Item = { f: StudioFixture; outcome: Outcome; units: number; strategies: string[]; half?: [number, number] | null };
const NO_TEAMS: never[] = [], NO_FIXTURES: StudioFixture[] = [];
const RANGES = [['7', '7 días'], ['30', '30 días'], ['month', 'Este mes'], ['all', 'Todo']] as const;

export function evaluate(f: StudioFixture): Item {
  const pick = f.pick;
  const market = MARKET_BY_ID.get(pick?.marketId ?? 'ht_over05');
  const base = { f, strategies: strategiesOf(f) };
  if (statusKind(f.status.short) !== 'finished' || f.goals.home == null || f.goals.away == null || !market) {
    return { ...base, outcome: ['PST', 'CANC', 'ABD'].includes(f.status.short) ? 'void' : 'pending', units: 0 };
  }
  const m = { ft: { home: f.goals.home, away: f.goals.away }, ht: f.halftime?.home != null && f.halftime.away != null ? { home: f.halftime.home, away: f.halftime.away } : null } as HistMatch;
  const hit = market.test(orientFixture(m));
  if (hit == null) return { ...base, outcome: 'void', units: 0 };
  if (!pick?.odd) return { ...base, outcome: 'noalert', units: 0 };
  return { ...base, outcome: hit ? 'won' : 'lost', units: hit ? pick.odd - 1 : -1 };
}

/**
 * Qué se podría pedir para los favoritos, sin consultar nada:
 *   plan  = análisis, históricos y cuotas de los partidos por jugar;
 *   extra = históricos para dibujar los que no tienen datos registrados al seleccionarlos (solo si no están guardados);
 *   dates = fechas de los pendientes, para traer marcadores y horarios (una consulta por fecha).
 */
export function favoritesPlan(list: StudioFixture[], kindOf: (id: number | null | undefined) => CompetitionKind, mode: SampleMode, now = Date.now()): { plan: DayPlan; extra: DayPlan['histories']; open: StudioFixture[]; dates: string[] } {
  const open = list.filter(f => evaluate(f).outcome === 'pending');
  const upcoming = open.filter(f => statusKind(f.status.short) === 'scheduled' && Date.parse(f.date) > now);
  const plan = planDay(upcoming.map(f => ({ id: f.id, leagueId: f.league_id ?? null, season: f.league_season ?? null, status: f.status.short, t: Date.parse(f.date) })), kindOf, s => seasonsFor(mode, s), now);
  const planned = new Set(plan.histories.map(h => `${h.leagueId}:${h.season}`));
  return {
    plan, open, dates: [...new Set(open.map(f => dateKey(new Date(f.date))))],
    extra: historyKeys(list.filter(f => !upcoming.includes(f) && !lastSnapshot(f)), mode, kindOf).filter(h => !planned.has(`${h.leagueId}:${h.season}`)),
  };
}

export function Favorites({ vip = false }: { vip?: boolean } = {}) {
  const { favFixtures: allFav, favTeams, toggleFavTeam, updateFavFixtures, profile, user, notify, syncFavorites, favCycle } = useStudio();
  // Al abrir la sección se trae la lista del servidor (sin consultas a API-Football).
  useEffect(() => { syncFavorites(); }, [syncFavorites]);
  // Al volver de una evaluación abierta con el indicador, la sección queda como estaba: pestaña, filtros y posición.
  const [back] = useState(() => favoritesFor(window.location.hash));
  const returning = useRef<FavReturn | null>(back);
  const returned = useCallback(() => { returning.current = null; }, []);
  useEffect(() => { forgetFavorites(); }, []);
  const [tab, setTab] = useState<'next' | 'hist' | 'teams'>(back?.view.tab ?? 'next');
  // HISTORIAL: las cuentas propietarias ven además las apuestas automáticas. Lo decide el servidor al entregar o negar esos datos;
  // mientras no los entregue, y para cualquier otra cuenta, HISTORIAL es el de siempre.
  const [histView, setHistView] = useState<'auto' | 'fav'>(back?.view.histView ?? 'auto');
  const [owner, setOwner] = useState(back?.view.owner ?? false);
  const noOwner = useCallback(() => setOwner(false), []);
  useEffect(() => {
    let alive = true; let retry = 0;
    const ask = () => loadSimulated().then(a => {
      if (!alive) return;
      if (a.status === 'error') retry = window.setTimeout(ask, 30_000); else setOwner(a.status === 'ok');
    });
    ask();
    return () => { alive = false; window.clearTimeout(retry); };
  }, []);
  const hist = historyMode(owner, histView);
  useList({ items: tab === 'teams' ? favTeams : NO_TEAMS, fields: t => [t.name, t.league, t.season], hit: (t, i) => ({ id: `equipo:${t.id}`, place: i + 1, title: t.name, note: t.league ?? undefined }) });
  const [busy, setBusy] = useState('');
  const [version, setVersion] = useState(0);
  const abort = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; abort.current?.abort(); }; }, []);
  const [ask, setAsk] = useState<(AnalyzeOptions & { open: StudioFixture[]; dates: string[] }) | null>(null);
  const kindOf = useLeagueKinds('only');
  const [range, setRange] = useState<(typeof RANGES)[number][0]>(back?.view.range ?? '30');
  const [strategy, setStrategy] = useState(back?.view.strategy ?? 'all');
  const [bank, setBank] = useState(back?.view.bank ?? 10000);
  const [unit, setUnit] = useState(back?.view.unit ?? 100);
  const [filter, setFilter] = useState<'all' | Outcome>(back?.view.filter ?? 'all');
  /** Antes de abrir la evaluación: recuerda la sección para poder volver a ella. */
  const leave = (row: FavRow) => keepFavorites({ ...row, hash: window.location.hash, view: { tab, histView, owner, range, strategy, filter, bank, unit } });
  // Favoritos VIP: los favoritos marcados con ♛ (misma base de datos; quitar la marca no borra el favorito).
  const favFixtures = useMemo(() => (vip ? allFav.filter(f => f.pick?.vip) : allFav), [allFav, vip]);
  const items = useMemo(() => favFixtures.map(evaluate), [favFixtures]);
  // Cuentas con ciclos en el servidor: un favorito sigue activo hasta su liquidación y el historial sale del archivo.
  const cycle = vip ? null : favCycle;
  const [archive, setArchive] = useState<{ id: string; data: CycleHistory | null } | null>(null);
  const archiveKey = cycle && tab === 'hist' ? `${cycle.id}|${cycle.settled}|${cycle.removed}|${cycle.active}` : '';
  useEffect(() => {
    if (!archiveKey) return;
    let alive = true;
    const id = archiveKey.split('|')[0];
    loadCycle().then(data => { if (alive) setArchive({ id, data }); }).catch(() => { if (alive) setArchive({ id, data: null }); });
    return () => { alive = false; };
  }, [archiveKey]);
  const shownCycle = cycle && archive?.id === cycle.id ? archive.data : null;
  const settled = useMemo(() => (shownCycle ? settledFixtures(shownCycle).map(({ item, f }): Item => {
    const outcome = outcomeOf(item);
    return { f, outcome, half: item.half, strategies: strategiesOf(f), units: outcome === 'won' ? (f.pick?.odd ?? 1) - 1 : outcome === 'lost' ? -1 : 0 };
  }) : []), [shownCycle]);
  const ended = (i: Item) => i.outcome !== 'pending' || statusKind(i.f.status.short) === 'finished';
  const ownEnded = cycle?.own_ends_on_finish ? items.filter(i => !isCopied(i.f) && ended(i)) : [];
  const next = items.filter(i => cycle ? !ownEnded.includes(i) : (i.outcome === 'pending' && statusKind(i.f.status.short) !== 'finished')).sort((a, b) => Date.parse(a.f.date) - Date.parse(b.f.date));
  const history = cycle ? [...settled, ...ownEnded] : items.filter(i => i.outcome !== 'pending' || statusKind(i.f.status.short) === 'finished');

  /** ACTUALIZAR no consulta por sí solo: muestra qué hay guardado, a cuántos partidos afecta cada opción y cuánto costaría. */
  async function openUpdate() {
    if (abort.current) { abort.current.abort(); return; }
    const p = favoritesPlan(favFixtures, kindOf, widest([profile.sample, user.stats.sample, user.streaks.sample]));
    const [saved, extra] = await Promise.all([inspectPlan(p.plan), inspectPlan({ fixtures: [], scans: [], odds: [], histories: p.extra })]);
    const split = splitDay(p.plan, saved);
    const missing = withHistories(split.missing, p.plan, p.extra.filter(h => !extra.histories.has(`${h.leagueId}:${h.season}`)));
    if (!p.open.length && !missing.calls) { notify('No hay favoritos pendientes: los terminados ya están guardados.'); return; }
    setAsk({ ...split, missing, all: p.plan, saved: saved.scans.size, remaining: null, open: p.open, dates: p.dates });
    realApi.usage().then(b => { const u = parseUsage(b); if (u) setAsk(a => a && { ...a, remaining: u.remaining }); }).catch(() => undefined);
  }
  /** Marcadores y horarios: una consulta por fecha. No toca análisis, cuotas ni lo registrado al seleccionar. */
  const updateResults = (open: StudioFixture[], dates: string[]) => execute(async signal => {
    const fresh = new Map<number, StudioFixture>(); let failed = 0;
    for (const d of dates) {
      if (signal.aborted) break;
      try {
        const r = await loadFixtures(d, true);
        if (r.error) failed++; else for (const x of r.items) fresh.set(x.id, x);
      } catch { failed++; }
    }
    if (fresh.size) updateFavFixtures(list => refreshFixtures(list, fresh));
    const updated = open.filter(f => fresh.has(f.id)).length;
    return { text: `${updated} favoritos actualizados${failed ? `; ${failed} fechas no disponibles` : ''}`, ok: !failed };
  });
  /** Ejecuta solo lo elegido. Cada dato guardado se reemplaza recién cuando el nuevo llegó completo. */
  const runWork = (w: DayWork) => execute(async signal => {
    const p = await runDay(w.plan, { loadHistory: renewHistory, loadScanner, loadOdds, isCached: isCachedLocally }, signal, x => { if (!signal.aborted) setBusy(`${x.done}/${x.total}`); });
    const bad = (st: string | undefined) => st === 'error' || st === 'pending';
    const done = w.plan.fixtures.filter(f => !bad(p.scan.get(f.id)) && !bad(p.odds.get(f.id)) && !bad(p.history.get(`${f.leagueId}:${f.season}`))).length;
    const text = w.plan.fixtures.length ? `${done} de ${w.plan.fixtures.length} partidos actualizados` : `${[...p.history.values()].filter(st => st === 'ok').length} de ${p.history.size} temporadas cargadas`;
    return { text: p.stopped ?? `${text}${p.errors.length ? `. Consultas con error: ${p.errors.length} (se conserva lo guardado)` : ''}`, ok: !p.stopped && !p.errors.length };
  });
  async function execute(task: (signal: AbortSignal) => Promise<{ text: string; ok: boolean }>) {
    if (abort.current) return;
    setAsk(null);
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy('…');
    const r = await task(ctrl.signal);
    abort.current = null;
    refreshUsage();
    if (!mounted.current) return;
    setVersion(v => v + 1);
    setBusy('');
    notify(ctrl.signal.aborted ? 'Actualización cancelada. Lo ya obtenido se conserva.' : r.text, r.ok && !ctrl.signal.aborted ? 'ok' : 'error');
  }

  const now = Date.now();
  const inRange = (i: Item) => {
    const t = Date.parse(i.f.date);
    if (range === 'all') return true;
    if (range === 'month') { const d = new Date(); return t >= new Date(d.getFullYear(), d.getMonth(), 1).getTime(); }
    return t >= now - Number(range) * 86400_000;
  };
  const ranged = history.filter(inRange);
  const strategies = [...new Set(history.flatMap(i => i.strategies))];
  const scoped = ranged.filter(i => strategy === 'all' || i.strategies.includes(strategy));
  const sum = (list: Item[]) => {
    const settled = list.filter(i => i.outcome === 'won' || i.outcome === 'lost');
    const won = settled.filter(i => i.outcome === 'won').length;
    const units = settled.reduce((s, i) => s + i.units, 0);
    const odds = settled.map(i => i.f.pick?.odd ?? 0);
    return {
      settled: settled.length, won, lost: settled.length - won, units, rate: settled.length ? won / settled.length : null,
      yieldPct: settled.length ? (units / settled.length) * 100 : null, avgOdd: odds.length ? odds.reduce((a, b) => a + b, 0) / odds.length : null,
      noalert: list.filter(i => i.outcome === 'noalert').length,
    };
  };
  const s = sum(scoped);
  const chrono = scoped.filter(i => i.outcome === 'won' || i.outcome === 'lost').sort((a, b) => Date.parse(a.f.date) - Date.parse(b.f.date));
  let acc = 0;
  const curve = chrono.map(i => (acc += i.units));
  let bestRun = 0; let run = 0; let current = 0;
  for (const i of chrono) { run = i.outcome === 'won' ? run + 1 : 0; bestRun = Math.max(bestRun, run); }
  for (let k = chrono.length - 1; k >= 0; k--) { if (chrono[k].outcome === 'won') current++; else break; }
  const tableRows = scoped.filter(i => filter === 'all' || i.outcome === filter).sort((a, b) => Date.parse(b.f.date) - Date.parse(a.f.date));
  const left = useMemo(() => { const seen = new Set(tableRows.map(i => i.f.id)); return history.filter(i => !seen.has(i.f.id)).map(i => i.f); }, [tableRows.length, history.length, range, strategy, filter]); // eslint-disable-line react-hooks/exhaustive-deps
  // Con la lista vacía por los filtros no hay tabla: el buscador igual avisa cuántas coincidencias quedan fuera.
  useList({ items: NO_FIXTURES, hidden: tab === 'hist' && hist.own && !tableRows.length ? left : NO_FIXTURES, fields: f => [f.home_team.name, f.away_team.name, competitionEs(f.league_id, f.competition), f.id], hit: f => ({ id: `fav:${f.id}`, place: '', title: f.home_team.name }) });
  const sign = (v: number, d = 2) => `${v >= 0 ? '+' : ''}${v.toFixed(d)}`;

  return (
    <div className="bp-page">
      <Finder key={`${tab}-${histView}`} placeholder="Buscar equipo…" what={tab === 'teams' ? 'todos tus equipos favoritos y sus ligas' : 'equipos, competiciones, fechas e identificadores de todos los partidos de esta vista'} />
      <div className="bp-row between" style={{ marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>{vip ? '♛ Favoritos VIP' : '⭐ Favoritos'}</h2>
        <div className="bp-row" style={{ flexWrap: 'wrap' }}>
          <button type="button" className={`bp-pill sm ${tab === 'next' ? 'on' : ''}`} onClick={() => setTab('next')}>{cycle ? 'Activos' : 'Próximos'} ({next.length})</button>
          <button type="button" className={`bp-pill sm ${tab === 'hist' ? 'on' : ''}`} onClick={() => setTab('hist')}>Historial ({cycle ? cycle.settled + ownEnded.length : history.length})</button>
          <button type="button" className={`bp-pill sm ${tab === 'teams' ? 'on' : ''}`} onClick={() => setTab('teams')}>Equipos ({favTeams.length})</button>
          <button type="button" className="bp-pill sm" disabled={!favFixtures.length} onClick={() => void openUpdate()} title={busy ? 'Cancelar la actualización en curso (lo ya obtenido se conserva)' : 'Elegí qué actualizar: antes de consultar muestra cuántos partidos y cuántas consultas'}>{busy ? `■ Cancelar ${busy}` : '↻ Actualizar'}</button>
        </div>
      </div>

      {ask && <AnalyzeDialog o={ask} listCall={0} title="Actualizar favoritos" onRun={w => void runWork(w)} onClose={() => setAsk(null)}
        intro={ask.all.scans.length ? <><b>{ask.saved}</b> de <b>{ask.all.scans.length}</b> partidos por jugar ya tienen su análisis guardado. No se vuelven a pedir.</> : 'No hay favoritos por jugar.'}
        results={{ matches: ask.open.length, calls: ask.dates.length, run: () => void updateResults(ask.open, ask.dates) }} />}

      {tab === 'next' && (next.length ? (
        <FavTable items={next.map(i => i.f)} version={version} back={returning.current} onReturned={returned} onLeave={leave} />
      ) : <p className="bp-note" style={{ textAlign: 'center', marginTop: 30 }}>No tenés partidos guardados por jugarse. En <b>Pre partido</b> tocá la estrella ☆ de un partido para guardarlo acá. {cycle ? 'Cuando se liquidan pasan' : 'Cuando terminan pasan'} al <b>Historial</b>.</p>)}

      {tab === 'hist' && cycle && <CyclePanel counts={cycle} />}
      {tab === 'hist' && ownEnded.length > 0 && <p className="bp-note">Tus favoritos propios ya terminados ({ownEnded.length}) están en la lista de abajo; el recuadro solo cuenta como liquidados los compartidos.</p>}
      {tab === 'hist' && cycle && archive?.id === cycle.id && !archive.data && <p className="bp-note" role="alert">No se pudo leer la lista de liquidados. Se vuelve a intentar al cambiar de pestaña.</p>}
      {tab === 'hist' && hist.tabs && (
        <div className="bp-row" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
          <button type="button" className={`bp-pill sm ${histView === 'auto' ? 'on' : ''}`} onClick={() => setHistView('auto')}>Apuestas automáticas</button>
          <button type="button" className={`bp-pill sm ${histView === 'fav' ? 'on' : ''}`} onClick={() => setHistView('fav')}>Por cuota al marcar</button>
        </div>
      )}
      {tab === 'hist' && hist.auto && <SimulatedHistory onDenied={noOwner} />}

      {tab === 'hist' && hist.own && (
        <>
          <div className="bp-row" style={{ flexWrap: 'wrap' }}>
            {RANGES.map(([id, label]) => <button type="button" key={id} className={`bp-pill sm ${range === id ? 'on' : ''}`} onClick={() => setRange(id)}>{label}</button>)}
          </div>
          <div className="bp-strats">
            {['all', ...strategies].map(st => {
              const x = sum(ranged.filter(i => st === 'all' || i.strategies.includes(st)));
              return (
                <button type="button" key={st} className={`bp-strat ${strategy === st ? 'on' : ''}`} onClick={() => setStrategy(st)}>
                  <b>{st === 'all' ? 'Todas' : st}</b>
                  <span className={x.units >= 0 ? 'ok' : 'ko'} style={{ fontWeight: 700 }}>{sign(x.units)}U</span> <small className="bp-muted">{x.settled} apuestas</small>
                </button>
              );
            })}
          </div>
          <div className="bp-row" style={{ flexWrap: 'wrap', marginBottom: 10, fontSize: 12 }}>
            <label className="bp-row">Bank inicial $<input type="number" value={bank} onChange={e => setBank(Number(e.target.value) || 0)} style={{ width: 90 }} /></label>
            <label className="bp-row">1U = $<input type="number" value={unit} onChange={e => setUnit(Number(e.target.value) || 0)} style={{ width: 70 }} /></label>
            <span className="bp-muted">Monto por apuesta: 1U a la cuota guardada al marcar el favorito.</span>
          </div>
          <div className="bp-kpis">
            <div className="bp-kpi"><span>Tasa de acierto</span><b style={{ color: 'var(--accent)' }}>{s.rate == null ? '—' : `${(s.rate * 100).toFixed(1)}%`}</b><small>{s.won} ganadas · {s.lost} perdidas</small></div>
            <div className="bp-kpi"><span>Yield</span><b className={(s.yieldPct ?? 0) >= 0 ? 'ok' : 'ko'}>{s.yieldPct == null ? '—' : `${sign(s.yieldPct, 1)}%`}</b><small>{s.yieldPct == null ? '—' : s.yieldPct >= 0 ? 'Rentable' : 'En pérdida'}</small></div>
            <div className="bp-kpi"><span>Unidades</span><b className={s.units >= 0 ? 'ok' : 'ko'}>{sign(s.units)}U</b><small>{s.settled.toFixed(2)}U apostadas</small></div>
            <div className="bp-kpi"><span>Cuota media guardada</span><b>{odd(s.avgOdd)}</b><small>de los liquidados</small></div>
            <div className="bp-kpi"><span>Bank inicial</span><b>$ {bank.toLocaleString('es-CO')}</b><small>1U = $ {unit}</small></div>
            <div className="bp-kpi"><span>Beneficio</span><b className={s.units >= 0 ? 'ok' : 'ko'}>{s.units >= 0 ? '+' : '-'}$ {Math.abs(Math.round(s.units * unit)).toLocaleString('es-CO')}</b><small>en el período</small></div>
            <div className="bp-kpi"><span>Saldo</span><b>$ {Math.round(bank + s.units * unit).toLocaleString('es-CO')}</b><small>bank + beneficio</small></div>
            <div className="bp-kpi"><span>Sin cuota</span><b className="bp-muted">{s.noalert}</b><small>no suman ni restan</small></div>
          </div>
          <div className="bp-2col">
            <div className="bp-box"><h4>Beneficio <small className={s.units >= 0 ? 'ok' : 'ko'}>{sign(s.units)}U</small></h4><Curve values={curve} /></div>
            <div className="bp-box"><h4>Rendimiento</h4>
              <div className="bp-donut"><Donut rate={s.rate} /></div>
              <div className="bp-row between" style={{ textAlign: 'center' }}>
                <div><b className="ok" style={{ fontSize: 20 }}>{s.won}</b><br /><small className="bp-muted">ganadas</small></div>
                <div><b className="ko" style={{ fontSize: 20 }}>{s.lost}</b><br /><small className="bp-muted">perdidas</small></div>
                <div><b style={{ fontSize: 20, color: 'var(--warn)' }}>{next.length}</b><br /><small className="bp-muted">pendientes</small></div>
              </div>
              <div className="bp-row between" style={{ textAlign: 'center', marginTop: 10, fontSize: 12 }}>
                <div><b style={{ color: 'var(--warn)' }}>{odd(s.avgOdd)}</b><br /><small className="bp-muted">Cuota media</small></div>
                <div><b>+{bestRun}</b><br /><small className="bp-muted">Mejor racha</small></div>
                <div><b className="ok">+{current}</b><br /><small className="bp-muted">Racha actual</small></div>
              </div>
            </div>
          </div>
          <div className="bp-row between" style={{ flexWrap: 'wrap', marginTop: 12 }}><h4 style={{ margin: 0 }}>Partidos</h4>
            <div className="bp-row" style={{ flexWrap: 'wrap' }}>
              {([['all', 'Todos'], ['won', 'Ganadas'], ['lost', 'Perdidas'], ['noalert', 'Sin cuota'], ['void', 'Nulos']] as const).map(([id, l]) => (
                <button type="button" key={id} className={`bp-pill xs ${filter === id ? 'on' : ''}`} onClick={() => setFilter(id)}>{l}</button>
              ))}
            </div>
          </div>
          {tableRows.length
            ? <FavTable key={`${range}-${strategy}-${filter}`} items={tableRows.map(i => i.f)} version={version} back={returning.current} onReturned={returned} onLeave={leave} hidden={left} result={f => <Result i={tableRows.find(i => i.f === f)!} />} />
            : <p className="bp-note">Sin partidos en este período. {cycle ? 'Los favoritos llegan acá cuando se liquidan.' : 'Tocá «Actualizar» para traer los marcadores finales.'}</p>}
          {cycle && shownCycle && <ArchivedList items={otherItems(shownCycle)} />}
            <div className="bp-box"><h4>Por estrategia</h4>
              <table className="bp-dt"><thead><tr><th className="l">Estrategia</th><th>Apuestas</th><th>Acierto</th><th>Yield</th></tr></thead>
                <tbody>{strategies.map(st => { const x = sum(ranged.filter(i => i.strategies.includes(st))); return (
                  <tr key={st}><td className="l">{st}</td><td>{x.settled}</td><td>{x.rate == null ? '—' : `${Math.round(x.rate * 100)}%`}</td><td className={(x.yieldPct ?? 0) >= 0 ? 'ok' : 'ko'}>{x.yieldPct == null ? '—' : `${sign(x.yieldPct, 1)}%`}</td></tr>
                ); })}</tbody></table>
              <p className="bp-note">Un partido seleccionado con varias estrategias cuenta en cada una, y una sola vez en «Todas». Cada favorito cuenta como 1U a la cuota guardada; sin cuota no suma ni resta.</p>
            </div>
        </>
      )}

      {tab === 'teams' && (favTeams.length ? (
        <table className="bp-dt"><thead><tr><th className="l">Equipo</th><th className="l">Liga</th><th /></tr></thead>
          <tbody>{favTeams.map(t => (
            <Marked as="tr" find={`equipo:${t.id}`} key={t.id}><td className="l">{t.name}</td><td className="l bp-muted">{t.league ?? '—'}</td>
              <td><button type="button" className="bp-linkbtn" onClick={() => toggleFavTeam(t)}>Quitar</button>
                {t.leagueId && t.season && <button type="button" className="bp-a" onClick={() => go(`explorar/liga/${t.leagueId}/${t.season}`)}>Ver liga</button>}</td></Marked>
          ))}</tbody></table>
      ) : <p className="bp-note">Sin equipos favoritos. Se agregan desde el Explorador.</p>)}
    </div>
  );
}

const RESULTS: Record<Outcome, [string, string]> = { won: ['w', 'Ganada'], lost: ['l', 'Perdida'], noalert: ['d', 'Sin cuota'], void: ['d', 'Nulo'], pending: ['d', 'Pendiente'] };
function Result({ i }: { i: Item }) {
  const [cls, label] = RESULTS[i.outcome];
  return <span className="bp-fav-result"><span className={`bp-res ${cls}`}>{label}</span>{i.half && <b>1T {i.half.join('-')}</b>}{i.units ? <b className={i.units > 0 ? 'ok' : 'ko'}>{i.units > 0 ? '+' : ''}{i.units.toFixed(2)}U</b> : null}</span>;
}

function Curve({ values }: { values: number[] }) {
  if (values.length < 2) return <p className="bp-note">Hacen falta al menos dos favoritos liquidados con cuota para el gráfico.</p>;
  const w = 600; const h = 200; const pad = 24;
  const min = Math.min(0, ...values); const max = Math.max(0, ...values);
  const x = (i: number) => pad + (i / (values.length - 1)) * (w - pad * 2);
  const y = (v: number) => h - pad - ((v - min) / (max - min || 1)) * (h - pad * 2);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 'auto' }} role="img" aria-label="Beneficio acumulado">
      <line x1={pad} x2={w - pad} y1={y(0)} y2={y(0)} stroke="#2a323d" />
      <path d={`${d} L${x(values.length - 1)},${y(min)} L${x(0)},${y(min)} Z`} fill="rgba(126,231,135,.12)" />
      <path d={d} fill="none" stroke="#56c26b" strokeWidth={2.5} />
      <text x={4} y={y(max) + 4} fill="#8b949e" fontSize={11}>{max.toFixed(1)}U</text>
      <text x={4} y={y(min) + 4} fill="#8b949e" fontSize={11}>{min.toFixed(1)}U</text>
    </svg>
  );
}

function Donut({ rate }: { rate: number | null }) {
  const r = 52; const c = 2 * Math.PI * r; const p = rate ?? 0;
  return (
    <svg width={140} height={140} viewBox="0 0 140 140" role="img" aria-label="Tasa de acierto">
      <circle cx={70} cy={70} r={r} fill="none" stroke="#3b1c1f" strokeWidth={12} />
      {p > 0 && <circle cx={70} cy={70} r={r} fill="none" stroke="#3fb6ff" strokeWidth={12} strokeDasharray={`${c * p} ${c}`} transform="rotate(-90 70 70)" strokeLinecap="round" />}
      <text x={70} y={76} textAnchor="middle" fill="#e6edf3" fontSize={26} fontWeight={700}>{rate == null ? '—' : `${Math.round(p * 100)}%`}</text>
    </svg>
  );
}
