// RADAR DE CUOTAS para quien no ingresó: la barra de BET PRACTICE con esta sola pestaña y la lectura pública de RADAR. El resto de las secciones sigue pidiendo ingreso.
import { useEffect } from 'react';
import { RadarIntegrado } from './RadarIntegrado';

export const isRadar = (hash: string) => /^#\/radar(\/|$)/.test(hash);

export function VisitanteRadar() {
  useEffect(() => { document.title = 'RADAR DE CUOTAS · BET PRACTICE ANÁLISIS'; }, []);
  return (
    <div className="studio">
      <header className="bp-top">
        <a className="bp-brand" href="#/" aria-label="BET PRACTICE ANÁLISIS"><span className="b1">BET PRACTICE</span> <span className="b2">ANÁLISIS</span></a>
        <nav className="bp-nav" aria-label="Secciones"><a href="#/radar" className="bp-pill on" aria-current="page">RADAR DE CUOTAS</a></nav>
        <div className="bp-top-right"><a className="bp-pill" href="#/">INGRESAR</a></div>
      </header>
      <main className="st-main"><RadarIntegrado shown /></main>
    </div>
  );
}
