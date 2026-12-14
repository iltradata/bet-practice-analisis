import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { AccessGate } from './access/AccessGate';
import { REAL_API_BASE } from './realApi';
import './style.css';
import './access/access.css';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AccessGate apiBase={REAL_API_BASE} platform="betpractice" title="BET PRACTICE ANÁLISIS" subtitle="Proyecto independiente de análisis de fútbol">
      {access => <App access={access} />}
    </AccessGate>
  </React.StrictMode>,
);
