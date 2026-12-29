// Favoritos en el servidor: el backend decide de quién es la lista con el correo verificado de la sesión.
// Este código no envía ningún correo ni identificador de dueño. Sin sesión con correo (o con un backend anterior)
// todo sigue como antes: la lista vive solo en este navegador.
// Reglas: una lista vacía nunca borra nada; los borrados se envían uno por uno; solo un «agregar» crea un favorito.
import { REAL_API_BASE } from '../realApi';
import type { StudioFixture } from './data';
import type { FavTeam } from './store';
import { parseCycle, type CycleCounts } from './favCycle';
import { DEFAULT_MARKET, mergeDuplicates } from './favorites';

export type ServerFavorites = { enabled: boolean; shared: boolean; revision: number; fixtures: StudioFixture[]; teams: FavTeam[]; removed: string[];
  /** Agregados reenviados que el servidor ya había aplicado y otro dispositivo quitó: siguen quitados. */ resent?: string[];
  /** Contadores del ciclo actual; null en las cuentas sin historial en el servidor. */ cycle?: CycleCounts | null };
export const NO_SERVER: ServerFavorites = { enabled: false, shared: false, revision: 0, fixtures: [], teams: [], removed: [] };
export type FavChange = { kind: 'fixture' | 'team'; item: StudioFixture | FavTeam; add?: true };
export type FavChanges = { upserts: FavChange[]; removes: string[] };

/** Un favorito por partido del proveedor y mercado (igual que en este navegador); un equipo por su id. */
export const fixtureKey = (f: StudioFixture) => `fixture:${f.id}:${f.pick?.marketId ?? DEFAULT_MARKET}`;
export const teamKey = (t: FavTeam) => `team:${t.id}`;

/**
 * Número de cada acción. Es de la acción, no del favorito: si se pierde la respuesta, el mismo cambio se reenvía con el
 * mismo número y el servidor lo reconoce; elegirlo otra vez o restaurar un respaldo es otro cambio, con otro número.
 */
const numbers = new WeakMap<FavChange, string>();
const numberOf = (c: FavChange) => numbers.get(c) ?? (numbers.set(c, crypto.randomUUID()), numbers.get(c)!);
/**
 * Detalle de cada baja, aparte de su clave: su número, la versión de la lista que se estaba viendo (`seen`), el último
 * «agregar» propio de ese favorito (`after`) y cuántas altas iban antes (`at`). Así una baja vieja no quita una
 * incorporación posterior y lo hecho sin conexión se aplica en el orden en que se hizo.
 */
type Removal = { key: string; op: string; seen: number; after?: FavChange; at: number };
const removals = new WeakMap<string[], Removal[]>();
const lastAdd = new Map<string, FavChange>();
let seen = 0;
const added = (key: string, c: FavChange) => { lastAdd.set(key, c); return c; };
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Cambios explícitos entre dos versiones de la lista de este navegador. */
export function diffLists<T extends StudioFixture | FavTeam>(kind: FavChange['kind'], keyOf: (x: T) => string, before: T[], after: T[]): FavChanges {
  const old = new Map(before.map(x => [keyOf(x), x]));
  const now = new Set(after.map(keyOf));
  const upserts: FavChange[] = [];
  for (const x of after) {
    const prev = old.get(keyOf(x));
    if (!prev) upserts.push(added(keyOf(x), { kind, item: x, add: true }));
    else if (!same(prev, x)) upserts.push({ kind, item: x });
  }
  const removes = [...old.keys()].filter(k => !now.has(k));
  removals.set(removes, removes.map(key => ({ key, op: crypto.randomUUID(), seen, after: lastAdd.get(key), at: upserts.length })));
  return { upserts, removes };
}
/** Une cambios en el orden en que se hicieron. */
export const joinChanges = (...all: FavChanges[]): FavChanges => {
  const out: FavChanges = { upserts: [], removes: [] }, detail: Removal[] = [];
  for (const c of all) {
    for (const r of removals.get(c.removes) ?? []) detail.push({ ...r, at: r.at + out.upserts.length });
    out.upserts.push(...c.upserts); out.removes.push(...c.removes);
  }
  removals.set(out.removes, detail);
  return out;
};
/** Partidos que se quiso agregar y el servidor no aceptó porque ya están liquidados. */
export const refused = (sent: FavChanges, server: ServerFavorites): number => {
  const out = new Set(server.removed.filter(k => !server.resent?.includes(k)));
  return sent.upserts.filter(u => u.add && u.kind === 'fixture' && out.has(fixtureKey(u.item as StudioFixture)) && !sent.removes.includes(fixtureKey(u.item as StudioFixture))).length;
};
export const isEmpty = (c: FavChanges) => !c.upserts.length && !c.removes.length;

/**
 * Une lo de este navegador con la lista del servidor sin borrar nada del servidor:
 * - lo que está en ambos se une (todas las estrategias, primera selección del servidor);
 * - lo que solo está acá se sube, salvo que otra sesión lo haya borrado (ese borrado gana);
 * - lo que solo está en el servidor se agrega acá. Una lista local vacía no cambia el servidor.
 */
export function mergeWithServer(server: ServerFavorites, fixtures: StudioFixture[], teams: FavTeam[]): { fixtures: StudioFixture[]; teams: FavTeam[]; upload: FavChanges } {
  const removed = new Set(server.removed);
  const upload: FavChanges = { upserts: [], removes: [] };
  const outF = [...server.fixtures];
  const byKey = new Map(outF.map((f, i) => [fixtureKey(f), i]));
  for (const f of mergeDuplicates(fixtures)) {
    const k = fixtureKey(f);
    const i = byKey.get(k);
    if (i == null) {
      if (removed.has(k)) continue;
      byKey.set(k, outF.length); outF.push(f);
      upload.upserts.push(added(k, { kind: 'fixture', item: f, add: true }));
      continue;
    }
    const joined = mergeDuplicates([outF[i], f])[0];
    if (!same(joined, outF[i])) { outF[i] = joined; upload.upserts.push({ kind: 'fixture', item: joined }); }
  }
  const outT = [...server.teams];
  const teamKeys = new Set(outT.map(teamKey));
  for (const t of teams) {
    const k = teamKey(t);
    if (teamKeys.has(k) || removed.has(k)) continue;
    teamKeys.add(k); outT.push(t);
    upload.upserts.push(added(k, { kind: 'team', item: t, add: true }));
  }
  return { fixtures: outF, teams: outT, upload };
}

const PATH = '/api/v1/betpractice/favorites';
function parse(b: unknown): ServerFavorites {
  const x = b as Partial<ServerFavorites> | null;
  if (!x || x.enabled !== true || !Array.isArray(x.fixtures) || !Array.isArray(x.teams)) return NO_SERVER;
  return { enabled: true, shared: x.shared === true, revision: Number(x.revision) || 0, fixtures: x.fixtures, teams: x.teams, removed: Array.isArray(x.removed) ? x.removed : [], cycle: parseCycle(x.cycle), ...(Array.isArray(x.resent) ? { resent: x.resent } : {}) };
}
async function call(path: string, init?: RequestInit): Promise<ServerFavorites> {
  const r = await fetch(`${REAL_API_BASE}${path}`, { credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(10_000), ...init });
  // Sin sesión, sin correo verificado o backend anterior: no hay lista en el servidor. Otro fallo se reintenta.
  if (!init && [401, 403, 404].includes(r.status)) return NO_SERVER;
  if (!r.ok) throw new Error(`Estado ${r.status}`);
  const server = parse(await r.json());
  seen = server.revision;
  return server;
}
export const toSend = (c: FavChanges) => {
  const detail = removals.get(c.removes) ?? [];
  return { ...c, upserts: c.upserts.map(u => (u.add ? { ...u, op: numberOf(u) } : u)),
    ...(detail.length ? { removals: detail.map(r => ({ ...r, after: r.after && numberOf(r.after) })) } : {}) };
};
export const favoritesApi = {
  load: () => call(PATH),
  send: (c: FavChanges) => call(`${PATH}/changes`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(toSend(c)) }),
};
