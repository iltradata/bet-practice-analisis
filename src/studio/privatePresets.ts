// Presets privados: los entrega el backend solo a los correos autorizados (sesión verificada por correo).
// Acá no hay ningún parámetro: este código es público. Las copias antiguas que haya en el navegador no se borran,
// pero quedan apartadas («held») y no se muestran, exportan ni duplican si el backend no autoriza la sesión.
import { REAL_API_BASE } from '../realApi';
import { SNIPER_ID, SNIPER_PARAMS_ID, SNIPER_PARAMS_NAME, effectiveFilters, foldName, sameState, stateOf, type FilterState } from './filters';
import type { FavOrigin } from './favorites';
import type { CouponPreset } from './store';
import type { StudioFixture } from './data';

/** Una sola copia para todos los correos autorizados; `version` la identifica (0: todavía no hay ninguna). */
export type PrivateAnswer = { allowed: boolean; version: number; items: CouponPreset[] };
export const NO_PRIVATE: PrivateAnswer = { allowed: false, version: 0, items: [] };
const ROLE = 'sniper-params';
const KEY = foldName(SNIPER_PARAMS_NAME);

/** El papel y los identificadores mandan; en los demás decide la marca y, si no la hay, el nombre («…» o «… (copia)»). */
export function isPrivatePreset(p: Pick<CouponPreset, 'id' | 'name' | 'role' | 'private'>): boolean {
  if (p.role === ROLE || p.id === SNIPER_ID || p.id === SNIPER_PARAMS_ID) return true;
  if (p.private != null) return p.private;
  const name = foldName(p.name);
  return name === KEY || name.startsWith(`${KEY} (COPIA`);
}

/** Separa los presets privados (y sus copias exactas con otro nombre) de los demás, sin modificar ninguno. */
export function splitPresets(list: CouponPreset[]): { open: CouponPreset[]; held: CouponPreset[] } {
  const states = list.filter(isPrivatePreset).map(stateOf).filter(s => effectiveFilters(s).length);
  const hidden = (p: CouponPreset) => isPrivatePreset(p) || (!p.builtin && p.private !== false && states.some(s => sameState(s, stateOf(p))));
  return { open: list.filter(p => !hidden(p)), held: list.filter(hidden) };
}

/** Un solo preset principal; a un «PARAMETROS SNIPER» propio sin marcar se le normaliza solo el nombre. */
function withMain(held: CouponPreset[]): CouponPreset[] {
  if (held.some(p => p.role === ROLE)) return held;
  const i = held.findIndex(p => foldName(p.name) === KEY);
  return i < 0 ? held : held.map((p, k) => (k === i ? { ...p, name: SNIPER_PARAMS_NAME, role: ROLE } : p));
}

/**
 * Qué presets privados usa una sesión autorizada: siempre la copia compartida del servidor. Solo si todavía no existe
 * se usa la de este navegador, que se sube una vez y sin cambios. La copia que la aplicación creaba sola en cada
 * instalación no se sube: no son los parámetros del propietario.
 */
export function resolvePrivate(server: PrivateAnswer, local: CouponPreset[]): { items: CouponPreset[]; upload: boolean } {
  if (!server.allowed) return { items: [], upload: false };
  if (server.items.length) return { items: server.items, upload: false };
  const held = withMain(local);
  const main = held.find(p => p.role === ROLE);
  return { items: main ? held : [], upload: !!main && main.id !== SNIPER_PARAMS_ID };
}

/** Los filtros en pantalla siguen al preset cuando otra sesión lo cambia, salvo que haya cambios sin guardar. */
export function followPreset(before: CouponPreset | null, now: CouponPreset | null, filters: FilterState): FilterState | null {
  if (!before || !now || before === now || before.id !== now.id) return null;
  const next = stateOf(now);
  return sameState(stateOf(before), filters) && !sameState(next, filters) ? next : null;
}

const isPrivateOrigin = (o: FavOrigin) => (o.preset ? isPrivatePreset(o.preset) : o.strategy === 'SNIPER' || o.presetId === SNIPER_ID || o.presetId === SNIPER_PARAMS_ID);
/** ¿Hay que ocultar la configuración de este origen? (los favoritos guardados no se tocan). */
export const hidesOrigin = (o: FavOrigin, allowed: boolean) => !allowed && isPrivateOrigin(o) && !!(o.preset || o.filters || o.presetId);

/** Favoritos para un respaldo: sin la configuración privada, salvo que una sesión autorizada pida incluirla. */
export function exportFavorites(list: StudioFixture[], include: boolean): StudioFixture[] {
  if (include) return list;
  return list.map(f => (f.origins?.some(o => hidesOrigin(o, false))
    ? { ...f, origins: f.origins.map(o => (hidesOrigin(o, false) ? { ...o, preset: null, filters: null } : o)) } : f));
}

/** Al restaurar un respaldo sin la configuración privada, se conserva la que ya tenía cada favorito en este navegador. */
export function keepPrivateOrigins(file: StudioFixture[], current: StudioFixture[]): StudioFixture[] {
  return file.map(f => {
    if (!f.origins?.length) return f;
    const mine = current.filter(c => c.id === f.id).flatMap(c => c.origins ?? []);
    let changed = false;
    const origins = f.origins.map(o => {
      if (!o || o.preset || o.filters || !o.presetId) return o;
      const same = mine.find(m => m.presetId === o.presetId && m.selectedAt === o.selectedAt && (m.preset || m.filters));
      if (!same) return o;
      changed = true;
      return { ...o, preset: same.preset, filters: same.filters };
    });
    return changed ? { ...f, origins } : f;
  });
}

/** Otra sesión guardó antes: el cambio no se aplicó y hay que cargar la versión más reciente. */
export class PresetChanged extends Error {}

const URL_PATH = '/api/v1/betpractice/private-presets';
async function call(init?: RequestInit): Promise<PrivateAnswer> {
  const r = await fetch(`${REAL_API_BASE}${URL_PATH}`, { credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(8000), ...init });
  // Sin sesión, sin permiso o backend anterior: no hay presets privados. Un fallo temporal se puede reintentar.
  if (!init && [401, 403, 404].includes(r.status)) return NO_PRIVATE;
  if (r.status === 409) throw new PresetChanged();
  if (!r.ok) throw new Error(`Estado ${r.status}`);
  const b = await r.json() as Partial<PrivateAnswer>;
  return b?.allowed === true && Array.isArray(b.items) ? { allowed: true, version: Number(b.version) || 0, items: b.items } : NO_PRIVATE;
}
export const privateApi = {
  load: () => call(),
  save: (items: CouponPreset[], version: number) => call({ method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items, version }) }),
};
