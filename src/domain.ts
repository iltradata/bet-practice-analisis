export type VenueFilter = 'home' | 'away' | 'both' | 'ignore';
export type SeasonWindow = 'last_8' | 'current' | 'current_plus_1' | 'current_plus_2' | 'current_plus_3';

export type HistoricalMatch = {
  id: number;
  league: string;
  season: number;
  kickoff: string;
  home: string;
  away: string;
  homeFt: number;
  awayFt: number;
  homeHt: number;
  awayHt: number;
  homeCorners: number;
  awayCorners: number;
  homeShots: number;
  awayShots: number;
  homeSot: number;
  awaySot: number;
  homeDangerous: number;
  awayDangerous: number;
  homeYellow: number;
  awayYellow: number;
  homeGoalMinutes?: number[];
  awayGoalMinutes?: number[];
};

export type LiveMatchState = {
  minute: number;
  home: number;
  away: number;
  homeXg: number;
  awayXg: number;
  homeSot: number;
  awaySot: number;
  homeBoxShots: number;
  awayBoxShots: number;
  corners: number;
};

export type Fixture = {
  id: number;
  league: string;
  country: string;
  kickoff: string;
  home: string;
  away: string;
  homePpg: number;
  awayPpg: number;
  odds: Record<string, Record<string, number>>;
  live?: LiveMatchState;
};

export type AnalysisProfile = {
  name: string;
  realOdds: { sample: SeasonWindow; homeAs: VenueFilter; awayAs: VenueFilter };
  ppg: { homeAs: 'home' | 'both'; awayAs: 'away' | 'both' };
  statistics: { season: 'current' | 'current_plus_1'; homeAs: VenueFilter; awayAs: VenueFilter };
  streaks: { season: 'current' | 'current_plus_1'; homeAs: VenueFilter; awayAs: VenueFilter };
  favorites: {
    leagues: string[];
    markets: string[];
    statistics: string[];
    streaks: string[];
    bookmakers: string[];
  };
};

export type Page =
  | 'Pre partido'
  | 'En vivo'
  | 'Mercados'
  | 'Cuotas'
  | 'Estadísticas'
  | 'Perfil'
  | 'Favoritos'
  | 'Mis partidos'
  | 'Presets'
  | 'Gestión de accesos';

export type BetStatus = 'pending' | 'won' | 'lost' | 'void';

export type Bet = {
  fixtureId: number;
  marketId: string;
  marketLabel?: string;
  home?: string;
  away?: string;
  league?: string;
  country?: string;
  kickoff?: string;
  bookmaker: string;
  odds: number;
  stake: number;
  createdAt: string;
  status?: BetStatus;
  source?: 'demo' | 'imported' | 'real';
};

export type RangeValue = { min: string; max: string };
export type RangeMap = Record<string, Record<string, RangeValue>>;

export type Preset = {
  name: string;
  league: string;
  country: string;
  minValue: number;
  markets: string[];
  statistics: string[];
  streaks: string[];
  sort: string;
  bookmaker: string;
  profileName?: string;
  search?: string;
  ranges?: RangeMap;
  onlyProfileLeagues?: boolean;
};

export type Metric = {
  rate: number;
  fair: number | null;
  book: number | null;
  value: number | null;
  n: number;
  sample: HistoricalMatch[];
};

export type DataSourceMode = 'demo' | 'imported';
export type ViewMode = 'demo' | 'real';

export const BOOKMAKERS = ['Bet365', 'Pinnacle', '1xBet'] as const;
export const BOOKMAKER_OPTIONS = ['best', ...BOOKMAKERS] as const;

export function createEmptyRanges(): RangeMap {
  return { odds: {}, stats: {}, streaks: {}, misc: {} };
}

export function toLocalDateKey(input: Date | string): string {
  const d = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function shiftLocalDateKey(dateKey: string, days: number): string {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return toLocalDateKey(d);
  }
  const [y, m, day] = parts;
  const d = new Date(y, m - 1, day + days, 12, 0, 0, 0);
  return toLocalDateKey(d);
}

export const defaultProfile: AnalysisProfile = {
  name: 'GOL 1er TIEMPO',
  realOdds: { sample: 'current_plus_1', homeAs: 'both', awayAs: 'both' },
  ppg: { homeAs: 'both', awayAs: 'both' },
  statistics: { season: 'current_plus_1', homeAs: 'both', awayAs: 'both' },
  streaks: { season: 'current_plus_1', homeAs: 'both', awayAs: 'both' },
  favorites: {
    leagues: ['Premier League', 'La Liga', 'Serie A', 'Bundesliga', 'Ligue 1', 'Primera A'],
    markets: ['over05_ht'],
    statistics: ['goals_total'],
    streaks: ['over05_ht', 'under05_ht'],
    bookmakers: ['best', 'Bet365', 'Pinnacle', '1xBet'],
  },
};
