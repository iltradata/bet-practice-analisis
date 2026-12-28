import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createAccessApi, AccessApiError, formatDate, isOwnerSession, type AccessApi, type DecisionPreview, type DecisionResult, type Me } from './accessApi'

// Ingreso de BET PRACTICE: solicitud por correo, aprobación del propietario y enlace personal de un solo uso.
// Toda la autorización vive en el backend; aquí no se guarda ningún enlace, sesión ni credencial.

export type AccessContext = { me: Me; logout: () => Promise<void>; refresh: () => Promise<void> }

export type GateRoute = { page: 'ingresar' | 'autorizar'; token: string } | { page: 'propietario' } | { page: 'solicitar' }

/** Rutas propias del ingreso. «#/propietario» es la recuperación del dueño y no se enlaza desde la pantalla pública. */
export function parseGateRoute(hash: string): GateRoute {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?')
  const token = new URLSearchParams(query).get('t') ?? ''
  if ((path === 'ingresar' || path === 'autorizar') && token) return { page: path, token }
  return path === 'propietario' ? { page: 'propietario' } : { page: 'solicitar' }
}

const HOME = '#/prepartido'
const RECHECK_MS = 120_000

/** Qué hacer cuando el servidor vuelve a informar la sesión: otra cuenta (o ninguna) obliga a empezar de cero, sin nada de la anterior. */
export function sessionChange(before: Me | null, now: Me): 'same' | 'update' | 'restart' {
  if (!before) return 'update'
  if (before.authenticated && (!now.authenticated || before.email !== now.email)) return 'restart'
  return JSON.stringify(before) === JSON.stringify(now) ? 'same' : 'update'
}

/** Avisa a las otras pestañas que cambió la sesión. No lleva datos: cada una le pregunta al servidor. */
function sessionChannel(): BroadcastChannel | null {
  return typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('bp-session')
}
function announce(): void {
  const channel = sessionChannel()
  channel?.postMessage('changed')
  channel?.close()
}

const COOKIE_BLOCKED = 'Tu navegador bloqueó la cookie de sesión, por eso no se pudo abrir el ingreso. Actualizá el navegador '
  + '(en iPhone, iOS) o permití las cookies entre sitios, y después pedí otro enlace.'

function describe(error: unknown): string {
  if (!(error instanceof AccessApiError)) return 'Ocurrió un error inesperado.'
  return error.retryAfter ? `${error.message} Reintentá en ${Math.ceil(error.retryAfter / 60)} min.` : error.message
}

/** `visitor`: lo único que se ve sin ingresar, y solo en su propia dirección. */
export function AccessGate({ apiBase, visitor, children }: { apiBase: string; visitor?: { shows: (hash: string) => boolean; screen: ReactNode }; children: (ctx: AccessContext) => ReactNode }) {
  const api = useMemo(() => createAccessApi(apiBase), [apiBase])
  const [me, setMe] = useState<Me | null>(null)
  const [loadError, setLoadError] = useState('')
  const [route, setRoute] = useState(() => parseGateRoute(window.location.hash))
  const [open, setOpen] = useState(() => !!visitor?.shows(window.location.hash))

  const current = useRef<Me | null>(null)
  const apply = useCallback((now: Me) => {
    const change = sessionChange(current.current, now)
    if (change === 'same') return
    current.current = now
    if (change === 'restart') {
      setMe(now.authenticated ? null : now) // primero desaparece lo de la cuenta anterior; después se recarga todo
      if (!('token' in parseGateRoute(window.location.hash))) window.location.replace('#/') // un enlace del correo abierto se conserva
      window.location.reload()
    } else setMe(now)
  }, [])

  const refresh = useCallback(async () => {
    try {
      setLoadError('')
      apply(await api.betpracticeMe())
    } catch (error) {
      setLoadError(describe(error))
    }
  }, [api, apply])

  useEffect(() => { void refresh() }, [refresh])
  // La sesión puede vencer o cambiar en otra pestaña: se vuelve a preguntar al volver, al recibir el aviso y cada dos minutos.
  useEffect(() => {
    let last = Date.now()
    const recheck = () => { last = Date.now(); void api.betpracticeMe().then(apply, () => undefined) } // sin conexión no se decide nada
    const back = () => { if (!document.hidden && Date.now() - last > 3000) recheck() }
    const restored = (event: PageTransitionEvent) => { if (event.persisted) recheck() }
    const timer = window.setInterval(() => { if (!document.hidden) recheck() }, RECHECK_MS)
    const channel = sessionChannel()
    channel?.addEventListener('message', recheck)
    window.addEventListener('focus', back)
    window.addEventListener('pageshow', restored)
    document.addEventListener('visibilitychange', back)
    return () => {
      window.clearInterval(timer)
      channel?.close()
      window.removeEventListener('focus', back)
      window.removeEventListener('pageshow', restored)
      document.removeEventListener('visibilitychange', back)
    }
  }, [api, apply])
  useEffect(() => {
    const on = () => { setRoute(parseGateRoute(window.location.hash)); setOpen(!!visitor?.shows(window.location.hash)) }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [visitor])

  const logout = useCallback(async () => {
    // Pueden estar abiertas a la vez la sesión del propietario y la de un correo: se cierran todas, aunque una falle.
    await Promise.allSettled([api.adminLogout(), api.betpracticeLogout(), api.logout()])
    announce()
    await refresh()
  }, [api, refresh])

  /** Después de ingresar: comprueba que el navegador haya conservado la sesión antes de abrir la aplicación. */
  const enter = useCallback(async (target: string) => {
    const now = await api.betpracticeMe()
    if (!now.authenticated) throw new AccessApiError(COOKIE_BLOCKED, 0, 'cookie_blocked')
    const restart = sessionChange(current.current, now) === 'restart'
    current.current = now
    setMe(restart ? null : now)
    window.location.replace(target)
    announce()
    if (restart) window.location.reload()
  }, [api])

  // La decisión del propietario depende solo de su enlace, no de quién tenga la sesión abierta en ese navegador.
  if (route.page === 'autorizar') return <DecisionScreen key={route.token} api={api} token={route.token} />

  if (!me) {
    return (
      <Screen title={loadError ? 'SIN CONEXIÓN' : undefined}>
        {loadError
          ? <><p className="bpg-alert" role="alert">{loadError}</p><button type="button" className="bpg-primary" onClick={() => void refresh()}>REINTENTAR</button></>
          : <p className="bpg-muted" role="status">Comprobando autorización…</p>}
      </Screen>
    )
  }
  // Con una cuenta común abierta no se ofrece: para recuperar el acceso del propietario primero hay que cerrar esa sesión.
  if (route.page === 'propietario' && !me.is_admin && (!me.authenticated || isOwnerSession(me))) return <OwnerScreen api={api} onEnter={() => enter('#/accesos')} />
  // El enlace del correo también sirve con la sesión del propietario abierta (esa sesión no tiene correo).
  if (route.page === 'ingresar' && !me.email) return <LoginLinkScreen key={route.token} api={api} token={route.token} onEnter={() => enter(HOME)} />
  if (me.authenticated) return <>{children({ me, logout, refresh })}</>
  return open ? <>{visitor?.screen}</> : <RequestScreen api={api} />
}

export function Screen({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <main className="bpg-screen">
      <div className="bpg-card">
        <header className="bpg-brand">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={56} height={56} />
          <div><h1>BET PRACTICE <b>ANÁLISIS</b></h1><p>Proyecto independiente de análisis de fútbol</p></div>
        </header>
        {title && <h2>{title}</h2>}
        {children}
      </div>
    </main>
  )
}

export function RequestScreen({ api }: { api: AccessApi }) {
  const [email, setEmail] = useState('')
  const [website, setWebsite] = useState('')
  const [available, setAvailable] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    api.betpracticeConfig().then(c => { if (alive) setAvailable(c.requests_available) }).catch(() => { if (alive) setAvailable(false) })
    return () => { alive = false }
  }, [api])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true); setError('')
    try {
      setMessage((await api.requestAccess(email.trim(), website)).message)
    } catch (err) { setError(describe(err)) } finally { setBusy(false) }
  }

  if (message) {
    return (
      <Screen title="SOLICITAR ACCESO">
        <p className="bpg-done" role="status">{message}</p>
        <p className="bpg-muted">Si no ves el correo, revisá la carpeta de spam.</p>
        <button type="button" className="bpg-secondary" onClick={() => { setMessage(''); setEmail('') }}>Usar otro correo</button>
      </Screen>
    )
  }
  return (
    <Screen title="SOLICITAR ACCESO">
      <p className="bpg-muted">Ingresá tu correo. Si ya estás autorizado, te llegará un enlace para ingresar.</p>
      <form onSubmit={submit} className="bpg-form">
        <label>Correo electrónico
          <input type="email" name="email" required autoComplete="email" inputMode="email" maxLength={254} value={email} onChange={e => setEmail(e.target.value)} placeholder="tu@correo.com" />
        </label>
        <input className="bpg-hp" tabIndex={-1} autoComplete="off" aria-hidden="true" name="website" value={website} onChange={e => setWebsite(e.target.value)} />
        <button type="submit" className="bpg-primary" disabled={busy || available !== true}>{busy ? 'ENVIANDO…' : 'SOLICITAR AUTORIZACIÓN'}</button>
      </form>
      {available === false && <p className="bpg-alert">Las solicitudes de acceso todavía no están habilitadas. No se envió nada.</p>}
      {error && <p className="bpg-alert" role="alert">{error}</p>}
      <a className="bpg-open" href="#/radar">RADAR DE CUOTAS<small>Abrir sin ingresar</small></a>
    </Screen>
  )
}

/** El enlace se usa al pulsar el botón: así una vista previa automática del correo no lo consume. */
function LoginLinkScreen({ api, token, onEnter }: { api: AccessApi; token: string; onEnter: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function open() {
    setBusy(true); setError('')
    try {
      await api.loginWithLink(token)
      await onEnter()
    } catch (err) { setError(describe(err)); setBusy(false) }
  }
  return (
    <Screen title={error ? 'NO SE PUDO INGRESAR' : 'TU ACCESO ESTÁ LISTO'}>
      {error ? (
        <>
          <p className="bpg-alert" role="alert">{error}</p>
          <button type="button" className="bpg-primary" onClick={() => window.location.replace('#/')}>PEDIR OTRO ENLACE</button>
        </>
      ) : (
        <>
          <p className="bpg-muted">La sesión quedará abierta 30 días en este navegador. El enlace sirve una sola vez.</p>
          <button type="button" className="bpg-primary" disabled={busy} onClick={() => void open()}>{busy ? 'INGRESANDO…' : 'INGRESAR'}</button>
        </>
      )}
    </Screen>
  )
}

function DecisionScreen({ api, token }: { api: AccessApi; token: string }) {
  const [preview, setPreview] = useState<DecisionPreview | null>(null)
  const [result, setResult] = useState<DecisionResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    api.previewDecision(token).then(p => { if (alive) setPreview(p) }).catch(err => { if (alive) setError(describe(err)) })
    return () => { alive = false }
  }, [api, token])

  async function confirm() {
    setBusy(true); setError('')
    try { setResult(await api.decide(token)) } catch (err) { setError(describe(err)) } finally { setBusy(false) }
  }

  if (result) return <Screen title={result.status === 'approved' ? 'ACCESO APROBADO' : 'SOLICITUD RECHAZADA'}><p className="bpg-done" role="status">{decisionText(result)}</p></Screen>
  if (!preview) {
    return (
      <Screen title="SOLICITUD DE ACCESO">
        {error ? <p className="bpg-alert" role="alert">{error}</p> : <p className="bpg-muted" role="status">Abriendo la solicitud…</p>}
      </Screen>
    )
  }
  const approve = preview.decision === 'approve'
  return (
    <Screen title={approve ? 'APROBAR ACCESO' : 'RECHAZAR SOLICITUD'}>
      <dl className="bpg-data">
        <dt>Correo</dt><dd>{preview.email}</dd>
        <dt>Solicitud</dt><dd>{formatDate(preview.requested_at)}</dd>
      </dl>
      <p className="bpg-muted">{approve
        ? 'Esta persona podrá usar BET PRACTICE y recibirá un enlace de ingreso. Podés revocarlo cuando quieras.'
        : 'Esta persona no podrá ingresar y recibirá un aviso.'}</p>
      <button type="button" className={approve ? 'bpg-primary' : 'bpg-secondary'} disabled={busy} onClick={() => void confirm()}>
        {busy ? 'GUARDANDO…' : approve ? 'CONFIRMAR APROBACIÓN' : 'CONFIRMAR RECHAZO'}
      </button>
      {error && <p className="bpg-alert" role="alert">{error}</p>}
      <p className="bpg-muted">Nada cambia hasta que confirmes. Si no querés decidir ahora, cerrá esta página.</p>
    </Screen>
  )
}

/** Dice lo que pasó de verdad con el correo: nunca da por enviado un mensaje que falló. */
export function decisionText(r: DecisionResult): string {
  if (r.status === 'approved') {
    return r.email_sent
      ? `${r.email} quedó autorizado y se le envió su enlace de ingreso.`
      : `${r.email} quedó autorizado, pero no se pudo enviar el correo. Creá su enlace desde Accesos y pasáselo por otro medio.`
  }
  if (r.status === 'revoked') return `${r.email} ya no tiene acceso. Sus sesiones se cerraron.`
  return `La solicitud de ${r.email} fue rechazada${r.email_sent ? ' y se le avisó por correo' : ', pero no se le pudo avisar por correo'}.`
}

/** Recuperación exclusiva del propietario: la credencial se envía una vez al backend y no se guarda en el navegador. */
function OwnerScreen({ api, onEnter }: { api: AccessApi; onEnter: () => Promise<void> }) {
  const [credential, setCredential] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true); setError('')
    try {
      await api.adminLogin(credential)
      await onEnter()
    } catch (err) {
      setError(err instanceof AccessApiError && err.status === 401 ? 'Credencial no válida.' : describe(err))
    } finally { setCredential(''); setBusy(false) }
  }
  return (
    <Screen title="ADMINISTRACIÓN">
      <p className="bpg-muted">Ingreso exclusivo del propietario.</p>
      <form onSubmit={submit} className="bpg-form">
        <input className="bpg-hp" type="text" name="username" autoComplete="username" value="propietario" readOnly tabIndex={-1} aria-hidden="true" />
        <label>Credencial
          <input type="password" name="password" autoComplete="current-password" required minLength={32} value={credential} onChange={e => setCredential(e.target.value)} />
        </label>
        <button type="submit" className="bpg-primary" disabled={busy || credential.length < 32}>{busy ? 'INGRESANDO…' : 'INGRESAR'}</button>
      </form>
      {error && <p className="bpg-alert" role="alert">{error}</p>}
    </Screen>
  )
}
