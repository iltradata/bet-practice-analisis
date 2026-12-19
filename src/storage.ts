import { openDB } from 'idb';

export const STORE_NAMES = ['settings', 'favorites', 'myMatches', 'presets', 'cache'] as const;
export type StoreName = (typeof STORE_NAMES)[number];

const DB_NAME = 'bet-practice-analisis';
const DB_VERSION = 1;
let database: ReturnType<typeof openDB> | undefined;

export type StorageResult = { ok: boolean; error?: string };

function getDatabase() {
  if (typeof indexedDB === 'undefined') throw new Error('IndexedDB no está disponible en este navegador');
  database ??= openDB(DB_NAME, DB_VERSION, {
    upgrade(db) {
      for (const store of STORE_NAMES) {
        if (!db.objectStoreNames.contains(store)) db.createObjectStore(store);
      }
    },
  });
  return database;
}

export async function getValue<T>(store: StoreName, key: IDBValidKey, fallback: T): Promise<T> {
  try {
    const db = await getDatabase();
    if (!db.objectStoreNames.contains(store)) return fallback;
    const value = await db.get(store, key);
    return (value ?? fallback) as T;
  } catch {
    return fallback;
  }
}

export async function setValue(store: StoreName, key: IDBValidKey, value: unknown): Promise<IDBValidKey> {
  const db = await getDatabase();
  return db.put(store, value, key);
}

export async function safeSetValue(store: StoreName, key: IDBValidKey, value: unknown): Promise<StorageResult> {
  try {
    await setValue(store, key, value);
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'No se pudo guardar en IndexedDB';
    return { ok: false, error: message };
  }
}

export async function removeValue(store: StoreName, key: IDBValidKey): Promise<void> {
  const db = await getDatabase();
  await db.delete(store, key);
}

export async function safeRemoveValue(store: StoreName, key: IDBValidKey): Promise<StorageResult> {
  try {
    await removeValue(store, key);
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'No se pudo eliminar de IndexedDB';
    return { ok: false, error: message };
  }
}

export function isCacheFresh(updatedAt: string, maxAgeMs: number, now = Date.now()): boolean {
  const timestamp = Date.parse(updatedAt);
  return Number.isFinite(timestamp) && timestamp <= now && now - timestamp <= maxAgeMs;
}

export function mergeById<T extends { id: number }>(existing: T[], incoming: T[]): T[] {
  const merged = new Map<number, T>();
  for (const row of existing) merged.set(row.id, row);
  for (const row of incoming) merged.set(row.id, row);
  return [...merged.values()];
}

/** Registros cuya clave empieza con `prefix`, de a tramos para no cargar todo junto (solo lectura). */
export async function eachValue<T>(store: StoreName, prefix: string, use: (key: string, value: T) => void, size = 200): Promise<void> {
  const db = await getDatabase();
  const end = `${prefix}\uffff`;
  for (let from = prefix, open = false; ;) {
    const range = IDBKeyRange.bound(from, end, open);
    const tx = db.transaction(store);
    const [keys, values] = await Promise.all([tx.store.getAllKeys(range, size), tx.store.getAll(range, size)]);
    keys.forEach((k, i) => use(String(k), values[i] as T));
    if (keys.length < size) return;
    from = String(keys[keys.length - 1]); open = true;
  }
}

/** Claves de un almacén (solo lectura). */
export async function listKeys(store: StoreName): Promise<string[]> {
  try { return (await (await getDatabase()).getAllKeys(store)).map(String); } catch { return []; }
}
