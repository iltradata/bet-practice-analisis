import { Component, lazy, Suspense, useState, type ReactNode } from 'react';
import {
  Activity, BarChart3, CalendarDays, Compass, Gauge, LayoutDashboard, LogOut, Menu, Radio, Settings, Star, Ticket, X,
} from 'lucide-react';
import type { AccessContext } from '../access/AccessGate';
import { StudioProvider, useStudio } from './store';
import { go, Loading, useRoute } from './ui';
import { Dashboard } from './pages/Dashboard';
import { Coupon } from './pages/Coupon';
import './studio.css';

const Explorer = lazy(() => import('./pages/Explorer').then(m => ({ default: m.Explorer })));
const RealOdds = lazy(() => import('./pages/RealOdds').then(m => ({ default: m.RealOdds })));
const Live = lazy(() => import('./pages/Live').then(m => ({ default: m.Live })));
const Backtesting = lazy(() => import('./pages/Backtesting').then(m => ({ default: m.Backtesting })));
const Favorites = lazy(() => import('./pages/Favorites').then(m => ({ default: m.Favorites })));
const MyBets = lazy(() => import('./pages/MyBets').then(m => ({ default: m.MyBets })));
const SettingsPage = lazy(() => import('./pages/Settings').then(m => ({ default: m.SettingsPage })));
const AccessAdmin = lazy(() => import('../access/AccessAdmin').then(m => ({ default: m.AccessAdmin })));

export const NAV = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'prepartido', label: 'Prepartido', icon: CalendarDays },
  { id: 'explorar', label: 'Explorador', icon: Compass },
  { id: 'cuota-real', label: 'Cuota Real', icon: Gauge },
  { id: 'en-vivo', label: 'En vivo', icon: Radio },
  { id: 'backtesting', label: 'Backtesting', icon: BarChart3 },
  { id: 'favoritos', label: 'Favoritos', icon: Star },
  { id: 'mis-partidos', label: 'Mis partidos', icon: Ticket },
  { id: 'configuracion', label: 'Configuración', icon: Settings },
] as const;

function Shell({ access, apiBase }: { access: AccessContext; apiBase: string }) {
  const route = useRoute();
  const { toast, ready, bets } = useStudio();
  const [menu, setMenu] = useState(false);
  const page = NAV.some(n => n.id === route.page) || route.page === 'accesos' ? route.page : 'dashboard';
  const title = NAV.find(n => n.id === page)?.label ?? 'Gestión de accesos';
  const pending = bets.filter(b => (b.status ?? 'pending') === 'pending').length;

  return (
    <div className="studio">
      <header className="st-top">
        <button type="button" className="st-icon st-burger" aria-label="Abrir menú" onClick={() => setMenu(true)}><Menu size={20} /></button>
        <a className="st-brand" href="#/dashboard" aria-label="BET PRACTICE ANÁLISIS">
          <span className="st-mark">BP</span>
          <span className="st-brand-text">BET PRACTICE <b>ANÁLISIS</b></span>
        </a>
        <nav className={`st-nav ${menu ? 'open' : ''}`} aria-label="Secciones">
          <button type="button" className="st-icon st-nav-close" aria-label="Cerrar menú" onClick={() => setMenu(false)}><X size={18} /></button>
          {NAV.map(({ id, label, icon: Icon }) => (
            <a key={id} href={`#/${id}`} className={page === id ? 'on' : ''} onClick={() => setMenu(false)} title={label}>
              <Icon size={18} /><span>{label}</span>
              {id === 'en-vivo' && <i className="st-live-dot" />}
              {id === 'mis-partidos' && pending > 0 && <em>{pending}</em>}
            </a>
          ))}
          {access.me.is_admin && (
            <a href="#/accesos" className={page === 'accesos' ? 'on' : ''} onClick={() => setMenu(false)} title="Gestión de accesos">
              <Activity size={18} /><span>Accesos</span>
            </a>
          )}
        </nav>
        <h1 className="st-page-title">{title}</h1>
        <div className="st-user">
          <span>{access.me.is_admin || access.me.owner ? 'Propietario' : access.me.dev_bypass ? 'Desarrollo local' : access.me.email}</span>
          {!access.me.dev_bypass && (
            <button type="button" className="st-icon" onClick={() => void access.logout()} title="Cerrar sesión" aria-label="Cerrar sesión"><LogOut size={16} /></button>
          )}
        </div>
      </header>
      {menu && <div className="st-scrim" onClick={() => setMenu(false)} />}
      {access.me.dev_bypass && <div className="st-devbar">Modo desarrollo local: acceso sin aprobación (ACCESS_DEV_BYPASS). No disponible en producción.</div>}
      <main className="st-main">
        {!ready ? <Loading /> : (
          <PageBoundary key={page}><Suspense fallback={<Loading />}>
            {page === 'dashboard' && <Dashboard />}
            {page === 'prepartido' && <Coupon route={route} />}
            {page === 'explorar' && <Explorer route={route} />}
            {page === 'cuota-real' && <RealOdds />}
            {page === 'en-vivo' && <Live />}
            {page === 'backtesting' && <Backtesting />}
            {page === 'favoritos' && <Favorites />}
            {page === 'mis-partidos' && <MyBets />}
            {page === 'configuracion' && <SettingsPage />}
            {page === 'accesos' && access.me.is_admin && <div className="st-admin-wrap"><AccessAdmin apiBase={apiBase} /></div>}
          </Suspense></PageBoundary>
        )}
      </main>
      <footer className="st-foot">
        BET PRACTICE ANÁLISIS · Proyecto independiente de práctica y análisis. Datos reales de API-Football vía backend propio; no es una casa de apuestas ni ofrece recomendaciones.
        <button type="button" className="st-link" onClick={() => go('configuracion')}>Configuración</button>
      </footer>
      {toast && <div className={`st-toast ${toast.kind}`} role="status">{toast.message}</div>}
    </div>
  );
}

export default function StudioApp({ access, apiBase }: { access: AccessContext; apiBase: string }) {
  return <StudioProvider><Shell access={access} apiBase={apiBase} /></StudioProvider>;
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
