import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { createAccessApi, AccessApiError, PLATFORM_NAMES, STATUS_NAMES, type Me, type Platform } from './accessApi'

export type AccessContext = { me: Me; logout: () => Promise<void>; refresh: () => Promise<void> }

type Props = {
  apiBase: string
  platform: Platform
  title: string
  subtitle: string
  children: (ctx: AccessContext) => ReactNode
}

type Step = 'email' | 'code'

export function AccessGate({ apiBase, platform, title, subtitle, children }: Props) {
  const api = useMemo(() => createAccessApi(apiBase), [apiBase])
  const [me, setMe] = useState<Me | null>(null)
  const [loadError, setLoadError] = useState('')
  const [emailAvailable, setEmailAvailable] = useState<boolean | null>(null)
  // Personal mode (backend default): only the owner signs in; visitor requests are disabled.
  const [personal, setPersonal] = useState(true)

  const refresh = useCallback(async () => {
    try {
      setLoadError('')
      const [current, config] = await Promise.all([api.me(), api.config().catch(() => null)])
      setMe(current)
      setEmailAvailable(config ? config.email_verification_available : null)
      setPersonal(config ? config.personal_mode !== false : true)
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Error de conexión')
    }
  }, [api])

  useEffect(() => { void refresh() }, [refresh])

  const logout = useCallback(async () => {
    try {
      if (me?.is_admin || me?.owner) await api.adminLogout()
      await api.logout()
    } finally {
      await refresh()
    }
  }, [api, me, refresh])

  if (!me) {
    return (
      <div className="ag-screen">
        <div className="ag-card">
          <Brand title={title} subtitle={subtitle} />
          {loadError ? (
            <>
              <p className="ag-error">{loadError} No se muestra ningún contenido hasta comprobar tu autorización.</p>
              <button type="button" className="ag-primary" onClick={() => void refresh()}>Reintentar</button>
            </>
          ) : <p className="ag-muted">Comprobando autorización…</p>}
        </div>
      </div>
    )
  }

  if (me.authenticated && (me.is_admin || me.platforms[platform] === 'approved')) {
    return <>{children({ me, logout, refresh })}</>
  }

  if (personal) {
    return <OwnerScreen api={api} title={title} subtitle={subtitle} onChanged={refresh} />
  }

  return (
    <AccessScreen api={api} me={me} platform={platform} title={title} subtitle={subtitle}
      emailAvailable={emailAvailable} onChanged={refresh} onLogout={logout} />
  )
}

function Brand({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="ag-brand">
      <div className="ag-mark">{title.split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase()}</div>
      <div><h1>{title}</h1><p>{subtitle}</p></div>
    </div>
  )
}

/** Personal mode: owner sign-in only. The credential is sent once to the backend, which answers with
 * HttpOnly cookies (30-day owner session). Nothing is written to localStorage; the browser's own
 * password manager may offer to remember it (username field "propietario"). */
function OwnerScreen({ api, title, subtitle, onChanged }: {
  api: ReturnType<typeof createAccessApi>; title: string; subtitle: string; onChanged: () => Promise<void>
}) {
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true); setError('')
    try {
      await api.adminLogin(token)
      setToken('')
      await onChanged()
    } catch (err) {
      setToken('')
      if (err instanceof AccessApiError) {
        setError(err.status === 401 ? 'Credencial no válida.'
          : err.status === 429 ? `Demasiados intentos. Espera ${err.retryAfter ? Math.ceil(err.retryAfter / 60) + ' min' : 'unos minutos'}.`
            : err.message)
      } else setError('Ocurrió un error inesperado.')
    } finally { setBusy(false) }
  }

  return (
    <div className="ag-screen">
      <div className="ag-card">
        <Brand title={title} subtitle={subtitle} />
        <h2>Ingreso del propietario</h2>
        <p className="ag-muted">Uso personal. Ingresa tu credencial privada; la sesión queda abierta 30 días en este navegador.</p>
        <form onSubmit={submit} className="ag-form">
          <input className="ag-hp" type="text" name="username" autoComplete="username" value="propietario" readOnly tabIndex={-1} aria-hidden="true" />
          <label>Credencial privada
            <input type="password" name="password" autoComplete="current-password" required minLength={32} autoFocus
              value={token} onChange={e => setToken(e.target.value)} />
          </label>
          <button type="submit" className="ag-primary" disabled={busy || token.length < 32}>{busy ? 'Ingresando…' : 'INGRESAR'}</button>
        </form>
        {error && <p className="ag-error" role="alert">{error}</p>}
        <small className="ag-muted">La credencial se envía solo al servidor y no se guarda en el almacenamiento de la página.</small>
      </div>
    </div>
  )
}

function AccessScreen({ api, me, platform, title, subtitle, emailAvailable, onChanged, onLogout }: {
  api: ReturnType<typeof createAccessApi>; me: Me; platform: Platform; title: string; subtitle: string
  emailAvailable: boolean | null; onChanged: () => Promise<void>; onLogout: () => Promise<void>
}) {
  const [step, setStep] = useState<Step>('email')
  const [email, setEmail] = useState(me.email ?? '')
  const [code, setCode] = useState('')
  const [website, setWebsite] = useState('')
  const [platforms, setPlatforms] = useState<Platform[]>([platform])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [ownerOpen, setOwnerOpen] = useState(false)
  const [ownerToken, setOwnerToken] = useState('')

  const status = me.authenticated ? me.platforms[platform] : 'none'
  const showForm = !me.authenticated || status === 'none'

  function describe(err: unknown) {
    if (err instanceof AccessApiError) return `${err.message}${err.retryAfter ? ` (reintenta en ${err.retryAfter} s)` : ''}`
    return 'Ocurrió un error inesperado.'
  }

  async function requestCode(event: FormEvent) {
    event.preventDefault()
    setBusy(true); setError(''); setMessage('')
    try {
      const result = await api.requestCode(email.trim(), platforms, website)
      setMessage(result.message)
      setStep('code')
    } catch (err) { setError(describe(err)) } finally { setBusy(false) }
  }

  async function verify(event: FormEvent) {
    event.preventDefault()
    setBusy(true); setError('')
    try {
      await api.verify(email.trim(), code.trim())
      setCode('')
      await onChanged()
    } catch (err) { setError(describe(err)) } finally { setBusy(false) }
  }

  async function ownerLogin(event: FormEvent) {
    event.preventDefault()
    setBusy(true); setError('')
    try {
      await api.adminLogin(ownerToken)
      setOwnerToken('')
      await onChanged()
    } catch (err) {
      setOwnerToken('')
      setError(err instanceof AccessApiError && err.status === 401 ? 'Credencial de propietario no válida.' : describe(err))
    } finally { setBusy(false) }
  }

  const togglePlatform = (p: Platform) =>
    setPlatforms(current => current.includes(p) ? (current.length > 1 ? current.filter(x => x !== p) : current) : [...current, p])

  return (
    <div className="ag-screen">
      <div className="ag-card">
        <Brand title={title} subtitle={subtitle} />

        {me.authenticated && status !== 'none' && (
          <div className={`ag-status ag-${status}`}>
            <strong>{status === 'pending' ? 'Solicitud verificada · PENDIENTE' : `Acceso ${STATUS_NAMES[status].toUpperCase()}`}</strong>
            <span>
              {status === 'pending'
                ? `Tu correo ${me.email} fue verificado y tu solicitud se envió al propietario, que debe aprobar tu acceso a ${PLATFORM_NAMES[platform]}. Esta pantalla no concede acceso; si el envío de correos está activo recibirás un aviso con la decisión.`
                : status === 'rejected'
                  ? `La solicitud de ${me.email} para ${PLATFORM_NAMES[platform]} fue rechazada.`
                  : `El acceso de ${me.email} a ${PLATFORM_NAMES[platform]} está bloqueado (${STATUS_NAMES[status].toLowerCase()}).`}
            </span>
            <div className="ag-row">
              <button type="button" className="ag-secondary" onClick={() => void onChanged()}>Actualizar estado</button>
              <button type="button" className="ag-link" onClick={() => void onLogout()}>Usar otro correo</button>
            </div>
          </div>
        )}

        {showForm && (
          <>
            <h2>Solicitar acceso</h2>
            <p className="ag-muted">
              Ingresa tu correo para verificarlo con un código de un solo uso. La verificación no concede acceso:
              tu solicitud quedará pendiente hasta que el propietario la apruebe.
            </p>
            {emailAvailable === false && (
              <p className="ag-warning">
                La verificación por correo todavía no está habilitada en el servidor. No se puede enviar ningún código por ahora.
              </p>
            )}
            {step === 'email' ? (
              <form onSubmit={requestCode} className="ag-form">
                <label>Correo electrónico
                  <input type="email" required autoComplete="email" maxLength={254} value={email} onChange={e => setEmail(e.target.value)} placeholder="tu@correo.com" />
                </label>
                <fieldset>
                  <legend>Plataformas</legend>
                  {(['betpractice', 'scanner'] as Platform[]).map(p => (
                    <label key={p} className="ag-check">
                      <input type="checkbox" checked={platforms.includes(p)} onChange={() => togglePlatform(p)} /> {PLATFORM_NAMES[p]}
                    </label>
                  ))}
                </fieldset>
                <input className="ag-hp" tabIndex={-1} autoComplete="off" aria-hidden="true" value={website} onChange={e => setWebsite(e.target.value)} name="website" />
                <button type="submit" className="ag-primary" disabled={busy || emailAvailable === false}>{busy ? 'Enviando…' : 'SOLICITAR ACCESO'}</button>
              </form>
            ) : (
              <form onSubmit={verify} className="ag-form">
                <p className="ag-muted">{message} Revisa {email}. El código vence en 10 minutos.</p>
                <label>Código de verificación
                  <input inputMode="numeric" pattern="\d{6}" maxLength={6} required value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} placeholder="000000" autoComplete="one-time-code" />
                </label>
                <button type="submit" className="ag-primary" disabled={busy}>{busy ? 'Verificando…' : 'VERIFICAR CORREO'}</button>
                <button type="button" className="ag-link" onClick={() => { setStep('email'); setMessage('') }}>Cambiar correo o pedir otro código</button>
              </form>
            )}
          </>
        )}

        {error && <p className="ag-error" role="alert">{error}</p>}

        <details className="ag-owner" open={ownerOpen} onToggle={e => setOwnerOpen((e.target as HTMLDetailsElement).open)}>
          <summary>Acceso del propietario</summary>
          <form onSubmit={ownerLogin} className="ag-form">
            <label>Credencial privada
              <input type="password" autoComplete="off" required minLength={32} value={ownerToken} onChange={e => setOwnerToken(e.target.value)} />
            </label>
            <button type="submit" className="ag-secondary" disabled={busy}>Ingresar como propietario</button>
            <small className="ag-muted">La credencial se envía una sola vez al servidor y no se guarda en el navegador.</small>
          </form>
        </details>
      </div>
    </div>
  )
}
