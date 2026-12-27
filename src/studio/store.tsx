// Estado persistente del Studio (IndexedDB, solo en este navegador).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { getValue, safeSetValue } from '../storage';
import type { Bet, BetStatus } from '../domain';
import { DEFAULT_MARKETS, DEFAULT_PROFILE, type BacktestSystem, type RealOddsProfile } from './engine';
import type { StudioFixture } from './data';
import { STANDARD_CRITERIA, type CriteriaSet, type SubSample } from './prematch';
import { seedPresets } from './filters';
import { PresetChanged, isPrivatePreset, keepPrivateOrigins, privateApi, resolvePrivate, splitPresets, type PrivateAnswer } from './privatePresets';
import { addSelection, manualOrigin, mergeDuplicates, type FavOrigin } from './favorites';
import type { CycleCounts } from './favCycle';
import { diffLists, favoritesApi, fixtureKey, isEmpty, joinChanges, mergeWithServer, refused, teamKey, type FavChanges, type ServerFavorites } from './favSync';

export type Range = { min: number | null; max: number | null };
/** Perfil del usuario: reúne las muestras de cuota justa, PPG, estadísticas y rachas, los criterios y sus favoritos. */
export type UserProfile = {
  id: string;
  name: string;
  realId: string;
  ppgSplit: boolean;
  stats: SubSample;
  streaks: SubSample;
  criteriaId: string;
  favLeagues: number[];
  favMarkets: string[];
  favStats: string[];
  favStreaks: string[];
  favBooks: string[];
};
export const DEFAULT_USER_PROFILE: UserProfile = {
  id: 'principal', name: 'PRINCIPAL', realId: DEFAULT_PROFILE.id, ppgSplit: false,
  stats: { sample: 'current_last', homeAs: 'both', awayAs: 'both' }, streaks: { sample: 'current_last', homeAs: 'both', awayAs: 'both' },
  criteriaId: STANDARD_CRITERIA.id, favLeagues: [], favMarkets: ['ht_over05'], favStats: [], favStreaks: [], favBooks: [],
};

export type StatFilter = { id: string; marketId: string; side: 'avg' | 'home' | 'away'; min: number };
export type CouponPreset = {
  id: string;
  name: string;
  markets: string[];
  leagues: number[];
  statFilters: StatFilter[];
  minValue: number | null;
  sort: SortKey;
  createdAt: string;
  stats?: string[];
  streaks?: string[];
  book?: string;
  hideNoOdds?: boolean;
  ranges?: Record<string, Range>;
  allCriteria?: boolean;
  /** Controles del catálogo que activa el preset (los rangos pueden quedar vacíos). */
  active?: string[];
  /** Selector «Llega a su racha máxima» por racha. */
  atMax?: Record<string, 'none' | 'home' | 'away' | 'any'>;
  /** Conjunto de criterios que usa el preset (p. ej. los siete del Escáner). */
  criteriaId?: string;
  /** Inicial (7 CRITERIOS, RACHA SIN GOL HT 2+): se puede modificar, guardar y renombrar; no borrar. */
  builtin?: boolean;
  /** Papel fijo del preset (p. ej. «sniper-params» = PARÁMETROS SNIPER), independiente de su nombre. */
  role?: 'sniper-params';
  /** Copia de un preset privado (true) o preset propio de una sesión sin permiso (false). Ver privatePresets.ts. */
  private?: boolean;
  /** Universo de las rachas y de la muestra HT por equipo. Ausente = período del perfil. */
  streakUniverse?: 'profile' | 'competition';
};
export type SortKey = 'time' | 'prob' | 'value' | 'league' | 'ppg_home' | 'ppg_away' | 'fair' | 'book' | 'crit_avg' | 'crit_min' | 'scanner';
export type FavTeam = { id: number; name: string; logo: string | null; leagueId: number | null; season: number | null; league: string | null };
export type StudioSettings = {
  markets: string[];
  activeProfileId: string;
  pageSize: number;
  showPpg: boolean;
  showBook: boolean;
  showValue: boolean;
  favoriteLeagues: number[];
  oddsAutoLoad: boolean;
  userProfiles: UserProfile[];
  activeUserId: string;
  criteriaSets: CriteriaSet[];
  /** Último preset cargado en «1 GOL PRIMER TIEMPO». */
  activePresetId?: string;
};

export const DEFAULT_SETTINGS: StudioSettings = {
  markets: DEFAULT_MARKETS, activeProfileId: DEFAULT_PROFILE.id, pageSize: 40, showPpg: true, showBook: true, showValue: true,
  favoriteLeagues: [], oddsAutoLoad: false,
  userProfiles: [DEFAULT_USER_PROFILE], activeUserId: DEFAULT_USER_PROFILE.id, criteriaSets: [STANDARD_CRITERIA],
};

type StudioData = {
  ready: boolean;
  /** La sesión puede usar los presets privados (lo decide el backend) y ya se consultó. */
  privateAllowed: boolean;
  privateReady: boolean;
  settings: StudioSettings;
  profiles: RealOddsProfile[];
  presets: CouponPreset[];
  systems: BacktestSystem[];
  favFixtures: StudioFixture[];
  favTeams: FavTeam[];
  bets: Bet[];
};

type StudioApi = StudioData & {
  profile: RealOddsProfile;
  user: UserProfile;
  criteria: CriteriaSet | null;
  updateSettings: (patch: Partial<StudioSettings>) => void;
  saveProfiles: (profiles: RealOddsProfile[]) => void;
  savePresets: (presets: CouponPreset[]) => void;
  saveSystems: (systems: BacktestSystem[]) => void;
  toggleFavFixture: (fx: StudioFixture) => void;
  /** Guarda el partido con su estrategia; si ya era favorito, suma la estrategia. */
  selectFavFixture: (fx: StudioFixture, origin: FavOrigin) => void;
  updateFavFixtures: (change: (list: StudioFixture[]) => StudioFixture[]) => void;
  toggleFavTeam: (team: FavTeam) => void;
  addBet: (bet: Bet) => void;
  setBetStatus: (index: number, status: BetStatus) => void;
  removeBet: (index: number) => void;
  replaceAll: (data: Partial<StudioData>) => Promise<void>;
  /** Trae la lista de favoritos del servidor y sube lo que falte (no consulta API-Football). */
  syncFavorites: () => void;
  /** Ciclo actual del historial de favoritos; null si esta cuenta no lo lleva en el servidor. */
  favCycle: CycleCounts | null;
  notify: (message: string, kind?: 'ok' | 'error') => void;
  toast: { message: string; kind: 'ok' | 'error' } | null;
};

const Ctx = createContext<StudioApi | null>(null);

export function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export function StudioProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<StudioData>({
    ready: false, privateAllowed: false, privateReady: false, settings: DEFAULT_SETTINGS, profiles: [DEFAULT_PROFILE], presets: [], systems: [], favFixtures: [], favTeams: [], bets: [],
  });
  const [toast, setToast] = useState<StudioApi['toast']>(null);
  /** Presets privados que ya estaban en este navegador: se conservan guardados tal cual, sin mostrarse. */
  const held = useRef<CouponPreset[]>([]);
  /** Copia privada compartida: versión en pantalla y guardados en curso (se hacen de a uno). */
  const shared = useRef({ allowed: false, version: 0, saving: 0, ids: new Set<string>(), queue: Promise.resolve() as Promise<unknown> });

  const notify = useCallback((message: string, kind: 'ok' | 'error' = 'ok') => {
    setToast({ message, kind });
    window.setTimeout(() => setToast(t => (t?.message === message ? null : t)), 3200);
  }, []);

  // ---------- Favoritos en el servidor (ver favSync.ts) ----------
  // Una sola fila de envíos; los cambios que no llegaron se reintentan en la próxima sincronización.
  const latest = useRef(data);
  latest.current = data;
  const [favCycle, setFavCycle] = useState<CycleCounts | null>(null);
  const showCycle = useCallback((c: CycleCounts | null | undefined) => setFavCycle(old => (JSON.stringify(old) === JSON.stringify(c ?? null) ? old : c ?? null)), []);
  const favs = useRef({ enabled: false, pending: { upserts: [], removes: [] } as FavChanges, queue: Promise.resolve(), seq: 0, pulling: false, last: 0, warned: false });
  const showServer = useCallback((fixtures: StudioFixture[], teams: FavTeam[], only?: { fixtures: StudioFixture[]; teams: FavTeam[] }) => {
    let shown = false;
    setData(d => {
      if (only && (d.favFixtures !== only.fixtures || d.favTeams !== only.teams)) return d; // cambió mientras tanto: se une la próxima vez
      shown = true;
      return { ...d, favFixtures: fixtures, favTeams: teams };
    });
    if (only && !shown) return;
    void safeSetValue('favorites', 'realFixtures', fixtures);
    void safeSetValue('favorites', 'teams', teams);
  }, []);
  const flushFavs = useCallback(() => {
    const f = favs.current;
    f.queue = f.queue.then(async () => {
      if (!f.enabled || isEmpty(f.pending)) return;
      const batch = f.pending;
      f.pending = { upserts: [], removes: [] };
      const seq = ++f.seq;
      try {
        const server = await favoritesApi.send(batch);
        f.warned = false;
        showCycle(server.cycle);
        const late = refused(batch, server);
        if (late) notify(late === 1 ? 'Ese partido ya está liquidado: quedó en el historial de Favoritos.' : `${late} partidos ya están liquidados: quedaron en el historial de Favoritos.`);
        if (server.enabled && seq === f.seq && isEmpty(f.pending)) showServer(server.fixtures, server.teams);
      } catch {
        f.pending = joinChanges(batch, f.pending);
        if (!f.warned) { f.warned = true; notify('No se pudo guardar el cambio de favoritos en el servidor: queda en este navegador y se reintenta solo.', 'error'); }
      }
    });
  }, [notify, showCycle, showServer]);
  const queueFavs = useCallback((c: FavChanges) => {
    const f = favs.current;
    if (!f.enabled || isEmpty(c)) return;
    f.pending = joinChanges(f.pending, c);
    flushFavs();
  }, [flushFavs]);
  const pullFavs = useCallback(async (force = false) => {
    const f = favs.current;
    if (f.pulling || (!force && Date.now() - f.last < 5000)) return;
    f.pulling = true; f.last = Date.now();
    try {
      if (f.enabled) flushFavs();
      await f.queue;
      const server: ServerFavorites | null = await favoritesApi.load().catch(() => null);
      if (!server) return;
      f.enabled = server.enabled;
      showCycle(server.cycle);
      if (!server.enabled || !isEmpty(f.pending)) return;
      const d = latest.current;
      const merged = mergeWithServer(server, d.favFixtures, d.favTeams);
      if (JSON.stringify([merged.fixtures, merged.teams]) !== JSON.stringify([d.favFixtures, d.favTeams])) showServer(merged.fixtures, merged.teams, { fixtures: d.favFixtures, teams: d.favTeams });
      if (!isEmpty(merged.upload)) queueFavs(merged.upload);
    } finally { f.pulling = false; }
  }, [flushFavs, queueFavs, showCycle, showServer]);
  const syncFavorites = useCallback(() => { void pullFavs(); }, [pullFavs]);
  // Al iniciar sesión (se monta con la sesión ya aprobada), al volver a la pestaña y, a la vista, cada 45 s.
  useEffect(() => {
    if (!data.ready) return;
    void pullFavs(true);
    const run = () => { if (!document.hidden) void pullFavs(); };
    const timer = window.setInterval(run, 45_000);
    window.addEventListener('focus', run);
    document.addEventListener('visibilitychange', run);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', run); document.removeEventListener('visibilitychange', run); };
  }, [data.ready, pullFavs]);

  const showPrivate = useCallback((server: PrivateAnswer, items = server.items) => {
    const old = new Set([...shared.current.ids, ...items.map(p => p.id)]);
    Object.assign(shared.current, { allowed: server.allowed, version: server.version, ids: new Set(items.map(p => p.id)) });
    setData(d => ({ ...d, privateAllowed: server.allowed, privateReady: true, presets: [...d.presets.filter(p => !isPrivatePreset(p) && !old.has(p.id)), ...items] }));
  }, []);
  const savePrivate = useCallback((items: CouponPreset[]) => {
    const s = shared.current;
    s.saving += 1;
    const job = s.queue.then(() => privateApi.save(items, s.version)).then(r => { s.version = r.version; s.ids = new Set(items.map(p => p.id)); return r; }).finally(() => { s.saving -= 1; });
    s.queue = job.catch(() => undefined);
    return job;
  }, []);

  // Lo que guarda el otro correo se ve al volver a la pestaña y, con la página a la vista, en menos de un minuto.
  useEffect(() => {
    let last = Date.now();
    const sync = async () => {
      const s = shared.current;
      if (!s.allowed || s.saving || document.hidden || Date.now() - last < 5000) return;
      last = Date.now();
      const version = s.version;
      const server = await privateApi.load().catch(() => null);
      if (!server || s.saving || s.version !== version || (server.allowed && server.version === version)) return;
      showPrivate(server);
      if (server.allowed) notify('Estrategias privadas actualizadas: se cambiaron desde otra sesión');
    };
    const run = () => void sync();
    const timer = window.setInterval(run, 45_000);
    window.addEventListener('focus', run);
    document.addEventListener('visibilitychange', run);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', run); document.removeEventListener('visibilitychange', run); };
  }, [showPrivate, notify]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      // eslint-disable-next-line prefer-const
      let [settings, profiles, presets, systems, favFixtures, favTeams, bets] = await Promise.all([
        getValue<Partial<StudioSettings>>('settings', 'studio', {}),
        getValue<RealOddsProfile[]>('settings', 'rqProfiles', []),
        getValue<CouponPreset[]>('presets', 'studio', []),
        getValue<BacktestSystem[]>('presets', 'systems', []),
        getValue<StudioFixture[]>('favorites', 'realFixtures', []),
        getValue<FavTeam[]>('favorites', 'teams', []),
        getValue<Bet[]>('myMatches', 'bets', []),
      ]);
      // Presets predeterminados: se agregan solo si faltan; nunca se sobrescriben los guardados.
      const split = splitPresets(presets);
      held.current = split.held;
      const seeded = seedPresets(split.open);
      if (seeded.changed) void safeSetValue('presets', 'studio', [...seeded.presets, ...split.held]);
      presets = seeded.presets;
      if (!alive) return;
      setData({
        ready: true, privateAllowed: false, privateReady: false,
        settings: { ...DEFAULT_SETTINGS, ...settings },
        profiles: profiles.length ? profiles : [DEFAULT_PROFILE],
        presets, systems, favFixtures: mergeDuplicates(favFixtures), favTeams, bets,
      });
      // Presets privados: solo llegan si el backend reconoce el correo verificado de la sesión.
      for (const wait of [0, 3000, 10_000]) {
        if (wait) await new Promise(done => window.setTimeout(done, wait));
        if (!alive) return;
        try {
          const server = await privateApi.load();
          const { items, upload } = resolvePrivate(server, held.current);
          if (!alive) return;
          showPrivate(server, items);
          if (upload) await savePrivate(items).catch(() => undefined); // si falla, se reintenta al volver a abrir
          return;
        } catch {
          if (alive) setData(d => ({ ...d, privateReady: true }));
        }
      }
    })();
    return () => { alive = false; };
  }, [showPrivate, savePrivate]);

  const persist = useCallback(async (store: Parameters<typeof safeSetValue>[0], key: string, value: unknown) => {
    const r = await safeSetValue(store, key, value);
    if (!r.ok) notify(`No se pudo guardar: ${r.error}`, 'error');
  }, [notify]);

  const api = useMemo<StudioApi>(() => {
    const profile = data.profiles.find(p => p.id === data.settings.activeProfileId) ?? data.profiles[0] ?? DEFAULT_PROFILE;
    const users = data.settings.userProfiles?.length ? data.settings.userProfiles : [DEFAULT_USER_PROFILE];
    const user = users.find(u => u.id === data.settings.activeUserId) ?? users[0];
    const sets = data.settings.criteriaSets?.length ? data.settings.criteriaSets : [STANDARD_CRITERIA];
    const criteria = user.criteriaId === 'none' ? null : sets.find(c => c.id === user.criteriaId) ?? sets[0];
    return {
      ...data, profile, user, criteria, toast, notify,
      syncFavorites, favCycle,
      updateSettings: patch => setData(d => {
        const settings = { ...d.settings, ...patch };
        void persist('settings', 'studio', settings);
        return { ...d, settings };
      }),
      saveProfiles: profiles => setData(d => { void persist('settings', 'rqProfiles', profiles); return { ...d, profiles }; }),
      savePresets: list => {
        if (!data.privateAllowed) {
          // Un preset propio que se llame o filtre igual que uno privado sigue siendo del usuario.
          const clash = new Set(splitPresets([...list, ...held.current]).held);
          const presets = list.map(p => (clash.has(p) ? { ...p, private: false } : p));
          void persist('presets', 'studio', [...presets, ...held.current]);
          setData(d => ({ ...d, presets }));
          return;
        }
        const before = data.presets;
        const now = splitPresets(list);
        const was = splitPresets(before);
        if (JSON.stringify(now.open) !== JSON.stringify(was.open)) void persist('presets', 'studio', [...now.open, ...held.current]);
        setData(d => ({ ...d, presets: list }));
        if (JSON.stringify(now.held) !== JSON.stringify(was.held)) {
          savePrivate(now.held).catch(async e => {
            const server = await privateApi.load().catch(() => null);
            if (server) showPrivate(server);
            else setData(d => ({ ...d, presets: [...splitPresets(d.presets).open, ...was.held] }));
            notify(e instanceof PresetChanged ? 'Otra sesión cambió las estrategias privadas antes: se cargó esa versión y tu cambio no se guardó.'
              : 'No se pudo guardar la estrategia en el servidor: no se cambió.', 'error');
          });
        }
      },
      saveSystems: systems => setData(d => { void persist('presets', 'systems', systems); return { ...d, systems }; }),
      toggleFavFixture: fx => setData(d => {
        const exists = d.favFixtures.some(f => f.id === fx.id);
        const favFixtures = exists ? d.favFixtures.filter(f => f.id !== fx.id) : addSelection(d.favFixtures, fx, manualOrigin(fx));
        void persist('favorites', 'realFixtures', favFixtures);
        queueFavs(diffLists('fixture', fixtureKey, d.favFixtures, favFixtures));
        return { ...d, favFixtures };
      }),
      selectFavFixture: (fx, origin) => setData(d => {
        const favFixtures = addSelection(d.favFixtures, fx, origin);
        void persist('favorites', 'realFixtures', favFixtures);
        queueFavs(diffLists('fixture', fixtureKey, d.favFixtures, favFixtures));
        return { ...d, favFixtures };
      }),
      updateFavFixtures: change => setData(d => {
        const favFixtures = change(d.favFixtures);
        void persist('favorites', 'realFixtures', favFixtures);
        queueFavs(diffLists('fixture', fixtureKey, d.favFixtures, favFixtures));
        return { ...d, favFixtures };
      }),
      toggleFavTeam: team => setData(d => {
        const exists = d.favTeams.some(t => t.id === team.id);
        const favTeams = exists ? d.favTeams.filter(t => t.id !== team.id) : [...d.favTeams, team];
        void persist('favorites', 'teams', favTeams);
        queueFavs(diffLists('team', teamKey, d.favTeams, favTeams));
        return { ...d, favTeams };
      }),
      addBet: bet => setData(d => { const bets = [bet, ...d.bets]; void persist('myMatches', 'bets', bets); return { ...d, bets }; }),
      setBetStatus: (index, status) => setData(d => {
        const bets = d.bets.map((b, i) => (i === index ? { ...b, status } : b));
        void persist('myMatches', 'bets', bets);
        return { ...d, bets };
      }),
      removeBet: index => setData(d => { const bets = d.bets.filter((_, i) => i !== index); void persist('myMatches', 'bets', bets); return { ...d, bets }; }),
      replaceAll: async patch => {
        const writes: Promise<void>[] = [];
        if (patch.favFixtures) patch = { ...patch, favFixtures: keepPrivateOrigins(patch.favFixtures, data.favFixtures) };
        if (patch.presets) {
          const file = splitPresets(patch.presets);
          const current = splitPresets(data.presets).held;
          if (!held.current.length) held.current = file.held;
          const open = seedPresets(file.open).presets;
          let mine = data.privateAllowed ? current : [];
          if (data.privateAllowed && file.held.some(p => p.role === 'sniper-params')) {
            try { mine = (await savePrivate(file.held)).items; } catch { notify('No se pudo restaurar el preset privado: se conserva el actual.', 'error'); }
          }
          writes.push(persist('presets', 'studio', [...open, ...held.current]));
          patch = { ...patch, presets: [...open, ...mine] };
        }
        if (patch.settings) writes.push(persist('settings', 'studio', patch.settings));
        if (patch.profiles) writes.push(persist('settings', 'rqProfiles', patch.profiles));
        if (patch.systems) writes.push(persist('presets', 'systems', patch.systems));
        if (patch.favFixtures) writes.push(persist('favorites', 'realFixtures', patch.favFixtures));
        if (patch.favTeams) writes.push(persist('favorites', 'teams', patch.favTeams));
        if (patch.bets) writes.push(persist('myMatches', 'bets', patch.bets));
        await Promise.all(writes);
        // Un respaldo restaurado agrega y actualiza favoritos en el servidor, pero nunca borra los que no trae.
        const restored = joinChanges(patch.favFixtures ? diffLists('fixture', fixtureKey, data.favFixtures, patch.favFixtures) : { upserts: [], removes: [] },
          patch.favTeams ? diffLists('team', teamKey, data.favTeams, patch.favTeams) : { upserts: [], removes: [] });
        queueFavs({ upserts: restored.upserts, removes: [] });
        setData(d => ({ ...d, ...patch, settings: patch.settings ? { ...DEFAULT_SETTINGS, ...patch.settings } : d.settings }));
        if (patch.favFixtures || patch.favTeams) void pullFavs(true);
      },
    };
  }, [data, toast, notify, persist, showPrivate, savePrivate, queueFavs, pullFavs, syncFavorites, favCycle]);

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useStudio(): StudioApi {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('StudioProvider ausente');
  return ctx;
}
