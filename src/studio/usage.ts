// Contador de consumo de API-Football (cuenta compartida Escáner + Bet Practice), leído del backend.
export type ApiUsage = { used: number; limit: number; remaining: number; source: 'provider' | 'local'; period: string; reset_timezone: string; provider_updated_at: string | null };

/** Verde normal, naranja al acercarse al límite (≥ 75 %), rojo crítico (≥ 90 %). */
export function usageLevel(u: Pick<ApiUsage, 'used' | 'limit'> | null): 'ok' | 'warn' | 'crit' | 'na' {
  if (!u || !Number.isFinite(u.used) || !Number.isFinite(u.limit) || u.limit <= 0) return 'na';
  const r = u.used / u.limit;
  return r >= 0.9 ? 'crit' : r >= 0.75 ? 'warn' : 'ok';
}

const fmt = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
export function usageText(u: Pick<ApiUsage, 'used' | 'limit'> | null): string {
  return usageLevel(u) === 'na' ? 'API —' : `API ${fmt.format(u!.used)} / ${fmt.format(u!.limit)}`;
}

/** Valida la respuesta: solo números reales; cualquier otra cosa se trata como «sin dato». */
export function parseUsage(body: unknown): ApiUsage | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  const ok = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  if (!ok(b.used) || !ok(b.limit) || !ok(b.remaining) || (b.limit as number) <= 0) return null;
  return {
    used: b.used as number, limit: b.limit as number, remaining: b.remaining as number,
    source: b.source === 'provider' ? 'provider' : 'local', period: String(b.period ?? 'daily'),
    reset_timezone: String(b.reset_timezone ?? 'UTC'), provider_updated_at: typeof b.provider_updated_at === 'string' ? b.provider_updated_at : null,
  };
}

/** Pide al backend que relea el consumo (p. ej. al terminar un análisis). */
export const USAGE_EVENT = 'bp-usage-refresh';
export const refreshUsage = () => window.dispatchEvent(new Event(USAGE_EVENT));
