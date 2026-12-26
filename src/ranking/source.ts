// RANKING HT: única entrada de datos del módulo. Solo lee del servidor propio, que responde con lo ya guardado.
import { useEffect, useState } from 'react';
import { REAL_API_BASE } from '../realApi';
import type { Check, Day, Detail, Leagues, Performance } from './model';

export async function read<T>(path: string, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${REAL_API_BASE}/api/v1/betpractice/ranking-ht${path}`, { credentials: 'include', headers: { Accept: 'application/json' }, signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new Error('No se pudo conectar con el servidor.');
  }
  const body = await response.json().catch(() => null) as { detail?: { message?: unknown } } | null;
  if (!response.ok || !body) throw new Error(response.status === 404 && !body?.detail?.message ? 'El servidor todavía no tiene RANKING HT.' : typeof body?.detail?.message === 'string' ? body.detail.message : `El servidor respondió con estado ${response.status}.`);
  return body as T;
}
export type Loaded<T> = { data: T | null; error: string | null; loading: boolean; retry: () => void };
/** `path` nulo: todavía no hace falta leer. Al cambiar de pedido, lo anterior no queda en pantalla como si fuera lo nuevo. */
export function useRead<T>(path: string | null): Loaded<T> {
  const [state, setState] = useState<{ path: string | null; data: T | null; error: string | null }>({ path: null, data: null, error: null });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (path == null) return;
    const control = new AbortController();
    read<T>(path, control.signal).then(data => setState({ path, data, error: null }), e => { if ((e as Error).name !== 'AbortError') setState({ path, data: null, error: (e as Error).message }); });
    return () => control.abort();
  }, [path, turn]);
  const mine = state.path === path;
  return { data: mine ? state.data : null, error: mine ? state.error : null, loading: path != null && !mine, retry: () => { setState({ path: null, data: null, error: null }); setTurn(t => t + 1); } };
}
export const useDay = (date: string, days: number) => useRead<Day>(`/day?date=${date}${days > 1 ? `&days=${days}` : ''}`);
export const usePerformance = (days: number, league: number | null) => useRead<Performance>(`/performance?days=${days}${league == null ? '' : `&league=${league}`}`);
export const useCheck = (query: string) => useRead<Check>(`/check?${query}`);
export const useDetail = (id: number | null) => useRead<Detail>(id == null ? null : `/matches/${id}`);
export const useLeagues = () => useRead<Leagues>('/leagues');
