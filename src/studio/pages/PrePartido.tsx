// Pre partido: partidos del día con cuota justa, cuota de la casa, valor, estadísticas, rachas y criterios.
// Los números salen de los históricos reales de cada liga (backend propio → API-Football con control de cuota).
// Para no gastar consultas, solo se calculan las ligas elegidas (países, ligas o favoritas del perfil).
import { Fragment, Suspense, lazy, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { realApi, statusKind, type RealAnalysis, type RealOdds } from '../../realApi';
import { cachedOdds, cachedScanner, inspectPlan, isCachedLocally, loadFixtures, loadLeagues, loadOdds, loadScanner, renewHistory, restoreOdds, savedDate, savedEvidence, savedOdds, savedScanners, useFixtures, useHistories, type Saved, type StudioFixture } from '../data';
import { METHODOLOGY, archiveCompetition, prefetchOdds, type CompetitionSnapshot } from '../central';
import { parseUsage, refreshUsage } from '../usage';
import { planSelection, selectionBlock, selectionCost, selectionResult, usedBetween, reserveGuard, DEFAULT_RESERVE, MAX_CALLS, type Reserve, type Selection, type SelectionResult } from '../selection';
import { loadSimulated } from '../simulated';
import { CALLS_PER_SCAN, planDay, runDay, splitDay, summarize, withHistories, type CompetitionKind, type DayPlan, type DayProgress, type DayWork } from '../dayAnalysis';
import {
  MARKETS, MARKET_BY_ID, MARKET_GROUPS, SAMPLE_LABELS, VENUE_LABELS, buildLeagueIndexes, estimate, leagueIndex, orient, ppg, seasonsFor, teamSample,
  type HistMatch, type MarketEstimate, type RealOddsProfile, type SampleMode, type TeamIndex, type VenueSel,
} from '../engine';
import {
  STAT_BY_ID, STREAK_BY_ID, competitionSample, criteriaFor, marketOrDefault, statFor, statLevel, streakFor, streakInCompetition, htOverLastN,
  type CriteriaResult, type CriteriaSet, type HtForm, type StreakKind, type StreakValue,
  SEVEN_CRITERIA, STANDARD_CRITERIA, competitionSeasons,
} from '../prematch';
import { INCOMPLETE_STREAK, scannerMissing, scannerUnverified, streakGap, type HistoryReview, type StreakGap } from '../completeHistory';
import { HOUSE_LOGOS } from '../houseLogos';
import { evaluationHash, forgetTable, keepTable, tableFor } from '../tableReturn';
import type { AlignedMap } from '../../tendencias/aligned';
import { MatchFinder, type FindItem } from './MatchFinder';
import { extraRange, type Findable } from '../matchFinder';
import { SCANNER_FETCH_ERROR, ScannerPanel, panelReducer, scannerStatus } from './ScannerPanel';
import { followPreset, isPrivatePreset } from '../privatePresets';
import { uid, useStudio, type CouponPreset, type Range, type SortKey, type UserProfile } from '../store';
import {
  isUpcoming, parseNum, scanFigures, type FilterRow,
  AT_MAX_LABELS, EMPTY_FILTERS, FILTER_GROUPS, SEVEN_CRITERIA_ID, SORT_OPTIONS, blankPreset, effectiveFilters, filtersLabel, passes, sameState, sortRows, stateOf, withState,
  type AtMax, type FilterState,
  visiblePresets, UNIVERSE_LABELS, type StreakUniverse,
  cardPct,
} from '../filters';
import { emptyRow, hasOrigin, makeOrigin, strategiesOf, strategyFor, takeSnapshot, type TableRow } from '../favorites';
import { BetDialog } from './shared';
import { HOUSES_TEXT, NO_ODDS_TEXT, houseQuotes, noOddsReason, pickQuote, valueVsFair, type House, type NoOddsReason } from '../bookmakers';
import { competitionEs, competitionShort, countryEs, countryMatches, searchCompetitions, type SearchItem } from '../competitions';
import { CanConfigure, Logo, OTHER_STATUS, dateKey, dateTime, go, hour, odd, shiftDate, shortDate, type Route } from '../ui';

const GESTURES = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
const AlignedReader = lazy(() => import('../../tendencias/aligned'));
const MAX_MARKETS = 10;
/** Tabla principal especializada: un único mercado (Más de 0,5 goles al descanso) y columnas fijas. */
export const TABLE_MARKET = 'ht_over05';
export const TABLE_STATS = ['goals_total', 'goals_ht'];
export const TABLE_STREAKS = ['ht_over0.5', 'ht_under0.5'];
export const TABLE_HEADERS = ['Partido', 'Análisis HT', 'Goles tot.', 'Goles 1T', 'HT Over 0,5', 'HT Under 0,5', 'Criterios'];
// Anchos mínimos por variable CSS: el modo compacto (≤1100 px) los reduce sin ocultar columnas.
export const DEFAULT_SORT: SortKey = 'scanner';
/** Porcentaje ESCÁNER (0-1) de la tarjeta y del orden: un único origen para los dos. Sin dato: null. */
const scannerFraction = (a: RealAnalysis | null | undefined): number | null => (a?.descriptive_average == null ? null : a.descriptive_average / 100);
export const TABLE_COLS = 'var(--card-w, 250px) minmax(var(--w-mk, 168px), var(--f-mk, 1.25fr)) minmax(var(--w-g, 64px), var(--f-g, .7fr)) minmax(var(--w-g, 64px), var(--f-g, .7fr)) minmax(var(--w-s, 104px), var(--f-s, 1fr)) minmax(var(--w-s, 104px), var(--f-s, 1fr)) minmax(var(--w-c, 236px), var(--f-c, 1.7fr))';

type StatusTab = 'all' | 'pending';

type Row = TableRow;

export const widest = (modes: SampleMode[]): SampleMode => (modes.includes('current_2last') ? 'current_2last' : 'current_last');

/** Une entradas nuevas sin crear otro Map si nada cambió (evita volver a renderizar en bucle). */
export function mergeMap<K, V>(prev: Map<K, V>, add: Map<K, V>): Map<K, V> {
  let next: Map<K, V> | null = null;
  for (const [k, v] of add) if (prev.get(k) !== v) (next ??= new Map(prev)).set(k, v);
  return next ?? prev;
}

const pctClass = (v: number | null) => (v == null ? '' : v >= 0.7 ? 'g' : v >= 0.6 ? 'o' : 'r');

type RowContext = {
  index: TeamIndex; status: Map<string, string>; profile: RealOddsProfile; user: UserProfile;
  kind: CompetitionKind; universe: StreakUniverse; critSet: CriteriaSet;
  /** Revisión de cada temporada guardada: permite saber si una racha está completa. */
  reviews?: Map<string, HistoryReview>;
};
/** Todas las columnas de un partido a partir de los históricos cargados (misma cuenta en Pre partido y en Favoritos). */
export function computeRow(f: StudioFixture, { index, status, profile, user, kind, universe, critSet, reviews }: RowContext): Row {
  const row: Row = emptyRow(f);
  const h = f.home_team.id; const a = f.away_team.id; const season = f.league_season;
  if (h == null || a == null || season == null || f.league_id == null) return row;
  // Columnas (cuota justa, goles, rachas): perfil del usuario, igual en liga y copa (como la referencia).
  const skOpts = user.streaks;
  const st = seasonsFor(profile.sample, season).map(s => status.get(`${f.league_id}:${s}`));
  if (!(st.every(s => s === 'ready' || s === 'error') && st.some(s => s === 'ready'))) return row;
  const t = Date.parse(f.date);
  row.ready = true;
  row.est.set(TABLE_MARKET, estimate(index, { homeId: h, awayId: a, t, season }, profile, marketOrDefault(TABLE_MARKET)));
  row.ppgH = ppg(teamSample(index, h, user.ppgSplit ? 'home' : 'both', 'current', t, season), h);
  row.ppgA = ppg(teamSample(index, a, user.ppgSplit ? 'away' : 'both', 'current', t, season), a);
  for (const sid of TABLE_STATS) { const d = STAT_BY_ID.get(sid); if (d) row.stats.set(sid, statFor(index, h, a, t, season, user.stats, d)); }
  // Rachas: período del perfil o, si el preset lo pide, misma competición (liga: actual + anterior; copa: actual + 4).
  const compSeasons = competitionSeasons(season, kind);
  const streakOfTeam = (team: number, role: 'home' | 'away', k: StreakKind) => universe === 'competition'
    ? streakInCompetition(index, team, compSeasons, t, k)
    : streakFor(index, team, role, role === 'home' ? skOpts.homeAs : skOpts.awayAs, skOpts.sample, t, season, k);
  const gapOf = (team: number, role: 'home' | 'away'): { incomplete?: StreakGap } => {
    const sample = universe === 'competition' ? competitionSample(index, team, compSeasons, t)
      : teamSample(index, team, role === 'home' ? skOpts.homeAs : skOpts.awayAs, skOpts.sample, t, season);
    const seasons = universe === 'competition' ? compSeasons : seasonsFor(skOpts.sample, season);
    const gap = streakGap(sample, team, t, seasons.map(s => reviews?.get(`${f.league_id}:${s}`)));
    return gap ? { incomplete: gap } : {};
  };
  const gapH = gapOf(h, 'home'); const gapA = gapOf(a, 'away');
  for (const kid of TABLE_STREAKS) {
    const k = STREAK_BY_ID.get(kid); if (!k) continue;
    row.streaks.set(kid, { home: { ...streakOfTeam(h, 'home', k), ...gapH }, away: { ...streakOfTeam(a, 'away', k), ...gapA } });
  }
  row.htf = { home: htOverLastN(index, h, compSeasons, t), away: htOverLastN(index, a, compSeasons, t) };
  const htKind = STREAK_BY_ID.get('ht_under0.5');
  if (htKind) row.htN = { home: streakOfTeam(h, 'home', htKind).n, away: streakOfTeam(a, 'away', htKind).n };
  row.crit = criteriaFor(index, h, a, t, marketOrDefault(TABLE_MARKET), critSet, compSeasons);
  return row;
}

/** Históricos que hacen falta para calcular estos partidos. */
export function historyKeys(fixtures: StudioFixture[], mode: SampleMode, kindOf: (id: number | null | undefined) => CompetitionKind) {
  const seen = new Map<string, { leagueId: number; season: number }>();
  for (const f of fixtures) {
    if (f.league_id == null || f.league_season == null) continue;
    for (const s of [...seasonsFor(mode, f.league_season), ...competitionSeasons(f.league_season, kindOf(f.league_id))]) {
      const k = `${f.league_id}:${s}`;
      if (!seen.has(k)) seen.set(k, { leagueId: f.league_id, season: s });
    }
  }
  return [...seen.values()];
}

/** Liga o copa de cada competición (define las temporadas de «misma competición»). */
export function useLeagueKinds(saved: true | 'only' = true) {
  const [kinds, setKinds] = useState<Map<number, CompetitionKind>>(new Map());
  useEffect(() => { loadLeagues(saved).then(ls => setKinds(new Map(ls.map(l => [l.id, String(l.type ?? '').toLowerCase() === 'cup' ? 'cup' as const : 'league' as const])))).catch(() => undefined); }, [saved]);
  return useCallback((id: number | null | undefined): CompetitionKind => (id != null ? kinds.get(id) ?? 'league' : 'league'), [kinds]);
}

export function PrePartido({ route }: { route: Route }) {
  const canConfigure = useContext(CanConfigure);
  const studio = useStudio();
  const { settings, updateSettings, profile, user, criteria, presets, savePresets, favFixtures, toggleFavFixture, selectFavFixture, notify } = studio;
  // Al volver de una evaluación abierta con el indicador, la tabla queda como estaba: fecha, filtros, orden y posición.
  const [back] = useState(() => tableFor(window.location.hash));
  const returning = useRef(back);
  useEffect(() => { forgetTable(); }, []);
  const [date, setDate] = useState(back?.view.date ?? route.query.get('date') ?? dateKey());
  const [refresh, setRefresh] = useState(0);
  // Al abrir una fecha se muestra lo guardado sin consultar. Solo consultan ANALIZAR (lo que el usuario elija),
  // ACTUALIZAR (la lista) y «Cargar históricos faltantes» (las temporadas que no estén guardadas).
  const [listVersion, setListVersion] = useState(0);
  const [ask, setAsk] = useState<AnalyzeOptions | null>(null);
  const [lastOdds, setLastOdds] = useState<Map<number, Saved<RealOdds>>>(new Map());
  const [missingDate, setMissingDate] = useState<string | null>(null);
  const fx = useFixtures(date, refresh, true, listVersion);
  const [tab, setTab] = useState<StatusTab>(back?.view.tab ?? 'all');
  // Hora real usada por «Por jugar»: se renueva al pulsarlo, al actualizar y cada minuto mientras está activo.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (tab !== 'pending') return; const id = window.setInterval(() => setNow(Date.now()), 60_000); return () => window.clearInterval(id); }, [tab]);
  // Aplicar ejecuta los filtros; Guardar cambios solo guarda el preset. Cargar un preset no aplica hasta pulsar Aplicar.
  const [applied, setApplied] = useState(back?.view.applied ?? false);
  const [showCountries, setShowCountries] = useState(false);
  const [countryQ, setCountryQ] = useState('');
  const [countries, setCountries] = useState<string[]>(back?.view.countries ?? []);
  const [leagues, setLeagues] = useState<number[]>(back?.view.leagues ?? []);
  // Mejor cuota automática entre Betano, 1xBet y Bet365 (sin selector manual). Los presets antiguos conservan su campo «book» sin efecto.
  const book = 'best';
  const hideNoOdds = false;
  // Orden predeterminado de 1 GOL PRIMER TIEMPO: mayor porcentaje ESCÁNER y, en empates, mayor MISMA COMP. (vale para la sesión; no se toma del preset).
  const [sort, setSort] = useState<SortKey>(back?.view.sort ?? DEFAULT_SORT);
  const [filters, setFilters] = useState<FilterState>(back?.view.filters ?? EMPTY_FILTERS);
  const universe = filters.universe ?? 'profile';
  const [presetId, setPresetId] = useState(back?.view.presetId ?? '');
  const currentPreset = presets.find(p => p.id === presetId) ?? null;
  const [calcVisible, setCalcVisible] = useState(back?.view.calcVisible ?? false);
  const STEP = Math.max(10, settings.pageSize || 40);
  const [limit, setLimit] = useState(back?.view.limit ?? STEP);
  const [odds, setOdds] = useState<Map<number, RealOdds>>(new Map());
  const [oddsErr, setOddsErr] = useState<Set<number>>(new Set());
  const [scan, setScan] = useState<Map<number, RealAnalysis | 'error'>>(new Map());
  const [savedScan, setSavedScan] = useState<Map<number, Saved<RealAnalysis>>>(new Map());
  const [day, setDay] = useState<DayProgress | null>(null);
  const dayAbort = useRef<AbortController | null>(null);
  const kindOf = useLeagueKinds();
  const [modal, setModal] = useState<{ kind: 'matches' | 'sample' | 'comp'; fx: StudioFixture } | null>(null);
  const [panel, dispatchPanel] = useReducer(panelReducer, { open: false, fixtureId: null });
  // 7 CRITERIOS usa el perfil de siete criterios equiponderados; el resto, los criterios del perfil del usuario.
  const critSet = currentPreset?.criteriaId === SEVEN_CRITERIA_ID ? SEVEN_CRITERIA : criteria ?? STANDARD_CRITERIA;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [betFor, setBetFor] = useState<StudioFixture | null>(null);
  const [sideOpen, setSideOpen] = useState(back?.view.sideOpen ?? false);
  const markets = [TABLE_MARKET];
  const main = TABLE_MARKET;
  const shownStats = TABLE_STATS;
  const shownStreaks = TABLE_STREAKS;

  useEffect(() => { if (!returning.current) setLimit(STEP); }, [date, tab, countries, leagues, filters, sort, STEP]);
  useEffect(() => { if (!returning.current) setCalcVisible(false); }, [date]);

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
      if (saved && saved !== 'error') { out.add(f.id); continue; }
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
  const keys = useMemo(() => historyKeys(scope, loadMode, kindOf), [scope, loadMode, kindOf]);
  const resolvedSeasons = day ? [...day.history.values()].filter(s => s !== 'pending').length : 0;
  const hist = useHistories(keys, missingDate === date ? 'missing' : 'never', resolvedSeasons);
  const missingSeasons = useMemo(() => keys.filter(k => hist.status.get(`${k.leagueId}:${k.season}`) === 'missing').length, [keys, hist.status]);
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
      out.set(f.id, scopeIds.has(f.id)
        ? computeRow(f, { index: indexFor(f), status: hist.status, profile, user, kind: kindOf(f.league_id), universe, critSet, reviews: hist.reviews })
        : emptyRow(f));
    }
    return out;
  }, [base, scope, hist.status, hist.reviews, indexFor, profile, user, critSet, kindOf, universe]);

  // Con los históricos completos, el resultado de MISMA COMPETICIÓN de los partidos analizados queda archivado con su muestra.
  // Siempre los siete criterios equiponderados, sin depender del perfil elegido. No consulta nada.
  const archived = useRef<unknown>(null);
  useEffect(() => {
    if (day?.running || hist.pending || !hist.histories.size || archived.current === hist.histories) return;
    const timer = window.setTimeout(() => {
      archived.current = hist.histories;
      const at = new Date().toISOString();
      const done = fx.items.filter(f => analyzedIds.has(f.id) && f.league_id != null && f.league_season != null && f.home_team.id != null && f.away_team.id != null);
      const snaps = done.flatMap((f): CompetitionSnapshot[] => {
        const seasons = competitionSeasons(f.league_season!, kindOf(f.league_id));
        const used = seasons.map(s => hist.histories.get(`${f.league_id}:${s}`));
        if (!used.every(Boolean)) return [];
        const c = criteriaFor(indexFor(f), f.home_team.id!, f.away_team.id!, Date.parse(f.date), MARKET_BY_ID.get(TABLE_MARKET)!, SEVEN_CRITERIA, seasons);
        return [{
          fixture_id: f.id, methodology: METHODOLOGY, league_id: f.league_id!, seasons, calculated_at: at, updated_at: at, average: c.avg,
          values: c.items.map(i => ({ key: i.key, n: i.n, hits: i.hits, size: i.size, fixtures: i.matches.map(m => m.id) })),
          histories: used.map(h => ({ key: `hist:${h!.leagueId}:${h!.season}`, saved_at: h!.savedAt })),
        }];
      });
      void archiveCompetition(snaps, done).catch(() => undefined);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [day?.running, hist.pending, hist.histories, fx.items, analyzedIds, indexFor, kindOf]);

  // Solo las casas autorizadas y el mercado exacto; «mejor cuota» = precio decimal más alto entre ellas.
  const bestFor = useCallback((fid: number, marketId: string): { house: House; odd: number } | null => {
    const m = MARKET_BY_ID.get(marketId);
    return m ? pickQuote(houseQuotes(odds.get(fid), m), book) : null;
  }, [odds, book]);
  const scannerOf = (fid: number) => { const a = scan.get(fid); return a === 'error' ? 'error' as const : a ?? null; };

  /** Último precio guardado de un partido sin cuota vigente. No entra en ningún cálculo ni orden. */
  const lastOddOf = (fid: number): string | undefined => {
    const s = lastOdds.get(fid);
    const q = s?.expired ? pickQuote(houseQuotes(s.data, MARKET_BY_ID.get(main)!), book) : null;
    return q ? `Última cuota guardada: ${q.house.label} ${odd(q.odd)} (${dateTime(s!.data.updated_at)}). No es el precio actual.` : undefined;
  };
  /** Fecha del análisis mostrado si tiene más de un día o puede actualizarse; null si está vigente o no hay. */
  const oldScanAt = (fid: number): string | null => {
    const s = savedScan.get(fid);
    return s && scan.get(fid) === s.data ? savedDate(s) : null;
  };
  const oldScans = base.map(f => oldScanAt(f.id)).filter((x): x is string => !!x).sort();

  // ---------- filtros de rango y orden ----------
  const effective = effectiveFilters(filters);
  const active = applied && effective.length > 0;
  const filtering = active || hideNoOdds;
  const filterRow = useCallback((r: Row): FilterRow => {
    const b = bestFor(r.fx.id, main);
    const e = r.est.get(main);
    const a = scan.get(r.fx.id);
    return { ready: r.ready, fair: e?.fair, fairN: e?.fair ? e.n : null, book: b?.odd, value: valueVsFair(b?.odd, e?.fair), stats: r.stats, streaks: r.streaks, htN: r.htN, crit: r.crit, scan: a && a !== 'error' ? scanFigures(a) : null };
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
    // Orden: descendente en las opciones de mayor a menor; sin dato al final; empates por horario. Solo usa lo ya cargado: no consulta nada.
    const scanner = (id: number) => { const a = scan.get(id); return scannerFraction(a === 'error' ? null : a); };
    return sortRows(out, sort, r => Date.parse(r.fx.date), (r, s) => (s === 'book' ? bestFor(r.fx.id, main)?.odd : s === 'fair' ? r.est.get(main)?.fair
      : s === 'scanner' ? cardPct(scanner(r.fx.id)) : s === 'crit_avg' ? cardPct(r.crit?.avg) : null), r => r.fx.id);
  }, [base, rows, filtering, active, hideNoOdds, filters, bestFor, filterRow, main, sort, scan]);
  const applyStats = useMemo(() => {
    if (!active) return null;
    const all = base.map(f => rows.get(f.id)!).filter(Boolean);
    const needsScan = effective.some(k => k.startsWith('e:'));
    return { total: all.length, notReady: all.filter(r => !r.ready).length, noScan: needsScan ? all.filter(r => { const a = scan.get(r.fx.id); return !a || a === 'error'; }).length : 0 };
  }, [active, base, rows, effective, scan]);

  // ---------- buscador (Ctrl + F) ----------
  // Un partido detrás de «Mostrar más» aparece en su puesto real con unas pocas filas alrededor, sin dibujar las intermedias.
  const [target, setTarget] = useState<{ id: number; n: number } | null>(back?.view.target ?? null);
  const [marked, setMarked] = useState(false);
  useEffect(() => { if (!returning.current) setTarget(null); setMarked(false); }, [date]);
  const extra = extraRange(list.length, limit, target ? list.findIndex(r => r.fx.id === target.id) : -1);
  const findItems = useMemo(() => list.map((r, i): FindItem => ({ id: r.fx.id, home: r.fx.home_team.name, away: r.fx.away_team.name, place: i + 1, time: hour(r.fx.date), league: `${competitionEs(r.fx.league_id, r.fx.competition)} · ${countryEs(r.fx.country)}` })), [list]);
  const findHidden = useMemo(() => {
    const shown = new Set(list.map(r => r.fx.id));
    return fx.items.filter(f => !shown.has(f.id)).map((f): Findable => ({ id: f.id, home: f.home_team.name, away: f.away_team.name }));
  }, [list, fx.items]);
  const goToMatch = useCallback((id: number) => { setMarked(true); setTarget(t => ({ id, n: (t?.n ?? 0) + 1 })); }, []);
  const unmark = useCallback(() => setMarked(false), []);
  useEffect(() => { if (target) document.querySelector('.bp-mrow.found')?.scrollIntoView({ block: 'center' }); }, [target]);

  // ---------- indicador TENDENCIAS ALINEADAS ----------
  // Se lee después de la tabla, una vez por lista (y otra al terminar un análisis). Solo datos guardados.
  const [aligned, setAligned] = useState<{ key: string; date: string; map: AlignedMap } | null>(back?.view.aligned ?? null);
  const runs = useRef(0);
  const alignedKey = `${date}|${fx.updatedAt ?? ''}|${day && !day.running ? `${runs.current}:${day.done}` : 0}`;
  const readAligned = !!fx.items.length && !fx.loading && !hist.pending && !day?.running && aligned?.key !== alignedKey;
  const onAligned = useCallback((map: AlignedMap) => setAligned({ key: alignedKey, date, map }), [alignedKey, date]);
  const alignedOf = (f: StudioFixture) => (aligned?.date === date ? aligned.map.get(f.id) : undefined);
  /** Antes de abrir la evaluación: recuerda la tabla para poder volver a ella. */
  const leaveTo = (id: number) => {
    const row = document.querySelector(`.bp-mrow[data-fx="${id}"]`);
    keepTable({ fixture: id, hash: window.location.hash, top: row?.getBoundingClientRect().top ?? 0, left: row?.closest('.bp-table')?.scrollLeft ?? 0,
      view: { date, tab, applied, countries, leagues, sort, filters, presetId, limit, calcVisible, sideOpen, target, aligned } });
  };
  // Al volver: lleva la misma fila a la misma altura mientras la lista termina de armarse. Cualquier gesto del usuario lo corta.
  const settled = useRef(false);
  settled.current = !!fx.items.length && !fx.loading && !hist.pending;
  useEffect(() => {
    const r = returning.current;
    if (!r) return;
    let calm = 0;
    const until = Date.now() + 15_000;
    const stop = () => { returning.current = null; window.clearInterval(timer); GESTURES.forEach(g => window.removeEventListener(g, stop)); };
    const timer = window.setInterval(() => {
      const row = document.querySelector(`.bp-mrow[data-fx="${r.fixture}"]`);
      const off = row ? row.getBoundingClientRect().top - r.top : 0;
      if (Math.abs(off) > 1) { window.scrollBy(0, off); calm = 0; } else if (row && settled.current) calm++;
      const box = row?.closest('.bp-table');
      if (box && box.scrollLeft !== r.left) box.scrollLeft = r.left;
      if (calm > 7 || Date.now() > until) stop();
    }, 100);
    GESTURES.forEach(g => window.addEventListener(g, stop, { passive: true }));
    return () => { window.clearInterval(timer); GESTURES.forEach(g => window.removeEventListener(g, stop)); };
  }, []);

  const visible = extra ? [...list.slice(0, limit), ...list.slice(extra.from, extra.to)] : list.slice(0, limit);
  // «Sin consultas API» solo si es cierto: la lista ya estaba guardada al abrir la fecha y desde entonces no se pidió nada.
  const openedAt = useMemo(() => Date.now(), [date]); // eslint-disable-line react-hooks/exhaustive-deps
  const unasked = !!fx.updatedAt && !fx.stale && !day && missingDate !== date && (fx.old || openedAt - Date.parse(fx.updatedAt) > 5 * 60_000);
  const listLeagues = useMemo(() => new Set(list.map(r => r.fx.league_id)).size, [list]);

  // ---------- ANALIZAR: jornada completa ----------
  // Al cambiar de fecha: cancelar el análisis en curso y recuperar lo ya guardado de esa fecha (sin consultas).
  useEffect(() => {
    dayAbort.current?.abort();
    dayAbort.current = null;
    setDay(null);
    setAsk(null);
    setPicked(null);
  }, [date]);
  useEffect(() => () => dayAbort.current?.abort(), []);
  useEffect(() => {
    const ids = fx.items.map(f => f.id);
    if (!ids.length) return;
    let alive = true;
    // Primero lo de este navegador; enseguida, lo que la copia central tenga de más. Nada de esto consulta a API-Football.
    const put = (m: Map<number, Saved<RealAnalysis>>) => {
      if (!alive || !m.size) return;
      setSavedScan(prev => mergeMap(prev, m));
      setScan(prev => mergeMap(prev, new Map([...m].map(([id, s]) => [id, s.data]))));
    };
    void savedScanners(ids, put).then(put);
    const quote = (m: Map<number, RealOdds>) => { if (alive && m.size) setOdds(prev => mergeMap(prev, m)); };
    void restoreOdds(ids, quote).then(quote).then(() => savedOdds(ids)).then(m => { if (alive) setLastOdds(m); });
    return () => { alive = false; };
  }, [fx.items]);
  const planFor = useCallback((items: StudioFixture[]) => planDay(
    items.map(f => ({ id: f.id, leagueId: f.league_id ?? null, season: f.league_season ?? null, status: f.status.short, t: Date.parse(f.date) })),
    id => kindOf(id), s => seasonsFor(loadMode, s),
  ), [kindOf, loadMode]);
  const plan = useMemo(() => planFor(fx.items), [planFor, fx.items]);
  /** Último análisis de «solo los partidos de esta vista»: la selección y, al terminar, qué pasó con cada partido. */
  const [picked, setPicked] = useState<{ s: Selection; result: SelectionResult | null; closed?: boolean } | null>(null);
  const readUsage = () => realApi.usage().then(parseUsage, () => null);
  const dateNow = useRef(date);
  dateNow.current = date;
  async function analyzeDay() {
    if (day?.running) { dayAbort.current?.abort(); return; }
    if (!plan.fixtures.length) return;
    // ANALIZAR nunca consulta por sí solo: muestra qué hay guardado, qué falta y cuánto costaría.
    const view = list.map(r => r.fx);
    const state = await inspectPlan(plan);
    const split = splitDay(plan, state);
    const saved = (await savedScanners(fx.items.map(f => f.id))).size;
    if (dateNow.current !== date) return; // cambió la fecha mientras se leía lo guardado
    // Los mismos partidos que muestra la tabla (también los que están detrás de «Mostrar más»), por fixture ID.
    const names = (xs: string[]) => (xs.length > 4 ? `${xs.slice(0, 4).join(', ')} y ${xs.length - 4} más` : xs.join(', '));
    const selection: SelectionAsk = {
      s: planSelection(planFor(view), view.length, state), reserve: 'reading', failed: false,
      scope: [shortDate(`${date}T12:00:00`), tab === 'pending' ? 'Por jugar' : 'Todos', countries.length ? names(countries.map(countryEs)) : 'todos los países',
        ...(leagues.length ? [names(leagues.map(id => { const f = fx.items.find(x => x.league_id === id); return f ? competitionEs(id, f.competition) : `liga ${id}`; }))] : []),
        ...(active ? ['con los filtros aplicados'] : [])].join(' · '),
      hidden: active ? { n: base.length - view.length, noData: planSelection(planFor(base.filter(f => !view.some(v => v.id === f.id))), 0, state).items.filter(i => i.scan === 'missing' || i.comp === 'missing').length } : null,
    };
    setAsk({ ...split, all: plan, saved, remaining: null, selection });
    const patch = (c: Partial<SelectionAsk>) => setAsk(a => (a?.selection ? { ...a, selection: { ...a.selection, ...c } } : a));
    realApi.usage().then(b => { const u = parseUsage(b); if (u) setAsk(a => a && { ...a, remaining: u.remaining }); else patch({ failed: true }); }).catch(() => patch({ failed: true }));
    void loadSimulated().then(r => patch({ reserve: r.status === 'ok' ? r.data.settings.quota_reserve : r.status === 'denied' ? DEFAULT_RESERVE : 'failed' }));
  }
  /** Ejecuta solo el trabajo elegido. Cada dato guardado se reemplaza recién cuando el nuevo llegó completo.
   *  `sel`: análisis de los partidos de la vista. No renueva la lista del día ni agrupa cuotas: eso alcanza a toda la jornada. */
  async function runWork(chosen: DayWork, sel?: Selection) {
    const reserve = ask?.selection?.reserve ?? 'failed';
    setAsk(null);
    setPicked(null);
    dayAbort.current?.abort();
    const ctrl = new AbortController();
    dayAbort.current = ctrl;
    // Con cuotas por pedir y una lista vencida, primero la lista actual: evita pedir las de partidos que ya empezaron.
    let work = chosen.plan;
    const before = sel ? await readUsage() : null;
    if (sel) {
      if (ctrl.signal.aborted) return;
      const block = selectionBlock(chosen, before?.remaining ?? null, true, reserve); // la cuota pudo cambiar desde que se abrió la ventana
      if (block) { dayAbort.current = null; notify(block, 'error'); return; }
      setPicked({ s: sel, result: null });
    }
    runs.current++;
    if (!sel && fx.old && work.odds.length) {
      const now = await loadFixtures(date).then(r => new Set(planFor(r.items).odds), () => null);
      if (ctrl.signal.aborted) return;
      if (now) { work = { ...work, odds: work.odds.filter(id => now.has(id)) }; setListVersion(v => v + 1); }
    }
    void navigator.storage?.persist?.().catch(() => false); // que el navegador no descarte lo guardado por falta de espacio
    if (!sel) await prefetchOdds(date, work.odds);
    if (ctrl.signal.aborted) return;
    // En la selección, cada solicitud comprueba antes que no se use la reserva. Las opciones globales siguen como siempre.
    const guard = sel ? reserveGuard({ reserve: typeof reserve === 'number' ? reserve : DEFAULT_RESERVE, read: readUsage, signal: ctrl.signal }) : null;
    const load = !guard ? { loadHistory: renewHistory, loadScanner, loadOdds } : {
      loadHistory: (l: number, s: number) => (isCachedLocally('history', `${l}:${s}`) ? renewHistory(l, s) : guard.run(MAX_CALLS.history, () => renewHistory(l, s))),
      loadScanner: (id: number) => (isCachedLocally('scan', String(id)) ? loadScanner(id) : guard.run(MAX_CALLS.scan, () => loadScanner(id))),
      loadOdds: (id: number) => (isCachedLocally('odds', String(id)) ? loadOdds(id) : guard.run(MAX_CALLS.odds, () => loadOdds(id))),
    };
    const final = await runDay(work, { ...load, isCached: isCachedLocally }, ctrl.signal, p => {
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
      setOddsErr(prev => { const errs = [...p.odds].filter(([, st]) => st === 'error').map(([id]) => id); return errs.every(id => prev.has(id)) ? prev : new Set([...prev, ...errs]); });
    });
    if (guard?.stopped()) final.stopped = guard.stopped();
    if (dayAbort.current === ctrl) dayAbort.current = null;
    refreshUsage();
    if (sel) {
      if (dateNow.current !== date) return; // se cambió de fecha: lo obtenido queda guardado y el resumen ya no corresponde
      const r = selectionResult(sel, chosen, final, usedBetween(before, await readUsage()));
      if (dateNow.current !== date) return;
      setPicked({ s: sel, result: r });
      notify(final.stopped ?? `Selección procesada: ${r.analyzed} de ${r.total} partidos analizados${r.errors ? ` · ${r.errors} con errores` : ''}.`, final.stopped || r.errors ? 'error' : 'ok');
      return;
    }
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
    setFilters(stateOf(p));
    setLeagues(p.leagues ?? []); setPresetId(p.id); setApplied(false);
    if (settings.activePresetId !== p.id) updateSettings({ activePresetId: p.id });
    if (!quiet) notify(`Estrategia «${p.name}» cargada`);
  }, [settings.activePresetId, updateSettings, notify]);
  // Al abrir: el último preset usado (o el privado, si la sesión lo tiene), tal como está guardado.
  const restored = useRef(!!back);
  useEffect(() => {
    if (restored.current || !presets.length || !studio.privateReady) return;
    restored.current = true;
    const vis = visiblePresets(presets);
    const p = vis.find(x => x.id === settings.activePresetId) ?? vis.find(x => x.role === 'sniper-params') ?? vis[0] ?? null;
    if (p) applyPreset(p, true);
  }, [presets, studio.privateReady, settings.activePresetId, applyPreset]);
  // Si otra sesión cambia el preset compartido, los filtros en pantalla lo siguen (salvo cambios sin guardar).
  const shownPreset = useRef(currentPreset);
  useEffect(() => {
    const next = followPreset(shownPreset.current, currentPreset, filters);
    shownPreset.current = currentPreset;
    if (next) setFilters(next);
  }, [currentPreset, filters]);
  const presetDirty = !!currentPreset && !sameState(stateOf(currentPreset), filters);

  // ---------- favoritos ----------
  const favById = useMemo(() => new Map(favFixtures.map(f => [f.id, f])), [favFixtures]);
  /** Con qué estrategia quedaría registrado este partido si se marca ahora. */
  const strategyOf = (r: Row) => strategyFor(currentPreset, presetDirty, filterRow(r));
  const originOf = (r: Row) => {
    const a = scannerOf(r.fx.id);
    return makeOrigin(r.fx, { strategy: strategyOf(r), preset: currentPreset, filters, applied: active, profile: user.name, snapshot: takeSnapshot(r, a === 'error' ? null : a, bestFor(r.fx.id, main)) });
  };
  /** Marca el partido; si ya es favorito por otra estrategia, la suma; si ya está por esta misma, lo quita. */
  function star(r: Row) {
    const saved = favById.get(r.fx.id);
    const origin = originOf(r);
    if (saved && hasOrigin(saved, origin)) { toggleFavFixture(saved); notify('Quitado de Favoritos'); return; }
    const b = bestFor(r.fx.id, main);
    selectFavFixture({ ...r.fx, pick: { marketId: main, odd: b?.odd ?? null, bookmaker: b?.house.label ?? null, strategy: origin.strategy, savedAt: origin.selectedAt } }, origin);
    notify(saved ? `Ya era favorito: se agregó la estrategia ${origin.strategy}` : `Guardado en Favoritos · ${origin.strategy}`);
  }
  function starTitle(r: Row) {
    const saved = favById.get(r.fx.id); const name = strategyOf(r);
    if (!saved) return `Guardar en Favoritos · ${name}`;
    const tags = strategiesOf(saved);
    return tags.includes(name) ? `Favorito por ${tags.join(', ')}. Clic para quitarlo.` : `Favorito por ${tags.join(', ')}. Clic para agregar ${name}.`;
  }

  // ---------- columnas ----------
  const cols = TABLE_COLS;

  const sidebar = (
    <aside className={`bp-side ${sideOpen ? '' : 'collapsed'}`}>
      <button type="button" className="bp-pill bp-mobile-only" onClick={() => setSideOpen(o => !o)}>{sideOpen ? '▾ Ocultar filtros' : '▸ Filtros, mercados y orden'}</button>
      {/* Dos columnas en media pantalla (izq.: Ligas y Perfil; der.: Ordenar y Preset); en escritorio ancho el orden visual sigue siendo Ligas, Ordenar, Perfil, Preset. */}
      <div className="bp-scol a">
        <Section title="Ligas" count={leagues.length || undefined}>
          <LeaguePicker items={leagueTree} selected={leagues} onChange={setLeagues} />
        </Section>
        {/* Con un solo perfil no hay nada que elegir; se administra en la pestaña PERFIL. */}
        {settings.userProfiles.length > 1 && <Section title="Perfil" open>
          <select className="full" value={user.id} aria-label="Perfil" onChange={e => {
            const u = settings.userProfiles.find(x => x.id === e.target.value);
            if (u) updateSettings({ activeUserId: u.id, activeProfileId: u.realId, markets: u.favMarkets });
          }}>
            {settings.userProfiles.map(u => <option key={u.id} value={u.id}>{u.name}{u.id === user.id ? ' (activo)' : ''}</option>)}
          </select>
          <p className="bp-note">Cuota justa: {SAMPLE_LABELS[profile.sample]} · {profile.homeAs === 'both' && profile.awayAs === 'both' ? 'Ambos' : 'Local/Visitante'}{canConfigure && <> · <button type="button" className="bp-a" onClick={() => go('perfil')}>editar</button></>}</p>
        </Section>}
      </div>
      <div className="bp-scol b">
        <Section title="Ordenar" open>
          <select className="full" value={sort} onChange={e => setSort(e.target.value as SortKey)} aria-label="Ordenar">
            {SORT_OPTIONS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </Section>
        <Section title="Estrategia" open count={undefined}>
          <PresetManager presets={presets} savePresets={savePresets} currentId={presetId} onLoad={p => applyPreset(p)} snapshot={snapshot} dirty={presetDirty} />
          <label className="bp-note bp-universe" title="Las dos opciones usan solo la competición del partido. Ventana histórica del perfil: la ventana de rachas del perfil. 2 temporadas (5 en copas): liga = temporada actual + anterior; copa = actual + 4 anteriores. Solo finalizados con HT válido.">Rachas y muestra HT por equipo
            <select className="full" value={universe} onChange={e => setFilters(f => ({ ...f, universe: e.target.value as StreakUniverse }))} aria-label="Universo de las rachas">
              {(Object.keys(UNIVERSE_LABELS) as StreakUniverse[]).map(u => <option key={u} value={u}>{UNIVERSE_LABELS[u]}</option>)}
            </select>
          </label>
          <div className="bp-fgroup">
            <button type="button" className="bp-addfilters" onClick={() => setFiltersOpen(true)}>{filtersLabel(filters)}{active ? ' · APLICADOS' : ''}</button>
            <div className="bp-row wrap">
              <button type="button" className="bp-pill sm on" disabled={!effective.length} onClick={() => setApplied(true)} title="Ejecuta los filtros de la estrategia sobre los partidos de la fecha">Aplicar filtros</button>
              <button type="button" className="bp-pill sm" disabled={!applied} onClick={() => setApplied(false)}>Quitar filtros</button>
            </div>
            {!effective.length && <p className="bp-note">La estrategia no tiene límites cargados: abrí «Filtros» para escribirlos.</p>}
          </div>
        </Section>
      </div>
    </aside>
  );

  return (
    <div>
      <div className="bp-daybar">
        <div className="bp-dgroup" role="group" aria-label="Fecha">
          <button type="button" className="bp-pill bp-sq" aria-label="Día anterior" onClick={() => setDate(d => shiftDate(d, -1))}>◀</button>
          <input type="date" value={date} onChange={e => e.target.value && setDate(e.target.value)} aria-label="Fecha" />
          <button type="button" className="bp-pill bp-sq" aria-label="Día siguiente" onClick={() => setDate(d => shiftDate(d, 1))}>▶</button>
          <button type="button" className={`bp-pill ${date === dateKey() ? 'on' : ''}`} onClick={() => setDate(dateKey())}>Hoy</button>
        </div>
        <div className="bp-dgroup seg" role="group" aria-label="Partidos">
          <StatusChip on={tab === 'all'} onClick={() => setTab('all')} label="Todos" n={kinds.all} />
          <StatusChip on={tab === 'pending'} onClick={() => { setNow(Date.now()); setTab('pending'); }} label="Por jugar" n={kinds.pending} />
        </div>
        <button type="button" className={`bp-pill bp-chip-round ${showCountries || countries.length ? 'on' : ''}`} aria-expanded={showCountries} aria-controls="bp-countries"
          title={countries.length ? `Países elegidos: ${countries.map(countryEs).join(', ')}` : `Todos los países (${countryList.length} con partidos en la fecha)`} onClick={() => setShowCountries(v => !v)}>
          PAÍSES{countries.length ? ` (${countries.length})` : ''} {showCountries ? '▴' : '▾'}
        </button>
        <div className="bp-dactions">
          <button type="button" className="bp-pill bp-quiet" onClick={() => { setNow(Date.now()); setRefresh(r => r + 1); }} title="Volver a pedir los partidos del día">↻ Actualizar</button>
          <button type="button" className={`bp-analyze ${day?.running ? 'running' : ''}`} disabled={!day?.running && (fx.loading || !plan.fixtures.length)} onClick={() => void analyzeDay()}
          title={day?.running ? 'Cancelar el análisis en curso (lo ya obtenido se conserva)' : `Analiza los ${plan.fixtures.length} partidos de la fecha: Escáner (todas las competiciones), solo competición y cuotas de Más de 0,5 HT. Reutiliza todo lo ya guardado.`}>
          {day?.running ? `■ ${day.done}/${day.total}` : 'ANALIZAR'}
        </button>
        </div>
      </div>
      {showCountries && (
        <div className="bp-countries" id="bp-countries">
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
      <div className="bp-layout">
        {sidebar}
        <section className="bp-content">
          <div className="bp-chead">
          <p className="bp-summary">
            <b>{list.length}</b> {list.length === 1 ? 'partido' : 'partidos'} <i>·</i> <b>{listLeagues}</b> {listLeagues === 1 ? 'liga' : 'ligas'} <i>·</i> perfil {user.name}
            {fx.loading && <small> · cargando…</small>}{hist.pending > 0 && <small> · calculando {hist.pending} temporadas…</small>}
          </p>
          <Help profile={profile} user={user} universe={universe} />
          </div>
          {(fx.old || oldScans.length > 0 || hist.oldest) && (
            <p className="bp-note bp-saved" role="status">
              <span>Datos guardados</span>
              {unasked && <span title="Esta vista se armó con lo guardado, sin consultar a API-Football.">Sin consultas API</span>}
              {fx.updatedAt && <span title="Fecha y hora de la lista de partidos que se muestra.">Lista: {dateTime(fx.updatedAt)}</span>}
              {oldScans.length > 0 && <span title="Análisis de días anteriores o con partidos nuevos en su muestra. La fecha es la del más antiguo.">{oldScans.length} análisis {oldScans.length === 1 ? 'anterior' : 'anteriores'}, desde {dateTime(oldScans[0])}</span>}
              {hist.oldest && <span title="Fecha y hora de la copia más antigua entre los históricos que se muestran.">Históricos: desde {dateTime(hist.oldest)}</span>}
            </p>
          )}
          {missingSeasons > 0 && (
            <p className="bp-note">Faltan {missingSeasons} temporadas de históricos.{' '}
              <button type="button" className="bp-a" onClick={() => setMissingDate(date)} title="Consulta solo las temporadas que no están guardadas">Cargar históricos faltantes (hasta {missingSeasons} consultas)</button>
            </p>
          )}
          {fx.error && <div className="bp-warn">{fx.error}{fx.stale ? ` Se muestra una copia guardada (no actual) de ${fx.updatedAt ? shortDate(fx.updatedAt) : '—'}.` : ''}</div>}
          {applyStats && (
            <div className="bp-applied" role="status">
              <span><b>Filtros aplicados</b> · {effective.length} {effective.length === 1 ? 'condición' : 'condiciones'}{currentPreset ? ` de «${currentPreset.name}»` : ''} · <b>{list.length}</b> de {applyStats.total} partidos cumplen</span>
              {applyStats.notReady > 0 && <small>{applyStats.notReady} aún sin calcular: quedan fuera hasta tener datos{hist.pending > 0 ? ` (calculando ${hist.pending} temporadas…)` : ''}.</small>}
              {applyStats.noScan > 0 && <small>{applyStats.noScan} sin análisis del Escáner: no cumplen los filtros del Escáner (pulsá ANALIZAR).</small>}
              <button type="button" className="bp-pill sm" onClick={() => setApplied(false)}>Quitar filtros</button>
            </div>
          )}
          {picked?.closed ? null : picked?.result
            ? <SelectionSummary r={picked.result} onClose={() => setPicked({ ...picked, closed: true })} />
            : <DayBanner day={day} plan={picked ? picked.s.total : plan.fixtures.length} rows={list} selection={!!picked} onCancel={() => dayAbort.current?.abort()} />}
          <div className="bp-table">
            <div className="bp-tblin">
              <div className="bp-grid bp-head" style={{ gridTemplateColumns: cols }}>
                {TABLE_HEADERS.map((h, i) => <span key={h} className={i === 0 ? '' : i === 1 ? 'mk' : 'c'}>{h}</span>)}
              </div>
              {fx.loading && !fx.items.length && <p className="bp-muted" style={{ padding: 16 }}>Cargando partidos del día…</p>}
              {!fx.loading && !list.length && <p className="bp-muted" style={{ padding: 16 }}>{tab === 'pending' && !kinds.pending ? 'No quedan partidos por jugar en esta fecha: todos empezaron, terminaron o fueron cancelados/aplazados.' : active ? 'Ningún partido cumple los filtros aplicados. Pulsá «Quitar filtros» para ver todos.' : 'No hay partidos con estos filtros.'}</p>}
              {visible.map((r, i) => (
                <Fragment key={r.fx.id}>
                {extra && i === limit && <div className="bp-gap"><span>{extra.from > limit ? `Partidos ${limit + 1} a ${extra.from} sin mostrar · partido buscado` : 'Partido buscado'}</span><button type="button" className="bp-a" onClick={() => setTarget(null)}>Quitar</button></div>}
                <MatchRow found={marked && target?.id === r.fx.id} r={r} cols={cols} markets={markets} stats={shownStats} universe={universe} htMin={effective.includes('q:ht:each') ? filters.ranges['q:ht:each']?.min ?? null : null} streaks={shownStreaks}
                  fav={favById.has(r.fx.id)} favTitle={starTitle(r)} onFav={() => star(r)} best={bestFor} scanner={scannerOf(r.fx.id)} scannerSavedAt={oldScanAt(r.fx.id)} onScanner={() => dispatchPanel({ type: 'open', fixtureId: r.fx.id })}
                  inScope={scope.some(s => s.id === r.fx.id) && !historyKeys([r.fx], loadMode, kindOf).some(k => hist.status.get(`${k.leagueId}:${k.season}`) === 'missing')} pending={hist.pending > 0}
                  onMatches={() => setModal({ kind: 'matches', fx: r.fx })} onSample={() => setModal({ kind: 'sample', fx: r.fx })} onComp={() => setModal({ kind: 'comp', fx: r.fx })}
                  aligned={alignedOf(r.fx)} alignedHref={evaluationHash(date, r.fx.id)} onAligned={() => leaveTo(r.fx.id)}
                  onOpen={() => go(`tendencias?date=${date}&fixture=${r.fx.id}`)} onBet={() => setBetFor(r.fx)}
                  show={{ ppg: settings.showPpg, book: settings.showBook, value: settings.showValue }} noOdds={noOddsReason(odds.get(r.fx.id), MARKET_BY_ID.get(main)!, { error: oddsErr.has(r.fx.id), started: r.fx.status.short !== 'NS' && r.fx.status.short !== 'TBD', kickoff: Date.parse(r.fx.date) })} lastOdd={lastOddOf(r.fx.id)} />
                </Fragment>
              ))}
            </div>
          </div>
          {list.length > limit && <div className="bp-more"><button type="button" className="bp-pill" onClick={() => setLimit(l => l + STEP)}>Mostrar {Math.min(STEP, list.length - limit)} más ({list.length - limit} restantes)</button></div>}
        </section>
      </div>
      {readAligned && <Suspense fallback={null}><AlignedReader key={alignedKey} date={date} items={fx.items} onReady={onAligned} /></Suspense>}
      <MatchFinder key={date} items={findItems} hidden={findHidden} onGo={goToMatch} onClose={unmark} />
      {ask && <AnalyzeDialog o={ask} listCall={fx.old ? 1 : 0} onRun={w => void runWork(w)} onRunSelection={(w, s) => void runWork(w, s)} onClose={() => setAsk(null)} />}
      {panel.open && (() => {
        const pf = base.find(f => f.id === panel.fixtureId) ?? fx.items.find(f => f.id === panel.fixtureId);
        if (!pf) return null;
        const prow = rows.get(pf.id);
        const season = pf.league_season ?? 0;
        return (
          <BpModal title={`Escáner · ${pf.home_team.name} vs ${pf.away_team.name}`} onClose={() => dispatchPanel({ type: 'close' })} wide>
            <ScannerPanel fx={pf} saved={savedScan.get(pf.id)?.data} onLoaded={a => setScan(prev => new Map(prev).set(pf.id, a))}
              competition={{ name: competitionEs(pf.league_id, pf.competition), seasons: competitionSeasons(season, kindOf(pf.league_id)), market: marketOrDefault(main), result: prow?.crit ?? null,
                index: indexFor(pf), t: Date.parse(pf.date), homeId: pf.home_team.id ?? -1, awayId: pf.away_team.id ?? -1 }} />
          </BpModal>
        );
      })()}
      {modal?.kind === 'matches' && <MatchesModal fx={modal.fx} index={indexFor(modal.fx)} markets={markets} onClose={() => setModal(null)} profileSample={profile} seasonCount={historyKeys([modal.fx], loadMode, kindOf).length} />}
      {modal?.kind === 'sample' && <SampleModal fx={modal.fx} index={indexFor(modal.fx)} markets={markets} onClose={() => setModal(null)} />}
      {modal?.kind === 'comp' && <CompModal fx={modal.fx} crit={rows.get(modal.fx.id)?.crit ?? null} seasons={competitionSeasons(modal.fx.league_season ?? 0, kindOf(modal.fx.league_id))} onClose={() => setModal(null)} />}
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
export type AnalyzeOptions = ReturnType<typeof splitDay> & { all: DayPlan; saved: number; remaining: number | null; selection?: SelectionAsk };
/** Datos de «Analizar solo los partidos de esta vista». Favoritos no la usa. */
export type SelectionAsk = {
  s: Selection; /** Fecha, pestaña, países, ligas y filtros con los que se armó. */ scope: string;
  /** Con filtros aplicados: partidos que quedan fuera y a cuántos de ellos les faltan datos. */ hidden: { n: number; noData: number } | null;
  /** Consultas que deben quedar libres para que las apuestas automáticas no se pausen. */ reserve: Reserve;
  /** No se pudo leer la cuota. */ failed: boolean;
};
const seasons = (n: number) => `${n} ${n === 1 ? 'temporada' : 'temporadas'}`;
const games = (n: number) => `${n} ${n === 1 ? 'partido' : 'partidos'}`;
const approx = (n: number) => `≈ ${n.toLocaleString('es-CO')} ${n === 1 ? 'consulta' : 'consultas'}`;
/** ANALIZAR con datos ya guardados: muestra qué falta y cuánto costaría. Recalcular pide una segunda confirmación. */
export function AnalyzeDialog({ o, listCall, onRun, onClose, startConfirm = false, title = 'Analizar jornada', intro, results, onRunSelection }: { onRunSelection?: (w: DayWork, s: Selection) => void; o: AnalyzeOptions; /** 1 si antes de pedir cuotas hay que renovar la lista. */ listCall: number; onRun: (w: DayWork) => void; onClose: () => void; startConfirm?: boolean;
  title?: string; intro?: ReactNode; /** Favoritos: marcadores y horarios, sin análisis ni cuotas. */ results?: { matches: number; calls: number; run: () => void } }) {
  const [confirm, setConfirm] = useState(startConfirm);
  const { odds, recalc } = o;
  // En un primer análisis conviene renovar también las temporadas vencidas; con análisis guardados, solo si el usuario lo marca.
  const [renew, setRenew] = useState(o.saved === 0);
  const expired = recalc.plan.histories;
  const missing = renew ? withHistories(o.missing, o.all, expired) : o.missing;
  const nMissing = missing.plan.scans.length + missing.plan.histories.length;
  const nRecalc = recalc.plan.scans.length + recalc.plan.histories.length;
  const cost = (w: DayWork) => w.calls + (w.plan.odds.length ? listCall : 0);
  const left = (w: DayWork) => (o.remaining == null ? null
    : <p className={cost(w) > o.remaining ? 'bp-warn' : 'bp-note'}>Te quedan {o.remaining.toLocaleString('es-CO')} consultas hoy.{cost(w) > o.remaining ? ' No alcanzan para completarlo.' : ''}</p>);
  if (confirm) {
    return (
      <BpModal title="Confirmar recálculo" onClose={onClose} foot={<>
        <button type="button" className="bp-pill" onClick={onClose} autoFocus>Cancelar</button>
        <button type="button" className="bp-pill on" onClick={() => onRun(recalc)}>Recalcular ({approx(cost(recalc))})</button>
      </>}>
        <p><b>{games(recalc.plan.fixtures.length)}</b>: vas a volver a calcular <b>{recalc.plan.scans.length} análisis</b> y <b>{seasons(recalc.plan.histories.length)}</b>. Esos datos ya están guardados.</p>
        <p>Costo estimado: <b>{approx(cost(recalc))}</b> de API-Football. Puede ser menor si el servidor ya tiene parte de los datos, o algo mayor en equipos con poco historial.</p>
        {left(recalc)}
        <p className="bp-note">Cada análisis guardado se reemplaza solo cuando el nuevo llega completo. Si falla, llega incompleto o cancelás, queda el anterior.</p>
      </BpModal>
    );
  }
  return (
    <BpModal title={title} onClose={onClose} foot={<button type="button" className="bp-pill" onClick={onClose}>{o.saved || results ? 'Usar lo guardado' : 'Cancelar'}</button>}>
      {o.selection && onRunSelection && <><SelectionOption a={o.selection} remaining={o.remaining} onRun={onRunSelection} /><h4 className="bp-sel-all">Toda la jornada</h4></>}
      <p>{intro ?? (o.saved ? <><b>{o.saved}</b> análisis ya están guardados y a la vista. No se vuelven a pedir.</> : 'Todavía no hay análisis guardados para esta fecha.')}</p>
      {results && results.calls > 0 && <p><button type="button" className="bp-pill" onClick={results.run}>Actualizar resultados y horarios ({approx(results.calls)})</button> <small className="bp-muted">{games(results.matches)}. No toca análisis ni cuotas.</small></p>}
      {expired.length > 0 && <p><label><input type="checkbox" checked={renew} onChange={e => setRenew(e.target.checked)} /> Renovar también {seasons(expired.length)} de liga con datos vencidos ({approx(expired.length)})</label></p>}
      {nMissing > 0
        ? <p><button type="button" className="bp-pill on" onClick={() => onRun(missing)}>{o.saved ? 'Completar lo que falta' : 'Analizar'} ({approx(cost(missing))})</button> <small className="bp-muted">{missing.plan.scans.length} análisis, {seasons(missing.plan.histories.length)} y cuotas de {games(missing.plan.odds.length)}.</small></p>
        : <p className="bp-note">No falta ningún análisis ni histórico.</p>}
      {odds.plan.odds.length > 0 && <p><button type="button" className="bp-pill" onClick={() => onRun(odds)}>Actualizar solo cuotas ({approx(cost(odds))})</button> <small className="bp-muted">{games(odds.plan.odds.length)} por jugar. No toca las estadísticas.</small></p>}
      {nRecalc > 0 && <p><button type="button" className="bp-pill" onClick={() => setConfirm(true)}>Recalcular lo vencido… ({approx(cost(recalc))})</button> <small className="bp-muted">{games(recalc.plan.fixtures.length)}: {recalc.plan.scans.length} análisis y {seasons(recalc.plan.histories.length)} con datos guardados. Pide confirmación.</small></p>}
      {o.remaining != null && <p className="bp-note">Te quedan {o.remaining.toLocaleString('es-CO')} consultas hoy.</p>}
    </BpModal>
  );
}

/** Opción A de ANALIZAR: solo los partidos de la vista, con su costo. No consulta nada hasta pulsar el botón. */
export function SelectionOption({ a, remaining, onRun, startExpired = false }: { a: SelectionAsk; remaining: number | null; onRun: (w: DayWork, s: Selection) => void; startExpired?: boolean }) {
  const [expired, setExpired] = useState(startExpired);
  const { s } = a;
  const w = expired ? s.withExpired : s.missing;
  const cost = selectionCost(w);
  const block = selectionBlock(w, remaining, a.failed, a.reserve);
  const count = (k: 'scan' | 'comp', v: string) => s.items.filter(i => i[k] === v).length;
  const oldData = count('scan', 'expired') + s.seasons.expired;
  const num = (n: number) => n.toLocaleString('es-CO');
  return (
    <section className="bp-sel" aria-label="Analizar solo los partidos de esta vista">
      <h4>Analizar solo los partidos de esta vista</h4>
      <p className="bp-muted">Analiza exclusivamente los partidos correspondientes a la pestaña, fecha y filtros actuales.</p>
      <p className="bp-sel-scope">{a.scope}</p>
      <table className="bp-dt"><tbody>
        <tr><td className="l">Partidos de la vista</td><td><b>{num(s.total)}</b>{s.unplayable > 0 && <small> ({s.unplayable} {s.unplayable === 1 ? 'cancelado, no se analiza' : 'cancelados, no se analizan'})</small>}</td></tr>
        <tr><td className="l">Análisis del Escáner</td><td><b>{num(count('scan', 'valid'))}</b> vigentes · <b>{num(count('scan', 'missing'))}</b> faltan · <b>{num(count('scan', 'expired'))}</b> vencidos</td></tr>
        <tr><td className="l">Partidos según Misma comp.</td><td><b>{num(count('comp', 'valid'))}</b> vigentes · <b>{num(count('comp', 'missing'))}</b> faltan · <b>{num(count('comp', 'expired'))}</b> vencidos</td></tr>
        <tr><td className="l">Competiciones involucradas</td><td><b>{num(s.leagues)}</b></td></tr>
        <tr><td className="l">Temporadas compartidas</td><td><b>{num(s.seasons.missing)}</b> faltan · <b>{num(s.seasons.expired)}</b> vencidas</td></tr>
        <tr className="t"><td className="l">Consultas estimadas</td><td><b>{w.calls ? `≈ ${num(w.calls)}` : '0'}</b></td></tr>
      </tbody></table>
      {w.calls > 0 && <p className="bp-note">
        {cost.exact > 0 && <>Seguras: {num(cost.exact)} ({[w.plan.histories.length && seasons(w.plan.histories.length), w.plan.odds.length && `cuotas de ${games(w.plan.odds.length)}`].filter(Boolean).join(' y ')}, una cada una). </>}
        {cost.scans > 0 && <>Inciertas: ≈ {num(cost.scanCalls)} por {cost.scans} análisis, unas {CALLS_PER_SCAN} cada uno. Pueden ser menos si el servidor ya tiene parte de los datos, o más en equipos con poco historial.</>}
      </p>}
      {a.hidden && a.hidden.n > 0 && <p className="bp-note">Los filtros aplicados dejan fuera {games(a.hidden.n)}{a.hidden.noData > 0 ? `; a ${a.hidden.noData} todavía les faltan datos. Para analizarlos, pulsá «Quitar filtros» y volvé a abrir ANALIZAR` : ''}.</p>}
      <p><label><input type="checkbox" checked={expired} disabled={!oldData} onChange={e => setExpired(e.target.checked)} /> Incluir también datos vencidos de esta selección{oldData ? '' : ' (no hay)'}</label></p>
      {block && <p className={block.startsWith('No entra') ? 'bp-warn' : 'bp-note'}>{block}{!w.calls && oldData > 0 ? ' Hay datos vencidos: marcá la casilla para renovarlos.' : ''}</p>}
      <p><button type="button" className="bp-pill on" disabled={!!block} onClick={() => onRun(w, s)}>ANALIZAR ESTA SELECCIÓN{w.calls ? ` (${approx(w.calls)})` : ''}</button></p>
    </section>
  );
}

/** Qué pasó con cada partido de la selección. */
export function SelectionSummary({ r, onClose }: { r: SelectionResult; onClose: () => void }) {
  const lines: [string, number, string?][] = [
    ['Partidos seleccionados', r.total, r.unplayable ? `${r.unplayable} cancelados no se analizan` : undefined],
    ['Analizados', r.analyzed, r.partial ? `${r.partial} con muestra parcial` : undefined],
    ['Ya tenían información válida', r.already],
    ...(r.untouched ? [['Con datos vencidos que no se renovaron', r.untouched] as [string, number]] : []),
    ['Siguen sin información', r.withoutInfo],
    ['Con errores', r.errors],
    ['Sin datos del proveedor', r.noData],
    ...(r.unprocessed ? [['Sin procesar', r.unprocessed] as [string, number]] : []),
    ['Temporadas actualizadas', r.seasons],
  ];
  return (
    <div className={`bp-dayban bp-selres ${r.stopped ? 'stop' : r.errors ? 'run' : 'ok'}`} role="status">
      <div className="bp-row between"><b>{r.stopped ? 'ANÁLISIS DE LA SELECCIÓN DETENIDO' : 'SELECCIÓN PROCESADA'}</b><button type="button" className="bp-a" onClick={onClose}>Cerrar</button></div>
      <dl>{lines.map(([k, n, note]) => <div key={k}><dt>{k}</dt><dd>{n.toLocaleString('es-CO')}{note && <small> ({note})</small>}</dd></div>)}
        <div><dt>Consultas consumidas</dt><dd>{r.used == null ? 'no se pudo medir' : r.used.toLocaleString('es-CO')}<small> (estimadas ≈ {r.estimated.toLocaleString('es-CO')})</small></dd></div></dl>
      <small>Las consultas salen del contador de la cuenta: incluyen lo que otras funciones hayan pedido en el mismo lapso.</small>
      {r.stopped && <small className="ko">{r.stopped}</small>}
      {r.messages.length > 0 && <details><summary>Ver errores ({r.messages.length})</summary><ul>{r.messages.slice(0, 30).map((e, i) => <li key={i}>{e}</li>)}</ul></details>}
    </div>
  );
}

export function DayBanner({ day, plan, rows, onCancel, selection = false }: { selection?: boolean; day: DayProgress | null; plan: number; rows: Row[]; onCancel: () => void }) {
  if (!day) return null;
  const s = summarize(day);
  const pct = s.total ? Math.round((s.done / s.total) * 100) : 0;
  const comp = rows.filter(r => day.scan.has(r.fx.id) && r.crit?.avg != null).length;
  return (
    <div className={`bp-dayban ${day.running ? 'run' : day.stopped ? 'stop' : 'ok'}`} role="status">
      <div className="bp-row between">
        <b>{day.running ? (selection ? 'ANALIZANDO SELECCIÓN' : 'ANALIZANDO JORNADA') : day.stopped ? 'ANÁLISIS DETENIDO' : 'JORNADA ANALIZADA'} · {s.done} / {s.total} PARTIDOS</b>
        {day.running && <button type="button" className="bp-a" onClick={onCancel}>Cancelar</button>}
      </div>
      <i className="bp-daybar-prog"><em style={{ width: `${pct}%` }} /></i>
      <small>
        Encontrados {plan} · procesados {s.done} · pendientes {s.pending} · Escáner {s.scanOk}{s.scanPartial ? ` (${s.scanPartial} parciales)` : ''}{s.scanEmpty ? ` · sin datos ${s.scanEmpty}` : ''}
        {' '}· solo competición {comp} · históricos {s.histOk}{s.histError ? ` (${s.histError} sin renovar)` : ''} · cuotas {s.oddsOk}{s.oddsEmpty ? ` (${s.oddsEmpty} sin cuotas)` : ''}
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

/** Ventana configurada en el perfil, en palabras («temporada actual + anterior»; si no son ambas condiciones, también cuáles). */
const windowText = (w: { sample: SampleMode; homeAs: VenueSel; awayAs: VenueSel }) => SAMPLE_LABELS[w.sample].toLowerCase().replace(/^actual/, 'temporada actual')
  + (w.homeAs === 'both' && w.awayAs === 'both' ? '' : ` (equipo local: ${VENUE_LABELS[w.homeAs]}; equipo visitante: ${VENUE_LABELS[w.awayAs]})`);

/** El botón no forma parte del contenido que se abre: queda siempre en el mismo lugar y la explicación aparece debajo de la fila. */
function Help({ profile, user, universe }: { profile: RealOddsProfile; user: UserProfile; universe: StreakUniverse }) {
  const [open, setOpen] = useState(false);
  return (<>
    <button type="button" className="bp-help-btn" aria-expanded={open} aria-controls="bp-help" onClick={() => setOpen(v => !v)}>ⓘ ¿Qué partidos usa?</button>
    <div className="bp-help" id="bp-help" hidden={!open}>
      <p>Siempre son partidos terminados antes del que se analiza. Todo sale de <b>la competición del partido</b>, sin mezclar liga y copa; la única excepción es el <b>ESCÁNER</b>, que usa todas las competiciones oficiales.</p>
      <table>
        <tbody>
          <tr className="grp"><th colSpan={2}>Ventana histórica del perfil</th></tr>
          <tr><th>Cuota justa y Prob. estimada</th><td>Partidos con marcador al descanso de los dos equipos. {profile.method === 'pooled'
            ? 'Si se enfrentaron entre sí, ese partido cuenta una sola vez. Cuota justa = partidos ÷ partidos con gol en el 1T; la probabilidad es la cuenta inversa.'
            : 'La probabilidad es la media de la frecuencia de cada equipo; cuota justa = 1 ÷ probabilidad.'} Con menos de {profile.minSample} partidos de un equipo dice «pocos datos». <em>Ventana actual: {windowText(profile)}.</em></td></tr>
          <tr><th>Goles tot. y Goles 1T</th><td>Promedio de goles por partido de cada equipo (L y V); Ø es la media de los dos. Goles tot. usa el resultado a los 90 minutos, aunque falte el del descanso; Goles 1T necesita el marcador al descanso. <em>Ventana actual: {windowText(user.stats)}.</em></td></tr>

          <tr className="grp"><th colSpan={2}>Selector «Rachas y muestra HT por equipo»</th></tr>
          <tr><th>Las dos opciones</th><td>Ambas usan solo la competición del partido; cambia cuántas temporadas miran. <b>{UNIVERSE_LABELS.profile}</b>: lo que diga el perfil para las rachas, igual en liga y en copa; hoy, {windowText(user.streaks)}. <b>{UNIVERSE_LABELS.competition}</b>: no depende del perfil; en ligas, la temporada actual y la anterior; en copas, la actual y las 4 anteriores. <em>Elegida ahora: {UNIVERSE_LABELS[universe]}.</em></td></tr>
          <tr><th>HT Over 0,5 y HT Under 0,5</th><td>Racha actual de cada equipo y, entre paréntesis, la más larga de esa muestra. Un partido sin marcador al descanso no suma ni corta la racha.</td></tr>
          <tr><th>HT válidos</th><td>Cuántos partidos con marcador al descanso tiene cada equipo en esa muestra, contados por separado. Dice «Muestra insuficiente» solo si la estrategia tiene cargado un mínimo de partidos por equipo y alguno no llega, aunque los filtros no estén aplicados.</td></tr>

          <tr className="grp"><th colSpan={2}>Temporadas fijas de esta competición</th></tr>
          <tr><th>Número junto a cada equipo (ej. 8/10)</th><td>Partidos con gol en el 1T entre sus últimos 10 con marcador al descanso. Liga: temporada actual y anterior. Copa: actual y 4 anteriores. No cambia con el selector ni con el perfil.</td></tr>
          <tr><th>MISMA COMP.</th><td>Los siete tramos del Escáner, solo con esta competición y esas mismas temporadas, enfrentamientos directos incluidos. El porcentaje es el promedio de los tramos con datos. Puntos: ● llega al mínimo del tramo, ○ no llega, ◌ pocos partidos.</td></tr>

          <tr className="grp"><th colSpan={2}>Todas las competiciones oficiales</th></tr>
          <tr><th>ESCÁNER</th><td>Siete frecuencias de gol en el 1T, sin amistosos: últimos 20, últimos 10 en casa y últimos 6 del local; últimos 20, últimos 10 fuera y últimos 6 del visitante; y últimos 10 enfrentamientos directos. Si faltan partidos, busca en temporadas anteriores. El porcentaje es el promedio de las que tienen datos. No cambia con la estrategia, el selector ni el perfil.</td></tr>
        </tbody>
      </table>
      <p>Un partido sin marcador al descanso nunca se completa ni se estima: queda fuera de todo cálculo del 1T. Un equipo recién ascendido tiene menos partidos en su liga actual; solo el ESCÁNER cuenta los de la categoría anterior.</p>
    </div>
  </>);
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

/** Aviso de la fila cuando la racha no puede darse por actual, o cuando el ESCÁNER guardado es anterior a un partido ya jugado. */
export function IncompleteNotice({ r, scanner }: { r: Row; scanner: RealAnalysis | null }) {
  const s = [...r.streaks.values()][0];
  const sides = s ? ([['Local', s.home.incomplete], ['Visitante', s.away.incomplete]] as const).filter(([, g]) => g) : [];
  const { late, doubtful } = useMemo(() => (r.saved ? { late: [], doubtful: [] } : {
    late: scannerMissing(savedEvidence(), scanner, [r.fx.home_team.id, r.fx.away_team.id], Date.parse(r.fx.date)),
    doubtful: scannerUnverified(savedEvidence(), scanner),
  }), [r, scanner]);
  if (!sides.length && !late.length && !doubtful.length) return null;
  const why = (g: StreakGap) => (g.unresolved.length ? `sin resultado HT verificable: ${g.unresolved.slice(0, 5).map(m => `${shortDate(m.date)} (ID ${m.id})`).join(', ')}${g.unresolved.length > 5 ? ` y ${g.unresolved.length - 5} más` : ''}` : `sin partidos guardados desde el ${g.uncovered}`);
  return (
    <div className="bp-incomplete" role="note">
      {sides.length > 0 && <span title={sides.map(([side, g]) => `${side}: ${why(g!)}`).join('\n')}><b>{INCOMPLETE_STREAK}</b>{sides.map(([side, g]) => <span key={side}> · {side}: {g!.lastValid ? `último partido válido ${shortDate(g!.lastValid)}` : 'sin partidos válidos'}</span>)}</span>}
      {late.length > 0 && <span title={late.map(m => `${shortDate(m.date)} (ID ${m.id})`).join(', ')}>ESCÁNER guardado antes de {late.length === 1 ? 'un partido ya jugado' : `${late.length} partidos ya jugados`}</span>}
      {doubtful.length > 0 && <span title={doubtful.map(m => `${shortDate(m.date)} (ID ${m.id})`).join(', ')}>ESCÁNER incluye {doubtful.length === 1 ? 'un partido' : `${doubtful.length} partidos`} con HT no verificable</span>}
    </div>
  );
}

/** Solo aparece con coincidencias confirmadas. La cantidad y los nombres son los de la tarjeta de TENDENCIAS. */
export function AlignedBadge({ names, href, onOpen }: { names: string[] | undefined; href: string; onOpen?: () => void }) {
  if (!names?.length) return null;
  const one = names.length === 1;
  const tip = `${names.length} ${one ? 'tendencia alineada' : 'tendencias alineadas'}:\n${names.map(n => `• ${n}`).join('\n')}\n\nAbrir la evaluación completa`;
  return (
    <a className="bp-aligned" href={href} title={tip} aria-label={`${one ? 'Tendencia alineada' : `${names.length} tendencias alineadas`}: ${names.join(', ')}. Abrir la evaluación completa`}
      onClick={e => { e.stopPropagation(); if (!e.ctrlKey && !e.metaKey && !e.shiftKey) onOpen?.(); }} onKeyDown={e => e.stopPropagation()}>{one ? 'TENDENCIA ALINEADA' : 'TENDENCIAS ALINEADAS'}</a>
  );
}

export function MatchRow({ aligned, alignedHref = '', onAligned, r, cols, markets, stats, streaks, htMin, universe, fav, favTitle, onFav, best, scanner, scannerSavedAt, onScanner, inScope, pending, onMatches, onSample, onComp, onOpen, show, noOdds, lastOdd, found }: {
  /** Marcado por el buscador. */ found?: boolean;
  /** Tendencias alineadas confirmadas (solo en la tabla principal). */ aligned?: string[]; alignedHref?: string; onAligned?: () => void;
  show: { ppg: boolean; book: boolean; value: boolean }; r: Row; cols: string; markets: string[]; stats: string[]; streaks: string[]; htMin: number | null; universe: StreakUniverse; fav: boolean; favTitle?: string; onFav: () => void;
  scanner: RealAnalysis | 'error' | null; /** Fecha del análisis si tiene más de un día o puede actualizarse. */ scannerSavedAt?: string | null; onScanner: () => void; onComp: () => void;
  best: (fid: number, marketId: string) => { house: House; odd: number } | null; inScope: boolean; pending: boolean;
  onMatches: () => void; onSample: () => void; onOpen: () => void; onBet?: () => void; noOdds: NoOddsReason; /** Último precio guardado, ya vencido: solo informativo. */ lastOdd?: string;
}) {
  const f = r.fx;
  const k = statusKind(f.status.short);
  const score = `${f.goals.home}-${f.goals.away}`;
  /** Columna de la hora: dato principal y, debajo, el complementario. */
  const when: [string, string | null] = k === 'live' ? [score, `${f.status.elapsed ?? ''}'`]
    : k === 'finished' ? [score, f.halftime?.home != null ? `HT ${f.halftime.home}-${f.halftime.away}` : null]
      : [OTHER_STATUS[f.status.short] ?? hour(f.date), null];
  const waiting = inScope && !r.ready ? (pending ? '…' : 'pocos datos') : '—';
  const compEs = competitionEs(f.league_id, f.competition);
  return (
    <div className={`bp-grid bp-mrow${found ? ' found' : ''}`} data-fx={f.id} style={{ gridTemplateColumns: cols }}>
      <div className="bp-card" role="button" tabIndex={0} onClick={onOpen} onKeyDown={e => e.key === 'Enter' && onOpen()} title="Abrir el análisis del partido">
        <div className="bp-when" title="Hora de Colombia">
          <span className={`bp-time ${k === 'live' ? 'live' : k === 'finished' ? 'fin' : OTHER_STATUS[f.status.short] ? 'other' : ''}`}>{when[0]}</span>
          {when[1] && <small>{when[1]}</small>}
        </div>
        <div className="bp-duel">
          <div className="bp-card-top">
            {f.country_flag && <img src={f.country_flag} alt="" loading="lazy" />}
            <span className="lg" title={`${compEs} · ${countryEs(f.country)}`}>{compEs}</span>
            <span className="bp-country">{countryEs(f.country)}</span>
          </div>
          <div className="bp-team"><Logo src={f.home_team.logo} alt="" size={22} /><span title={f.home_team.name}>{f.home_team.name}</span><HtFormBadge v={r.htf?.home} ready={r.ready} /></div>
          <div className="bp-team"><Logo src={f.away_team.logo} alt="" size={22} /><span title={f.away_team.name}>{f.away_team.name}</span><HtFormBadge v={r.htf?.away} ready={r.ready} /></div>
        </div>
        <button type="button" className={`bp-star ${fav ? 'on' : ''}`} aria-label={favTitle ?? (fav ? 'Quitar de favoritos' : 'Agregar a favoritos')} title={favTitle} onClick={e => { e.stopPropagation(); onFav(); }}>{fav ? '★' : '☆'}</button>
        <AlignedBadge names={aligned} href={alignedHref} onOpen={onAligned} />
      </div>
      {markets.map(id => {
        const e = r.est.get(id);
        const b = best(f.id, id);
        const v = valueVsFair(b?.odd, e?.fair);
        return (
          <div key={id} className="bp-mk">
            <div className="l1" title={e?.fair ? `Cuota justa ${odd(e.fair)} · Prob. estimada ${e.prob == null ? '—' : Math.round(e.prob * 100)}% (${e.n})` : undefined}>
              <span className="bp-lbl">Cuota justa</span>{e?.fair ? <b className="bp-fair" title="Cuota justa = 1 / probabilidad estimada">{odd(e.fair)}</b> : <span className="bp-muted" title={e ? `Muestra: local ${e.home.n}, visitante ${e.away.n} (mínimo por equipo del perfil)` : undefined}>{r.ready ? (e && e.n && e.home.n && e.away.n && e.hits === 0 ? 'sin aciertos' : <>pocos datos{e && <> <b>({e.home.n}/{e.away.n})</b></>}</>) : waiting}</span>}
            </div>
            {show.book && <div className="l2">{b
              ? <span className="bp-best" title={`Mejor cuota de Más de 0,5 HT entre ${HOUSES_TEXT}: ${b.house.label} ${odd(b.odd)}${v != null ? ` · valor (cuota / cuota justa − 1) × 100 = ${v.toFixed(1)}%` : ''}`}>
                  <span className={`bp-hs ${b.house.cls}`}><img src={HOUSE_LOGOS[b.house.id]} alt={b.house.label} /></span><span className="bp-odd">{odd(b.odd)}</span>
                  {show.value && v != null && <span className={`bp-val ${v >= 0 ? 'pos' : 'neg'}`}>{v >= 0 ? '+' : ''}{v.toFixed(1)}%</span>}
                </span>
              : noOdds === 'started' || noOdds === 'not_requested'
                ? <span className="bp-muted" title={NO_ODDS_TEXT[noOdds]}>— —</span>
                : <span className="bp-na" title={lastOdd ? `${NO_ODDS_TEXT[noOdds]} ${lastOdd}` : NO_ODDS_TEXT[noOdds]}>SIN CUOTA DISPONIBLE</span>}</div>}
            {((e?.fair && e.prob != null) || r.htN) && <div className="bp-mk3">
            {e?.fair && e.prob != null && <div className="l3" title={`${PROB_HELP}\n\n${fairSampleHelp(e)}`}><span className="bp-lbl">Prob. estimada</span>{!sameSample(r.htN, universe, e) && <span className="bp-n">({e.n})</span>}<span className={`bp-prob ${probClass(e.prob)}`}>{Math.round(e.prob * 100)}%</span></div>}
            {r.htN && (() => {
              const short = htMin != null && (r.htN.home < htMin || r.htN.away < htMin);
              // El total es la muestra única de la cuota justa: solo se muestra acá si corresponde al mismo universo que L y V.
              return <div className={`l3 bp-htn ${short ? 'low' : ''}`} title={htSampleHelp(r.htN, universe, htMin, e)}>
                <span className="bp-lbl">{short ? 'Muestra insuficiente' : 'HT válidos'}</span>{sameSample(r.htN, universe, e) && <b className="bp-tot">{e?.n}</b>}<span className="bp-split">Local: <b>{r.htN.home}</b> · Visitante: <b>{r.htN.away}</b></span></div>;
            })()}
            </div>}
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
        const cell = (v: StreakValue) => v.incomplete ? <><b title={`Racha hasta el último partido verificado: ${v.current}`}>—</b> <em>(máx {v.max})</em></> : <><b className={v.n === 0 ? '' : v.current === 0 ? 'zero' : v.current >= 3 || v.current === v.max ? 'hot' : ''}>{v.n ? v.current : '—'}</b> <em>(máx {v.max})</em></>;
        return <div key={id} className="bp-stk"><span>L</span><span>{cell(s.home)}</span><span>V</span><span>{cell(s.away)}</span></div>;
      })}
      {(() => {
        const sa = scanner === 'error' ? null : scanner;
        const st = scanner === 'error' ? SCANNER_FETCH_ERROR : scannerStatus(sa);
        const pct = scannerFraction(sa);
        return (
        <div className="bp-crit">
          <div className="bp-crit-top">
            <button type="button" className="bp-scan-btn" onClick={onScanner} title={`Abrir las tarjetas del Escáner · ${st.label}`}>
              <span className="lab">ESCÁNER <i className={`bp-avail-dot ${st.cls}`} title={st.tip} aria-label={st.tip} /></span>
              <b className={`pct ${pctClass(pct)}`}>{pct == null ? '—' : `${Math.round(pct * 100)}%`}</b>
              <small className="nm">TODAS LAS COMP.</small>
            </button>
            <button type="button" className="bp-comp" onClick={onComp} title={`Misma competición: ${f.competition}${compEs !== f.competition ? ` (${compEs})` : ''} · ID ${f.league_id ?? '—'}. Clic para ver temporadas, partidos y aciertos.`}>
              <span className="lab">MISMA COMP.</span>
              <b className={`pct ${pctClass(r.crit?.avg ?? null)}`}>{r.crit?.avg == null ? '—' : `${Math.round(r.crit.avg * 100)}%`}</b>
              <small className="nm">{competitionShort(f.league_id, f.competition).toUpperCase()}</small>
            </button>
          </div>
          <div className="bp-crit-foot">
          <div className="bp-crit-info">
          {r.crit && (
            <span className="dots" title={r.crit.items.map(c => `${c.label}: ${c.rate == null ? 'sin datos' : `${c.hits}/${c.n}`}`).join('\n')}>
              {r.crit.items.map(c => <i key={c.key} className={c.pass == null ? 'u' : c.pass ? 'p' : 'f'}>{c.pass == null ? '◌' : c.pass ? '●' : '○'}</i>)}
            </span>
          )}
          {scannerSavedAt && <small className="bp-muted" title="Análisis guardado. Se muestra sin consultar la API; ANALIZAR permite recalcularlo.">Guardado {dateTime(scannerSavedAt)}</small>}
          </div>
          <div className="bp-crit-act">
            <button type="button" className="bp-pill sm" onClick={onMatches} disabled={!r.ready || r.saved} aria-label="Partidos jugados de cada equipo">Partidos</button>
            <button type="button" className="bp-pill sm" onClick={onSample} disabled={!r.ready || r.saved} aria-label="Partidos usados en la cuota justa">Muestra</button>
          </div>
          </div>
        </div>
        );
      })()}
      <IncompleteNotice r={r} scanner={scanner === 'error' ? null : scanner} />
    </div>
  );
}

// ---------- ventanas ----------

/** Desglose exacto de la muestra de la cuota justa (sin modificarla): partidos únicos con HT válido de ambos equipos. */
/** Desglose de la muestra de la cuota justa (sin modificarla): partidos únicos con HT válido de ambos equipos. */
function fairSampleHelp(e: MarketEstimate): string {
  const shared = e.home.n + e.away.n - e.n;
  const ok = shared >= 0 && shared <= Math.min(e.home.n, e.away.n);
  return `(${e.n}) = muestra de la cuota justa: partidos únicos con HT válido` + (ok ? ` (L ${e.home.n} + V ${e.away.n}${shared ? ` − ${shared} entre ambos` : ''}).` : '.');
}
/** ¿L y V salen de la misma muestra que la cuota justa? Entonces su total, sin repetir los partidos entre ambos, es la muestra ya calculada. */
function sameSample(n: Row['htN'], universe: StreakUniverse, e: MarketEstimate | undefined): boolean {
  return n != null && e != null && universe === 'profile' && e.home.n === n.home && e.away.n === n.away;
}
function htSampleHelp(n: { home: number; away: number }, universe: StreakUniverse, min: number | null, e?: MarketEstimate): string {
  const same = sameSample(n, universe, e);
  return `HT válidos: partidos con marcador HT de cada equipo, contados por separado (un enfrentamiento entre ambos cuenta para los dos).`
    + (same ? ` Mismo período que la cuota justa; esta descuenta los partidos compartidos.` : ` Muestra: solo esta competición, ${universe === 'competition' ? 'temporada actual y anterior en ligas, actual y 4 anteriores en copas' : 'en la ventana de rachas del perfil'} (puede diferir de la muestra de la cuota justa).`)
    + (min != null ? ` Mínimo por equipo: ${min}.` : '');
}
/** HT Over 0,5 del equipo en sus últimos 10 partidos válidos de la misma competición (frecuencia histórica). */
function HtFormBadge({ v, ready }: { v: HtForm | undefined; ready: boolean }) {
  const help = 'HT Over 0,5: partidos con al menos un gol en el primer tiempo dentro de los últimos 10 encuentros válidos de esta competición. Liga: temporada actual y anterior. Copa: temporada actual y las 4 anteriores. Solo partidos finalizados con HT válido. Un 0-0 cuenta como fallo. Es una frecuencia histórica, no una probabilidad futura.\n\nNo es el % ESCÁNER (todas las competiciones, siete frecuencias), ni el % MISMA COMP. (siete tramos de esta competición), ni la Prob. estimada (1 / cuota justa).';
  if (!ready) return <b className="bp-htf na" title={help}>—</b>;
  if (!v || !v.n) return <b className="bp-htf na" title={`${help}\n\nMuestra utilizada: 0/10 partidos válidos.`}>No disponible</b>;
  const rate = v.hits / v.n;
  return <b className={`bp-htf ${pctClass(rate)}`} title={`${help}\n\nMuestra utilizada: ${v.n}/10 partidos válidos${v.n < 10 ? ' (hay menos de 10 válidos)' : ''} · ${v.hits} con gol en el 1T.`}>{v.hits}/{v.n}</b>;
}
/** Color de la Prob. estimada según el porcentaje que se muestra: 80 o más, de 51 a 79, 50 o menos. */
export function probClass(prob: number | null | undefined): '' | 'prob-hi' | 'prob-mid' | 'prob-lo' {
  if (prob == null || !Number.isFinite(prob)) return '';
  const shown = Math.round(prob * 100);
  return shown >= 80 ? 'prob-hi' : shown > 50 ? 'prob-mid' : 'prob-lo';
}
const PROB_HELP = 'Prob. estimada: probabilidad histórica estimada a partir de la muestra (= 1 / cuota justa). No garantiza el resultado del partido. Es distinta del % ESCÁNER, del % MISMA COMP. y del valor frente a la casa.';

/** Detalle de «MISMA COMP.»: competición exacta (league.id), temporadas, partidos y aciertos de cada tramo. */
export function CompModal({ fx, crit, seasons, onClose }: { fx: StudioFixture; crit: CriteriaResult | null; seasons: number[]; onClose: () => void }) {
  const unique = new Map<number, HistMatch>();
  for (const c of crit?.items ?? []) for (const m of c.matches) unique.set(m.id, m);
  const valid = [...unique.values()].filter(m => m.ht != null);
  const hits = valid.filter(m => m.ht!.home + m.ht!.away > 0).length;
  return (
    <BpModal title={`Misma competición · ${fx.home_team.name} vs ${fx.away_team.name}`} onClose={onClose}>
      <table className="bp-ctab">
        <tbody>
          <tr><th>Competición</th><td>{fx.competition}{competitionEs(fx.league_id, fx.competition) !== fx.competition ? ` (${competitionEs(fx.league_id, fx.competition)})` : ''}{fx.country ? ` · ${countryEs(fx.country)}` : ''}</td></tr>
          <tr><th>ID</th><td>{fx.league_id ?? '—'}</td></tr>
          <tr><th>Temporadas</th><td>{seasons.join(', ') || '—'}</td></tr>
          <tr><th>Partidos únicos</th><td>{valid.length}</td></tr>
          <tr><th>Aciertos (Más de 0,5 HT)</th><td>{hits}{valid.length ? ` · ${Math.round((hits / valid.length) * 100)}%` : ''}</td></tr>
          <tr><th>Promedio de los tramos</th><td>{crit?.avg == null ? '—' : `${Math.round(crit.avg * 100)}%`}</td></tr>
        </tbody>
      </table>
      {crit ? (
        <table className="bp-ctab" style={{ marginTop: 10 }}>
          <thead><tr><th>Tramo</th><td><b>Partidos · aciertos · %</b></td></tr></thead>
          <tbody>{crit.items.map(c => <tr key={c.key}><th>{c.label}</th><td>{c.n ? `${c.n} · ${c.hits} · ${Math.round((c.rate ?? 0) * 100)}%` : 'sin datos'}</td></tr>)}</tbody>
        </table>
      ) : <p className="bp-note">Sin cálculo todavía para esta competición.</p>}
      <p className="bp-note">Solo partidos de esta competición exacta (league.id) en las temporadas indicadas; liga y copa no se mezclan. El porcentaje de la tabla es el promedio equiponderado de los siete tramos.</p>
    </BpModal>
  );
}

export function BpModal({ title, onClose, wide, children, foot }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode; foot?: ReactNode }) {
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

export function MatchesModal({ fx, index, markets, onClose, profileSample, seasonCount }: { fx: StudioFixture; index: TeamIndex; markets: string[]; onClose: () => void; /** Temporadas que se cargan para esta competición: solo se informa, no filtra la lista. */ seasonCount: number; profileSample: { sample: SampleMode; homeAs: 'home' | 'away' | 'both'; awayAs: 'home' | 'away' | 'both' } }) {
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
        <span className="bp-note">Partidos de esta competición ya descargados y anteriores a este: temporada actual y {seasonCount === 2 ? 'la anterior' : `las ${seasonCount - 1} anteriores`}.</span>
      </div>
      <p style={{ fontSize: 13, margin: '4px 0 8px' }}><b>{market.label}: {hits} de {valid} partidos ({valid ? Math.round(hits / valid * 100) : 0}%)</b> <small className="bp-muted">· ● = partido usado en la cuota justa</small></p>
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
        {!rows.length && <p className="bp-note">Sin partidos anteriores en los datos de la competición.</p>}
      </div>
    </BpModal>
  );
}

export function SampleModal({ fx, index, markets, onClose }: { fx: StudioFixture; index: TeamIndex; markets: string[]; onClose: () => void }) {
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
        {' '}→ cuota justa <b>{odd(e.fair)}</b>{profile.method !== 'pooled' && <small className="bp-muted"> (este perfil usa la media de las dos frecuencias)</small>}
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
      <p className="bp-note"><b>{draft.active.length}</b> {draft.active.length === 1 ? 'control activo' : 'controles activos'} · <b>{effectiveFilters(draft).length}</b> con límite</p>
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
  const ordered = visiblePresets(presets);
  const clash = (n: string, except?: string) => presets.some(p => p.id !== except && p.name.trim().toLowerCase() === n.trim().toLowerCase());
  const nm = name.trim();
  /** Las copias de un preset privado también son privadas. */
  const copyMark = (p: CouponPreset | null) => (p && isPrivatePreset(p) ? true : undefined);
  const fixed = !!cur && (!!cur.builtin || !!cur.role);
  function add(p: CouponPreset, msg: string) { savePresets([...presets, p]); onLoad(p); setName(''); notify(msg); }
  function saveChanges() {
    if (!cur || !snapshot) return;
    const s = snapshot();
    savePresets(presets.map(p => (p.id === cur.id ? withState(p, s.filters, s) : p)));
    notify(`Estrategia «${cur.name}» actualizada`);
  }
  function saveAs() {
    if (!nm || !snapshot) return;
    if (clash(nm)) { notify(`Ya existe una estrategia «${nm}».`, 'error'); return; }
    const s = snapshot();
    const base = { ...(cur ?? blankPreset('', nm)), id: uid(), name: nm, builtin: false, role: undefined, private: copyMark(cur), createdAt: new Date().toISOString() };
    add(withState(base, s.filters, s), `Estrategia «${nm}» creada`);
  }
  function create() {
    if (!nm) return;
    if (clash(nm)) { notify(`Ya existe una estrategia «${nm}».`, 'error'); return; }
    add(blankPreset(uid(), nm), `Estrategia «${nm}» creada (sin filtros activos)`);
  }
  function rename() {
    if (!cur || !nm) return;
    if (clash(nm, cur.id)) { notify(`Ya existe una estrategia «${nm}».`, 'error'); return; }
    savePresets(presets.map(p => (p.id === cur.id ? { ...p, name: nm } : p))); setName(''); notify(`Estrategia renombrada a «${nm}»`);
  }
  function duplicate() {
    if (!cur) return;
    let n = `${cur.name} (copia)`; let i = 2;
    while (clash(n)) n = `${cur.name} (copia ${i++})`;
    add({ ...cur, id: uid(), name: n, builtin: false, role: undefined, private: copyMark(cur), createdAt: new Date().toISOString() }, `Estrategia «${n}» creada`);
  }
  function remove() {
    if (!cur || fixed) return;
    if (!confirmDel) { setConfirmDel(true); return; }
    const rest = presets.filter(p => p.id !== cur.id);
    savePresets(rest); setConfirmDel(false);
    const next = visiblePresets(rest)[0];
    if (next) onLoad(next);
    notify(`Estrategia «${cur.name}» eliminada`);
  }
  return (
    <div className="bp-presets">
      <select className="full" value={cur?.id ?? ''} onChange={e => { const p = presets.find(x => x.id === e.target.value); if (p) { onLoad(p); setConfirmDel(false); } }} aria-label="Estrategia">
        {!cur && <option value="">— sin estrategia —</option>}
        {ordered.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      {dirty && <p className="bp-note" style={{ margin: '4px 0' }}><b className="bp-dirty">Cambios sin guardar</b></p>}
      {snapshot && (
        <div className="bp-row wrap">
          <button type="button" className={`bp-pill sm ${dirty ? 'on' : ''}`} disabled={!cur} onClick={saveChanges}>Guardar cambios</button>
        </div>
      )}
      <details className="bp-padmin">
        <summary>Administrar estrategias</summary>
        {cur && <p className="bp-note" style={{ margin: '4px 0' }}>Guardado con {(cur.active ?? []).length} controles activos{cur.criteriaId === SEVEN_CRITERIA_ID ? ' · perfil de 7 criterios' : ''}</p>}
        <input value={name} onChange={e => setName(e.target.value)} placeholder="Nombre" aria-label="Nombre de la estrategia" />
        <div className="bp-row wrap">
          {snapshot && <button type="button" className="bp-pill sm" disabled={!nm} onClick={saveAs}>Guardar como nuevo</button>}
          <button type="button" className="bp-pill sm" disabled={!cur} onClick={duplicate}>Duplicar</button>
          <button type="button" className="bp-pill sm" disabled={!nm || !cur} onClick={rename}>Renombrar</button>
          <button type="button" className="bp-pill sm" disabled={!nm} onClick={create}>Crear vacío</button>
          <button type="button" className="bp-pill sm" disabled={!cur || fixed} onClick={remove} title={fixed ? 'Las estrategias iniciales no se eliminan' : 'Eliminar estrategia'}>{confirmDel ? '¿Eliminar? Sí' : 'Eliminar'}</button>
        </div>
      </details>
    </div>
  );
}
