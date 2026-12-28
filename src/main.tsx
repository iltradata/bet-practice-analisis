import React, { Suspense, lazy, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AccessGate } from './access/AccessGate';
import { isOwnerSession } from './access/accessApi';
import { REAL_API_BASE } from './realApi';
import StudioApp from './studio/StudioApp';
import { VisitanteRadar, isRadar } from './radarIntegrado/VisitanteRadar';
import './access/access.css';
import './studio/gate-theme.css';

// Versión anterior (datos de demostración) conservada en #/demo; se carga solo si se abre.
const LegacyApp = lazy(async () => {
  await import('./style.css');
  return import('./App');
});

const VISITOR = { shows: isRadar, screen: <VisitanteRadar /> };
const isDemo = () => window.location.hash.startsWith('#/demo');

function Root() {
  const [demo, setDemo] = useState(isDemo);
  useEffect(() => {
    const on = () => setDemo(isDemo());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return (
    <AccessGate apiBase={REAL_API_BASE} visitor={VISITOR}>
      {access => (demo && isOwnerSession(access.me) // incluye Perfil y accesos: solo propietarios
        ? <Suspense fallback={null}><LegacyApp access={access} /></Suspense>
        : <StudioApp access={access} apiBase={REAL_API_BASE} />)}
    </AccessGate>
  );
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
);
