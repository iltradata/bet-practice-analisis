// Pre partido: partidos del día con cuota real, cuota de la casa, valor, estadísticas, rachas y criterios.
// Los números salen de los históricos reales de cada liga (backend propio → API-Football con control de cuota).
// Para no gastar consultas, solo se calculan las ligas elegidas (países, ligas o favoritas del perfil).
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { statusKind, type RealAnalysis, type RealOdds } from '../../realApi';
import { cachedOdds, cachedScanner, isCachedLocally, loadHistory, loadLeagues, loadOdds, loadScanner, restoreOdds, restoreScanners, useFixtures, useHistories, type StudioFixture } from '../data';
import { refreshUsage } from '../usage';
import { planDay, runDay, summarize, type CompetitionKind, type DayProgress } from '../dayAnalysis';
import {
  MARKETS, MARKET_BY_ID, MARKET_GROUPS, SAMPLE_LABELS, buildLeagueIndexes, estimate, leagueIndex, orient, ppg, seasonsFor, teamSample,
  type HistMatch, type MarketEstimate, type SampleMode, type TeamIndex,
} from '../engine';
import {
  STAT_BY_ID, STREAK_BY_ID, criteriaFor, marketOrDefault, ppgLevel, statFor, statLevel, streakFor,
  type CriteriaResult, type StatValue, type StreakValue,
  SEVEN_CRITERIA, STANDARD_CRITERIA, competitionSeasons,
} from '../prematch';
import { ScannerPanel, competitionLabel, panelReducer, scannerStatus } from './ScannerPanel';
import { uid, useStudio, type CouponPreset, type Range, type SortKey } from '../store';
import {
  isUpcoming, parseNum, scanFigures, type FilterRow,
  AT_MAX_LABELS, EMPTY_FILTERS, FILTER_GROUPS, SEVEN_CRITERIA_ID, SORT_OPTIONS, blankPreset, effectiveFilters, normalizeSort, passes, sameState, sortRows, stateOf, withState,
  type AtMax, type FilterState,
} from '../filters';
import { BetDialog } from './shared';
import { BOOK_OPTIONS, houseQuotes, isBookOption, pickQuote, valueVsFair, type House } from '../bookmakers';
import { competitionEs, countryEs, countryMatches, searchCompetitions, type SearchItem } from '../competitions';
import { Logo, OTHER_STATUS, dateKey, go, hour, odd, shiftDate, shortDate, type Route } from '../ui';

const MAX_MARKETS = 10;
/** Tabla principal especializada: un único mercado (Más de 0,5 goles al descanso) y columnas fijas. */
export const TABLE_MARKET = 'ht_over05';
export const TABLE_STATS = ['goals_total', 'goals_ht'];
export const TABLE_STREAKS = ['ht_over0.5', 'ht_under0.5'];
export const TABLE_HEADERS = ['Partido', 'Más de 0,5 HT', 'Goles tot.', 'Goles 1T', 'HT Over 0,5', 'HT Under 0,5', 'Criterios'];
export const TABLE_COLS = 'var(--card-w, 250px) 150px 64px 64px 104px 104px 236px';

type StatusTab = 'all' | 'pending';

type Row = {
  fx: StudioFixture;
  ready: boolean;
  est: Map<string, MarketEstimate>;
  ppgH: number | null;
  ppgA: number | null;
  stats: Map<string, StatValue>;
  streaks: Map<string, { home: StreakValue; away: StreakValue }>;
  crit: CriteriaResult | null;
};

const widest = (modes: SampleMode[]): SampleMode => (modes.includes('current_2last') ? 'current_2last' : 'current_last');

/** Une entradas nuevas sin crear otro Map si nada cambió (evita volver a renderizar en bucle). */
export function mergeMap<K, V>(prev: Map<K, V>, add: Map<K, V>): Map<K, V> {
  let next: Map<K, V> | null = null;
  for (const [k, v] of add) if (prev.get(k) !== v) (next ??= new Map(prev)).set(k, v);
  return next ?? prev;
}

const pctClass = (v: number | null) => (v == null ? '' : v >= 0.7 ? 'g' : v >= 0.6 ? 'o' : 'r');

export function PrePartido({ route }: { route: Route }) {
  const studio = useStudio();
  const { settings, updateSettings, profile, user, criteria, presets, savePresets, favFixtures, toggleFavFixture, notify } = studio;
  const [date, setDate] = useState(route.query.get('date') ?? dateKey());
  const [refresh, setRefresh] = useState(0);
  const fx = useFixtures(date, refresh);
  const [tab, setTab] = useState<StatusTab>('all');
  // Hora real usada por «Por jugar»: se renueva al pulsarlo, al actualizar y cada minuto mientras está activo.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (tab !== 'pending') return; const id = window.setInterval(() => setNow(Date.now()), 60_000); return () => window.clearInterval(id); }, [tab]);
  // Aplicar ejecuta los filtros; Guardar cambios solo guarda el preset. Cargar un preset no aplica hasta pulsar Aplicar.
  const [applied, setApplied] = useState(false);
  const [showCountries, setShowCountries] = useState(false);
  const [countryQ, setCountryQ] = useState('');
  const [countries, setCountries] = useState<string[]>([]);
  const [leagues, setLeagues] = useState<number[]>([]);
  const [book, setBook] = useState<string>('best');
  const [hideNoOdds, setHideNoOdds] = useState(false);
  const [sort, setSort] = useState<SortKey>('time');
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [presetId, setPresetId] = useState('');
  const currentPreset = presets.find(p => p.id === presetId) ?? null;
  const [calcVisible, setCalcVisible] = useState(false);
  const STEP = Math.max(10, settings.pageSize || 40);
  const [limit, setLimit] = useState(STEP);
  const [odds, setOdds] = useState<Map<number, RealOdds>>(new Map());
  const [scan, setScan] = useState<Map<number, RealAnalysis | 'error'>>(new Map());
  const [day, setDay] = useState<DayProgress | null>(null);
  const dayAbort = useRef<AbortController | null>(null);
  const [leagueKinds, setLeagueKinds] = useState<Map<number, CompetitionKind>>(new Map());
  const kindOf = useCallback((id: number | null | undefined): CompetitionKind => (id != null ? leagueKinds.get(id) ?? 'league' : 'league'), [leagueKinds]);
  const [modal, setModal] = useState<{ kind: 'matches' | 'sample'; fx: StudioFixture } | null>(null);
  const [panel, dispatchPanel] = useReducer(panelReducer, { open: false, fixtureId: null });
  // 7 CRITERIOS usa el perfil de siete criterios equiponderados; el resto, los criterios del perfil del usuario.
  const critSet = currentPreset?.criteriaId === SEVEN_CRITERIA_ID ? SEVEN_CRITERIA : criteria ?? STANDARD_CRITERIA;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [betFor, setBetFor] = useState<StudioFixture | null>(null);
  const [sideOpen, setSideOpen] = useState(false);
  const markets = [TABLE_MARKET];
  const main = TABLE_MARKET;
  const shownStats = TABLE_STATS;
  const shownStreaks = TABLE_STREAKS;
  const favIds = useMemo(() => new Set(favFixtures.map(f => f.id)), [favFixtures]);

  useEffect(() => { setLimit(STEP); }, [date, tab, countries, leagues, filters, sort, STEP]);
  useEffect(() => { setCalcVisible(false); }, [date]);

  // ---------- conteos ----------
  const kinds = useMemo(() => ({ all: fx.items.length, pending: fx.items.filter(f => isUpcoming(f.status.short, f.date, now)).length }), [fx.items, now]);
  const countryList = useMemo(() => {
    const m = new Map<string, { name: string; flag: string | null; n: number }>();
    for (const f of fx.items) {
      const name = f.country ?? 'Mundo';
      const c = m.get(name) ?? { name, flag: f.country_flag ?? null, n: 0 };
      c.n++; m.set(name, c);
    }
    return [...m.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  }, [fx.items]);
  const leagueTree = useMemo(() => {
    const m = new Map<string, Map<number, string>>();
    const leagueMeta = new Map<number, SearchItem>();
    for (const f of fx.items) {
      if (f.league_id == null) continue;
      const c = f.country ?? 'Mundo';
      if (!m.has(c)) m.set(c, new Map());
      m.get(c)!.set(f.league_id, f.competition);
      leagueMeta.set(f.league_id, { id: f.league_id, provider: f.competition, country: f.country ?? 'World', flag: f.country_flag ?? null, season: f.league_season ?? null });
    }
    return [...leagueMeta.values()];
  }, [fx.items]);

  // ---------- filtro base ----------
  const base = useMemo(() => fx.items.filter(f => {
    if (tab === 'pending' && !isUpcoming(f.status.short, f.date, now)) return false;
    if (countries.length && !countries.includes(f.country ?? 'Mundo')) return false;
    if (leagues.length && !(f.league_id != null && leagues.includes(f.league_id))) return false;
    return true;
  }).sort((a, b) => Date.parse(a.date) - Date.parse(b.date) || a.competition.localeCompare(b.competition)), [fx.items, tab, countries, leagues, now]);

  // Ligas que se calculan: las elegidas, las favoritas del perfil o (a pedido) las visibles.
  const chosen = countries.length > 0 || leagues.length > 0;
  // Partidos de la jornada analizada cuya competición ya tiene sus históricos resueltos.
  const analyzedIds = useMemo(() => {
    const out = new Set<number>();
    for (const f of fx.items) {
      if (f.league_id == null || f.league_season == null) continue;
      // Resultado guardado de un análisis anterior: sus históricos están en la caché local.
      const saved = scan.get(f.id);
      if (saved && saved !== 'error' && !day?.running) { out.add(f.id); continue; }
      if (day?.scan.has(f.id) && day.history.get(`${f.league_id}:${f.league_season}`) !== 'pending') out.add(f.id);
    }
    return out;
  }, [day, fx.items, scan]);
  const scope = useMemo(() => {
    if (chosen) return base;
    // Filtros aplicados: se calculan todos los partidos de la fecha (no solo los visibles) para evaluarlos de verdad.
    if (applied && effectiveFilters(filters).length) return base;
    const fav = user.favLeagues.length ? base.filter(f => f.league_id != null && user.favLeagues.includes(f.league_id)) : [];
    const done = base.filter(f => analyzedIds.has(f.id));
    if (calcVisible) return [...new Set([...fav, ...done, ...base.slice(0, limit)])];
    return [...new Set([...fav, ...done])];
  }, [chosen, base, user.favLeagues, calcVisible, limit, analyzedIds, applied, filters]);

  const loadMode = widest([profile.sample, user.stats.sample, user.streaks.sample]);
  const keys = useMemo(() => {
    const out: { leagueId: number; season: number }[] = [];
    const seen = new Set<string>();
    for (const f of scope) {
      if (f.league_id == null || f.league_season == null) continue;
      for (const s of new Set([...seasonsFor(loadMode, f.league_season), ...competitionSeasons(f.league_season, kindOf(f.league_id))])) {
        const k = `${f.league_id}:${s}`;
        if (!seen.has(k)) { seen.add(k); out.push({ leagueId: f.league_id, season: s }); }
      }
    }
    return out;
  }, [scope, loadMode, kindOf]);
  const hist = useHistories(keys);
  // Un índice por competición: liga y copa (u otros torneos del país) nunca se mezclan.
  const indexes = useMemo(() => buildLeagueIndexes(hist.matches), [hist.matches]);
  const indexFor = useCallback((f: StudioFixture): TeamIndex => leagueIndex(indexes, f.league_id), [indexes]);

  useEffect(() => {
    const next = new Map<number, RealOdds>();
    const nextScan = new Map<number, RealAnalysis>();
    for (const f of scope) {
      const o = cachedOdds(f.id); if (o) next.set(f.id, o);
      const a = cachedScanner(f.id); if (a) nextScan.set(f.id, a);
    }
    if (next.size) setOdds(prev => mergeMap(prev, next));
    if (nextScan.size) setScan(prev => mergeMap(prev, nextScan));
  }, [scope]);

  const rows = useMemo(() => {
    const scopeIds = new Set(scope.map(f => f.id));
    const out = new Map<number, Row>();
    for (const f of base) {
      const row: Row = { fx: f, ready: false, est: new Map(), ppgH: null, ppgA: null, stats: new Map(), streaks: new Map(), crit: null };
      out.set(f.id, row);
      const h = f.home_team.id; const a = f.away_team.id; const season = f.league_season;
      if (!scopeIds.has(f.id) || h == null || a == null || season == null || f.league_id == null) continue;
      // Columnas (cuota real, goles, rachas): perfil del usuario, igual en liga y copa (como la referencia).
      const prof = profile;
      const stOpts = user.stats;
      const skOpts = user.streaks;
      const st = seasonsFor(prof.sample, season).map(s => hist.status.get(`${f.league_id}:${s}`));
      if (!(st.every(s => s === 'ready' || s === 'error') && st.some(s => s === 'ready'))) continue;
      const t = Date.parse(f.date);
      const ref = { homeId: h, awayId: a, t, season };
      const index = indexFor(f);
      row.ready = true;
      for (const id of markets) { const m = MARKET_BY_ID.get(id); if (m) row.est.set(id, estimate(index, ref, prof, m)); }
      row.ppgH = ppg(teamSample(index, h, user.ppgSplit ? 'home' : 'both', 'current', t, season), h);
      row.ppgA = ppg(teamSample(index, a, user.ppgSplit ? 'away' : 'both', 'current', t, season), a);
      for (const sid of shownStats) { const d = STAT_BY_ID.get(sid); if (d) row.stats.set(sid, statFor(index, h, a, t, season, stOpts, d)); }
      for (const kid of shownStreaks) {
        const k = STREAK_BY_ID.get(kid); if (!k) continue;
        row.streaks.set(kid, {
          home: streakFor(index, h, 'home', skOpts.homeAs, skOpts.sample, t, season, k),
          away: streakFor(index, a, 'away', skOpts.awayAs, skOpts.sample, t, season, k),
        });
      }
      row.crit = criteriaFor(index, h, a, t, marketOrDefault(main), critSet, competitionSeasons(season, kindOf(f.league_id)));
    }
    return out;
  }, [base, scope, hist.status, indexFor, markets, profile, user, shownStats, shownStreaks, critSet, main, kindOf]);

  // Solo las cuatro casas autorizadas y el mercado exacto; «mejor cuota» = precio decimal más alto entre ellas.
  const bestFor = useCallback((fid: number, marketId: string): { house: House; odd: number } | null => {
    const m = MARKET_BY_ID.get(marketId);
    return m ? pickQuote(houseQuotes(odds.get(fid), m), book) : null;
  }, [odds, book]);
  const scannerOf = (fid: number) => { const a = scan.get(fid); return a === 'error' ? 'error' as const : a ?? null; };

  // ---------- filtros de rango y orden ----------
  const effective = effectiveFilters(filters);
  const active = applied && effective.length > 0;
  const filtering = active || hideNoOdds;
  const filterRow = useCallback((r: Row): FilterRow => {
    const b = bestFor(r.fx.id, main);
    const e = r.est.get(main);
    const a = scan.get(r.fx.id);
    return { ready: r.ready, fair: e?.fair, book: b?.odd, value: valueVsFair(b?.odd, e?.fair), stats: r.stats, streaks: r.streaks, crit: r.crit, scan: a && a !== 'error' ? scanFigures(a) : null };
  }, [bestFor, main, scan]);
  // Todos los partidos de la fecha pasan por el motor: AND entre filtros, rangos inclusivos, sin dato = no cumple.
  const list = useMemo(() => {
    let out = base.map(f => rows.get(f.id)!).filter(Boolean);
    if (filtering) {
      out = out.filter(r => {
        if (hideNoOdds && !bestFor(r.fx.id, main)) return false;
        return !active || passes(filterRow(r), filters);
      });
    }
    // Orden: descendente en las opciones «mayor primero»; sin dato al final; empates por horario.
    return sortRows(out, sort, r => Date.parse(r.fx.date), (r, s) => (s === 'book' ? bestFor(r.fx.id, main)?.odd : s === 'fair' ? r.est.get(main)?.fair : s === 'crit_avg' ? r.crit?.avg : null));
  }, [base, rows, filtering, active, hideNoOdds, filters, bestFor, filterRow, main, sort]);
  const applyStats = useMemo(() => {
    if (!active) return null;
    const all = base.map(f => rows.get(f.id)!).filter(Boolean);
    const needsScan = effective.some(k => k.startsWith('e:'));
    return { total: all.length, notReady: all.filter(r => !r.ready).length, noScan: needsScan ? all.filter(r => { const a = scan.get(r.fx.id); return !a || a === 'error'; }).length : 0 };
  }, [active, base, rows, effective, scan]);

  const visible = list.slice(0, limit);
  const totalLeagues = useMemo(() => new Set(fx.items.map(f => f.league_id)).size, [fx.items]);
  const listLeagues = useMemo(() => new Set(list.map(r => r.fx.league_id)).size, [list]);

  // ---------- ANALIZAR: jornada completa ----------
  useEffect(() => { loadLeagues().then(ls => setLeagueKinds(new Map(ls.map(l => [l.id, String(l.type ?? '').toLowerCase() === 'cup' ? 'cup' as const : 'league' as const])))).catch(() => undefined); }, []);
  // Al cambiar de fecha: cancelar el análisis en curso y recuperar lo ya guardado de esa fecha (sin consultas).
  useEffect(() => {
    dayAbort.current?.abort();
    dayAbort.current = null;
    setDay(null);
  }, [date]);
  useEffect(() => () => dayAbort.current?.abort(), []);
  useEffect(() => {
    const ids = fx.items.map(f => f.id);
    if (!ids.length) return;
    let alive = true;
    void restoreScanners(ids).then(m => { if (alive && m.size) setScan(prev => mergeMap(prev, m)); });
    void restoreOdds(ids).then(m => { if (alive && m.size) setOdds(prev => mergeMap(prev, m)); });
    return () => { alive = false; };
  }, [fx.items]);
  const plan = useMemo(() => planDay(
    fx.items.map(f => ({ id: f.id, leagueId: f.league_id ?? null, season: f.league_season ?? null, status: f.status.short })),
    id => kindOf(id), s => seasonsFor(loadMode, s),
  ), [fx.items, kindOf, loadMode]);
  async function analyzeDay() {
    if (day?.running) { dayAbort.current?.abort(); return; }
    if (!plan.fixtures.length) return;
    const ctrl = new AbortController();
    dayAbort.current = ctrl;
    const final = await runDay(plan, { loadHistory, loadScanner, loadOdds, isCached: isCachedLocally }, ctrl.signal, p => {
      if (ctrl.signal.aborted && dayAbort.current !== ctrl) return;
      setDay(p);
      setScan(prev => {
        const add = new Map<number, RealAnalysis | 'error'>();
        for (const [id, st] of p.scan) {
          if (st === 'error') { if (!prev.has(id)) add.set(id, 'error'); continue; }
          if (st !== 'pending') { const a = cachedScanner(id); if (a) add.set(id, a); }
        }
        return mergeMap(prev, add);
      });
      setOdds(prev => {
        const add = new Map<number, RealOdds>();
        for (const [id, st] of p.odds) if (st === 'ok' || st === 'empty') { const o = cachedOdds(id); if (o) add.set(id, o); }
        return mergeMap(prev, add);
      });
    });
    if (dayAbort.current === ctrl) dayAbort.current = null;
    refreshUsage();
    const s = summarize(final);
    notify(final.stopped ?? `Jornada analizada: ${s.done}/${s.total} partidos · Escáner ${s.scanOk} · cuotas ${s.oddsOk}.`, final.stopped || s.scanError ? 'error' : 'ok');
  }

  function toggle<T>(arr: T[], v: T, max = Infinity): T[] {
    if (arr.includes(v)) return arr.filter(x => x !== v);
    if (arr.length >= max) { notify(`Máximo ${max}.`, 'error'); return arr; }
    return [...arr, v];
  }

  // ---------- presets ----------
  const snapshot = useCallback(() => ({ filters, sort, book, hideNoOdds }), [filters, sort, book, hideNoOdds]);
  const applyPreset = useCallback((p: CouponPreset, quiet = false) => {
    setFilters(stateOf(p)); setSort(normalizeSort(p.sort)); setBook(isBookOption(p.book) ? p.book : 'best'); setHideNoOdds(!!p.hideNoOdds);
    setLeagues(p.leagues ?? []); setPresetId(p.id); setApplied(false);
    if (settings.activePresetId !== p.id) updateSettings({ activePresetId: p.id });
    if (!quiet) notify(`Preset «${p.name}» cargado`);
  }, [settings.activePresetId, updateSettings, notify]);
  // Al abrir: el último preset usado (o SNIPER), tal como está guardado.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || !presets.length) return;
    restored.current = true;
    const p = presets.find(x => x.id === settings.activePresetId) ?? presets.find(x => x.builtin) ?? null;
    if (p) applyPreset(p, true);
  }, [presets, settings.activePresetId, applyPreset]);
  const presetDirty = !!currentPreset && (!sameState(stateOf(currentPreset), filters) || normalizeSort(currentPreset.sort) !== sort
    || (isBookOption(currentPreset.book) ? currentPreset.book : 'best') !== book || !!currentPreset.hideNoOdds !== hideNoOdds);

  // ---------- columnas ----------
  const cols = TABLE_COLS;
  const minW = 250 + 150 + 64 * 2 + 104 * 2 + 236 + 6 * 10;

  const sidebar = (
    <aside className={`bp-side ${sideOpen ? '' : 'collapsed'}`}>
      <button type="button" className="bp-pill bp-mobile-only" onClick={() => setSideOpen(o => !o)}>{sideOpen ? '▾ Ocultar filtros' : '▸ Filtros, mercados y orden'}</button>
      <Section title="Ligas" count={leagues.length || undefined}>
        <LeaguePicker items={leagueTree} selected={leagues} onChange={setLeagues} />
      </Section>
      <Section title="Mercado" open>
        <p className="bp-note" style={{ marginTop: 0 }}><b>Más de 0,5 goles al primer tiempo</b> · mercado único de la tabla. Columnas: goles totales, goles 1T y rachas HT Over/Under 0,5.</p>
      </Section>
      <Section title="Casa de apuestas" open>
        <select className="full" value={book} onChange={e => setBook(e.target.value)} aria-label="Casa de apuestas">
          {BOOK_OPTIONS.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
        <label className="bp-row" style={{ marginTop: 8, fontSize: 12.5 }}>
          <input type="checkbox" checked={hideNoOdds} onChange={e => setHideNoOdds(e.target.checked)} /> Ocultar partidos sin cuota de Más de 0,5 HT
        </label>
      </Section>
      <Section title="Ordenar" open>
        <select className="full" value={sort} onChange={e => setSort(e.target.value as SortKey)} aria-label="Ordenar">
          {SORT_OPTIONS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </Section>
      <Section title="Perfil" open>
        <select className="full" value={user.id} aria-label="Perfil" onChange={e => {
          const u = settings.userProfiles.find(x => x.id === e.target.value);
          if (u) updateSettings({ activeUserId: u.id, activeProfileId: u.realId, markets: u.favMarkets });
        }}>
          {settings.userProfiles.map(u => <option key={u.id} value={u.id}>{u.name}{u.id === user.id ? ' (activo)' : ''}</option>)}
        </select>
        <p className="bp-note">Cuota real: {SAMPLE_LABELS[profile.sample]} · {profile.homeAs === 'both' && profile.awayAs === 'both' ? 'Ambos' : 'Local/Visitante'} · <button type="button" className="bp-a" onClick={() => go('perfil')}>editar</button></p>
      </Section>
      <Section title="Preset" open count={undefined}>
        <PresetManager presets={presets} savePresets={savePresets} currentId={presetId} onLoad={p => applyPreset(p)} snapshot={snapshot} dirty={presetDirty} />
        <div className="bp-row wrap" style={{ marginTop: 8 }}>
          <button type="button" className="bp-pill sm on" disabled={!effective.length} onClick={() => setApplied(true)} title="Ejecuta los filtros del preset sobre los partidos de la fecha">Aplicar filtros</button>
          <button type="button" className="bp-pill sm" disabled={!applied} onClick={() => setApplied(false)}>Quitar filtros</button>
        </div>
        {!effective.length && <p className="bp-note">El preset no tiene límites cargados: abrí «Filtros» para escribirlos.</p>}
      </Section>
      <button type="button" className="bp-addfilters" onClick={() => setFiltersOpen(true)}>＋ Filtros{filters.active.length ? ` · ${filters.active.length} activos${effective.length ? `, ${effective.length} con límite` : ''}` : ''}{active ? ' · APLICADOS' : ''}</button>
    </aside>
  );

  return (
    <div>
      <div className="bp-daybar">
        <button type="button" className="bp-pill bp-sq" aria-label="Día anterior" onClick={() => setDate(d => shiftDate(d, -1))}>◀</button>
        <input type="date" value={date} onChange={e => e.target.value && setDate(e.target.value)} aria-label="Fecha" />
        <button type="button" className="bp-pill bp-sq" aria-label="Día siguiente" onClick={() => setDate(d => shiftDate(d, 1))}>▶</button>
        <button type="button" className={`bp-pill ${date === dateKey() ? 'on' : ''}`} onClick={() => setDate(dateKey())}>Hoy</button>
        <button type="button" className="bp-pill" onClick={() => { setNow(Date.now()); setRefresh(r => r + 1); }} title="Volver a pedir los partidos del día">↻ Actualizar</button>
        <button type="button" className={`bp-analyze ${day?.running ? 'running' : ''}`} disabled={!day?.running && (fx.loading || !plan.fixtures.length)} onClick={() => void analyzeDay()}
          title={day?.running ? 'Cancelar el análisis en curso (lo ya obtenido se conserva)' : `Analiza los ${plan.fixtures.length} partidos de la fecha: Escáner (todas las competiciones), solo competición y cuotas de Más de 0,5 HT. Reutiliza todo lo ya guardado.`}>
          {day?.running ? `■ ${day.done}/${day.total}` : 'ANALIZAR'}
        </button>
        <span className="bp-sep" />
        <StatusChip on={tab === 'all'} onClick={() => setTab('all')} label="Todos" n={kinds.all} />
        <StatusChip on={tab === 'pending'} onClick={() => { setNow(Date.now()); setTab('pending'); }} label="⏳ Por jugar" n={kinds.pending} />
        <button type="button" className={`bp-pill bp-chip-round ${showCountries || countries.length ? 'on' : ''}`} onClick={() => setShowCountries(v => !v)}>
          🌍 Países <b className="cnt">{countries.length || countryList.length}</b> {showCountries ? '▴' : '▾'}
        </button>
      </div>
      {showCountries && (
        <div className="bp-countries">
          <div className="bp-row between">
            <input value={countryQ} onChange={e => setCountryQ(e.target.value)} placeholder="Buscar país (en español)…" aria-label="Buscar país" />
            {countries.length > 0 && <button type="button" className="bp-a" onClick={() => setCountries([])}>Limpiar ({countries.length})</button>}
          </div>
          <div className="bp-country-grid">
            {countryList.filter(c => countryMatches(c.name, countryQ)).map(c => (
              <button type="button" key={c.name} className={`bp-pill ${countries.includes(c.name) ? 'on' : ''}`} onClick={() => setCountries(a => toggle(a, c.name))}>
                {c.flag && <img src={c.flag} alt="" loading="lazy" />}{countryEs(c.name)} <b className="cnt">{c.n}</b>
              </button>
            ))}
          </div>
        </div>
      )}
      <Help />
      <div className="bp-layout">
        {sidebar}
        <section className="bp-content">
          <p className="bp-summary">
            Mostrando <b>{list.length}</b> partidos en <b>{listLeagues}</b> ligas (de un total de <b>{fx.items.length}</b> partidos en <b>{totalLeagues}</b> ligas) · perfil {user.name}
            {fx.loading && <small> · cargando…</small>}{hist.pending > 0 && <small> · calculando {hist.pending} temporadas…</small>}
          </p>
          {fx.error && <div className="bp-warn">{fx.error}{fx.stale ? ` Se muestra una copia guardada (no actual) de ${fx.updatedAt ? shortDate(fx.updatedAt) : '—'}.` : ''}</div>}
          {!chosen && !calcVisible && !day && (
            <div className="bp-warn">
              Pulsá <b>ANALIZAR</b> para procesar la jornada completa, o elegí países en <b>🌍 Países</b> (o ligas en <b>Ligas</b>) para calcular solo esas.{' '}
              <button type="button" className="bp-a" onClick={() => setCalcVisible(true)}>Calcular los {Math.min(limit, base.length)} visibles</button>
              {user.favLeagues.length > 0 && <> · las ligas favoritas del perfil se calculan solas.</>}
            </div>
          )}
          {applyStats && (
            <div className="bp-applied" role="status">
              <span><b>Filtros aplicados</b> · {effective.length} condición{effective.length === 1 ? '' : 'es'}{currentPreset ? ` de «${currentPreset.name}»` : ''} · <b>{list.length}</b> de {applyStats.total} partidos cumplen</span>
              {applyStats.notReady > 0 && <small>{applyStats.notReady} aún sin calcular: quedan fuera hasta tener datos{hist.pending > 0 ? ` (calculando ${hist.pending} temporadas…)` : ''}.</small>}
              {applyStats.noScan > 0 && <small>{applyStats.noScan} sin análisis del Escáner: no cumplen los filtros del Escáner (pulsá ANALIZAR).</small>}
              <button type="button" className="bp-pill sm" onClick={() => setApplied(false)}>Quitar filtros</button>
            </div>
          )}
          <DayBanner day={day} plan={plan.fixtures.length} rows={list} onCancel={() => dayAbort.current?.abort()} />
          <div className="bp-toolbar">
            <span>Más de 0,5 HT · casas: Betano, Rushbet, BetPlay y 1xBet ({BOOK_OPTIONS.find(o => o.id === book)?.label}). Escáner: motor original, todas las competiciones. Solo competición: liga = temporada actual y anterior; copa = actual y 4 anteriores.</span>
          </div>
          <div className="bp-table">
            <div style={{ minWidth: minW }}>
              <div className="bp-grid bp-head" style={{ gridTemplateColumns: cols }}>
                {TABLE_HEADERS.map((h, i) => <span key={h} className={i === 0 ? '' : i === 1 ? 'mk' : 'c'}>{h}</span>)}
              </div>
              {fx.loading && !fx.items.length && <p className="bp-muted" style={{ padding: 16 }}>Cargando partidos del día…</p>}
              {!fx.loading && !list.length && <p className="bp-muted" style={{ padding: 16 }}>{tab === 'pending' && !kinds.pending ? 'No quedan partidos por jugar en esta fecha: todos empezaron, terminaron o fueron cancelados/aplazados.' : active ? 'Ningún partido cumple los filtros aplicados. Pulsá «Quitar filtros» para ver todos.' : 'No hay partidos con estos filtros.'}</p>}
              {visible.map(r => (
                <MatchRow key={r.fx.id} r={r} cols={cols} markets={markets} stats={shownStats} streaks={shownStreaks}
                  fav={favIds.has(r.fx.id)} onFav={() => { const b = bestFor(r.fx.id, main); toggleFavFixture({ ...r.fx, pick: { marketId: main, odd: b?.odd ?? null, bookmaker: b?.house.label ?? null, strategy: user.name, savedAt: new Date().toISOString() } }); }} best={bestFor} scanner={scannerOf(r.fx.id)} onScanner={() => dispatchPanel({ type: 'open', fixtureId: r.fx.id })}
                  inScope={scope.some(s => s.id === r.fx.id)} pending={hist.pending > 0}
                  onMatches={() => setModal({ kind: 'matches', fx: r.fx })} onSample={() => setModal({ kind: 'sample', fx: r.fx })}
                  onOpen={() => go(`tendencias?date=${date}&fixture=${r.fx.id}`)} onBet={() => setBetFor(r.fx)}
                  show={{ ppg: settings.showPpg, book: settings.showBook, value: settings.showValue }} houseName={book === 'best' ? null : BOOK_OPTIONS.find(o => o.id === book)?.label ?? null} oddsLoaded={odds.has(r.fx.id)} />
              ))}
            </div>
          </div>
          {list.length > limit && <div className="bp-more"><button type="button" className="bp-pill" onClick={() => setLimit(l => l + STEP)}>Mostrar {Math.min(STEP, list.length - limit)} más ({list.length - limit} restantes)</button></div>}
        </section>
      </div>
      {panel.open && (() => {
        const pf = base.find(f => f.id === panel.fixtureId) ?? fx.items.find(f => f.id === panel.fixtureId);
        if (!pf) return null;
        const prow = rows.get(pf.id);
        const season = pf.league_season ?? 0;
        return (
          <BpModal title={`Escáner · ${pf.home_team.name} vs ${pf.away_team.name}`} onClose={() => dispatchPanel({ type: 'close' })} wide>
            <ScannerPanel fx={pf} onLoaded={a => setScan(prev => new Map(prev).set(pf.id, a))}
              competition={{ name: competitionEs(pf.league_id, pf.competition), seasons: competitionSeasons(season, kindOf(pf.league_id)), market: marketOrDefault(main), result: prow?.crit ?? null,
                index: indexFor(pf), t: Date.parse(pf.date), homeId: pf.home_team.id ?? -1, awayId: pf.away_team.id ?? -1 }} />
          </BpModal>
        );
      })()}
      {modal?.kind === 'matches' && <MatchesModal fx={modal.fx} index={indexFor(modal.fx)} markets={markets} onClose={() => setModal(null)} profileSample={profile} />}
      {modal?.kind === 'sample' && <SampleModal fx={modal.fx} index={indexFor(modal.fx)} markets={markets} onClose={() => setModal(null)} />}
      {filtersOpen && (
        <FiltersModal filters={filters}
          onApply={f => { setFilters(f); setApplied(true); setFiltersOpen(false); }}
          onClose={() => setFiltersOpen(false)} />
      )}
      {betFor && <BetDialog fixture={betFor} odds={odds.get(betFor.id) ?? null} defaultMarket={main} onClose={() => setBetFor(null)} />}
    </div>
  );
}

// ---------- piezas ----------

/** Estado del análisis de jornada: encontrados, procesados, pendientes, incompletos, errores y progreso. */
export function DayBanner({ day, plan, rows, onCancel }: { day: DayProgress | null; plan: number; rows: Row[]; onCancel: () => void }) {
  if (!day) return null;
  const s = summarize(day);
  const pct = s.total ? Math.round((s.done / s.total) * 100) : 0;
  const comp = rows.filter(r => day.scan.has(r.fx.id) && r.crit?.avg != null).length;
  return (
    <div className={`bp-dayban ${day.running ? 'run' : day.stopped ? 'stop' : 'ok'}`} role="status">
      <div className="bp-row between">
        <b>{day.running ? 'ANALIZANDO JORNADA' : day.stopped ? 'ANÁLISIS DETENIDO' : 'JORNADA ANALIZADA'} · {s.done} / {s.total} PARTIDOS</b>
        {day.running && <button type="button" className="bp-a" onClick={onCancel}>Cancelar</button>}
      </div>
      <i className="bp-daybar-prog"><em style={{ width: `${pct}%` }} /></i>
      <small>
        Encontrados {plan} · procesados {s.done} · pendientes {s.pending} · Escáner {s.scanOk}{s.scanPartial ? ` (${s.scanPartial} parciales)` : ''}{s.scanEmpty ? ` · sin datos ${s.scanEmpty}` : ''}
        {' '}· solo competición {comp} · históricos {s.histOk}{s.histError ? ` (${s.histError} sin datos)` : ''} · cuotas {s.oddsOk}{s.oddsEmpty ? ` (${s.oddsEmpty} sin cuotas)` : ''}
        {s.scanError + s.oddsError > 0 && <> · <span className="ko">errores {s.scanError + s.oddsError}</span></>}
      </small>
      {day.stopped && <small className="ko">{day.stopped}</small>}
      {!day.running && day.errors.length > 0 && <details><summary>Ver errores ({day.errors.length})</summary><ul>{day.errors.slice(0, 30).map((e, i) => <li key={i}>{e}</li>)}</ul></details>}
    </div>
  );
}

function StatusChip({ on, onClick, label, n }: { on: boolean; onClick: () => void; label: ReactNode; n: number }) {
  return <button type="button" className={`bp-pill bp-chip-round ${on ? 'on' : ''}`} onClick={onClick}>{label} <b className="cnt">{n}</b></button>;
}

export function Section({ title, count, open, children }: { title: string; count?: number; open?: boolean; children: ReactNode }) {
  return (
    <details className="bp-sec" open={open}>
      <summary>{title}{count ? ` (${count})` : ''}</summary>
      {children}
    </details>
  );
}

function Help() {
  return (
    <details className="bp-help">
      <summary>ⓘ ¿Qué partidos usa?</summary>
      <table>
        <thead><tr><th>Parte</th><th>Qué partidos</th></tr></thead>
        <tbody>
          <tr><th>Cuota real</th><td>Partidos finalizados de cada equipo en esa liga según el perfil (p. ej. temporada actual + anterior; como local, visitante o ambos). Un cruce directo que aparece en las dos muestras cuenta una vez. Cuota real = partidos únicos / aciertos.</td></tr>
          <tr><th>PPG</th><td>Puntos por partido en la temporada actual de la liga (ambas condiciones o local/visitante según el perfil).</td></tr>
          <tr><th>Estadísticas y rachas</th><td>Muestra del perfil de estadísticas o de rachas. La racha es la actual; entre paréntesis, la máxima de la muestra.</td></tr>
          <tr><th>Criterios · solo liga</th><td>Siete tramos como el Escáner (local últ. 20, local en casa últ. 10, local últ. 6, lo mismo del visitante y H2H últ. 10) pero solo con partidos de esa liga ya descargados (sin consultas extra).</td></tr>
          <tr><th>Escáner · todas las competiciones</th><td>Resultado del motor original del Escáner (Más de 0,5 goles al descanso): siete frecuencias equiponderadas, todas las competiciones oficiales sin amistosos, H2H de los últimos 10 válidos. Tocá ESCÁNER en la fila para abrir sus tarjetas.</td></tr>
          <tr><th>Solo competición</th><td>Los mismos siete tramos pero solo con partidos de la competición exacta del encuentro (league.id) en la temporada actual y la anterior. Liga y copa nunca se mezclan.</td></tr>
        </tbody>
      </table>
      <p>Solo partidos terminados antes del que se analiza. Si falta el marcador al descanso, ese partido no cuenta. Un equipo ascendido tiene menos partidos en la muestra.</p>
    </details>
  );
}

export function LeaguePicker({ items, selected, onChange }: { items: SearchItem[]; selected: number[]; onChange: (ids: number[]) => void }) {
  const [q, setQ] = useState('');
  const hits = searchCompetitions(items, q);
  const groups = new Map<string, typeof hits>();
  for (const h of hits) { const k = q.trim() ? '' : h.countryEs; if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(h); }
  return (
    <>
      <input className="full" value={q} onChange={e => setQ(e.target.value)} placeholder="🔍 Buscar liga o país en español…" aria-label="Buscar país o liga" />
      <div className="bp-row between" style={{ marginTop: 6, fontSize: 11.5 }}>
        <span className="bp-muted">{selected.length ? `${selected.length} elegidas` : 'Todas las ligas'}</span>
        <button type="button" className="bp-a" onClick={() => onChange([])}>Limpiar todo</button>
      </div>
      <div className="bp-list">
        {!hits.length && <p className="bp-note">Ninguna competición del día coincide con «{q}».</p>}
        {[...groups.entries()].map(([country, ls]) => {
          const ids = ls.map(l => l.id);
          const all = ids.every(id => selected.includes(id));
          return (
            <div key={country || 'hits'}>
              {country && <label className="country"><input type="checkbox" checked={all} onChange={() => onChange(all ? selected.filter(x => !ids.includes(x)) : [...new Set([...selected, ...ids])])} />{ls[0].flag && <img className="bp-flag" src={ls[0].flag} alt="" loading="lazy" />}{country}</label>}
              {ls.map(l => (
                <label key={l.id} className="sub" title={`${l.provider} · id ${l.id}`}>
                  <input type="checkbox" checked={selected.includes(l.id)} onChange={() => onChange(selected.includes(l.id) ? selected.filter(x => x !== l.id) : [...selected, l.id])} />
                  {!country && l.flag && <img className="bp-flag" src={l.flag} alt="" loading="lazy" />}
                  <span>{!country && <span className="bp-muted">{l.countryEs} · </span>}{l.es}</span>
                  {l.season != null && <small className="bp-muted"> {l.season}</small>}
                </label>
              ))}
            </div>
          );
        })}
      </div>
    </>
  );
}

export function MarketSection({ markets, favorites, onChange }: { markets: string[]; favorites: string[]; onChange: (ids: string[]) => void }) {
  const [cat, setCat] = useState<string>('mine');
  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase();
  const pool = MARKETS.filter(m => (cat === 'mine' ? favorites.includes(m.id) : cat === 'all' ? true : m.group === cat) && (!query || m.label.toLowerCase().includes(query)));
  const toggle = (id: string) => {
    if (markets.includes(id)) onChange(markets.filter(x => x !== id));
    else if (markets.length < MAX_MARKETS) onChange([...markets, id]);
  };
  return (
    <>
      <div className="bp-chips">
        {markets.map((id, i) => (
          <span key={id} className={`bp-mchip ${i === 0 ? 'main' : ''}`} title={i === 0 ? 'Mercado principal' : 'Hacer principal'}
            onClick={() => i > 0 && onChange([id, ...markets.filter(x => x !== id)])} style={{ cursor: i > 0 ? 'pointer' : 'default' }}>
            {MARKET_BY_ID.get(id)?.label ?? id}
            <button type="button" aria-label="Quitar" onClick={e => { e.stopPropagation(); onChange(markets.filter(x => x !== id)); }}>✕</button>
          </span>
        ))}
      </div>
      <p className="bp-note">{markets.length}/{MAX_MARKETS} · el primero es el principal (tocá otro para hacerlo principal)</p>
      <div className="bp-tabs">
        {[['mine', 'Mis mercados'], ...MARKET_GROUPS.map(g => [g, g]), ['all', 'Todos']].map(([id, label]) => (
          <button type="button" key={id} className={`bp-pill ${cat === id ? 'on' : ''}`} onClick={() => setCat(id)}>{label}</button>
        ))}
      </div>
      <input className="full" value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar mercado…" aria-label="Buscar mercado" />
      <div className="bp-list">
        {MARKET_GROUPS.map(g => {
          const items = pool.filter(m => m.group === g);
          if (!items.length) return null;
          return (
            <div key={g}>
              <div className="grp">{g}</div>
              {items.map(m => <label key={m.id}><input type="checkbox" checked={markets.includes(m.id)} onChange={() => toggle(m.id)} />{m.label}</label>)}
            </div>
          );
        })}
        {!pool.length && <p className="bp-note">{cat === 'mine' ? 'El perfil no tiene mercados favoritos (se eligen en Perfil).' : 'Sin resultados.'}</p>}
      </div>
    </>
  );
}

export function SearchList({ items, selected, onToggle }: { items: { id: string; label: string; disabled?: boolean; note?: string }[]; selected: string[]; onToggle: (id: string) => void }) {
  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase();
  return (
    <>
      <input className="full" value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar…" aria-label="Buscar" />
      <div className="bp-list" style={{ maxHeight: 190 }}>
        {items.filter(i => !query || i.label.toLowerCase().includes(query)).map(i => (
          <label key={i.id} className={i.disabled ? 'dis' : ''}>
            <input type="checkbox" disabled={i.disabled} checked={selected.includes(i.id)} onChange={() => onToggle(i.id)} />{i.label}
            {i.note && <small className="bp-muted"> · {i.note}</small>}
          </label>
        ))}
      </div>
    </>
  );
}

function MatchRow({ r, cols, markets, stats, streaks, fav, onFav, best, scanner, onScanner, inScope, pending, onMatches, onSample, onOpen, show, houseName, oddsLoaded }: {
  show: { ppg: boolean; book: boolean; value: boolean }; r: Row; cols: string; markets: string[]; stats: string[]; streaks: string[]; fav: boolean; onFav: () => void;
  scanner: RealAnalysis | 'error' | null; onScanner: () => void;
  best: (fid: number, marketId: string) => { house: House; odd: number } | null; inScope: boolean; pending: boolean;
  onMatches: () => void; onSample: () => void; onOpen: () => void; onBet?: () => void; houseName: string | null; oddsLoaded: boolean;
}) {
  const f = r.fx;
  const k = statusKind(f.status.short);
  const time = k === 'live' ? `${f.status.elapsed ?? ''}' ${f.goals.home}-${f.goals.away}` : k === 'finished'
    ? `${f.goals.home}-${f.goals.away}${f.halftime?.home != null ? ` (${f.halftime.home}-${f.halftime.away})` : ''}` : OTHER_STATUS[f.status.short] ?? hour(f.date);
  const waiting = inScope && !r.ready ? (pending ? '…' : 'pocos datos') : '—';
  const compEs = competitionEs(f.league_id, f.competition);
  return (
    <div className="bp-grid bp-mrow" style={{ gridTemplateColumns: cols }}>
      <div className="bp-card" role="button" tabIndex={0} onClick={onOpen} onKeyDown={e => e.key === 'Enter' && onOpen()} title="Abrir el análisis del partido">
        <div className="bp-card-top">
          {f.country_flag && <img src={f.country_flag} alt="" loading="lazy" />}
          <span className="lg" title={`${compEs} · ${countryEs(f.country)}`}>{compEs}</span>
          <button type="button" className={`bp-star ${fav ? 'on' : ''}`} aria-label={fav ? 'Quitar de favoritos' : 'Agregar a favoritos'} onClick={e => { e.stopPropagation(); onFav(); }}>{fav ? '★' : '☆'}</button>
          <span className={`bp-time ${k === 'live' ? 'live' : k === 'finished' ? 'fin' : OTHER_STATUS[f.status.short] ? 'other' : ''}`} title="Hora de Colombia">{time}</span>
        </div>
        <div className="bp-team"><Logo src={f.home_team.logo} alt="" size={16} /><span title={f.home_team.name}>{f.home_team.name}</span>{show.ppg && <b className={`bp-ppg ${r.ppgH == null ? 'na' : ppgLevel(r.ppgH)}`} title="PPG (puntos por partido)">{r.ppgH == null ? '—' : r.ppgH.toFixed(2)}</b>}</div>
        <span className="bp-vs">vs</span>
        <div className="bp-team" style={{ marginTop: 0 }}><Logo src={f.away_team.logo} alt="" size={16} /><span title={f.away_team.name}>{f.away_team.name}</span>{show.ppg && <b className={`bp-ppg ${r.ppgA == null ? 'na' : ppgLevel(r.ppgA)}`} title="PPG (puntos por partido)">{r.ppgA == null ? '—' : r.ppgA.toFixed(2)}</b>}</div>
        <div className="bp-country">{countryEs(f.country)}</div>
      </div>
      {markets.map(id => {
        const e = r.est.get(id);
        const b = best(f.id, id);
        const v = valueVsFair(b?.odd, e?.fair);
        return (
          <div key={id} className="bp-mk">
            <div className="l1" title={e?.fair ? `Cuota justa ${odd(e.fair)} · probabilidad ${e.prob == null ? '—' : Math.round(e.prob * 100)}% · ${e.n} partidos` : undefined}>
              <span className="bp-r">R</span>{e?.fair ? <><b className="bp-fair">{odd(e.fair)}</b><span className="bp-n">({e.n})</span>{e.prob != null && <span className="bp-prob">{Math.round(e.prob * 100)}%</span>}</> : <span className="bp-muted" title={e ? `Muestra: local ${e.home.n}, visitante ${e.away.n} (mínimo por equipo del perfil)` : undefined}>{r.ready ? (e && e.n && e.home.n && e.away.n && e.hits === 0 ? 'sin aciertos' : `pocos datos${e ? ` (${e.home.n}/${e.away.n})` : ''}`) : waiting}</span>}
            </div>
            {show.book && <div className="l2">{b
              ? <><span className={`bp-bk ${b.house.cls}`} title={b.house.label}>{b.house.abbr}</span><span>{odd(b.odd)}</span>{show.value && v != null && <span className={`bp-val ${v >= 0 ? 'pos' : 'neg'}`} title="(cuota de la casa / cuota justa − 1) × 100">{v >= 0 ? '+' : ''}{v.toFixed(1)}%</span>}</>
              : oddsLoaded ? <span className="bp-na" title={houseName ? `${houseName} no publica Más de 0,5 HT para este partido` : 'Ninguna de las cuatro casas publica Más de 0,5 HT para este partido'}>{houseName ? `${houseName.toUpperCase()} NO DISPONIBLE` : 'NO DISPONIBLE'}</span>
              : <span className="bp-muted">— —</span>}</div>}
          </div>
        );
      })}
      {stats.map(id => {
        const s = r.stats.get(id);
        if (!s) return <div key={id} className="bp-stat"><span /><span className="bp-muted">—</span></div>;
        return (
          <div key={id} className="bp-stat" title={`Muestra: local ${s.nHome}, visitante ${s.nAway}`}>
            <span>L</span><b className={`rk${statLevel(id, s.home)}`}>{s.home == null ? '—' : s.home.toFixed(2)}</b>
            <span>V</span><b className={`rk${statLevel(id, s.away)}`}>{s.away == null ? '—' : s.away.toFixed(2)}</b>
            <span>Ø</span><b className={`rk${statLevel(id, s.avg)}`}>{s.avg == null ? '—' : s.avg.toFixed(2)}</b>
          </div>
        );
      })}
      {streaks.map(id => {
        const s = r.streaks.get(id);
        if (!s) return <div key={id} className="bp-stk"><span /><span className="bp-muted">—</span></div>;
        const cell = (v: StreakValue) => <><b className={v.n === 0 ? '' : v.current === 0 ? 'zero' : v.current >= 3 || v.current === v.max ? 'hot' : ''}>{v.n ? v.current : '—'}</b> <em>(máx {v.max})</em></>;
        return <div key={id} className="bp-stk"><span>L</span><span>{cell(s.home)}</span><span>V</span><span>{cell(s.away)}</span></div>;
      })}
      {(() => {
        const sa = scanner === 'error' ? null : scanner;
        const st = scanner === 'error' ? { cls: 'err', label: 'Error al consultar' } : scannerStatus(sa);
        const pct = sa?.descriptive_average == null ? null : sa.descriptive_average / 100;
        return (
        <div className="bp-crit">
          <div className="bp-crit-top">
            <button type="button" className="bp-scan-btn" onClick={onScanner} title={`Abrir las tarjetas del Escáner · ${st.label}`}>
              <b className={`pct ${pctClass(pct)}`}>{pct == null ? '—' : `${Math.round(pct * 100)}%`}</b>
              <span className="lab">ESCÁNER <i className={`bp-avail-dot ${st.cls}`} /></span>
            </button>
            <span className="bp-comp" title={`Solo partidos de ${compEs}, temporadas ${(f.league_season ?? 0)} y ${(f.league_season ?? 0) - 1}`}>
              <b className={`pct ${pctClass(r.crit?.avg ?? null)}`}>{r.crit?.avg == null ? '—' : `${Math.round(r.crit.avg * 100)}%`}</b>
              <small>{competitionLabel(compEs)}</small>
            </span>
          </div>
          {r.crit && (
            <span className="dots" title={r.crit.items.map(c => `${c.label}: ${c.rate == null ? 'sin datos' : `${c.hits}/${c.n}`}`).join('\n')}>
              {r.crit.items.map(c => <i key={c.key} className={c.pass == null ? 'u' : c.pass ? 'p' : 'f'}>{c.pass == null ? '◌' : c.pass ? '●' : '○'}</i>)}
            </span>
          )}
          <div className="bp-crit-act">
            <button type="button" className="bp-pill sm" onClick={onMatches} disabled={!r.ready} aria-label="Partidos jugados de cada equipo">Partidos</button>
            <button type="button" className="bp-pill sm" onClick={onSample} disabled={!r.ready} aria-label="Partidos usados en la cuota real">Muestra</button>
          </div>
        </div>
        );
      })()}
    </div>
  );
}

// ---------- ventanas ----------

function BpModal({ title, onClose, wide, children, foot }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode; foot?: ReactNode }) {
  useEffect(() => {
    const on = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [onClose]);
  return (
    <div className="bp-modal-bg" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className={`bp-modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <header><h3>{title}</h3><button type="button" onClick={onClose} aria-label="Cerrar">✕</button></header>
        <div className="bp-modal-body">{children}</div>
        {foot && <div className="bp-modal-foot">{foot}</div>}
      </div>
    </div>
  );
}

function MarketSelect({ markets, value, onChange }: { markets: string[]; value: string; onChange: (v: string) => void }) {
  const ids = [...new Set([...markets, ...MARKETS.map(m => m.id)])];
  return (
    <select value={value} onChange={e => onChange(e.target.value)} aria-label="Mercado">
      {ids.map(id => <option key={id} value={id}>{MARKET_BY_ID.get(id)?.label ?? id}</option>)}
    </select>
  );
}

function MatchesModal({ fx, index, markets, onClose, profileSample }: { fx: StudioFixture; index: TeamIndex; markets: string[]; onClose: () => void; profileSample: { sample: SampleMode; homeAs: 'home' | 'away' | 'both'; awayAs: 'home' | 'away' | 'both' } }) {
  const [who, setWho] = useState<'home' | 'away' | 'h2h'>('home');
  const [marketId, setMarketId] = useState(markets[0] ?? 'ht_over05');
  const [lastN, setLastN] = useState(20);
  const market = marketOrDefault(marketId);
  const h = fx.home_team.id!; const a = fx.away_team.id!; const t = Date.parse(fx.date); const season = fx.league_season!;
  const teamId = who === 'away' ? a : h;
  const role: 'home' | 'away' = who === 'away' ? 'away' : 'home';
  const used = new Set(teamSample(index, teamId, who === 'away' ? profileSample.awayAs : profileSample.homeAs, profileSample.sample, t, season).map(m => m.id));
  const all = who === 'h2h'
    ? (index.get(h) ?? []).filter(m => m.t < t && (m.home.id === a || m.away.id === a)).slice().reverse()
    : (index.get(teamId) ?? []).filter(m => m.t < t).slice().reverse();
  const rows = lastN ? all.slice(0, lastN) : all;
  const hits = rows.filter(m => market.test(orient(m, teamId, role)) === true).length;
  const valid = rows.filter(m => market.test(orient(m, teamId, role)) != null).length;
  return (
    <BpModal title={`Partidos · ${fx.home_team.name} vs ${fx.away_team.name}`} onClose={onClose} wide>
      <div className="bp-row between" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div className="bp-row">
          <button type="button" className={`bp-pill ${who === 'home' ? 'on' : ''}`} onClick={() => setWho('home')}>{fx.home_team.name}</button>
          <button type="button" className={`bp-pill ${who === 'away' ? 'on' : ''}`} onClick={() => setWho('away')}>{fx.away_team.name}</button>
          <button type="button" className={`bp-pill ${who === 'h2h' ? 'on' : ''}`} onClick={() => setWho('h2h')}>Enfrentamientos</button>
        </div>
        <div className="bp-row">
          <MarketSelect markets={markets} value={marketId} onChange={setMarketId} />
          <select value={lastN} onChange={e => setLastN(Number(e.target.value))} aria-label="Cantidad">
            {[5, 10, 15, 20].map(n => <option key={n} value={n}>Últimos {n}</option>)}
            <option value={0}>Todos</option>
          </select>
        </div>
      </div>
      <div className="bp-row" style={{ margin: '8px 0' }}>
        <button type="button" className="bp-pill sm on">Solo {fx.competition}</button>
        <span className="bp-note">Partidos de esta liga ya descargados (temporada actual y anterior).</span>
      </div>
      <p style={{ fontSize: 13, margin: '4px 0 8px' }}><b>{market.label}: {hits} de {valid} partidos ({valid ? Math.round(hits / valid * 100) : 0}%)</b> <small className="bp-muted">· ● = partido usado en la cuota real</small></p>
      <div style={{ overflowX: 'auto' }}>
        <table className="bp-dt">
          <thead><tr><th>Fecha</th><th className="l">Local</th><th>FT</th><th>HT</th><th className="l">Visitante</th><th>Resultado</th><th>{market.short}</th><th /></tr></thead>
          <tbody>{rows.map(m => {
            const o = orient(m, teamId, 'home');
            const res = o.h > o.a ? 'w' : o.h === o.a ? 'd' : 'l';
            const test = market.test(orient(m, teamId, role));
            return (
              <tr key={m.id}>
                <td>{shortDate(m.date)}</td>
                <td className={`l ${m.home.id === teamId ? 'me' : ''}`}>{m.home.name}</td>
                <td>{m.ft.home}-{m.ft.away}</td>
                <td>{m.ht ? `${m.ht.home}-${m.ht.away}` : '—'}</td>
                <td className={`l ${m.away.id === teamId ? 'me' : ''}`}>{m.away.name}</td>
                <td><span className={`bp-res ${res}`}>{res === 'w' ? 'Ganó' : res === 'd' ? 'Empató' : 'Perdió'}</span></td>
                <td className={test == null ? 'bp-muted' : test ? 'ok' : 'ko'}>{test == null ? '—' : test ? '✓' : '✗'}</td>
                <td className="bp-used">{who !== 'h2h' && used.has(m.id) ? '●' : ''}</td>
              </tr>
            );
          })}</tbody>
        </table>
        {!rows.length && <p className="bp-note">Sin partidos anteriores en los datos de la liga.</p>}
      </div>
    </BpModal>
  );
}

function SampleModal({ fx, index, markets, onClose }: { fx: StudioFixture; index: TeamIndex; markets: string[]; onClose: () => void }) {
  const { profile } = useStudio();
  const [marketId, setMarketId] = useState(markets[0] ?? 'ht_over05');
  const market = marketOrDefault(marketId);
  const h = fx.home_team.id!; const a = fx.away_team.id!; const t = Date.parse(fx.date); const season = fx.league_season!;
  const hs = teamSample(index, h, profile.homeAs, profile.sample, t, season);
  const as = teamSample(index, a, profile.awayAs, profile.sample, t, season);
  const seen = new Map<number, { m: HistMatch; from: 'local' | 'visitante'; r: boolean | null }>();
  for (const m of hs) if (!seen.has(m.id)) seen.set(m.id, { m, from: 'local', r: market.test(orient(m, h, 'home')) });
  for (const m of as) if (!seen.has(m.id)) seen.set(m.id, { m, from: 'visitante', r: market.test(orient(m, a, 'away')) });
  const rows = [...seen.values()].filter(x => x.r != null).sort((x, y) => y.m.t - x.m.t);
  const hits = rows.filter(x => x.r).length;
  const e = estimate(index, { homeId: h, awayId: a, t, season }, profile, market);
  const venue = (v: string) => (v === 'both' ? 'Ambos' : v === 'home' ? 'Local' : 'Visitante');
  return (
    <BpModal title={`Muestra · ${fx.home_team.name} vs ${fx.away_team.name}`} onClose={onClose} wide>
      <div className="bp-row between" style={{ flexWrap: 'wrap', gap: 8 }}>
        <MarketSelect markets={markets} value={marketId} onChange={setMarketId} />
        <small className="bp-muted">Perfil <b style={{ color: 'var(--text)' }}>{profile.name}</b> · {SAMPLE_LABELS[profile.sample]} · Local como {venue(profile.homeAs)} · Visitante como {venue(profile.awayAs)}</small>
      </div>
      <p style={{ fontSize: 13, margin: '10px 0' }}>
        <b>{hits}</b> aciertos en <b>{rows.length}</b> partidos únicos (local {hs.length}, visitante {as.length}; los enfrentamientos directos cuentan una vez)
        {' '}→ cuota real <b>{odd(e.fair)}</b>{profile.method !== 'pooled' && <small className="bp-muted"> (este perfil usa la media de las dos frecuencias)</small>}
      </p>
      <div style={{ overflowX: 'auto' }}>
        <table className="bp-dt">
          <thead><tr><th>Fecha</th><th className="l">Local</th><th>FT</th><th>HT</th><th className="l">Visitante</th><th>Muestra de</th><th>{market.short}</th></tr></thead>
          <tbody>{rows.map(({ m, from, r }) => (
            <tr key={m.id}>
              <td>{shortDate(m.date)}</td>
              <td className={`l ${m.home.id === h || m.home.id === a ? 'me' : ''}`}>{m.home.name}</td>
              <td>{m.ft.home}-{m.ft.away}</td><td>{m.ht ? `${m.ht.home}-${m.ht.away}` : '—'}</td>
              <td className={`l ${m.away.id === h || m.away.id === a ? 'me' : ''}`}>{m.away.name}</td>
              <td className="bp-muted">{from}</td>
              <td className={r ? 'ok' : 'ko'}>{r ? '✓ Acierto' : '✗ Fallo'}</td>
            </tr>
          ))}</tbody>
        </table>
        {!rows.length && <p className="bp-note">La muestra está vacía para este mercado.</p>}
      </div>
    </BpModal>
  );
}

function RangeRow({ label, k, draft, set }: { label: string; k: string; draft: Record<string, Range>; set: (k: string, r: Range) => void }) {
  const r = draft[k] ?? { min: null, max: null };
  const [txt, setTxt] = useState({ min: r.min == null ? '' : String(r.min), max: r.max == null ? '' : String(r.max) });
  useEffect(() => { if (r.min == null && r.max == null) setTxt(t => (t.min === '' && t.max === '' ? t : { min: '', max: '' })); }, [r.min, r.max]);
  const num = parseNum;
  const change = (side: 'min' | 'max', v: string) => { setTxt(t => ({ ...t, [side]: v })); set(k, { ...r, [side]: num(v) }); };
  return (
    <div className="bp-range">
      <span style={{ textAlign: 'left', color: 'var(--text)', fontSize: 12.5 }}>{label}</span>
      <span>de</span><input inputMode="decimal" value={txt.min} onChange={e => change('min', e.target.value)} aria-label={`${label} desde`} />
      <span>a</span><input inputMode="decimal" value={txt.max} onChange={e => change('max', e.target.value)} aria-label={`${label} hasta`} />
    </div>
  );
}

/** Catálogo único de filtros: cada control se activa o no; los rangos pueden quedar vacíos (no filtran). */
function FiltersModal({ filters, onApply, onClose }: { filters: FilterState; onApply: (f: FilterState) => void; onClose: () => void }) {
  const tabs = [...new Set(FILTER_GROUPS.map(g => g.tab))];
  const [tab, setTab] = useState(tabs[0]);
  const [draft, setDraft] = useState<FilterState>(filters);
  const on = (k: string) => draft.active.includes(k);
  const activate = (k: string, v: boolean) => setDraft(d => ({ ...d, active: v ? [...new Set([...d.active, k])] : d.active.filter(x => x !== k) }));
  const setRange = (k: string, r: Range) => setDraft(d => ({ ...d, ranges: { ...d.ranges, [k]: r }, active: [...new Set([...d.active, k])] }));
  const count = (t: string) => FILTER_GROUPS.filter(g => g.tab === t).flatMap(g => g.items).filter(i => on(i.key)).length;
  return (
    <BpModal title="Filtros" onClose={onClose}
      foot={<><button type="button" className="bp-a" style={{ color: 'var(--muted)' }} onClick={() => setDraft(d => ({ ...d, ranges: {}, allCriteria: false, atMax: {} }))}>Vaciar rangos</button>
        <button type="button" className="bp-a" style={{ color: 'var(--muted)' }} onClick={() => setDraft({ ...EMPTY_FILTERS })}>Desactivar todos</button>
        <button type="button" className="bp-pill on" onClick={() => onApply(draft)}>Aplicar</button></>}>
      <p className="bp-note" style={{ marginTop: 0 }}>Marcá los controles a usar. Cada rango es «de … a …»; un extremo o ambos vacíos no restringen. Se muestran los partidos que cumplen todos los filtros con límite.</p>
      <div className="bp-row" style={{ flexWrap: 'wrap', margin: '8px 0' }}>
        {tabs.map(t => <button type="button" key={t} className={`bp-pill sm ${tab === t ? 'on' : ''}`} onClick={() => setTab(t)}>{t}{count(t) ? ` (${count(t)})` : ''}</button>)}
      </div>
      {FILTER_GROUPS.filter(g => g.tab === tab).map(g => (
        <fieldset key={g.title} className="bp-fieldset"><legend>{g.title}</legend>
          {g.items.map(it => (
            <div key={it.key} className={`bp-frow ${on(it.key) ? '' : 'off'}`} title={it.hint}>
              <input type="checkbox" checked={on(it.key)} onChange={e => activate(it.key, e.target.checked)} aria-label={`Activar ${it.label}`} />
              {it.kind === 'range' && <RangeRow label={it.label} k={it.key} draft={draft.ranges} set={setRange} />}
              {it.kind === 'check' && (
                <label className="bp-row" style={{ fontSize: 12 }}><input type="checkbox" checked={draft.allCriteria} onChange={e => { setDraft(d => ({ ...d, allCriteria: e.target.checked })); if (e.target.checked) activate(it.key, true); }} /> {it.label}</label>
              )}
              {it.kind === 'atmax' && (
                <label className="bp-range" style={{ gridTemplateColumns: '1fr auto' }}>
                  <span style={{ textAlign: 'left', color: 'var(--text)', fontSize: 12 }}>{it.label}</span>
                  <select value={draft.atMax[it.key] ?? 'none'} aria-label={it.label} onChange={e => { const v = e.target.value as AtMax; setDraft(d => ({ ...d, atMax: { ...d.atMax, [it.key]: v } })); if (v !== 'none') activate(it.key, true); }}>
                    {(Object.keys(AT_MAX_LABELS) as AtMax[]).map(o => <option key={o} value={o}>{AT_MAX_LABELS[o]}</option>)}
                  </select>
                </label>
              )}
            </div>
          ))}
        </fieldset>
      ))}
      {tab === 'Criterios' && <p className="bp-note">Siete indicadores originales del Escáner calculados con la competición del partido; el promedio descriptivo es equiponderado y no es una probabilidad.</p>}
    </BpModal>
  );
}

/** Gestión de presets: cargar, guardar cambios, guardar como nuevo, crear, renombrar, duplicar y eliminar. */
export function PresetManager({ presets, savePresets, currentId, onLoad, snapshot, dirty }: {
  presets: CouponPreset[]; savePresets: (p: CouponPreset[]) => void; currentId: string; onLoad: (p: CouponPreset) => void;
  snapshot?: () => { filters: FilterState; sort: SortKey; book: string; hideNoOdds: boolean }; dirty?: boolean;
}) {
  const { notify } = useStudio();
  const [name, setName] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);
  const cur = presets.find(p => p.id === currentId) ?? null;
  const ordered = [...presets.filter(p => p.builtin), ...presets.filter(p => !p.builtin)];
  const clash = (n: string, except?: string) => presets.some(p => p.id !== except && p.name.trim().toLowerCase() === n.trim().toLowerCase());
  const nm = name.trim();
  function add(p: CouponPreset, msg: string) { savePresets([...presets, p]); onLoad(p); setName(''); notify(msg); }
  function saveChanges() {
    if (!cur || !snapshot) return;
    const s = snapshot();
    savePresets(presets.map(p => (p.id === cur.id ? withState(p, s.filters, s) : p)));
    notify(`Preset «${cur.name}» actualizado`);
  }
  function saveAs() {
    if (!nm || !snapshot) return;
    if (clash(nm)) { notify(`Ya existe un preset «${nm}».`, 'error'); return; }
    const s = snapshot();
    const base = { ...(cur ?? blankPreset('', nm)), id: uid(), name: nm, builtin: false, createdAt: new Date().toISOString() };
    add(withState(base, s.filters, s), `Preset «${nm}» creado`);
  }
  function create() {
    if (!nm) return;
    if (clash(nm)) { notify(`Ya existe un preset «${nm}».`, 'error'); return; }
    add(blankPreset(uid(), nm), `Preset «${nm}» creado (sin filtros activos)`);
  }
  function rename() {
    if (!cur || cur.builtin || !nm) return;
    if (clash(nm, cur.id)) { notify(`Ya existe un preset «${nm}».`, 'error'); return; }
    savePresets(presets.map(p => (p.id === cur.id ? { ...p, name: nm } : p))); setName(''); notify(`Preset renombrado a «${nm}»`);
  }
  function duplicate() {
    if (!cur) return;
    let n = `${cur.name} (copia)`; let i = 2;
    while (clash(n)) n = `${cur.name} (copia ${i++})`;
    add({ ...cur, id: uid(), name: n, builtin: false, createdAt: new Date().toISOString() }, `Preset «${n}» creado`);
  }
  function remove() {
    if (!cur || cur.builtin) return;
    if (!confirmDel) { setConfirmDel(true); return; }
    const rest = presets.filter(p => p.id !== cur.id);
    savePresets(rest); setConfirmDel(false);
    const next = rest.find(p => p.builtin) ?? rest[0];
    if (next) onLoad(next);
    notify(`Preset «${cur.name}» eliminado`);
  }
  return (
    <div className="bp-presets">
      <select className="full" value={cur?.id ?? ''} onChange={e => { const p = presets.find(x => x.id === e.target.value); if (p) { onLoad(p); setConfirmDel(false); } }} aria-label="Preset">
        {!cur && <option value="">— sin preset —</option>}
        {ordered.map(p => <option key={p.id} value={p.id}>{p.name}{p.builtin ? ' · predeterminado' : ''}</option>)}
      </select>
      {cur && <p className="bp-note" style={{ margin: '4px 0' }}>{(cur.active ?? []).length} controles activos{cur.criteriaId === SEVEN_CRITERIA_ID ? ' · perfil de 7 criterios' : ''}{dirty ? <b className="bp-dirty"> · cambios sin guardar</b> : ''}</p>}
      <div className="bp-row wrap">
        {snapshot && <button type="button" className={`bp-pill sm ${dirty ? 'on' : ''}`} disabled={!cur} onClick={saveChanges}>Guardar cambios</button>}
        <button type="button" className="bp-pill sm" disabled={!cur} onClick={duplicate}>Duplicar</button>
        <button type="button" className="bp-pill sm" disabled={!cur || cur.builtin} onClick={remove} title={cur?.builtin ? 'Los presets predeterminados no se eliminan' : 'Eliminar preset'}>{confirmDel ? '¿Eliminar? Sí' : 'Eliminar'}</button>
      </div>
      <div className="bp-row" style={{ marginTop: 6 }}>
        <input value={name} onChange={e => setName(e.target.value)} placeholder="Nombre" aria-label="Nombre del preset" style={{ flex: 1, minWidth: 0 }} />
      </div>
      <div className="bp-row wrap" style={{ marginTop: 6 }}>
        {snapshot && <button type="button" className="bp-pill sm" disabled={!nm} onClick={saveAs}>Guardar como nuevo</button>}
        <button type="button" className="bp-pill sm" disabled={!nm} onClick={create}>Crear vacío</button>
        <button type="button" className="bp-pill sm" disabled={!nm || !cur || cur.builtin} onClick={rename} title={cur?.builtin ? 'Los predeterminados conservan su nombre' : undefined}>Renombrar</button>
      </div>
    </div>
  );
}
