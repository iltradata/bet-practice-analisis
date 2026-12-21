import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { LogOut } from 'lucide-react';
import type { AccessContext } from '../access/AccessGate';
import { createAccessApi } from '../access/accessApi';
import { StudioProvider, useStudio } from './store';
import { CanConfigure, Loading, useRoute } from './ui';
import { realApi } from '../realApi';
import { setCentralWriter } from './central';
import { USAGE_EVENT, parseUsage, usageLevel, usageText, type ApiUsage } from './usage';
import { PrePartido } from './pages/PrePartido';
import './studio.css';
import './bp.css';
import './rediseno.css';
import './avisos.css';

const Dashboard = lazy(() => import('./pages/Dashboard').then(m => ({ default: m.Dashboard })));
const Explorer = lazy(() => import('./pages/Explorer').then(m => ({ default: m.Explorer })));
const RealOdds = lazy(() => import('./pages/RealOdds').then(m => ({ default: m.RealOdds })));
const Live = lazy(() => import('./pages/Live').then(m => ({ default: m.Live })));
const Backtesting = lazy(() => import('./pages/Backtesting').then(m => ({ default: m.Backtesting })));
const Favorites = lazy(() => import('./pages/Favorites').then(m => ({ default: m.Favorites })));
const MyBets = lazy(() => import('./pages/MyBets').then(m => ({ default: m.MyBets })));
const Profile = lazy(() => import('./pages/Profile').then(m => ({ default: m.Profile })));
const Trends = lazy(() => import('../tendencias/Tendencias').then(m => ({ default: m.Tendencias })));
const SettingsPage = lazy(() => import('./pages/Settings').then(m => ({ default: m.SettingsPage })));
const BetPracticeAdmin = lazy(() => import('../access/BetPracticeAdmin').then(m => ({ default: m.BetPracticeAdmin })));

/** Pestañas principales: plataforma especializada en Más de 0,5 goles al primer tiempo. */
export const NAV = [
  { id: 'prepartido', label: '1 GOL PRIMER TIEMPO', icon: '' },
  { id: 'tendencias', label: 'TENDENCIAS DE LOS EQUIPOS', icon: '' },
  { id: 'favoritos', label: 'FAVORITOS', icon: '' },
  { id: 'configuracion', label: 'AJUSTES', icon: '' },
  { id: 'perfil', label: 'PERFIL', icon: '' },
] as const;
// Fuera de la navegación pero conservadas (sus datos —apuestas, favoritos, registros— no se borran): siguen abriendo por enlace.
// «favoritos-vip»: fuera de la navegación; sus datos (marca ♛) se conservan y la ruta sigue abriendo.
const OTHER_PAGES = ['backtesting', 'favoritos-vip', 'configuracion', 'cuota-real', 'accesos', 'en-vivo', 'mis-partidos', 'explorar', 'dashboard'];
/** Solo para los correos que autoriza el backend; «cuota-real» edita los mismos perfiles que PERFIL y se abre desde AJUSTES. */
export const RESTRICTED = ['configuracion', 'perfil', 'cuota-real'];
export const navFor = (canConfigure: boolean) => NAV.filter(n => canConfigure || !RESTRICTED.includes(n.id));

/** Vuelve a verificar la sesión en el servidor antes de mostrar nada; sin confirmación, avisa y lleva a la tabla principal. */
export function Restricted({ allowed, apiBase, children }: { allowed: boolean; apiBase: string; children: ReactNode }) {
  const { notify } = useStudio();
  const [verified, setVerified] = useState(false);
  useEffect(() => {
    let alive = true;
    void (allowed ? createAccessApi(apiBase).canConfigure() : Promise.resolve(false)).then(ok => {
      if (!alive) return;
      if (ok) { setVerified(true); return; }
      notify('Acceso denegado: esta sección es privada.', 'error');
      window.location.replace('#/prepartido');
    });
    return () => { alive = false; };
  }, [allowed, apiBase, notify]);
  return verified ? <>{children}</> : <Loading />;
}

function Shell({ access, apiBase }: { access: AccessContext; apiBase: string }) {
  const route = useRoute();
  const { toast, ready } = useStudio();
  const known = NAV.some(n => n.id === route.page) || OTHER_PAGES.includes(route.page);
  const page = known ? route.page : 'prepartido';
  const canConfigure = access.me.can_configure === true;
  const nav = navFor(canConfigure);
  useEffect(() => { document.title = !canConfigure && RESTRICTED.includes(page) ? 'BET PRACTICE ANÁLISIS' : `${NAV.find(n => n.id === page)?.label ?? 'Ajustes'} · BET PRACTICE ANÁLISIS`; }, [page, canConfigure]);

  // Usar BET PRACTICE no alcanza para administrar: lo decide el backend. Con la sesión administrativa vencida se pide la credencial.
  const canManage = access.me.is_admin || access.me.can_manage === true;
  useEffect(() => setCentralWriter(canManage || access.me.owner === true), [canManage, access.me.owner]);

  return (
    <CanConfigure.Provider value={canConfigure}><div className="studio">
      <header className="bp-top">
        <a className="bp-brand" href="#/prepartido" aria-label="BET PRACTICE ANÁLISIS"><span className="b1">BET PRACTICE</span> <span className="b2">ANÁLISIS</span></a>
        <nav className="bp-nav" aria-label="Secciones">
          {nav.map(n => (
            <a key={n.id} href={`#/${n.id}`} className={`bp-pill ${page === n.id ? 'on' : ''}`} aria-current={page === n.id ? 'page' : undefined}>
              {n.icon ? <span aria-hidden="true">{n.icon}</span> : null}
              {n.label}
            </a>
          ))}
          {(canManage || access.me.owner) && <a href={canManage ? '#/accesos' : '#/propietario'} className={`bp-pill ${page === 'accesos' ? 'on' : ''}`} aria-current={page === 'accesos' ? 'page' : undefined}>ACCESOS</a>}
        </nav>
        <div className="bp-top-right">
          <ApiUsageBadge />
          {!access.me.dev_bypass && (
            <button type="button" className="bp-linkbtn" onClick={() => void access.logout()} title="Cerrar sesión" aria-label="Cerrar sesión"><LogOut size={14} /></button>
          )}
        </div>
      </header>
      {access.me.dev_bypass && <div className="st-devbar">Modo desarrollo local: acceso sin aprobación (ACCESS_DEV_BYPASS). No disponible en producción.</div>}
      <main className="st-main">
        {!ready ? <Loading /> : (
          <PageBoundary key={page}><Suspense fallback={<Loading />}>
            {page === 'prepartido' && <PrePartido route={route} />}
            {page === 'dashboard' && <div className="bp-page"><Dashboard /></div>}
            {page === 'explorar' && <div className="bp-page"><Explorer route={route} /></div>}
            {page === 'cuota-real' && <Restricted allowed={canConfigure} apiBase={apiBase}><div className="bp-page"><RealOdds /></div></Restricted>}
            {page === 'en-vivo' && <Live />}
            {page === 'backtesting' && <div className="bp-page"><Backtesting /></div>}
            {page === 'favoritos' && <Favorites />}
            {page === 'favoritos-vip' && <Favorites vip />}
            {page === 'tendencias' && <Trends route={route} />}
            {page === 'mis-partidos' && <div className="bp-page"><MyBets /></div>}
            {page === 'perfil' && <Restricted allowed={canConfigure} apiBase={apiBase}><Profile /></Restricted>}
            {page === 'configuracion' && <Restricted allowed={canConfigure} apiBase={apiBase}><div className="bp-page"><SettingsPage /></div></Restricted>}
            {page === 'accesos' && canManage && <div className="bp-page st-admin-wrap"><BetPracticeAdmin apiBase={apiBase} /></div>}
          </Suspense></PageBoundary>
        )}
      </main>
      {toast && <div className={`st-toast ${toast.kind}`} role="status">{toast.message}</div>}
    </div></CanConfigure.Provider>
  );
}

export default function StudioApp({ access, apiBase }: { access: AccessContext; apiBase: string }) {
  return <StudioProvider><Shell access={access} apiBase={apiBase} /></StudioProvider>;
}

/**
 * Consumo diario de API-Football de la cuenta compartida (Escáner + Bet Practice), leído del backend
 * (/api/v1/betpractice/usage → APIQuotaManager; nunca consulta al proveedor). Sin dato real: «API —».
 */
function ApiUsageBadge() {
  const [usage, setUsage] = useState<ApiUsage | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    const load = () => realApi.usage().then(b => { if (!alive) return; const u = parseUsage(b); setUsage(u); setErr(u ? '' : 'Respuesta sin datos de consumo'); })
      .catch(e => { if (alive) { setUsage(null); setErr((e as Error).message); } });
    void load();
    const id = window.setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 120_000);
    const on = () => void load();
    window.addEventListener(USAGE_EVENT, on);
    return () => { alive = false; window.clearInterval(id); window.removeEventListener(USAGE_EVENT, on); };
  }, []);
  const level = usageLevel(usage);
  const title = usage
    ? `Consumo diario de API-Football (cuenta compartida Escáner + Bet Practice): ${usage.used} usadas, ${usage.remaining} restantes de ${usage.limit}. Se reinicia a las 00:00 UTC. Fuente: ${usage.source === 'provider' ? 'contador del proveedor' : 'reservas del backend'}. Clic para actualizar.`
    : `Consumo no disponible${err ? `: ${err}` : ''}. Clic para reintentar.`;
  return <button type="button" className={`bp-usage ${level}`} title={title} onClick={() => window.dispatchEvent(new Event(USAGE_EVENT))}>{usageText(usage)}<i style={{ width: `${usage ? Math.min(100, (usage.used / usage.limit) * 100) : 0}%` }} /></button>;
}

/** Un error en una página se muestra en esa página y no deja en blanco la aplicación. */
class PageBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="st-notice error">
        La página tuvo un error inesperado: {this.state.error.message}.{' '}
        <button type="button" className="st-link" onClick={() => this.setState({ error: null })}>Reintentar</button>
      </div>
    );
  }
}
