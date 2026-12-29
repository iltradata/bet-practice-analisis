// Tabla de Favoritos: la misma fila de Pre partido (siete columnas, mismo cálculo) más la estrategia con la que se
// seleccionó cada partido. Por jugar = datos actuales; terminado = datos guardados al seleccionarlo.
import { Fragment, Suspense, lazy, useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { Marked, gapText } from '../../finder/Marked';
import { useExtra, useList } from '../../finder/core';
import { statusKind, type RealAnalysis, type RealOdds } from '../../realApi';
import { noteKickoffs, restoreOdds, savedDate, savedScanners, useHistories, type Saved, type StudioFixture } from '../data';
import { MARKET_BY_ID, buildLeagueIndexes, leagueIndex } from '../engine';
import { HOUSES, houseQuotes, noOddsReason, pickQuote, type House } from '../bookmakers';
import { SEVEN_CRITERIA, STANDARD_CRITERIA, competitionSeasons, marketOrDefault } from '../prematch';
import { FILTER_GROUPS, SEVEN_CRITERIA_ID, effectiveFilters } from '../filters';
import { hidesOrigin } from '../privatePresets';
import { DEFAULT_MARKET, LEGACY, lastSnapshot, originsOf, rowFromSnapshot, snapshotQuote, strategiesOf, type FavOrigin, type TableRow } from '../favorites';
import { useStudio } from '../store';
import { competitionEs } from '../competitions';
import { dateKey, dateTime, go, hour, odd, shortDate } from '../ui';
import { evaluationHash, type FavRow } from '../tableReturn';
import type { AlignedMap } from '../../tendencias/aligned';
import { ScannerPanel, panelReducer } from './ScannerPanel';
import { BpModal, CompModal, MatchRow, MatchesModal, SampleModal, TABLE_COLS, TABLE_HEADERS, TABLE_STATS, TABLE_STREAKS, computeRow, historyKeys, useLeagueKinds, widest } from './PrePartido';

// El mismo lector del indicador de 1 GOL PRIMER TIEMPO: solo datos guardados.
const AlignedReader = lazy(() => import('../../tendencias/aligned'));
const STEP = 20;
const GESTURES = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
const dayOf = (f: StudioFixture) => dateKey(new Date(f.date));
/** Resultado por favorito: nombres de las tendencias confirmadas (vacío = ninguna) o `null` = no se puede verificar. */
export type FavAligned = ReadonlyMap<number, string[] | null>;
/** Próxima tanda a leer: todos los favoritos de una misma fecha juntos. Nunca uno por uno ni los ya leídos. */
export function nextAligned(shown: readonly StudioFixture[], done: FavAligned): { date: string; items: StudioFixture[] } | null {
  const first = shown.find(f => !done.has(f.id));
  if (!first) return null;
  const date = dayOf(first);
  return { date, items: shown.filter(f => !done.has(f.id) && dayOf(f) === date) };
}
const isOpen = (f: StudioFixture) => !f.archived && statusKind(f.status.short) !== 'finished';

/** Cuota registrada al seleccionar (también la de los favoritos anteriores a la captura completa). */
export function savedQuote(f: StudioFixture): { house: House; odd: number } | null {
  const q = snapshotQuote(originsOf(f)[0]?.snapshot);
  if (q) return q;
  const house = HOUSES.find(h => h.label === f.pick?.bookmaker);
  return house && f.pick?.odd ? { house, odd: f.pick.odd } : null;
}
/** Un partido por jugar muestra el cálculo actual; si no está disponible, o ya terminó, lo guardado al seleccionarlo. */
export function rowFor(f: StudioFixture, live: TableRow): TableRow {
  const snap = lastSnapshot(f);
  return snap && (!isOpen(f) || !live.ready) ? rowFromSnapshot(f, snap) : live;
}

/** Análisis del Escáner de un favorito. Terminado: si el guardado venció, manda el registrado al seleccionarlo.
 *  `savedAt` = fecha de la copia cuando tiene más de un día o puede actualizarse, y el partido sigue abierto. */
export function favAnalysis(f: StudioFixture, saved: Saved<RealAnalysis> | undefined): { data: RealAnalysis | null; savedAt: string | null } {
  const snap = (lastSnapshot(f)?.scan ?? null) as RealAnalysis | null;
  if (!saved || (saved.expired && !isOpen(f) && snap)) return { data: snap, savedAt: null };
  return { data: saved.data, savedAt: isOpen(f) ? savedDate(saved) : null };
}

export function StrategyTags({ f, onOpen }: { f: StudioFixture; onOpen?: () => void }) {
  return (
    <span className="bp-tags">{strategiesOf(f).map(s => (
      <button type="button" key={s} className={`bp-tag ${s === LEGACY ? 'old' : ''}`} onClick={onOpen} title={s === LEGACY ? 'Guardado antes de que se registrara la estrategia' : `Seleccionado con ${s}. Clic para ver la configuración y los datos de ese momento.`}>{s}</button>
    ))}</span>
  );
}

export function FavTable({ items, version, result, back = null, onReturned, onLeave, hidden }: { items: StudioFixture[]; /** Partidos que los filtros dejan fuera: el buscador solo los cuenta. */ hidden?: StudioFixture[]; version: number; result?: (f: StudioFixture) => ReactNode;
  /** Se vuelve de una evaluación: fila y posición. */ back?: FavRow | null; onReturned?: () => void; onLeave?: (row: FavRow) => void }) {
  const { settings, profile, user, criteria, toggleFavFixture } = useStudio();
  const [limit, setLimit] = useState(back?.limit ?? STEP);
  const [scan, setScan] = useState<Map<number, Saved<RealAnalysis>>>(new Map());
  const [odds, setOdds] = useState<Map<number, RealOdds>>(new Map());
  const [modal, setModal] = useState<{ kind: 'matches' | 'sample' | 'comp' | 'origin'; f: StudioFixture } | null>(null);
  const [panel, dispatchPanel] = useReducer(panelReducer, { open: false, fixtureId: null });
  const kindOf = useLeagueKinds('only');
  // Ctrl + F: todos los favoritos de la vista. Los que siguen en «Mostrar más» se dibujan en un tramo aparte, con los mismos datos guardados.
  const { extra, ...move } = useExtra(items.length, limit), from = extra?.from ?? 0, to = extra?.to ?? 0;
  useList({
    items, hidden, fields: f => [f.home_team.name, f.away_team.name, competitionEs(f.league_id, f.competition), f.competition, f.country, shortDate(f.date), dateKey(new Date(f.date)), hour(f.date), f.id, ...strategiesOf(f)],
    hit: (f, i) => ({ id: `fav:${f.id}`, place: i + 1, title: f.home_team.name, vs: f.away_team.name, note: competitionEs(f.league_id, f.competition), right: `${shortDate(f.date)} ${hour(f.date)}` }), ...move,
  });
  const shown = useMemo(() => [...items.slice(0, limit), ...items.slice(from, to)], [items, limit, from, to]);
  const ids = shown.map(f => f.id).join(',');

  // Solo lo ya guardado, aunque haya vencido (con su fecha): abrir Favoritos no consulta nada. Eso lo hace «Actualizar», con aviso previo.
  useEffect(() => {
    let alive = true;
    const list = ids ? ids.split(',').map(Number) : [];
    noteKickoffs(shown);
    const put = (m: Map<number, Saved<RealAnalysis>>) => { if (alive) setScan(m); };
    void savedScanners(list, put).then(put);
    const quote = (m: Map<number, RealOdds>) => { if (alive) setOdds(m); };
    void restoreOdds(list, quote).then(quote);
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, version]);

  // Históricos por liga (solo los guardados): los por jugar y los terminados que no tienen captura.
  const mode = widest([profile.sample, user.stats.sample, user.streaks.sample]);
  const keys = useMemo(
    () => historyKeys(shown.filter(f => isOpen(f) || !lastSnapshot(f)), mode, kindOf),
    [shown, mode, kindOf]);
  const hist = useHistories(keys, 'never', version);
  const missing = keys.filter(k => hist.status.get(`${k.leagueId}:${k.season}`) === 'missing').length;
  const indexes = useMemo(() => buildLeagueIndexes(hist.matches), [hist.matches]);
  const indexFor = (f: StudioFixture) => leagueIndex(indexes, f.league_id);
  const rows = useMemo(() => new Map(shown.map(f => {
    const preset = originsOf(f)[0]?.preset;
    return [f.id, rowFor(f, computeRow(f, {
      index: leagueIndex(indexes, f.league_id), status: hist.status, profile, user, kind: kindOf(f.league_id),
      universe: preset?.streakUniverse ?? 'profile', critSet: preset?.criteriaId === SEVEN_CRITERIA_ID ? SEVEN_CRITERIA : criteria ?? STANDARD_CRITERIA, reviews: hist.reviews,
    }))];
  })), [shown, indexes, hist.status, hist.reviews, profile, user, criteria, kindOf]);

  // ---------- indicador TENDENCIAS ALINEADAS: después de la tabla, una fecha por vez ----------
  const [aligned, setAligned] = useState<{ version: number; map: FavAligned }>(() => ({ version, map: back?.aligned ?? new Map() }));
  const known = aligned.version === version ? aligned.map : NONE;
  const turn = hist.pending ? null : nextAligned(shown, known);
  const turnKey = turn ? `${version}|${turn.date}|${turn.items.map(f => f.id).join(',')}` : '';
  const turnItems = useMemo(() => turn?.items ?? [], [turnKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const doubt = useRef<Set<number>>(new Set());
  const onUnsure = useCallback((found: Set<number>) => { doubt.current = found; }, []);
  const onAligned = useCallback((found: AlignedMap) => setAligned(prev => ({
    version, map: new Map([...(prev.version === version ? prev.map : NONE), ...turnItems.map(f => [f.id, found.get(f.id) ?? (doubt.current.has(f.id) ? null : [])] as const)]),
  })), [version, turnItems]);
  /** Antes de abrir la evaluación: recuerda la fila para poder volver a ella. */
  const leaveTo = (id: number) => {
    const row = document.querySelector(`.bp-favs .bp-mrow[data-fx="${id}"]`);
    onLeave?.({ fixture: id, top: row?.getBoundingClientRect().top ?? 0, left: row?.closest('.bp-table')?.scrollLeft ?? 0, limit: Math.max(limit, items.findIndex(f => f.id === id) + 1), aligned: new Map(known) });
  };
  // Al volver: lleva la misma fila a la misma altura mientras la lista termina de armarse. Cualquier gesto del usuario lo corta.
  const settled = useRef(false);
  settled.current = !hist.pending;
  const [origin] = useState(back);
  useEffect(() => {
    if (!origin) return;
    let calm = 0;
    const until = Date.now() + 15_000;
    const clear = () => { window.clearInterval(timer); GESTURES.forEach(g => window.removeEventListener(g, stop)); };
    const stop = () => { clear(); onReturned?.(); };
    const timer = window.setInterval(() => {
      const row = document.querySelector(`.bp-favs .bp-mrow[data-fx="${origin.fixture}"]`);
      const off = row ? row.getBoundingClientRect().top - origin.top : 0;
      if (Math.abs(off) > 1) { window.scrollBy(0, off); calm = 0; } else if (row && settled.current) calm++;
      const box = row?.closest('.bp-table');
      if (box && box.scrollLeft !== origin.left) box.scrollLeft = origin.left;
      if (calm > 7 || Date.now() > until) stop();
    }, 100);
    GESTURES.forEach(g => window.addEventListener(g, stop, { passive: true }));
    return clear;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const main = MARKET_BY_ID.get(DEFAULT_MARKET)!;
  const analysisOf = (f: StudioFixture) => favAnalysis(f, scan.get(f.id));
  const old = shown.map(f => analysisOf(f).savedAt).filter((x): x is string => !!x).sort();
  const pf = panel.open ? items.find(f => f.id === panel.fixtureId) : undefined;
  return (
    <div className="bp-content bp-favs">
      {(old.length > 0 || hist.oldest || missing > 0) && (
        <p className="bp-note" role="status">
          Datos guardados, mostrados sin consultar la API.
          {old.length > 0 && ` ${old.length} análisis de días anteriores o con partidos nuevos en su muestra, desde ${dateTime(old[0])}.`}
          {hist.oldest && ` Históricos desde ${dateTime(hist.oldest)}.`}
          {missing > 0 && ` Faltan ${missing} temporadas: se piden con «Actualizar».`}
        </p>
      )}
      <div className="bp-table">
        <div className="bp-tblin">
          <div className="bp-grid bp-head" style={{ gridTemplateColumns: TABLE_COLS }}>
            {TABLE_HEADERS.map((h, i) => <span key={h} className={i === 0 ? '' : i === 1 ? 'mk' : 'c'}>{h}</span>)}
          </div>
          {shown.map((f, n) => {
            const r = rows.get(f.id)!;
            const quote = isOpen(f) ? pickQuote(houseQuotes(odds.get(f.id), main), 'best') : savedQuote(f);
            const first = originsOf(f)[0];
            const q = savedQuote(f);
            const names = known.get(f.id);
            return (
              <Fragment key={f.id}>{extra && n === limit && <div className="find-gap">{gapText(extra)}</div>}<Marked as="article" find={`fav:${f.id}`} className="bp-fav">
                <div className="bp-fav-meta">
                  <StrategyTags f={f} onOpen={() => setModal({ kind: 'origin', f })} />
                  <span>{shortDate(f.date)} · {hour(f.date)}</span>
                  <span>{marketOrDefault(f.pick?.marketId ?? DEFAULT_MARKET).label}</span>
                  {(first || f.pick) && <span>Seleccionado {stamp(first?.selectedAt ?? f.pick!.savedAt)}{q ? ` · ${q.house.label} ${odd(q.odd)}` : ' · sin cuota'}</span>}
                  {r.saved && <span title="Los valores de esta fila son los que había al seleccionar el partido">Datos al seleccionar</span>}
                  {names === null && <span className="bp-fav-unsure" title="Faltan datos guardados para confirmar las tendencias alineadas. No significa que no haya coincidencias.">HISTÓRICO INCOMPLETO · tendencias sin confirmar</span>}
                  {result?.(f)}
                </div>
                <MatchRow aligned={names ?? undefined} alignedHref={evaluationHash(dayOf(f), f.id)} onAligned={() => leaveTo(f.id)} r={r} cols={TABLE_COLS} markets={[DEFAULT_MARKET]} stats={TABLE_STATS} streaks={TABLE_STREAKS} htMin={null} universe={first?.preset?.streakUniverse ?? 'profile'}
                  fav favTitle={f.archived ? 'Archivado en el historial' : 'Quitar de Favoritos'} onFav={() => { if (!f.archived) toggleFavFixture(f); }} best={() => quote} scanner={analysisOf(f).data} scannerSavedAt={analysisOf(f).savedAt}
                  onScanner={() => dispatchPanel({ type: 'open', fixtureId: f.id })} inScope={!!r.saved || !historyKeys([f], mode, kindOf).some(k => hist.status.get(`${k.leagueId}:${k.season}`) === 'missing')} pending={hist.pending > 0}
                  onMatches={() => setModal({ kind: 'matches', f })} onSample={() => setModal({ kind: 'sample', f })} onComp={() => setModal({ kind: 'comp', f })}
                  onOpen={() => go(`tendencias?date=${dateKey(new Date(f.date))}&fixture=${f.id}`)}
                  show={{ ppg: settings.showPpg, book: settings.showBook, value: settings.showValue }}
                  noOdds={noOddsReason(odds.get(f.id), main, { started: f.status.short !== 'NS' && f.status.short !== 'TBD', kickoff: Date.parse(f.date) })} />
              </Marked></Fragment>
            );
          })}
        </div>
      </div>
      {items.length > limit && <div className="bp-more"><button type="button" className="bp-pill" onClick={() => setLimit(l => l + STEP)}>Mostrar {Math.min(STEP, items.length - limit)} más ({items.length - limit} restantes)</button></div>}
      {pf && (
        <BpModal title={`Escáner · ${pf.home_team.name} vs ${pf.away_team.name}`} onClose={() => dispatchPanel({ type: 'close' })} wide>
          <ScannerPanel fx={pf} saved={analysisOf(pf).data ?? undefined} onLoaded={a => { if (a !== 'error') setScan(prev => new Map(prev).set(pf.id, { data: a, at: Date.now(), expired: false })); }}
            competition={{ name: competitionEs(pf.league_id, pf.competition), seasons: competitionSeasons(pf.league_season ?? 0, kindOf(pf.league_id)), market: main, result: rows.get(pf.id)?.crit ?? null,
              index: indexFor(pf), t: Date.parse(pf.date), homeId: pf.home_team.id ?? -1, awayId: pf.away_team.id ?? -1 }} />
        </BpModal>
      )}
      {modal?.kind === 'matches' && <MatchesModal fx={modal.f} index={indexFor(modal.f)} markets={[DEFAULT_MARKET]} onClose={() => setModal(null)} profileSample={profile} seasonCount={historyKeys([modal.f], mode, kindOf).length} />}
      {modal?.kind === 'sample' && <SampleModal fx={modal.f} index={indexFor(modal.f)} markets={[DEFAULT_MARKET]} onClose={() => setModal(null)} />}
      {modal?.kind === 'comp' && <CompModal fx={modal.f} crit={rows.get(modal.f.id)?.crit ?? null} seasons={competitionSeasons(modal.f.league_season ?? 0, kindOf(modal.f.league_id))} onClose={() => setModal(null)} />}
      {turn && <Suspense fallback={null}><AlignedReader key={turnKey} date={turn.date} items={turnItems} onReady={onAligned} onUnsure={onUnsure} /></Suspense>}
      {modal?.kind === 'origin' && <OriginModal f={modal.f} onClose={() => setModal(null)} />}
    </div>
  );
}

const NONE: FavAligned = new Map();
const stamp = (iso: string) => `${shortDate(iso)} ${hour(iso)}`;
const FILTER_LABELS = new Map(FILTER_GROUPS.flatMap(g => g.items.map(i => [i.key, `${g.title} · ${i.label}`] as const)));
/** Límites que tenían los filtros al seleccionar, en texto. */
export function filterText(o: FavOrigin): string[] {
  if (!o.filters) return [];
  return effectiveFilters(o.filters).map(k => {
    const r = o.filters!.ranges[k];
    const limits = r ? [r.min != null ? `desde ${r.min}` : '', r.max != null ? `hasta ${r.max}` : ''].filter(Boolean).join(' ') : 'activado';
    return `${FILTER_LABELS.get(k) ?? k}: ${limits}`;
  });
}

/** Registro de cada selección: estrategia, configuración y datos de ese momento. */
export function OriginModal({ f, onClose }: { f: StudioFixture; onClose: () => void }) {
  const origins = originsOf(f);
  const { privateAllowed } = useStudio();
  const pct = (v: number | null | undefined) => (v == null ? '—' : `${Math.round(v)}%`);
  const num = (v: number | null | undefined) => (v == null ? '—' : v.toFixed(2));
  return (
    <BpModal title={`Origen · ${f.home_team.name} vs ${f.away_team.name}`} onClose={onClose} wide>
      {(f.legacyOrigin || !origins.length) && <p className="bp-note"><b>{LEGACY}</b>: este favorito se guardó {f.pick ? `el ${stamp(f.pick.savedAt)} ` : ''}antes de que la aplicación registrara la estrategia.</p>}
      {origins.map(o => {
        const s = o.snapshot; const e = s?.est[o.marketId]; const q = snapshotQuote(s); const hide = hidesOrigin(o, privateAllowed); const limits = hide ? [] : filterText(o);
        const goals = s?.stats.goals_total; const ht = s?.stats.goals_ht; const over = s?.streaks['ht_over0.5']; const under = s?.streaks['ht_under0.5'];
        return (
          <table className="bp-ctab bp-origin" key={`${o.strategy}-${o.selectedAt}`}><tbody>
            <tr><th>Estrategia</th><td><span className="bp-tag">{o.strategy}</span></td></tr>
            <tr><th>Seleccionado</th><td>{stamp(o.selectedAt)}{o.profile ? ` · perfil ${o.profile}` : ''}</td></tr>
            <tr><th>Preset</th><td>{hide ? 'Configuración privada' : o.presetId ? `${o.presetName} · id ${o.presetId}` : 'Sin preset'}</td></tr>
            <tr><th>Filtros</th><td>{hide ? 'Configuración privada' : limits.length ? limits.map(t => <div key={t}>{t}</div>) : 'Sin límites'}{limits.length ? <small className="bp-muted">{o.applied ? 'Aplicados a la lista' : 'Cargados, sin aplicar a la lista'}</small> : null}</td></tr>
            <tr><th>Competición y mercado</th><td>{competitionEs(o.leagueId, o.competition)} · {marketOrDefault(o.marketId).label}</td></tr>
            {s ? <>
              <tr><th>Cuota</th><td>{q ? `${q.house.label} ${odd(q.odd)}` : 'Sin cuota'} · justa {odd(e?.fair)}{e?.prob != null ? ` (${Math.round(e.prob * 100)}%, ${e.n} partidos)` : ''}</td></tr>
              <tr><th>Goles totales / 1T</th><td>L {num(goals?.home)} · V {num(goals?.away)} / L {num(ht?.home)} · V {num(ht?.away)}</td></tr>
              <tr><th>Rachas HT Over / Under 0,5</th><td>L {over?.home.current ?? '—'} · V {over?.away.current ?? '—'} / L {under?.home.current ?? '—'} · V {under?.away.current ?? '—'}</td></tr>
              <tr><th>Escáner / misma competición</th><td>{pct(s.scan?.descriptive_average)} / {pct(s.crit?.avg == null ? null : s.crit.avg * 100)}</td></tr>
            </> : <tr><th>Datos</th><td>No había estadísticas calculadas en esa pantalla.</td></tr>}
          </tbody></table>
        );
      })}
    </BpModal>
  );
}
