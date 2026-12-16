import { useCallback, useEffect, useMemo, useState } from 'react'
import { createAccessApi, formatDate, type BetPracticePanel, type BetPracticeUser, type PanelAction } from './accessApi'
import { decisionText } from './AccessGate'

const STATUS: Record<BetPracticeUser['status'], string> = {
  pending: 'Pendiente', approved: 'Aprobado', rejected: 'Rechazado', revoked: 'Revocado', expired: 'Vencida',
}
const ACTIONS: Record<BetPracticeUser['status'], PanelAction[]> = {
  pending: ['approve', 'reject'], expired: ['approve', 'reject'], approved: ['revoke'], rejected: ['approve'], revoked: ['approve'],
}
const LABELS: Record<PanelAction, string> = { approve: 'Aprobar', reject: 'Rechazar', revoke: 'Revocar' }
const EVENTS: Record<string, string> = {
  requested: 'Solicitó acceso', approve: 'Aprobado', reject: 'Rechazado', revoke: 'Revocado', login: 'Ingresó',
  owner_notice_issued: 'Aviso al propietario preparado', owner_notice_sent: 'Aviso al propietario enviado',
  owner_notice_failed: 'Aviso al propietario NO enviado', owner_notice_limited: 'Aviso omitido: límite diario de correos',
  login_link_issued: 'Enlace de ingreso preparado', login_link_sent: 'Enlace de ingreso enviado', login_link_failed: 'Enlace de ingreso NO enviado',
  login_link_created_by_owner: 'Enlace creado desde el panel', rejection_sent: 'Aviso de rechazo enviado', rejection_failed: 'Aviso de rechazo NO enviado',
  request_dropped_capacity: 'Solicitud descartada: demasiadas pendientes',
}
const ACTORS: Record<string, string> = { visitor: 'visitante', system: 'sistema', owner_email: 'propietario (correo)', owner_panel: 'propietario (panel)' }

/** Solicitudes, revocaciones y registro de BET PRACTICE. Funciona aunque falle el proveedor de correo. */
export function BetPracticeAdmin({ apiBase }: { apiBase: string }) {
  const api = useMemo(() => createAccessApi(apiBase), [apiBase])
  const [panel, setPanel] = useState<BetPracticePanel | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [link, setLink] = useState<{ email: string; url: string } | null>(null)

  const run = useCallback(async (task?: () => Promise<void>) => {
    setBusy(true); setError(''); setMessage(''); setLink(null)
    try {
      await task?.()
      setPanel(await api.betpracticePanel())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar la acción.')
    } finally { setBusy(false) }
  }, [api])
  useEffect(() => { void run() }, [run])

  return (
    <section className="ag-admin">
      <header className="ag-admin-head">
        <div><h2>ACCESOS A BET PRACTICE</h2><p>Solo afecta a BET PRACTICE. El Escáner tiene su propio acceso.</p></div>
        <button type="button" className="ag-secondary" disabled={busy} onClick={() => void run()}>{busy ? 'Cargando…' : 'Actualizar'}</button>
      </header>

      {panel && !panel.enabled && <p className="ag-mailstatus warn">Las solicitudes están desactivadas (BETPRACTICE_ACCESS_ENABLED).</p>}
      {panel && panel.missing_variables.length > 0 && <p className="ag-mailstatus warn">Correo sin configurar. Falta en Railway: {panel.missing_variables.join(', ')}.</p>}
      {message && <p className="ag-ok" role="status">{message}</p>}
      {error && <p className="ag-error" role="alert">{error}</p>}
      {link && (
        <div className="ag-history">
          <h3>Enlace personal para {link.email}</h3>
          <p className="ag-muted">Vence en 15 minutos y sirve una sola vez. Enviáselo solo a esa persona.</p>
          <div className="ag-filters"><input readOnly value={link.url} aria-label="Enlace de ingreso" onFocus={e => e.target.select()} /></div>
        </div>
      )}

      <div className="ag-table-wrap">
        <table className="ag-table">
          <thead><tr><th>CORREO</th><th>SOLICITUD</th><th>ESTADO</th><th>SESIONES</th><th>ACCIONES</th></tr></thead>
          <tbody>
            {panel?.users.map(u => (
              <tr key={u.id}>
                <td><b>{u.email}</b></td>
                <td>{formatDate(u.requested_at)}</td>
                <td><span className={`ag-pill ag-${u.status}`}>{STATUS[u.status]}</span></td>
                <td>{u.active_sessions}</td>
                <td><div className="ag-actions">
                  {u.owner && <span className="ag-muted">Propietario</span>}
                  {ACTIONS[u.status].filter(a => !u.owner || a === 'approve').map(a => (
                    <button key={a} type="button" className={`ag-act ag-act-${a}`} disabled={busy}
                      onClick={() => void run(async () => setMessage(decisionText(await api.betpracticeAction(u.id, a))))}>{LABELS[a]}</button>
                  ))}
                  {u.status === 'approved' && (
                    <button type="button" className="ag-act" disabled={busy}
                      onClick={() => void run(async () => setLink({ email: u.email, url: (await api.betpracticeLoginLink(u.id)).url }))}>Crear enlace</button>
                  )}
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
        {panel && !panel.users.length && <p className="ag-muted ag-empty">Todavía no hay solicitudes.</p>}
      </div>

      {panel && panel.audit.length > 0 && (
        <details className="ag-history">
          <summary>Registro de actividad ({panel.audit.length})</summary>
          <ul>{panel.audit.map((e, i) => <li key={i}>{formatDate(e.created_at)} · {e.email ?? '—'} · {EVENTS[e.action] ?? e.action} · {ACTORS[e.actor] ?? e.actor}</li>)}</ul>
        </details>
      )}
    </section>
  )
}
