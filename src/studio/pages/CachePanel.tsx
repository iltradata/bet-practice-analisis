// Trazabilidad del día: qué salió de una copia guardada y qué llegó de verdad a API-Football. Leerlo no consume cuota.
import { useEffect, useState } from 'react';
import { realApi, type CacheStats } from '../../realApi';
import { LANE_LABELS, readTrace, type Trace, type TraceLane } from '../trace';

const ENDPOINTS: Record<string, string> = {
  fixtures: 'Partidos e históricos', 'fixtures/headtohead': 'Enfrentamientos directos', odds: 'Cuotas', leagues: 'Ligas', 'teams/seasons': 'Temporadas por equipo',
};

export function CachePanel() {
  const [local, setLocal] = useState<Trace | null>(null);
  const [server, setServer] = useState<CacheStats | 'off' | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    void readTrace().then(t => { if (!ctrl.signal.aborted) setLocal(t); });
    realApi.cacheStats(ctrl.signal).then(setServer).catch(() => { if (!ctrl.signal.aborted) setServer('off'); });
    return () => ctrl.abort();
  }, []);
  return <CacheTables local={local} server={server} />;
}

export function CacheTables({ local, server }: { local: Trace | null; server: CacheStats | 'off' | null }) {
  const lanes = Object.entries(local?.counts ?? {}) as [TraceLane, Record<string, number>][];
  return (
    <section className="st-card bp-cache">
      <h3>Caché y consultas a API-Football (hoy)</h3>
      <p className="st-hint">El día cambia a las 00:00 UTC, igual que la cuota del proveedor. Consultar este panel no consume cuota.</p>
      <h3 className="st-h3">Servidor (compartido por el Escáner y Bet Practice)</h3>
      {server === null ? <p className="st-hint">Cargando…</p> : server === 'off' ? <p className="st-hint">El servidor no informó sus contadores.</p> : (
        <>
          <div className="bp-cache-scroll"><table className="bp-ctab"><thead><tr><th>Datos</th><th>Leído de caché</th><th>Consulta real</th><th>No estaba</th><th>Vencido</th><th>Manual</th><th>Error</th><th>Frenado por límite</th></tr></thead>
            <tbody>{Object.entries(server.endpoints).map(([id, n]) => (
              <tr key={id}><th>{ENDPOINTS[id] ?? id}</th><td>{(n.cache_hit ?? 0) + (n.shared ?? 0)}</td><td><b>{n.provider_call ?? 0}</b></td><td>{n.missing ?? 0}</td><td>{n.expired ?? 0}</td><td>{n.manual ?? 0}</td><td>{n.provider_error ?? 0}</td><td>{n.quota_blocked ?? 0}</td></tr>
            ))}</tbody></table></div>
          <p className="st-hint">{server.stored_responses} respuestas guardadas · {(server.stored_bytes / 1_048_576).toFixed(1)} MB</p>
        </>
      )}
      <h3 className="st-h3">Este navegador</h3>
      {lanes.length ? (
        <div className="bp-cache-scroll"><table className="bp-ctab"><thead><tr><th>Datos</th><th>Leído de caché</th><th>No estaba</th><th>Vencido</th><th>Manual</th><th>Error</th><th>Copia anterior</th></tr></thead>
          <tbody>{lanes.map(([lane, n]) => (
            <tr key={lane}><th>{LANE_LABELS[lane]}</th><td>{n.cache ?? 0}</td><td>{n.missing ?? 0}</td><td>{n.expired ?? 0}</td><td>{n.manual ?? 0}</td><td>{n.error ?? 0}</td><td>{n.stale ?? 0}</td></tr>
          ))}</tbody></table></div>
      ) : <p className="st-hint">Todavía no hubo lecturas hoy.</p>}
      <p className="st-hint">«No estaba», «Vencido» y «Manual» del navegador se piden al servidor, que solo consulta a API-Football si tampoco los tiene vigentes.</p>
    </section>
  );
}
