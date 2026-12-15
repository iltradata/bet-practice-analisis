// Estado persistente del Studio (IndexedDB, solo en este navegador).
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getValue, safeSetValue } from '../storage';
import type { Bet, BetStatus } from '../domain';
import { DEFAULT_MARKETS, DEFAULT_PROFILE, type BacktestSystem, type RealOddsProfile } from './engine';
import type { StudioFixture } from './data';
import { STANDARD_CRITERIA, type CriteriaSet, type SubSample } from './prematch';
import { seedPresets } from './filters';

export type Range = { min: number | null; max: number | null };
/** Perfil del usuario: reúne las muestras de cuota real, PPG, estadísticas y rachas, los criterios y sus favoritos. */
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
  /** Predeterminado (SNIPER, 7 CRITERIOS): se puede modificar y guardar, no borrar ni renombrar. */
  builtin?: boolean;
};
export type SortKey = 'time' | 'prob' | 'value' | 'league' | 'ppg_home' | 'ppg_away' | 'fair' | 'book' | 'crit_avg' | 'crit_min';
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
  toggleFavTeam: (team: FavTeam) => void;
  addBet: (bet: Bet) => void;
  setBetStatus: (index: number, status: BetStatus) => void;
  removeBet: (index: number) => void;
  replaceAll: (data: Partial<StudioData>) => Promise<void>;
  notify: (message: string, kind?: 'ok' | 'error') => void;
  toast: { message: string; kind: 'ok' | 'error' } | null;
};

const Ctx = createContext<StudioApi | null>(null);

export function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export function StudioProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<StudioData>({
    ready: false, settings: DEFAULT_SETTINGS, profiles: [DEFAULT_PROFILE], presets: [], systems: [], favFixtures: [], favTeams: [], bets: [],
  });
  const [toast, setToast] = useState<StudioApi['toast']>(null);

  const notify = useCallback((message: string, kind: 'ok' | 'error' = 'ok') => {
    setToast({ message, kind });
    window.setTimeout(() => setToast(t => (t?.message === message ? null : t)), 3200);
  }, []);

  useEffect(() => {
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
      const seeded = seedPresets(presets);
      if (seeded.changed) void safeSetValue('presets', 'studio', seeded.presets);
      presets = seeded.presets;
      setData({
        ready: true,
        settings: { ...DEFAULT_SETTINGS, ...settings },
        profiles: profiles.length ? profiles : [DEFAULT_PROFILE],
        presets, systems, favFixtures, favTeams, bets,
      });
    })();
  }, []);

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
      updateSettings: patch => setData(d => {
        const settings = { ...d.settings, ...patch };
        void persist('settings', 'studio', settings);
        return { ...d, settings };
      }),
      saveProfiles: profiles => setData(d => { void persist('settings', 'rqProfiles', profiles); return { ...d, profiles }; }),
      savePresets: presets => setData(d => { void persist('presets', 'studio', presets); return { ...d, presets }; }),
      saveSystems: systems => setData(d => { void persist('presets', 'systems', systems); return { ...d, systems }; }),
      toggleFavFixture: fx => setData(d => {
        const exists = d.favFixtures.some(f => f.id === fx.id);
        const favFixtures = exists ? d.favFixtures.filter(f => f.id !== fx.id) : [...d.favFixtures, fx];
        void persist('favorites', 'realFixtures', favFixtures);
        return { ...d, favFixtures };
      }),
      toggleFavTeam: team => setData(d => {
        const exists = d.favTeams.some(t => t.id === team.id);
        const favTeams = exists ? d.favTeams.filter(t => t.id !== team.id) : [...d.favTeams, team];
        void persist('favorites', 'teams', favTeams);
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
        if (patch.settings) writes.push(persist('settings', 'studio', patch.settings));
        if (patch.profiles) writes.push(persist('settings', 'rqProfiles', patch.profiles));
        if (patch.presets) writes.push(persist('presets', 'studio', patch.presets));
        if (patch.systems) writes.push(persist('presets', 'systems', patch.systems));
        if (patch.favFixtures) writes.push(persist('favorites', 'realFixtures', patch.favFixtures));
        if (patch.favTeams) writes.push(persist('favorites', 'teams', patch.favTeams));
        if (patch.bets) writes.push(persist('myMatches', 'bets', patch.bets));
        await Promise.all(writes);
        setData(d => ({ ...d, ...patch, settings: patch.settings ? { ...DEFAULT_SETTINGS, ...patch.settings } : d.settings }));
      },
    };
  }, [data, toast, notify, persist]);

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useStudio(): StudioApi {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('StudioProvider ausente');
  return ctx;
}
