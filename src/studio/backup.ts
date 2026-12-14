// Respaldo del Studio. Se valida TODO antes de escribir en IndexedDB.
// Acepta también el formato anterior "bet-practice-local-backup-v1" (importa Mis partidos y favoritos reales).
import { validateBackupPayload } from '../validation';
import type { Bet } from '../domain';
import { MARKET_BY_ID, type BacktestSystem, type RealOddsProfile } from './engine';
import type { CouponPreset, FavTeam, StudioSettings } from './store';
import type { StudioFixture } from './data';

export const STUDIO_FORMAT = 'bet-practice-studio-backup-v1';

export type StudioBackup = {
  settings?: StudioSettings;
  profiles?: RealOddsProfile[];
  presets?: CouponPreset[];
  systems?: BacktestSystem[];
  favFixtures?: StudioFixture[];
  favTeams?: FavTeam[];
  bets?: Bet[];
};

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isStr = (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0;
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const SAMPLES = ['last5', 'last8', 'last10', 'last15', 'current', 'current_last', 'current_2last'];
const VENUES = ['home', 'away', 'both'];

export function isProfile(p: unknown): p is RealOddsProfile {
  return isObj(p) && isStr(p.id) && isStr(p.name) && SAMPLES.includes(p.sample as string) && VENUES.includes(p.homeAs as string)
    && VENUES.includes(p.awayAs as string) && isNum(p.minSample) && p.minSample >= 1 && p.minSample <= 100;
}
function isBet(b: unknown): b is Bet {
  return isObj(b) && isNum(b.fixtureId) && isStr(b.marketId) && isStr(b.bookmaker) && isNum(b.odds) && b.odds > 1 && b.odds < 1000
    && isNum(b.stake) && b.stake > 0 && isStr(b.createdAt) && (b.status == null || ['pending', 'won', 'lost', 'void'].includes(b.status as string));
}
function isFixture(f: unknown): f is StudioFixture {
  return isObj(f) && isNum(f.id) && isStr(f.date) && !Number.isNaN(Date.parse(f.date as string)) && isStr(f.competition)
    && isObj(f.home_team) && isStr(f.home_team.name) && isObj(f.away_team) && isStr(f.away_team.name) && isObj(f.status) && isObj(f.goals);
}
function isTeam(t: unknown): t is FavTeam {
  return isObj(t) && isNum(t.id) && isStr(t.name);
}
function isPreset(p: unknown): p is CouponPreset {
  return isObj(p) && isStr(p.id) && isStr(p.name) && Array.isArray(p.markets) && p.markets.every(m => MARKET_BY_ID.has(m as string))
    && Array.isArray(p.leagues) && p.leagues.every(isNum) && Array.isArray(p.statFilters);
}
function isSystem(s: unknown): s is BacktestSystem {
  return isObj(s) && isStr(s.id) && isStr(s.name) && MARKET_BY_ID.has(s.marketId as string) && Array.isArray(s.leagues)
    && Array.isArray(s.seasons) && s.seasons.every(isNum) && isProfile(s.profile) && isObj(s.filters) && isNum(s.stake) && s.stake > 0
    && isNum(s.fixedOdd) && s.fixedOdd > 1;
}

export function validateStudioBackup(raw: unknown): { ok: true; data: StudioBackup; legacy: boolean } | { ok: false; error: string } {
  if (isObj(raw) && raw.format === 'bet-practice-local-backup-v1') {
    const legacy = validateBackupPayload(raw);
    if (!legacy.ok) return { ok: false, error: legacy.error };
    return { ok: true, legacy: true, data: { bets: legacy.payload.data.bets, favFixtures: legacy.payload.data.realFavorites as StudioFixture[] | undefined } };
  }
  if (!isObj(raw) || raw.format !== STUDIO_FORMAT || !isObj(raw.data)) return { ok: false, error: `Cabecera inválida: se esperaba ${STUDIO_FORMAT}.` };
  const d = raw.data;
  const checks: [string, unknown, (x: unknown) => boolean][] = [
    ['perfiles', d.profiles, isProfile], ['presets', d.presets, isPreset], ['sistemas', d.systems, isSystem],
    ['partidos favoritos', d.favFixtures, isFixture], ['equipos favoritos', d.favTeams, isTeam], ['Mis partidos', d.bets, isBet],
  ];
  for (const [name, value, check] of checks) {
    if (value == null) continue;
    if (!Array.isArray(value) || !value.every(check)) return { ok: false, error: `Datos inválidos en ${name}.` };
  }
  if (Array.isArray(d.profiles) && d.profiles.length === 0) return { ok: false, error: 'El respaldo no contiene perfiles.' };
  let settings: StudioSettings | undefined;
  if (d.settings != null) {
    const s = d.settings;
    if (!isObj(s) || !Array.isArray(s.markets) || !s.markets.every(m => MARKET_BY_ID.has(m as string)) || !isStr(s.activeProfileId)) {
      return { ok: false, error: 'Configuración inválida en el respaldo.' };
    }
    settings = s as unknown as StudioSettings;
  }
  return {
    ok: true, legacy: false,
    data: {
      settings,
      profiles: d.profiles as RealOddsProfile[] | undefined, presets: d.presets as CouponPreset[] | undefined,
      systems: d.systems as BacktestSystem[] | undefined, favFixtures: d.favFixtures as StudioFixture[] | undefined,
      favTeams: d.favTeams as FavTeam[] | undefined, bets: d.bets as Bet[] | undefined,
    },
  };
}

export function buildStudioBackup(data: Required<Omit<StudioBackup, 'settings'>> & { settings: StudioSettings }) {
  return { format: STUDIO_FORMAT, exportedAt: new Date().toISOString(), data };
}
