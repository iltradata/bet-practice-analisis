// Shared access-control client (same file in ESCÁNER and BET PRACTICE).
// Sessions are HttpOnly cookies set by the backend; nothing sensitive is stored in the browser.

export type Platform = 'betpractice' | 'scanner'
export type AccessStatus = 'none' | 'pending' | 'approved' | 'rejected' | 'suspended' | 'revoked'
export type Me = { authenticated: boolean; is_admin: boolean; email: string | null; dev_bypass?: boolean; owner?: boolean; platforms: Record<Platform, AccessStatus> }
export type AccessConfig = { email_verification_available: boolean; code_ttl_minutes: number; personal_mode?: boolean; requests_enabled?: boolean }
export type AdminUser = {
  id: number
  email: string
  requested_at: string
  verified_at: string | null
  platforms: Record<Platform, { status: AccessStatus; requested_at: string | null; updated_at: string | null }>
}
export type AdminSummary = {
  total_users: number
  users_by_status: Record<Exclude<AccessStatus, 'none'>, number>
  by_platform: Record<Platform, Record<Exclude<AccessStatus, 'none'>, number>>
  email?: { provider: string | null; verification_available: boolean; admin_notifications_available: boolean }
}
export type AccessEvent = { platform: string | null; action: string; from_status: string | null; to_status: string | null; actor: string; created_at: string }
export type AdminAction = 'approve' | 'reject' | 'suspend' | 'reactivate' | 'revoke'

export const PLATFORM_NAMES: Record<Platform, string> = { betpractice: 'BET PRACTICE', scanner: 'ESCÁNER' }
export const STATUS_NAMES: Record<AccessStatus, string> = {
  none: 'Sin solicitud', pending: 'Pendiente', approved: 'Aprobado', rejected: 'Rechazado', suspended: 'Suspendido', revoked: 'Revocado',
}

export const EVENT_NAMES: Record<string, string> = {
  request_verified: 'Solicitud verificada', approve: 'Aprobado', reject: 'Rechazado', suspend: 'Suspendido',
  reactivate: 'Reactivado', revoke: 'Revocado',
  admin_notified: 'Aviso enviado al propietario', admin_notification_failed: 'Aviso al propietario NO enviado (error de correo)',
  admin_notification_not_configured: 'Aviso al propietario no enviado (correo sin configurar)',
  user_notified: 'Aviso enviado al solicitante', user_notification_failed: 'Aviso al solicitante NO enviado (error de correo)',
  user_notification_not_configured: 'Aviso al solicitante no enviado (correo sin configurar)',
}

export function platformLabel(value: string | null): string {
  if (!value) return '—'
  return value.split(',').map(p => PLATFORM_NAMES[p as Platform] ?? p).join(' + ')
}

export class AccessApiError extends Error {
  constructor(message: string, readonly status: number, readonly code: string | null, readonly retryAfter: number | null = null) {
    super(message)
  }
}

export function createAccessApi(base: string) {
  const root = base.replace(/\/$/, '')
  async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    let response: Response
    try {
      response = await fetch(`${root}${path}`, {
        ...init,
        credentials: 'include',
        headers: { Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(init.headers ?? {}) },
      })
    } catch {
      throw new AccessApiError('No se pudo conectar con el servidor de accesos.', 0, 'connection')
    }
    if (response.status === 204) return undefined as T
    let body: unknown = null
    try { body = await response.json() } catch { body = null }
    if (!response.ok) {
      const detail = body && typeof body === 'object' ? (body as { detail?: unknown }).detail : null
      const message = detail && typeof detail === 'object' && typeof (detail as { message?: unknown }).message === 'string'
        ? (detail as { message: string }).message
        : typeof detail === 'string' ? detail : `Error ${response.status}`
      const code = detail && typeof detail === 'object' && typeof (detail as { code?: unknown }).code === 'string' ? (detail as { code: string }).code : null
      const retry = Number(response.headers.get('Retry-After'))
      throw new AccessApiError(message, response.status, code, Number.isFinite(retry) && retry > 0 ? retry : null)
    }
    return body as T
  }
  const json = (method: string, payload: unknown): RequestInit => ({ method, body: JSON.stringify(payload) })
  return {
    me: () => call<Me>('/api/v1/access/me'),
    config: () => call<AccessConfig>('/api/v1/access/config'),
    requestCode: (email: string, platforms: Platform[], website: string) =>
      call<{ status: string; message: string }>('/api/v1/access/request-code', json('POST', { email, platforms, website })),
    verify: (email: string, code: string) => call<Me>('/api/v1/access/verify', json('POST', { email, code })),
    logout: () => call<void>('/api/v1/access/logout', { method: 'POST' }),
    adminLogin: (token: string) => call<{ authenticated: boolean }>('/api/v1/admin/session', json('POST', { token })),
    adminLogout: () => call<void>('/api/v1/admin/session', { method: 'DELETE' }),
    summary: () => call<AdminSummary>('/api/v1/admin/access/summary'),
    users: (q: string, status: string) => {
      const params = new URLSearchParams()
      if (q) params.set('q', q)
      if (status) params.set('status', status)
      return call<{ items: AdminUser[]; count: number }>(`/api/v1/admin/access/users?${params.toString()}`)
    },
    history: (id: number) => call<{ user: AdminUser; events: AccessEvent[] }>(`/api/v1/admin/access/users/${id}/history`),
    action: (id: number, action: AdminAction, platforms: Platform[]) =>
      call<AdminUser>(`/api/v1/admin/access/users/${id}/actions`, json('POST', { action, platforms })),
    exportData: () => call<unknown>('/api/v1/admin/access/export'),
    backup: () => call<{ status: string; file: string }>('/api/v1/admin/access/backup', { method: 'POST' }),
  }
}

export type AccessApi = ReturnType<typeof createAccessApi>

export function formatDate(iso: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '—' : new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', dateStyle: 'medium', timeStyle: 'short' }).format(d)
}
