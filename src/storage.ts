import { openDB } from 'idb';

export const STORE_NAMES = ['settings', 'favorites', 'myMatches', 'presets', 'cache'] as const;
const DB_NAME = 'bet-practice-analisis';
const DB_VERSION = 1;
let database: ReturnType<typeof openDB> | undefined;

function getDatabase() {
  if (typeof indexedDB === 'undefined') throw new Error('IndexedDB no está disponible en este navegador');
  database ??= openDB(DB_NAME, DB_VERSION, { upgrade(db) {
    for (const store of STORE_NAMES) if (!db.objectStoreNames.contains(store)) db.createObjectStore(store);
  } });
  return database;
}

export async function getValue<T>(store: typeof STORE_NAMES[number], key: IDBValidKey, fallback: T): Promise<T> {
  try {
    const db = await getDatabase();
    if (!db.objectStoreNames.contains(store)) return fallback;
    const value = await db.get(store, key);
    return (value ?? fallback) as T;
  } catch {
    return fallback;
  }
}

export async function setValue(store: typeof STORE_NAMES[number], key: IDBValidKey, value: unknown): Promise<IDBValidKey> {
  const db = await getDatabase();
  return db.put(store, value, key);
}

export async function removeValue(store: typeof STORE_NAMES[number], key: IDBValidKey): Promise<void> {
  const db = await getDatabase();
  await db.delete(store, key);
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
