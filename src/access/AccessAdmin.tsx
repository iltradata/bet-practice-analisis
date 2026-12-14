import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  createAccessApi, EVENT_NAMES, formatDate, PLATFORM_NAMES, platformLabel, STATUS_NAMES,
  type AccessEvent, type AdminAction, type AdminSummary, type AdminUser, type Platform,
} from './accessApi'

const ACTIONS: { action: AdminAction; label: string }[] = [
  { action: 'approve', label: 'Aprobar' },
  { action: 'reject', label: 'Rechazar' },
  { action: 'suspend', label: 'Suspender' },
  { action: 'reactivate', label: 'Reactivar' },
  { action: 'revoke', label: 'Revocar' },
]

export function AccessAdmin({ apiBase }: { apiBase: string }) {
  const api = useMemo(() => createAccessApi(apiBase), [apiBase])
  const [summary, setSummary] = useState<AdminSummary | null>(null)
  const [users, setUsers] = useState<AdminUser[]>([])
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [selection, setSelection] = useState<Record<number, Platform[]>>({})
  const [history, setHistory] = useState<{ user: AdminUser; events: AccessEvent[] } | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setBusy(true); setError('')
    try {
      const [s, list] = await Promise.all([api.summary(), api.users(query.trim(), statusFilter)])
      setSummary(s); setUsers(list.items)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar la gestión de accesos.')
    } finally { setBusy(false) }
  }, [api, query, statusFilter])

  useEffect(() => { void load() }, [statusFilter]) // eslint-disable-line react-hooks/exhaustive-deps

  const platformsFor = (u: AdminUser): Platform[] => selection[u.id] ?? ['betpractice', 'scanner']

  async function act(user: AdminUser, action: AdminAction) {
    const platforms = platformsFor(user)
    setBusy(true); setError(''); setMessage('')
    try {
      await api.action(user.id, action, platforms)
      setMessage(`${user.email}: ${ACTIONS.find(a => a.action === action)?.label.toLowerCase()} · ${platforms.map(p => PLATFORM_NAMES[p]).join(' + ')}`)
      await load()
      if (history?.user.id === user.id) setHistory(await api.history(user.id))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo aplicar la acción.')
    } finally { setBusy(false) }
  }

  async function downloadExport() {
    try {
      const data = await api.exportData()
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `accesos-${new Date().toISOString().slice(0, 10)}.json`
      link.click()
      URL.revokeObjectURL(url)
    } catch (err) { setError(err instanceof Error ? err.message : 'No se pudo exportar.') }
  }

  async function serverBackup() {
    try {
      const result = await api.backup()
      setMessage(`Respaldo creado en el servidor: ${result.file}`)
    } catch (err) { setError(err instanceof Error ? err.message : 'No se pudo crear el respaldo.') }
  }

  const cards: [string, number | undefined][] = [
    ['Total de usuarios', summary?.total_users],
    ['Solicitudes pendientes', summary?.users_by_status.pending],
    ['Aprobados', summary?.users_by_status.approved],
    ['Rechazados', summary?.users_by_status.rejected],
    ['Suspendidos', summary?.users_by_status.suspended],
    ['Revocados', summary?.users_by_status.revoked],
  ]

  return (
    <section className="ag-admin">
      <header className="ag-admin-head">
        <div>
          <h2>GESTIÓN DE ACCESOS</h2>
          <p>Solicitudes verificadas por correo y permisos independientes para BET PRACTICE y ESCÁNER.</p>
        </div>
        <div className="ag-row">
          <button type="button" className="ag-secondary" onClick={() => void downloadExport()}>Exportar JSON</button>
          <button type="button" className="ag-secondary" onClick={() => void serverBackup()}>Respaldo en servidor</button>
        </div>
      </header>

      <div className="ag-cards">
        {cards.map(([label, value]) => <div key={label} className="ag-stat"><span>{label}</span><strong>{value ?? '—'}</strong></div>)}
      </div>

      {summary?.email && (
        <p className={`ag-mailstatus ${summary.email.verification_available ? 'ok' : 'warn'}`}>
          Correo: {summary.email.verification_available ? `activo (${summary.email.provider})` : 'sin configurar — nadie puede solicitar acceso'}
          {' · '}Avisos al propietario: {summary.email.admin_notifications_available ? 'activos' : 'inactivos (falta ACCESS_ADMIN_EMAIL o el correo)'}
        </p>
      )}

      <form className="ag-filters" onSubmit={e => { e.preventDefault(); void load() }}>
        <input type="search" placeholder="Buscar por correo" value={query} onChange={e => setQuery(e.target.value)} maxLength={254} />
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} aria-label="Estado">
          <option value="">Todos los estados</option>
          {(['pending', 'approved', 'rejected', 'suspended', 'revoked'] as const).map(s => <option key={s} value={s}>{STATUS_NAMES[s]}</option>)}
        </select>
        <button type="submit" className="ag-primary" disabled={busy}>{busy ? 'Cargando…' : 'Buscar'}</button>
      </form>

      {message && <p className="ag-ok" role="status">{message}</p>}
      {error && <p className="ag-error" role="alert">{error}</p>}

      <div className="ag-table-wrap">
        <table className="ag-table">
          <thead><tr><th>CORREO</th><th>SOLICITUD</th><th>BET PRACTICE</th><th>ESCÁNER</th><th>APLICAR A</th><th>ACCIONES</th></tr></thead>
          <tbody>
            {users.map(u => (
              <tr key={u.id}>
                <td><b>{u.email}</b><button type="button" className="ag-link" onClick={() => void api.history(u.id).then(setHistory)}>Historial</button></td>
                <td>{formatDate(u.requested_at)}</td>
                {(['betpractice', 'scanner'] as Platform[]).map(p => (
                  <td key={p}><span className={`ag-pill ag-${u.platforms[p].status}`}>{STATUS_NAMES[u.platforms[p].status]}</span></td>
                ))}
                <td>
                  <select value={platformsFor(u).join(',')} aria-label={`Plataformas para ${u.email}`}
                    onChange={e => setSelection(s => ({ ...s, [u.id]: e.target.value.split(',') as Platform[] }))}>
                    <option value="betpractice,scanner">Ambas</option>
                    <option value="betpractice">Solo BET PRACTICE</option>
                    <option value="scanner">Solo ESCÁNER</option>
                  </select>
                </td>
                <td className="ag-actions">
                  {ACTIONS.map(a => <button key={a.action} type="button" className={`ag-act ag-act-${a.action}`} disabled={busy} onClick={() => void act(u, a.action)}>{a.label}</button>)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!users.length && !busy && <p className="ag-muted ag-empty">No hay usuarios verificados con esos filtros.</p>}
      </div>

      {history && (
        <div className="ag-history">
          <div className="ag-row ag-between"><h3>Historial · {history.user.email}</h3><button type="button" className="ag-link" onClick={() => setHistory(null)}>Cerrar</button></div>
          <ul>
            {history.events.map((e, i) => (
              <li key={i}>{formatDate(e.created_at)} · {platformLabel(e.platform)} · {EVENT_NAMES[e.action] ?? e.action}
                {e.to_status ? ` (${e.from_status ?? '—'} → ${e.to_status})` : ''} · {e.actor}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
