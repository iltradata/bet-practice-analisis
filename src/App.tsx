import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDownUp,
  BarChart3,
  Bookmark,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Heart,
  Menu,
  RefreshCw,
  Search,
  LogOut,
  Settings,
  Users,
  SlidersHorizontal,
  Star,
  X,
} from 'lucide-react';
import {
  BOOKMAKER_OPTIONS,
  createEmptyRanges,
  defaultProfile,
  shiftLocalDateKey,
  toLocalDateKey,
  type AnalysisProfile,
  type Bet,
  type BetStatus,
  type DataSourceMode,
  type ViewMode,
  type Fixture,
  type HistoricalMatch,
  type Metric,
  type Page,
  type Preset,
  type RangeMap,
} from './domain';
import { averageStatistic, ppg, streakLength } from './engine';
import { marketById, markets, popularMarketIds, statisticDefinitions, streakDefinitions, streakLabel } from './markets';
import { applyRanges, getMetric, meetsLiveThresholds, oddsLabel, valueLabel } from './metrics';
import { advanceLiveFixtures, buildSeedFixtures, buildSeedHistory, fixtures as initialFixtures, history as initialHistory } from './seed';
import { getValue, isCacheFresh, safeSetValue } from './storage';
import { parseFixturesImport, parseHistoricalImport, validateBackupPayload } from './validation';
import { AnalysisDialog } from './components/AnalysisDialog';
import { LiveControls } from './components/LiveControls';
import { MyMatchesPanel } from './components/MyMatchesPanel';
import { OddsComparatorTable } from './components/OddsComparatorTable';
import { PresetPage } from './components/PresetPage';
import { ProfilePage } from './components/ProfilePage';
import { StatsDashboard } from './components/StatsDashboard';
import { RealDataView } from './components/RealDataView';
import { AccessAdmin } from './access/AccessAdmin';
import type { AccessContext } from './access/AccessGate';
import { REAL_API_BASE, type RealFixture } from './realApi';

const nav: { name: Page; icon: typeof CalendarDays }[] = [
  { name: 'Pre partido', icon: CalendarDays },
  { name: 'En vivo', icon: Activity },
  { name: 'Mercados', icon: ArrowDownUp },
  { name: 'Cuotas', icon: CircleDollarSign },
  { name: 'Estadísticas', icon: BarChart3 },
  { name: 'Favoritos', icon: Heart },
  { name: 'Mis partidos', icon: Bookmark },
  { name: 'Presets', icon: SlidersHorizontal },
  { name: 'Perfil', icon: Settings },
];

const CACHE_TTL_MS = 30 * 60 * 1000;
const REAL_PAGES: Page[] = ['Pre partido', 'En vivo', 'Mercados', 'Cuotas', 'Estadísticas', 'Favoritos'];

export default function App({ access }: { access: AccessContext }) {
  const [page, setPage] = useState<Page>('Pre partido');
  const [fixtures, setFixtures] = useState<Fixture[]>(initialFixtures);
  const [historicalMatches, setHistoricalMatches] = useState<HistoricalMatch[]>(initialHistory);
  const [dataSource, setDataSource] = useState<DataSourceMode>('demo');
  const [viewMode, setViewMode] = useState<ViewMode>('demo');
  const [realDataVersion, setRealDataVersion] = useState(0);
  const [favoriteIds, setFavoriteIds] = useState<number[]>([]);
  const [bets, setBets] = useState<Bet[]>([]);
  const [profiles, setProfiles] = useState<AnalysisProfile[]>([defaultProfile]);
  const [profile, setProfile] = useState<AnalysisProfile>(defaultProfile);
  const [presets, setPresets] = useState<Preset[]>([]);
  const [selectedDate, setSelectedDate] = useState<string>(() => toLocalDateKey(new Date()));

  const [search, setSearch] = useState('');
  const [country, setCountry] = useState('Todas');
  const [league, setLeague] = useState('Todas');
  const [minValue, setMinValue] = useState(0);
  const [bookmaker, setBookmaker] = useState('best');
  const [onlyFav, setOnlyFav] = useState(false);
  const [onlyProfileLeagues, setOnlyProfileLeagues] = useState(true);

  const [selectedMarkets, setSelectedMarkets] = useState<string[]>(defaultProfile.favorites.markets);
  const [selectedStats, setSelectedStats] = useState<string[]>(defaultProfile.favorites.statistics);
  const [selectedStreaks, setSelectedStreaks] = useState<string[]>(defaultProfile.favorites.streaks);
  const [focusedOddsMarket, setFocusedOddsMarket] = useState<string>(defaultProfile.favorites.markets[0] ?? 'over05_ht');

  const [sort, setSort] = useState('Hora');
  const [updatedAt, setUpdatedAt] = useState('');
  const [drawer, setDrawer] = useState(false);
  const [dialog, setDialog] = useState<'filters' | 'sample' | 'odds' | 'track' | null>(null);
  const [dialogFixture, setDialogFixture] = useState<Fixture | null>(null);

  const [toast, setToast] = useState<{ message: string; kind: 'info' | 'error' } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [profileTab, setProfileTab] = useState('Cuota justa');
  const [newProfile, setNewProfile] = useState(false);
  const [profileNameDraft, setProfileNameDraft] = useState('');
  const [presetName, setPresetName] = useState('');
  const [editingPreset, setEditingPreset] = useState<string | null>(null);
  const [marketSearch, setMarketSearch] = useState('');
  const [marketCategory, setMarketCategory] = useState('Populares');
  const [ranges, setRanges] = useState<RangeMap>(createEmptyRanges);

  const [liveMin, setLiveMin] = useState(1);
  const [liveMax, setLiveMax] = useState(90);
  const [liveXg, setLiveXg] = useState('');
  const [liveSot, setLiveSot] = useState('');
  const [liveBox, setLiveBox] = useState('');
  const [liveCorners, setLiveCorners] = useState('');
  const [liveOnlyZeroZero, setLiveOnlyZeroZero] = useState(false);
  const [liveMode, setLiveMode] = useState<'any' | 'all'>('any');
  const [liveAuto, setLiveAuto] = useState(false);
  const [liveInterval, setLiveInterval] = useState(30);
  const [liveDuration, setLiveDuration] = useState(15);
  const [liveAutoUntil, setLiveAutoUntil] = useState(0);

  const notify = useCallback((message: string, kind: 'info' | 'error' = 'info') => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ message, kind });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!drawer) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawer(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawer]);

  const persist = useCallback(
    async (store: 'settings' | 'favorites' | 'myMatches' | 'presets' | 'cache', key: IDBValidKey, value: unknown) => {
      const res = await safeSetValue(store, key, value);
      if (!res.ok) {
        notify(`Error al guardar en IndexedDB: ${res.error ?? 'almacenamiento no disponible'}`, 'error');
      }
      return res.ok;
    },
    [notify],
  );

  useEffect(() => {
    let active = true;
    void Promise.all([
      getValue('favorites', 'fixtureIds', [] as number[]),
      getValue('myMatches', 'bets', [] as Bet[]),
      getValue('settings', 'profiles', [defaultProfile]),
      getValue('settings', 'activeProfile', defaultProfile),
      getValue('presets', 'list', [] as Preset[]),
      getValue('settings', 'dataSource', 'demo' as DataSourceMode),
      getValue('settings', 'viewMode', 'demo' as ViewMode),
      getValue('cache', 'fixtures', null as { data: Fixture[]; updatedAt: string } | null),
      getValue('cache', 'history', null as { data: HistoricalMatch[]; updatedAt: string } | null),
    ]).then(([f, b, ps, loadedActive, pr, source, mode, c, h]) => {
      if (!active) return;
      setViewMode(mode === 'real' ? 'real' : 'demo');

      const resolvedSource: DataSourceMode = source === 'imported' ? 'imported' : 'demo';
      const todayKey = toLocalDateKey(new Date());
      const hasCachedFixtures = !!c && Array.isArray(c.data) && c.data.length > 0;
      const cacheHasToday = hasCachedFixtures && c.data.some(item => toLocalDateKey(item.kickoff) === todayKey);
      const fixturesFresh =
        resolvedSource === 'imported'
          ? hasCachedFixtures
          : hasCachedFixtures && isCacheFresh(c.updatedAt, CACHE_TTL_MS) && cacheHasToday;

      const hasCachedHistory = !!h && Array.isArray(h.data) && h.data.length > 0;
      const historyFresh =
        resolvedSource === 'imported'
          ? hasCachedHistory
          : hasCachedHistory && isCacheFresh(h.updatedAt, CACHE_TTL_MS);

      const safeProfiles = Array.isArray(ps) && ps.length ? ps : [defaultProfile];
      const safeActive = loadedActive && typeof loadedActive === 'object' && 'favorites' in loadedActive ? loadedActive : safeProfiles[0];

      setFavoriteIds(Array.isArray(f) ? f : []);
      setBets(Array.isArray(b) ? b : []);
      setProfiles(safeProfiles);
      setProfile(safeActive);
      setSelectedMarkets(safeActive.favorites.markets);
      setSelectedStats(safeActive.favorites.statistics);
      setSelectedStreaks(safeActive.favorites.streaks);
      if (safeActive.favorites.markets[0]) setFocusedOddsMarket(safeActive.favorites.markets[0]);

      setPresets(Array.isArray(pr) ? pr : []);
      setDataSource(resolvedSource);

      const freshSeedFixtures = fixturesFresh ? c!.data : buildSeedFixtures();
      const freshSeedHistory = historyFresh ? h!.data : buildSeedHistory();
      setFixtures(freshSeedFixtures);
      setHistoricalMatches(freshSeedHistory);
      setUpdatedAt(fixturesFresh && c ? c.updatedAt : new Date().toISOString());

      if (!fixturesFresh) {
        void safeSetValue('cache', 'fixtures', { data: freshSeedFixtures, updatedAt: new Date().toISOString() });
      }
      if (!historyFresh) {
        void safeSetValue('cache', 'history', { data: freshSeedHistory, updatedAt: new Date().toISOString() });
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const simulateLiveStep = useCallback(
    (silent = false) => {
      setFixtures(prev => advanceLiveFixtures(prev));
      setUpdatedAt(new Date().toISOString());
      if (!silent) notify('Simulación en vivo avanzada (+1–2 min)');
    },
    [notify],
  );

  useEffect(() => {
    if (!liveAuto || page !== 'En vivo') return;
    const timer = window.setInterval(() => {
      if (Date.now() >= liveAutoUntil) {
        setLiveAuto(false);
        notify('Simulación automática detenida al cumplir el tiempo configurado');
        return;
      }
      if (document.visibilityState === 'visible') {
        simulateLiveStep(true);
      }
    }, liveInterval * 1000);
    return () => window.clearInterval(timer);
  }, [liveAuto, page, liveInterval, liveAutoUntil, simulateLiveStep, notify]);

  const availableBookmakers = useMemo(() => {
    const allowed = BOOKMAKER_OPTIONS.filter(b => profile.favorites.bookmakers.includes(b));
    return allowed.length > 0 ? allowed : [...BOOKMAKER_OPTIONS];
  }, [profile.favorites.bookmakers]);

  useEffect(() => {
    if (!availableBookmakers.includes(bookmaker as (typeof BOOKMAKER_OPTIONS)[number])) {
      setBookmaker(availableBookmakers[0]);
    }
  }, [availableBookmakers, bookmaker]);

  useEffect(() => {
    if (selectedMarkets.length > 0 && !selectedMarkets.includes(focusedOddsMarket)) {
      setFocusedOddsMarket(selectedMarkets[0]);
    }
  }, [selectedMarkets, focusedOddsMarket]);

  const pageFixtures = useMemo(() => fixtures.filter(f => toLocalDateKey(f.kickoff) === selectedDate), [fixtures, selectedDate]);
  const countries = useMemo(() => [...new Set(pageFixtures.map(f => f.country))], [pageFixtures]);
  const allLeagues = useMemo(() => [...new Set(fixtures.map(f => f.league))], [fixtures]);
  const countryLeagues = useMemo(
    () => (country === 'Todas' ? allLeagues : [...new Set(fixtures.filter(f => f.country === country).map(f => f.league))]),
    [country, fixtures, allLeagues],
  );

  const handleCountryChange = (nextCountry: string) => {
    setCountry(nextCountry);
    if (nextCountry !== 'Todas') {
      const valid = new Set(fixtures.filter(f => f.country === nextCountry).map(f => f.league));
      if (league !== 'Todas' && !valid.has(league)) setLeague('Todas');
    }
  };

  const pageRows = useMemo(() => {
    if (page === 'En vivo') {
      return fixtures.filter(f =>
        meetsLiveThresholds(f, liveMin, liveMax, [liveXg, liveSot, liveBox, liveCorners], liveMode, liveOnlyZeroZero),
      );
    }
    if (page === 'Favoritos') {
      return fixtures.filter(f => favoriteIds.includes(f.id));
    }
    return pageFixtures;
  }, [page, fixtures, pageFixtures, favoriteIds, liveMin, liveMax, liveXg, liveSot, liveBox, liveCorners, liveMode, liveOnlyZeroZero]);

  const marketsToCompute = useMemo(() => {
    const ids = new Set(selectedMarkets);
    if (page === 'Cuotas' && focusedOddsMarket) ids.add(focusedOddsMarket);
    return [...ids];
  }, [selectedMarkets, page, focusedOddsMarket]);

  const metricsByFixture = useMemo(() => {
    const map = new Map<number, Record<string, Metric>>();
    for (const f of pageRows) {
      const record: Record<string, Metric> = {};
      for (const marketId of marketsToCompute) {
        record[marketId] = getMetric(f, marketId, profile, bookmaker, historicalMatches);
      }
      map.set(f.id, record);
    }
    return map;
  }, [pageRows, marketsToCompute, profile, bookmaker, historicalMatches]);

  const visibleMatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = pageRows.filter(
      f =>
        (country === 'Todas' || f.country === country) &&
        (league === 'Todas' || f.league === league) &&
        (!q || `${f.home} ${f.away} ${f.league} ${f.country}`.toLowerCase().includes(q)),
    );

    const withValue = base
      .map(f => {
        const fixtureMetrics = metricsByFixture.get(f.id) ?? {};
        const values = selectedMarkets
          .map(id => fixtureMetrics[id]?.value)
          .filter((x): x is number => x !== null && x !== undefined);
        const bestVal = values.length ? Math.max(...values) : null;
        return { f, value: bestVal };
      })
      .filter(({ value }) => {
        if (selectedMarkets.length === 0) return true;
        if (value === null) return minValue <= -100;
        return value >= minValue;
      });

    const scoped = withValue.filter(({ f }) => {
      if (page === 'Favoritos') return true;
      if (onlyFav && !favoriteIds.includes(f.id)) return false;
      if (onlyProfileLeagues && league === 'Todas' && profile.favorites.leagues.length > 0) {
        return profile.favorites.leagues.includes(f.league);
      }
      return true;
    });

    const filtered = scoped.filter(({ f }) =>
      applyRanges(
        f,
        selectedMarkets,
        selectedStats,
        selectedStreaks,
        profile,
        historicalMatches,
        bookmaker,
        ranges,
        metricsByFixture.get(f.id),
      ),
    );

    const sorted = [...filtered];
    if (sort === 'Liga') sorted.sort((a, b) => a.f.league.localeCompare(b.f.league));
    if (sort === 'PPG local') {
      sorted.sort(
        (a, b) =>
          (ppg(historicalMatches, b.f, b.f.home, profile.ppg.homeAs, 'current').ppg ?? 0) -
          (ppg(historicalMatches, a.f, a.f.home, profile.ppg.homeAs, 'current').ppg ?? 0),
      );
    }
    if (sort === 'PPG visitante') {
      sorted.sort(
        (a, b) =>
          (ppg(historicalMatches, b.f, b.f.away, profile.ppg.awayAs, 'current').ppg ?? 0) -
          (ppg(historicalMatches, a.f, a.f.away, profile.ppg.awayAs, 'current').ppg ?? 0),
      );
    }
    return sorted.map(x => x.f);
  }, [
    pageRows,
    country,
    league,
    search,
    selectedMarkets,
    metricsByFixture,
    minValue,
    page,
    onlyFav,
    favoriteIds,
    onlyProfileLeagues,
    profile,
    selectedStats,
    selectedStreaks,
    historicalMatches,
    bookmaker,
    ranges,
    sort,
  ]);

  async function refreshFixtures() {
    const time = new Date().toISOString();
    if (dataSource === 'imported') {
      setUpdatedAt(time);
      await persist('cache', 'fixtures', { data: fixtures, updatedAt: time });
      notify('Caché local de dataset importado refrescada.');
      return;
    }
    const freshFixtures = buildSeedFixtures();
    const freshHistory = buildSeedHistory();
    setFixtures(freshFixtures);
    setHistoricalMatches(freshHistory);
    setUpdatedAt(time);
    await Promise.all([
      persist('cache', 'fixtures', { data: freshFixtures, updatedAt: time }),
      persist('cache', 'history', { data: freshHistory, updatedAt: time }),
    ]);
    notify('Caché de demostración actualizada. Sin consultas externas.');
  }

  async function resetLiveDemo() {
    const freshFixtures = buildSeedFixtures();
    setFixtures(freshFixtures);
    setLiveAuto(false);
    setUpdatedAt(new Date().toISOString());
    await persist('cache', 'fixtures', { data: freshFixtures, updatedAt: new Date().toISOString() });
    notify('Simulación en vivo reiniciada al estado inicial de demostración.');
  }

  async function toggleFavorite(id: number) {
    const next = favoriteIds.includes(id) ? favoriteIds.filter(x => x !== id) : [...favoriteIds, id];
    setFavoriteIds(next);
    await persist('favorites', 'fixtureIds', next);
    notify(next.includes(id) ? 'Partido agregado a Favoritos' : 'Partido quitado de Favoritos');
  }

  async function saveProfile() {
    const synced: AnalysisProfile = {
      ...profile,
      favorites: {
        ...profile.favorites,
        markets: selectedMarkets.length ? selectedMarkets : profile.favorites.markets,
        statistics: selectedStats,
        streaks: selectedStreaks,
      },
    };
    const next = profiles.some(p => p.name === synced.name)
      ? profiles.map(p => (p.name === synced.name ? synced : p))
      : [...profiles, synced];
    setProfile(synced);
    setProfiles(next);
    const ok1 = await persist('settings', 'profiles', next);
    const ok2 = await persist('settings', 'activeProfile', synced);
    if (ok1 && ok2) notify('Perfil guardado en IndexedDB');
  }

  async function activateProfile(p: AnalysisProfile) {
    setProfile(p);
    setSelectedMarkets(p.favorites.markets);
    setSelectedStats(p.favorites.statistics);
    setSelectedStreaks(p.favorites.streaks);
    if (p.favorites.markets[0]) setFocusedOddsMarket(p.favorites.markets[0]);
    await persist('settings', 'activeProfile', p);
    notify(`Perfil ${p.name} activado`);
  }

  async function addProfile(name = profileNameDraft) {
    const normalized = name.trim();
    if (!normalized) return notify('Escribe un nombre para el perfil', 'error');
    if (profiles.some(p => p.name.toLocaleLowerCase() === normalized.toLocaleLowerCase())) {
      return notify('Ya existe un perfil con ese nombre', 'error');
    }
    const p: AnalysisProfile = {
      ...defaultProfile,
      name: normalized,
      favorites: { ...defaultProfile.favorites },
    };
    const next = [...profiles, p];
    setProfiles(next);
    setProfile(p);
    setNewProfile(false);
    setProfileNameDraft('');
    setSelectedMarkets(p.favorites.markets);
    setSelectedStats(p.favorites.statistics);
    setSelectedStreaks(p.favorites.streaks);
    await Promise.all([persist('settings', 'profiles', next), persist('settings', 'activeProfile', p)]);
    notify(`Perfil ${p.name} creado`);
  }

  async function removeProfile(name: string) {
    if (profiles.length <= 1) return notify('Debe quedar al menos un perfil', 'error');
    const next = profiles.filter(p => p.name !== name);
    setProfiles(next);
    await persist('settings', 'profiles', next);
    if (profile.name === name) {
      setProfile(next[0]);
      setSelectedMarkets(next[0].favorites.markets);
      setSelectedStats(next[0].favorites.statistics);
      setSelectedStreaks(next[0].favorites.streaks);
      await persist('settings', 'activeProfile', next[0]);
    }
    notify(`Perfil ${name} eliminado`);
  }

  async function savePreset() {
    if (!presetName.trim()) return notify('Escribe un nombre para el preset', 'error');
    const p: Preset = {
      name: presetName.trim(),
      league,
      country,
      minValue,
      markets: selectedMarkets,
      statistics: selectedStats,
      streaks: selectedStreaks,
      sort,
      bookmaker,
      profileName: profile.name,
      search,
      ranges,
      onlyProfileLeagues,
    };
    const next = editingPreset
      ? presets.map(x => (x.name === editingPreset ? p : x))
      : presets.some(x => x.name === p.name)
        ? presets.map(x => (x.name === p.name ? p : x))
        : [...presets, p];
    setPresets(next);
    await persist('presets', 'list', next);
    setPresetName('');
    setEditingPreset(null);
    notify(editingPreset ? 'Preset actualizado' : 'Preset guardado');
  }

  function editPreset(p: Preset) {
    setEditingPreset(p.name);
    setPresetName(p.name);
    setCountry(p.country);
    setLeague(p.league);
    setMinValue(p.minValue);
    setSelectedMarkets(p.markets);
    setSelectedStats(p.statistics);
    setSelectedStreaks(p.streaks);
    setSort(p.sort);
    setBookmaker(p.bookmaker);
    setSearch(p.search ?? '');
    setRanges(p.ranges ?? createEmptyRanges());
    setOnlyProfileLeagues(p.onlyProfileLeagues ?? true);
    setPage('Pre partido');
    notify('Vista cargada para editar. Abre Presets para guardar los cambios.');
  }

  async function deletePreset(name: string) {
    const next = presets.filter(p => p.name !== name);
    setPresets(next);
    await persist('presets', 'list', next);
    if (editingPreset === name) {
      setEditingPreset(null);
      setPresetName('');
    }
    notify(`Preset ${name} eliminado`);
  }

  function applyPreset(p: Preset) {
    setCountry(p.country);
    setLeague(p.league);
    setMinValue(p.minValue);
    setSelectedMarkets(p.markets);
    setSelectedStats(p.statistics);
    setSelectedStreaks(p.streaks);
    setSort(p.sort);
    setBookmaker(p.bookmaker);
    setSearch(p.search ?? '');
    setOnlyProfileLeagues(p.onlyProfileLeagues ?? true);
    if (p.ranges) setRanges(p.ranges);
    const presetProfile = profiles.find(x => x.name === p.profileName);
    if (presetProfile) {
      setProfile(presetProfile);
      void persist('settings', 'activeProfile', presetProfile);
    }
    setPage('Pre partido');
    notify(`Preset ${p.name} aplicado`);
  }

  async function changeViewMode(mode: ViewMode) {
    setViewMode(mode);
    setLeague('Todas');
    await persist('settings', 'viewMode', mode);
    notify(mode === 'real' ? 'Modo DATOS REALES: consultas al backend del Escáner bajo demanda.' : 'Modo DATOS DE DEMOSTRACIÓN: sin consultas externas.');
  }

  async function saveRealBet(record: Bet) {
    const existing = bets.findIndex(b => b.fixtureId === record.fixtureId && b.marketId === record.marketId && b.source === 'real');
    const next = existing < 0 ? [...bets, record] : bets.map((b, i) => (i === existing ? record : b));
    setBets(next);
    await persist('myMatches', 'bets', next);
    notify(existing < 0 ? 'Partido real agregado a Mis partidos' : 'Seguimiento real actualizado');
  }

  async function saveTrackedBet(payload: { fixture: Fixture; marketId: string; bookmaker: string; odds: number; stake: number }) {
    const { fixture: f, marketId, bookmaker: house, odds, stake } = payload;
    const marketLabel = marketById(marketId)?.label ?? marketId;
    const existing = bets.findIndex(b => b.fixtureId === f.id && b.marketId === marketId);
    const record: Bet = {
      fixtureId: f.id,
      marketId,
      marketLabel,
      home: f.home,
      away: f.away,
      league: f.league,
      country: f.country,
      kickoff: f.kickoff,
      bookmaker: house,
      odds,
      stake,
      createdAt: new Date().toISOString(),
      status: 'pending',
      source: dataSource,
    };
    const next = existing < 0 ? [...bets, record] : bets.map((b, i) => (i === existing ? record : b));
    setBets(next);
    await persist('myMatches', 'bets', next);
    setDialog(null);
    notify(existing < 0 ? 'Partido agregado a Mis partidos' : 'Seguimiento actualizado');
  }

  function openRowAction(kind: 'sample' | 'odds' | 'track', fixture: Fixture) {
    setDialog(kind);
    setDialogFixture(fixture);
  }

  async function updateBet(index: number, status: BetStatus) {
    const next = bets.map((b, i) => (i === index ? { ...b, status } : b));
    setBets(next);
    await persist('myMatches', 'bets', next);
  }

  async function removeBet(index: number) {
    const next = bets.filter((_, i) => i !== index);
    setBets(next);
    await persist('myMatches', 'bets', next);
    notify('Seguimiento quitado');
  }

  async function exportBackup() {
    const payload = {
      format: 'bet-practice-local-backup-v1',
      exportedAt: new Date().toISOString(),
      data: {
        favoriteIds,
        bets,
        profiles,
        profile,
        presets,
        fixtures,
        history: historicalMatches,
        updatedAt,
        dataSource,
        realFavorites: await getValue('favorites', 'realFixtures', [] as RealFixture[]),
        viewMode,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `bet-practice-respaldo-${toLocalDateKey(new Date())}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    notify('Respaldo descargado en este dispositivo');
  }

  async function importBackup(file: File) {
    try {
      const parsed = JSON.parse(await file.text());
      const validated = validateBackupPayload(parsed);
      if (!validated.ok) {
        notify(`Respaldo rechazado: ${validated.error}`, 'error');
        return;
      }
      const d = validated.payload.data;
      const nextHistory = d.history ?? historicalMatches;
      const nextSource: DataSourceMode = d.dataSource ?? dataSource;
      const nextUpdatedAt = d.updatedAt || new Date().toISOString();

      await Promise.all([
        persist('favorites', 'fixtureIds', d.favoriteIds),
        persist('myMatches', 'bets', d.bets),
        persist('settings', 'profiles', d.profiles),
        persist('settings', 'activeProfile', d.profile),
        persist('presets', 'list', d.presets),
        persist('settings', 'dataSource', nextSource),
        persist('cache', 'fixtures', { data: d.fixtures, updatedAt: nextUpdatedAt }),
        persist('cache', 'history', { data: nextHistory, updatedAt: nextUpdatedAt }),
        // Older backups have no real favorites / mode: the current values are kept.
        ...(d.realFavorites ? [persist('favorites', 'realFixtures', d.realFavorites)] : []),
        ...(d.viewMode ? [persist('settings', 'viewMode', d.viewMode)] : []),
      ]);
      if (d.viewMode) setViewMode(d.viewMode);
      setRealDataVersion(v => v + 1);

      setFavoriteIds(d.favoriteIds);
      setBets(d.bets);
      setProfiles(d.profiles);
      setProfile(d.profile);
      setSelectedMarkets(d.profile.favorites.markets);
      setSelectedStats(d.profile.favorites.statistics);
      setSelectedStreaks(d.profile.favorites.streaks);
      setPresets(d.presets);
      setDataSource(nextSource);
      setFixtures(d.fixtures);
      setHistoricalMatches(nextHistory);
      setUpdatedAt(nextUpdatedAt);
      if (d.fixtures[0]) setSelectedDate(toLocalDateKey(d.fixtures[0].kickoff));
      notify('Respaldo restaurado y validado correctamente.');
    } catch {
      notify('No se pudo leer el archivo JSON. Tus datos actuales no fueron modificados.', 'error');
    }
  }

  async function importDataset(kind: 'history' | 'fixtures', file: File) {
    try {
      const text = await file.text();
      const format = file.name.toLowerCase().endsWith('.csv') ? 'csv' : 'json';
      if (kind === 'history') {
        const parsed = parseHistoricalImport(text, format);
        if (!parsed.ok) return notify(parsed.error, 'error');
        const time = new Date().toISOString();
        setHistoricalMatches(parsed.rows);
        setDataSource('imported');
        setUpdatedAt(time);
        await Promise.all([
          persist('settings', 'dataSource', 'imported'),
          persist('cache', 'history', { data: parsed.rows, updatedAt: time }),
        ]);
        notify(`Historial importado (${parsed.rows.length} partidos).`);
      } else {
        const parsed = parseFixturesImport(text, format);
        if (!parsed.ok) return notify(parsed.error, 'error');
        const time = new Date().toISOString();
        setFixtures(parsed.rows);
        setDataSource('imported');
        setUpdatedAt(time);
        if (parsed.rows[0]) setSelectedDate(toLocalDateKey(parsed.rows[0].kickoff));
        await Promise.all([
          persist('settings', 'dataSource', 'imported'),
          persist('cache', 'fixtures', { data: parsed.rows, updatedAt: time }),
        ]);
        notify(`Partidos importados (${parsed.rows.length} encuentros).`);
      }
    } catch {
      notify('No se pudo procesar el archivo importado.', 'error');
    }
  }

  async function restoreDemoDataset() {
    const freshFixtures = buildSeedFixtures();
    const freshHistory = buildSeedHistory();
    const time = new Date().toISOString();
    setFixtures(freshFixtures);
    setHistoricalMatches(freshHistory);
    setDataSource('demo');
    setUpdatedAt(time);
    setSelectedDate(toLocalDateKey(new Date()));
    await Promise.all([
      persist('settings', 'dataSource', 'demo'),
      persist('cache', 'fixtures', { data: freshFixtures, updatedAt: time }),
      persist('cache', 'history', { data: freshHistory, updatedAt: time }),
    ]);
    notify('Datos de demostración restaurados correctamente.');
  }

  function toggleInProfile(key: 'markets' | 'statistics' | 'streaks' | 'leagues' | 'bookmakers', value: string) {
    const maximum = key === 'markets' ? 10 : key === 'statistics' || key === 'streaks' ? 3 : Number.MAX_SAFE_INTEGER;
    if (!profile.favorites[key].includes(value) && profile.favorites[key].length >= maximum) {
      return notify(`El máximo permitido es ${maximum}`, 'error');
    }
    if (key === 'bookmakers' && profile.favorites.bookmakers.includes(value) && profile.favorites.bookmakers.length <= 1) {
      return notify('Debe quedar al menos una opción de casa activa', 'error');
    }
    setProfile(p => {
      const values = p.favorites[key].includes(value) ? p.favorites[key].filter(x => x !== value) : [...p.favorites[key], value];
      const next = { ...p, favorites: { ...p.favorites, [key]: values } };
      if (key === 'markets') setSelectedMarkets(values);
      if (key === 'statistics') setSelectedStats(values);
      if (key === 'streaks') setSelectedStreaks(values);
      return next;
    });
  }

  const realHeadings: Partial<Record<Page, [string, string]>> = {
    'Pre partido': ['Pre partido · Datos reales', 'Agenda real del proveedor; los mercados se calculan bajo demanda con historial real.'],
    'En vivo': ['En vivo · Datos reales', 'Estado, minuto y marcador reales del proveedor. Sin señales simuladas.'],
    Mercados: ['Mercados · Datos reales', 'Solo Más de 0,5 HT tiene muestra histórica real; el resto se marca como no disponible.'],
    Cuotas: ['Cuotas · Datos reales', 'Cuotas prepartido publicadas por el proveedor, por casa y mercado.'],
    Estadísticas: ['Estadísticas · Datos reales', 'Estadísticas HT reales por equipo calculadas por el backend.'],
    Favoritos: ['Favoritos · Datos reales', 'Partidos reales guardados en este navegador.'],
  };
  const realHeading = viewMode === 'real' && REAL_PAGES.includes(page) ? realHeadings[page] : undefined;
  const pageHeading = page === 'Gestión de accesos' ? 'Gestión de accesos' : realHeading ? realHeading[0] :
    page === 'Pre partido'
      ? 'Cuotas justas · Pre partido'
      : page === 'En vivo'
        ? 'En vivo · Simulación local'
        : page === 'Cuotas'
          ? 'Comparador de cuotas'
          : page;

  const pageDescription = page === 'Gestión de accesos' ? 'Solicitudes verificadas y permisos independientes por plataforma.' : realHeading ? realHeading[1] :
    page === 'Pre partido'
      ? 'Compara cuotas históricas, estadísticas y rachas en las competiciones seleccionadas.'
      : page === 'En vivo'
        ? 'Simulador local de minutos y señales en juego; no está conectado a partidos reales.'
        : page === 'Mercados'
          ? 'Selecciona hasta 10 mercados simultáneos y compara sus cuotas justas y valor.'
          : page === 'Cuotas'
            ? 'Compara lado a lado la cuota justa contra Bet365, Pinnacle, 1xBet y el mejor valor.'
            : page === 'Estadísticas'
              ? 'Revisa promedios, frecuencias y muestras históricas por competición.'
              : page === 'Mis partidos'
                ? 'Revisa inversión total, retorno neto, ROI y liquidación de cada seguimiento.'
                : 'Configura perfiles, filtros y vistas guardadas.';

  const realPage = viewMode === 'real' && REAL_PAGES.includes(page);
  const showStandardTable = !realPage && page !== 'Gestión de accesos' && page !== 'Perfil' && page !== 'Presets' && page !== 'Estadísticas' && page !== 'Mis partidos';

  const dateDisplay = (() => {
    const [y, m, d] = selectedDate.split('-').map(Number);
    return new Date(y, m - 1, d, 12, 0, 0).toLocaleDateString('es-CO', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
  })();

  const positiveCount = useMemo(
    () =>
      visibleMatches.filter(f => {
        const mMap = metricsByFixture.get(f.id) ?? {};
        return selectedMarkets.some(id => (mMap[id]?.value ?? -1) > 0);
      }).length,
    [visibleMatches, metricsByFixture, selectedMarkets],
  );

  return (
    <div className="shell">
      <aside className={`sidebar ${drawer ? 'open' : ''}`}>
        <div className="brand">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={40} height={40} />
          <span>
            BET <b>PRACTICE</b>
            <small>ANÁLISIS</small>
          </span>
          <button type="button" className="icon mobile-close" aria-label="Cerrar menú" onClick={() => setDrawer(false)}>
            <X />
          </button>
        </div>

        <div className="workspace">ANÁLISIS DE FÚTBOL</div>
        <nav>
          {[...nav, ...(access.me.is_admin ? [{ name: 'Gestión de accesos' as Page, icon: Users }] : [])].map(({ name, icon: Icon }) => (
            <button
              type="button"
              key={name}
              onClick={() => {
                setPage(name);
                setDrawer(false);
              }}
              className={`nav-item ${page === name ? 'active' : ''}`}
            >
              <Icon size={17} />
              <span>{name}</span>
              {name === 'En vivo' && <i className="live-dot" />}
              {name === 'Favoritos' && favoriteIds.length > 0 && <em>{favoriteIds.length}</em>}
              {name === 'Mis partidos' && bets.length > 0 && <em>{bets.length}</em>}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <span className="avatar">BP</span>
          <div>
            <b>{profile.name}</b>
            <small>{access.me.is_admin ? 'Propietario' : access.me.email}</small>
          </div>
          <button type="button" className="icon" onClick={() => void access.logout()} title="Cerrar sesión" aria-label="Cerrar sesión">
            <LogOut size={16} />
          </button>
          <button type="button" className="icon" onClick={() => setPage('Perfil')} title="Ajustes">
            <Settings size={17} />
          </button>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <button type="button" className="icon menu-toggle" aria-label="Abrir menú" onClick={() => setDrawer(true)}>
            <Menu />
          </button>
          <div className="crumb">
            Análisis <span>/</span> <b>{page}</b>
          </div>
          <div className="top-actions">
            <div className="mode-switch" role="group" aria-label="Fuente de datos">
              <button type="button" className={viewMode === 'demo' ? 'on' : ''} onClick={() => void changeViewMode('demo')}>
                Demo
              </button>
              <button type="button" className={viewMode === 'real' ? 'on' : ''} onClick={() => void changeViewMode('real')}>
                Reales
              </button>
            </div>
            <span className={`demo-pill ${realPage ? 'real-pill' : ''}`}>
              <i /> {realPage ? 'DATOS REALES' : viewMode === 'real' ? 'REGISTRO LOCAL' : dataSource === 'demo' ? 'DATOS DE DEMOSTRACIÓN' : 'DATASET LOCAL'}
            </span>
            <button type="button" className="icon" title="Actualizar caché local" onClick={() => void refreshFixtures()}>
              <RefreshCw size={17} />
            </button>
            <button type="button" className="icon" title="Configuración" onClick={() => setPage('Perfil')}>
              <Settings size={18} />
            </button>
          </div>
        </header>

        <div className="content">
          <aside className="independence-note">
            <b>Proyecto independiente de aprendizaje</b>
            <span>
              No está afiliado ni respaldado por BetPractice o Tano. No es un servicio de apuestas.{' '}
              {viewMode === 'real'
                ? 'Modo DATOS REALES: partidos, estados, cuotas y estadísticas provienen de API-Football a través del backend del Escáner; lo que no puede calcularse se marca como no disponible.'
                : 'Modo DATOS DE DEMOSTRACIÓN: equipos, cuotas y eventos en vivo son simulados y no corresponden a partidos reales.'}
            </span>
          </aside>

          <div className="page-heading">
            <div>
              <div className="eyebrow">
                CENTRO DE DATOS <span>•</span> {dateDisplay}
              </div>
              <h1>{pageHeading}</h1>
              <p>{pageDescription}</p>
            </div>
            <div className="date-nav">
              <button type="button" className="icon" onClick={() => setSelectedDate(d => shiftLocalDateKey(d, -1))} title="Día anterior">
                <ChevronLeft size={17} />
              </button>
              <button
                type="button"
                className="btn secondary"
                onClick={() => setSelectedDate(shiftLocalDateKey(toLocalDateKey(new Date()), -1))}
              >
                Ayer
              </button>
              <input type="date" aria-label="Seleccionar fecha" value={selectedDate} onChange={e => e.target.value && setSelectedDate(e.target.value)} />
              <button type="button" className="btn secondary" onClick={() => setSelectedDate(toLocalDateKey(new Date()))}>
                Hoy
              </button>
              <button
                type="button"
                className="btn secondary"
                onClick={() => setSelectedDate(shiftLocalDateKey(toLocalDateKey(new Date()), 1))}
              >
                Mañana
              </button>
              <button type="button" className="icon" onClick={() => setSelectedDate(d => shiftLocalDateKey(d, 1))} title="Día siguiente">
                <ChevronRight size={17} />
              </button>
              <button type="button" className="btn secondary" onClick={() => void refreshFixtures()}>
                <RefreshCw size={14} /> Actualizar
              </button>
            </div>
          </div>

          {!realPage && page === 'En vivo' && (
            <LiveControls
              min={liveMin}
              max={liveMax}
              setMin={setLiveMin}
              setMax={setLiveMax}
              xg={liveXg}
              setXg={setLiveXg}
              sot={liveSot}
              setSot={setLiveSot}
              box={liveBox}
              setBox={setLiveBox}
              corners={liveCorners}
              setCorners={setLiveCorners}
              onlyZeroZero={liveOnlyZeroZero}
              setOnlyZeroZero={setLiveOnlyZeroZero}
              mode={liveMode}
              setMode={setLiveMode}
              auto={liveAuto}
              setAuto={v => {
                setLiveAuto(v);
                setLiveAutoUntil(v ? Date.now() + liveDuration * 60_000 : 0);
              }}
              interval={liveInterval}
              setInterval={setLiveInterval}
              duration={liveDuration}
              setDuration={v => {
                setLiveDuration(v);
                if (liveAuto) setLiveAutoUntil(Date.now() + v * 60_000);
              }}
              onSimulateTick={() => simulateLiveStep(false)}
              onResetLive={() => void resetLiveDemo()}
            />
          )}

          {realPage && (
            <RealDataView
              key={realDataVersion}
              page={page}
              date={selectedDate}
              search={search}
              setSearch={setSearch}
              league={league}
              setLeague={setLeague}
              onTrack={bet => void saveRealBet(bet)}
              notify={notify}
            />
          )}

          {page === 'Gestión de accesos' && access.me.is_admin && <AccessAdmin apiBase={REAL_API_BASE} />}

          {page === 'Perfil' && (
            <section className="panel mode-panel">
              <h2>Fuente de datos</h2>
              <p className="muted">
                Demostración: datos sintéticos locales, sin red. Reales: agenda, estado en vivo, cuotas y estadísticas desde{' '}
                {REAL_API_BASE.replace(/^https?:\/\//, '')} (la clave del proveedor vive solo en el backend). Nunca se mezclan.
              </p>
              <div className="chip-row">
                <button type="button" className={`chip ${viewMode === 'demo' ? 'selected' : ''}`} onClick={() => void changeViewMode('demo')}>
                  Datos de demostración
                </button>
                <button type="button" className={`chip ${viewMode === 'real' ? 'selected' : ''}`} onClick={() => void changeViewMode('real')}>
                  Datos reales (API-Football vía backend)
                </button>
              </div>
            </section>
          )}

          {page === 'Perfil' && (
            <ProfilePage
              profile={profile}
              setProfile={setProfile}
              profiles={profiles}
              profileTab={profileTab}
              setProfileTab={setProfileTab}
              onSave={() => void saveProfile()}
              onActivate={p => void activateProfile(p)}
              onNew={name => void addProfile(name)}
              onDelete={name => void removeProfile(name)}
              onExport={() => void exportBackup()}
              onImport={file => void importBackup(file)}
              onImportDataset={(kind, file) => void importDataset(kind, file)}
              onRestoreDemo={() => void restoreDemoDataset()}
              dataSource={dataSource}
              fixturesCount={fixtures.length}
              historyCount={historicalMatches.length}
              newProfile={newProfile}
              setNewProfile={setNewProfile}
              profileNameDraft={profileNameDraft}
              setProfileNameDraft={setProfileNameDraft}
              toggle={toggleInProfile}
              leagues={allLeagues}
            />
          )}

          {page === 'Presets' && (
            <PresetPage
              presets={presets}
              presetName={presetName}
              setPresetName={setPresetName}
              editingPreset={editingPreset}
              onCancelEdit={() => {
                setEditingPreset(null);
                setPresetName('');
              }}
              onSave={() => void savePreset()}
              onApply={applyPreset}
              onEdit={editPreset}
              onDelete={name => void deletePreset(name)}
            />
          )}

          {!realPage && page === 'Estadísticas' && <StatsDashboard fixtures={pageFixtures} history={historicalMatches} dataSource={dataSource} />}

          {page === 'Mis partidos' && (
            <MyMatchesPanel
              bets={bets}
              fixtures={fixtures}
              onStatus={(i, status) => void updateBet(i, status)}
              onRemove={i => void removeBet(i)}
            />
          )}

          {!realPage && page === 'Mercados' && (
            <section className="panel catalog-panel">
              <div className="market-browser">
                <div className="market-categories">
                  {['Mis mercados', 'Populares', 'Equipo', 'Goles', 'Marcador', 'Corners', 'Resultado', 'Minuto de gol', 'Todos'].map(c => (
                    <button
                      type="button"
                      className={marketCategory === c ? 'chosen' : ''}
                      key={c}
                      onClick={() => setMarketCategory(c)}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                <div className="searchbox">
                  <Search size={16} />
                  <input placeholder="Buscar mercado..." value={marketSearch} onChange={e => setMarketSearch(e.target.value)} />
                </div>
              </div>

              <div className="catalog-chips">
                {markets
                  .filter(
                    m =>
                      (marketCategory === 'Todos'
                        ? true
                        : marketCategory === 'Mis mercados'
                          ? profile.favorites.markets.includes(m.id)
                          : marketCategory === 'Populares'
                            ? popularMarketIds.includes(m.id)
                            : m.category.toLowerCase() === marketCategory.toLowerCase()) &&
                      m.label.toLowerCase().includes(marketSearch.toLowerCase()),
                  )
                  .map(m => {
                    const chosen = selectedMarkets.includes(m.id);
                    return (
                      <button
                        type="button"
                        className={`chip ${chosen ? 'selected' : ''}`}
                        key={m.id}
                        onClick={() =>
                          toggleSelection(selectedMarkets, setSelectedMarkets, m.id, 10, () =>
                            notify('Máximo 10 mercados simultáneos en la tabla', 'error'),
                          )
                        }
                      >
                        {chosen ? '✓ ' : ''}
                        {m.label}
                      </button>
                    );
                  })}
              </div>

              <div className="catalog-note">
                <span>
                  Elegidos: <b>{selectedMarkets.length} / 10</b>. Activa o quita mercados aquí; todos se reflejan como columnas en
                  la tabla inferior y en Pre partido.
                </span>
              </div>
            </section>
          )}

          {!realPage && page === 'Pre partido' && (
            <div className="country-row">
              <button
                type="button"
                className={`country-chip ${country === 'Todas' ? 'selected' : ''}`}
                onClick={() => handleCountryChange('Todas')}
              >
                Todas <b>{pageFixtures.length}</b>
              </button>
              {countries.map(c => (
                <button
                  type="button"
                  key={c}
                  className={`country-chip ${country === c ? 'selected' : ''}`}
                  onClick={() => handleCountryChange(c)}
                >
                  {c} <b>{pageFixtures.filter(f => f.country === c).length}</b>
                </button>
              ))}
              <button type="button" className={`country-chip ${onlyFav ? 'selected' : ''}`} onClick={() => setOnlyFav(!onlyFav)}>
                <Heart size={13} /> Favoritos
              </button>
              <button
                type="button"
                className={`country-chip ${onlyProfileLeagues ? 'selected' : ''}`}
                onClick={() => setOnlyProfileLeagues(!onlyProfileLeagues)}
                title="Cuando está activo, muestra solo las ligas marcadas en Perfil → Favoritos"
              >
                Ligas del perfil <b>{profile.favorites.leagues.length}</b>
              </button>
            </div>
          )}

          {showStandardTable && (
            <div className={`analysis-layout ${page === 'En vivo' ? 'live-layout' : ''}`}>
              {page === 'Pre partido' && (
                <aside className="filters-panel">
                  <div className="filters-head">
                    <b>Configurar análisis</b>
                    <button
                      type="button"
                      className="text-btn"
                      onClick={() => {
                        setCountry('Todas');
                        setLeague('Todas');
                        setSearch('');
                        setSelectedMarkets(profile.favorites.markets);
                        setSelectedStats(profile.favorites.statistics);
                        setSelectedStreaks(profile.favorites.streaks);
                        setMinValue(0);
                        setOnlyFav(false);
                        setOnlyProfileLeagues(true);
                        setRanges(createEmptyRanges());
                      }}
                    >
                      Limpiar todo
                    </button>
                  </div>

                  <label className="panel-search">
                    <Search size={14} />
                    <input placeholder="Buscar equipo o liga" value={search} onChange={e => setSearch(e.target.value)} />
                  </label>

                  <details open>
                    <summary>
                      Ligas <span>{league === 'Todas' ? `${countryLeagues.length} disp.` : '1 sel.'}</span>
                      <ChevronDown size={14} />
                    </summary>
                    <div className="filter-list">
                      <label>
                        <input type="radio" checked={league === 'Todas'} onChange={() => setLeague('Todas')} /> Todas las ligas
                      </label>
                      {countryLeagues.map(l => (
                        <label key={l}>
                          <input type="radio" checked={league === l} onChange={() => setLeague(l)} />
                          {l}
                        </label>
                      ))}
                    </div>
                  </details>

                  <details open>
                    <summary>
                      Mercados <span>{selectedMarkets.length}/10</span>
                      <ChevronDown size={14} />
                    </summary>
                    <div className="filter-list">
                      <select value={marketCategory} onChange={e => setMarketCategory(e.target.value)}>
                        {['Mis mercados', 'Populares', 'Equipo', 'Goles', 'Marcador', 'Corners', 'Resultado', 'Minuto de gol', 'Todos'].map(
                          c => (
                            <option key={c}>{c}</option>
                          ),
                        )}
                      </select>
                      {markets
                        .filter(m =>
                          marketCategory === 'Todos'
                            ? true
                            : marketCategory === 'Mis mercados'
                              ? profile.favorites.markets.includes(m.id)
                              : marketCategory === 'Populares'
                                ? popularMarketIds.includes(m.id)
                                : m.category.toLowerCase() === marketCategory.toLowerCase(),
                        )
                        .slice(0, 12)
                        .map(m => (
                          <label key={m.id}>
                            <input
                              type="checkbox"
                              checked={selectedMarkets.includes(m.id)}
                              onChange={() =>
                                toggleSelection(selectedMarkets, setSelectedMarkets, m.id, 10, () =>
                                  notify('Máximo 10 mercados simultáneos', 'error'),
                                )
                              }
                            />
                            {m.label}
                          </label>
                        ))}
                      <button type="button" className="text-btn" onClick={() => setPage('Mercados')}>
                        Explorar todos los mercados ({markets.length})
                      </button>
                    </div>
                  </details>

                  <details>
                    <summary>
                      Estadísticas <span>{selectedStats.length}/3</span>
                      <ChevronDown size={14} />
                    </summary>
                    <div className="filter-list">
                      {statisticDefinitions.map(s => (
                        <label key={s.id}>
                          <input
                            type="checkbox"
                            checked={selectedStats.includes(s.id)}
                            onChange={() =>
                              toggleSelection(selectedStats, setSelectedStats, s.id, 3, () =>
                                notify('Máximo 3 estadísticas simultáneas', 'error'),
                              )
                            }
                          />
                          {s.label}
                        </label>
                      ))}
                    </div>
                  </details>

                  <details>
                    <summary>
                      Rachas <span>{selectedStreaks.length}/3</span>
                      <ChevronDown size={14} />
                    </summary>
                    <div className="filter-list">
                      {streakDefinitions.slice(0, 18).map(s => (
                        <label key={s.id}>
                          <input
                            type="checkbox"
                            checked={selectedStreaks.includes(s.id)}
                            onChange={() =>
                              toggleSelection(selectedStreaks, setSelectedStreaks, s.id, 3, () =>
                                notify('Máximo 3 rachas simultáneas', 'error'),
                              )
                            }
                          />
                          {s.label}
                        </label>
                      ))}
                    </div>
                  </details>

                  <label className="sidebar-select">
                    Casa de apuestas
                    <select value={bookmaker} onChange={e => setBookmaker(e.target.value)}>
                      {availableBookmakers.map(b => (
                        <option key={b} value={b}>
                          {b === 'best' ? 'Mejor cuota' : b}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="sidebar-select">
                    Ordenar por
                    <select value={sort} onChange={e => setSort(e.target.value)}>
                      {['Hora', 'Liga', 'PPG local', 'PPG visitante'].map(x => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>

                  <div className="sidebar-bottom-actions">
                    <button type="button" className="btn secondary full" onClick={() => setDialog('filters')}>
                      <SlidersHorizontal size={14} /> Añadir filtros
                    </button>
                    <button type="button" className="btn secondary full" onClick={() => setPage('Perfil')}>
                      Cambiar perfil · {profile.name}
                    </button>
                  </div>
                </aside>
              )}

              <section className="results-column">
                <div className="summary-grid compact">
                  <div className="summary-card">
                    <span>PARTIDOS EN VISTA</span>
                    <strong>{visibleMatches.length}</strong>
                    <small>{new Set(visibleMatches.map(f => f.league)).size} competiciones</small>
                  </div>
                  <div className="summary-card">
                    <span>VALOR POSITIVO</span>
                    <strong className="green-text">{positiveCount}</strong>
                    <small>Contra la cuota justa</small>
                  </div>
                  <div className="summary-card">
                    <span>FAVORITOS</span>
                    <strong>{favoriteIds.length}</strong>
                    <small>En este dispositivo</small>
                  </div>
                  <div className="summary-card">
                    <span>CACHÉ</span>
                    <strong className="cache-time">
                      {updatedAt ? new Date(updatedAt).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }) : 'Seed'}
                    </strong>
                    <small>{dataSource === 'demo' ? 'Modo demostración' : 'Dataset importado'}</small>
                  </div>
                </div>

                <div className="panel filters">
                  <div className="searchbox">
                    <Search size={16} />
                    <input placeholder="Buscar equipo..." value={search} onChange={e => setSearch(e.target.value)} />
                    {search && (
                      <button type="button" className="icon" aria-label="Limpiar búsqueda" onClick={() => setSearch('')}>
                        <X size={14} />
                      </button>
                    )}
                  </div>
                  <label className="min-value">
                    Valor mín.{' '}
                    <input
                      type="number"
                      min={-100}
                      max={100}
                      value={minValue}
                      onChange={e => setMinValue(Number.isFinite(Number(e.target.value)) ? Number(e.target.value) : 0)}
                    />
                    <span>%</span>
                  </label>
                  <label className="sidebar-select compact-select">
                    Competición
                    <select value={league} onChange={e => setLeague(e.target.value)}>
                      <option value="Todas">Todas</option>
                      {countryLeagues.map(l => (
                        <option key={l} value={l}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </label>
                  {page !== 'Cuotas' && (
                    <label className="sidebar-select compact-select">
                      Casa
                      <select value={bookmaker} onChange={e => setBookmaker(e.target.value)}>
                        {availableBookmakers.map(b => (
                          <option key={b} value={b}>
                            {b === 'best' ? 'Mejor cuota' : b}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <button type="button" className="btn secondary" onClick={() => setDialog('filters')}>
                    <SlidersHorizontal size={14} /> Filtros
                  </button>
                </div>

                {page === 'Mercados' && selectedMarkets.length > 0 && (
                  <div className="market-tabs" aria-label="Mercados seleccionados en tabla">
                    {selectedMarkets.map(id => (
                      <button
                        type="button"
                        className="chosen"
                        key={id}
                        title="Clic para quitar de la tabla"
                        onClick={() => setSelectedMarkets(prev => prev.filter(x => x !== id))}
                      >
                        ✓ {marketById(id)?.label ?? id} ×
                      </button>
                    ))}
                  </div>
                )}

                {page === 'Cuotas' && (
                  <div className="market-tabs" aria-label="Mercado a comparar en casas">
                    {markets
                      .filter(m => selectedMarkets.includes(m.id) || popularMarketIds.includes(m.id))
                      .slice(0, 16)
                      .map(m => (
                        <button
                          type="button"
                          className={focusedOddsMarket === m.id ? 'chosen' : ''}
                          key={m.id}
                          onClick={() => setFocusedOddsMarket(m.id)}
                        >
                          {m.label}
                        </button>
                      ))}
                  </div>
                )}

                <div className="table-wrap">
                  <div className="table-head">
                    <div>
                      <h2>
                        {page === 'Favoritos'
                          ? 'Partidos favoritos'
                          : page === 'En vivo'
                            ? 'Simulación en juego (datos ficticios)'
                            : page === 'Cuotas'
                              ? `Comparador · ${marketById(focusedOddsMarket)?.label ?? focusedOddsMarket}`
                              : page === 'Mercados'
                                ? `Mercados activos (${selectedMarkets.length})`
                                : `Pre partido · ${profile.name}`}
                      </h2>
                      <span>
                        {visibleMatches.length} partidos en {new Set(visibleMatches.map(f => f.league)).size} ligas de{' '}
                        {new Set(fixtures.map(f => f.league)).size} totales
                      </span>
                    </div>
                    <button
                      type="button"
                      className="icon"
                      title={`Ordenar (${sort})`}
                      onClick={() => setSort(sort === 'Hora' ? 'Liga' : 'Hora')}
                    >
                      <ArrowDownUp size={17} />
                    </button>
                  </div>

                  {page === 'Cuotas' ? (
                    <OddsComparatorTable
                      fixtures={visibleMatches}
                      marketId={focusedOddsMarket}
                      history={historicalMatches}
                      profile={profile}
                      favoriteIds={favoriteIds}
                      metricsByFixture={metricsByFixture}
                      onToggleFavorite={id => void toggleFavorite(id)}
                      onOpenSample={f => openRowAction('sample', f)}
                      onOpenOdds={f => openRowAction('odds', f)}
                      onOpenTrack={f => openRowAction('track', f)}
                    />
                  ) : (
                    <div className="table-scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>COMPETICIÓN / HORA</th>
                            <th>PARTIDO · PPG</th>
                            {selectedMarkets.map(id => (
                              <th key={id} colSpan={3}>
                                {marketById(id)?.label ?? id}
                              </th>
                            ))}
                            {selectedStats.map(id => (
                              <th key={id} colSpan={3}>
                                {statisticDefinitions.find(x => x.id === id)?.label} · L/V/AVG
                              </th>
                            ))}
                            {selectedStreaks.map(id => (
                              <th key={id} colSpan={2}>
                                RACHA · {streakLabel(id)}
                              </th>
                            ))}
                            <th>ACCIONES</th>
                          </tr>
                          <tr>
                            <th />
                            <th />
                            {selectedMarkets.map(id => (
                              <SubHeaders key={id} labels={['JUSTA', 'CASA', 'VALOR']} />
                            ))}
                            {selectedStats.map(id => (
                              <SubHeaders key={id} labels={['L', 'V', 'AVG']} />
                            ))}
                            {selectedStreaks.map(id => (
                              <SubHeaders key={id} labels={['L', 'V']} />
                            ))}
                            <th />
                          </tr>
                        </thead>
                        <tbody>
                          {visibleMatches.map(f => (
                            <FixtureRow
                              key={f.id}
                              fixture={f}
                              history={historicalMatches}
                              profile={profile}
                              markets={selectedMarkets}
                              stats={selectedStats}
                              streaks={selectedStreaks}
                              bookmaker={bookmaker}
                              fixtureMetrics={metricsByFixture.get(f.id)}
                              favorite={favoriteIds.includes(f.id)}
                              onFavorite={() => void toggleFavorite(f.id)}
                              onSample={() => openRowAction('sample', f)}
                              onOdds={() => openRowAction('odds', f)}
                              onTrack={() => openRowAction('track', f)}
                            />
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {!visibleMatches.length && (
                    <div className="empty">
                      <Search />
                      <b>No hay partidos para esos filtros</b>
                      <span>
                        Cambia la fecha, reduce el valor mínimo ({minValue}%) o amplía las competiciones seleccionadas.
                      </span>
                    </div>
                  )}

                  <div className="table-foot">
                    <span>
                      {visibleMatches.length} partidos · perfil {profile.name}
                    </span>
                    <span>
                      <i className="green-dot" /> Cuota justa = 1 / frecuencia histórica de muestra deduplicada
                    </span>
                  </div>
                </div>

                <p className="disclaimer">
                  {dataSource === 'demo'
                    ? 'Datos de demostración inventados para aprendizaje. Las cuotas y estadísticas no corresponden a eventos reales.'
                    : 'Mostrando dataset importado localmente por el usuario en este navegador.'}
                </p>
              </section>
            </div>
          )}
        </div>
      </main>

      {drawer && <button type="button" className="scrim" onClick={() => setDrawer(false)} aria-label="Cerrar menú" />}

      {dialog && (
        <AnalysisDialog
          type={dialog}
          fixture={dialogFixture}
          history={historicalMatches}
          profile={profile}
          marketIds={page === 'Cuotas' ? [focusedOddsMarket, ...selectedMarkets.filter(x => x !== focusedOddsMarket)] : selectedMarkets}
          statIds={selectedStats}
          streakIds={selectedStreaks}
          ranges={ranges}
          setRanges={setRanges}
          bookmaker={bookmaker}
          onClose={() => setDialog(null)}
          onSaveTrack={payload => void saveTrackedBet(payload)}
        />
      )}

      {toast && (
        <div className={`toast ${toast.kind === 'error' ? 'error' : ''}`} role="status">
          {toast.kind === 'error' ? '!' : '✓'} &nbsp;{toast.message}
        </div>
      )}
    </div>
  );
}

function toggleSelection(list: string[], setter: (x: string[]) => void, id: string, max: number, onLimit?: () => void) {
  if (list.includes(id)) {
    setter(list.filter(x => x !== id));
    return;
  }
  if (list.length >= max) {
    onLimit?.();
    return;
  }
  setter([...list, id]);
}

function SubHeaders({ labels }: { labels: string[] }) {
  return (
    <>
      {labels.map(x => (
        <th className="subhead" key={x}>
          {x}
        </th>
      ))}
    </>
  );
}

function FixtureRow({
  fixture: f,
  history,
  profile,
  markets: marketIds,
  stats: statIds,
  streaks: streakIds,
  bookmaker,
  fixtureMetrics,
  favorite,
  onFavorite,
  onSample,
  onOdds,
  onTrack,
}: {
  fixture: Fixture;
  history: HistoricalMatch[];
  profile: AnalysisProfile;
  markets: string[];
  stats: string[];
  streaks: string[];
  bookmaker: string;
  fixtureMetrics?: Record<string, Metric>;
  favorite: boolean;
  onFavorite: () => void;
  onSample: () => void;
  onOdds: () => void;
  onTrack: () => void;
}) {
  const hppg = ppg(history, f, f.home, profile.ppg.homeAs, 'current').ppg;
  const vppg = ppg(history, f, f.away, profile.ppg.awayAs, 'current').ppg;

  return (
    <tr>
      <td>
        <b className="league-cell">{f.league}</b>
        <small>
          {f.country} · {new Date(f.kickoff).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}
        </small>
        {f.live && (
          <span className="live-label">
            ● {f.live.minute}&apos; · {f.live.home}-{f.live.away} (sim.)
          </span>
        )}
      </td>
      <td>
        <div className="teams">
          <b>
            {f.home} <span>vs</span> {f.away}
          </b>
          <small>
            PPG {hppg?.toFixed(2) ?? '—'} <span>·</span> {vppg?.toFixed(2) ?? '—'}
          </small>
        </div>
      </td>
      {marketIds.map(id => {
        const x = fixtureMetrics?.[id] ?? getMetric(f, id, profile, bookmaker, history);
        return <MetricCells key={id} metric={x} />;
      })}
      {statIds.map(id => {
        const a = averageStatistic(history, f, f.home, profile.statistics.homeAs, profile.statistics.season, id);
        const b = averageStatistic(history, f, f.away, profile.statistics.awayAs, profile.statistics.season, id);
        return (
          <React.Fragment key={id}>
            <td>{a.average?.toFixed(1) ?? '—'}</td>
            <td>{b.average?.toFixed(1) ?? '—'}</td>
            <td>
              {a.average == null || b.average == null ? '—' : ((a.average + b.average) / 2).toFixed(1)}
              <small className="cell-sample">
                n {a.n}/{b.n}
              </small>
            </td>
          </React.Fragment>
        );
      })}
      {streakIds.map(id => (
        <React.Fragment key={id}>
          <td>{streakLength(history, f, f.home, id, profile.streaks.homeAs, profile.streaks.season)}</td>
          <td>{streakLength(history, f, f.away, id, profile.streaks.awayAs, profile.streaks.season)}</td>
        </React.Fragment>
      ))}
      <td>
        <div className="row-actions">
          <button
            type="button"
            className={`icon star-button ${favorite ? 'is-fav' : ''}`}
            onClick={onFavorite}
            title={favorite ? 'Quitar de favoritos' : 'Guardar en favoritos'}
          >
            <Star size={15} fill={favorite ? 'currentColor' : 'none'} />
          </button>
          <button type="button" className="icon" onClick={onSample} title="Ver muestra histórica">
            n
          </button>
          <button type="button" className="icon" onClick={onOdds} title="Cuotas de todas las casas">
            ↗
          </button>
          <button type="button" className="icon tracked" onClick={onTrack} title="Seguir en Mis partidos">
            <Bookmark size={15} />
          </button>
        </div>
      </td>
    </tr>
  );
}

function MetricCells({ metric: m }: { metric: Metric }) {
  return (
    <>
      <td>
        {oddsLabel(m.fair)}
        <small className="cell-sample">n={m.n}</small>
      </td>
      <td>{oddsLabel(m.book)}</td>
      <td>
        <span className={`value ${m.value == null ? '' : m.value >= 0 ? 'positive' : 'negative'}`}>{valueLabel(m.value)}</span>
      </td>
    </>
  );
}
