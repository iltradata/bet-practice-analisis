// Trazabilidad del día: qué salió de una copia guardada y qué llegó de verdad a API-Football. Leerlo no consume cuota.
import { useCallback, useEffect, useRef, useState } from 'react';
import { realApi, type CacheStats } from '../../realApi';
import { listKeys } from '../../storage';
import { KIND_LABELS, centralSummary, kindOfKey, planSync, runSync, type CentralSummary, type SyncPlan, type SyncResult } from '../central';
import { stamp } from '../ui';
import { LANE_LABELS, readTrace, type Trace, type TraceLane } from '../trace';

const ENDPOINTS: Record<string, string> = {
  fixtures: 'Partidos e históricos', 'fixtures/headtohead': 'Enfrentamientos directos', odds: 'Cuotas', leagues: 'Ligas', 'teams/seasons': 'Temporadas por equipo',
};

export function CachePanel() {
  const [local, setLocal] = useState<Trace | null>(null);
  const [server, setServer] = useState<CacheStats | 'off' | null>(null);
  const [central, setCentral] = useState<CentralSummary | 'off' | null>(null);
  const [own, setOwn] = useState<BrowserStock | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    void readTrace().then(t => { if (!ctrl.signal.aborted) setLocal(t); });
    realApi.cacheStats(ctrl.signal).then(setServer).catch(() => { if (!ctrl.signal.aborted) setServer('off'); });
    centralSummary().then(s => { if (!ctrl.signal.aborted) setCentral(s); }).catch(() => { if (!ctrl.signal.aborted) setCentral('off'); });
    void browserStock().then(s => { if (!ctrl.signal.aborted) setOwn(s); });
    return () => ctrl.abort();
  }, [version]);
  return (
    <>
      <StockPanel server={server} central={central} own={own} />
      {central && central !== 'off' && central.can_write && <SyncPanel onDone={() => setVersion(v => v + 1)} />}
      <CacheTables local={local} server={server} />
    </>
  );
}

export type BrowserStock = { byKind: Record<string, number>; total: number; bytes: number | null; persisted: boolean | null };
async function browserStock(): Promise<BrowserStock> {
  const byKind: Record<string, number> = {};
  for (const key of await listKeys('cache')) { const k = kindOfKey(key); if (k) byKind[k] = (byKind[k] ?? 0) + 1; }
  const estimate = await navigator.storage?.estimate?.().catch(() => null);
  return { byKind, total: Object.values(byKind).reduce((a, b) => a + b, 0), bytes: estimate?.usage ?? null, persisted: await navigator.storage?.persisted?.().catch(() => null) ?? null };
}

const n0 = (n: number | undefined) => (n ?? 0).toLocaleString('es-CO');
const mb = (b: number | null | undefined) => (b == null ? '—' : b >= 1_073_741_824 ? `${(b / 1_073_741_824).toFixed(1)} GB` : `${(b / 1_048_576).toFixed(1)} MB`);

/** Qué hay guardado, dónde, y cuánto se ahorró hoy. */
export function StockPanel({ server, central, own }: { server: CacheStats | 'off' | null; central: CentralSummary | 'off' | null; own: BrowserStock | null }) {
  const c = central && central !== 'off' ? central : null;
  const s = server && server !== 'off' ? server : null;
  const kinds = c ? Object.values(c.kinds) : [];
  const t = s?.totals ?? {};
  const last = [s?.last_update, ...kinds.map(k => k.last_update)].filter((x): x is string => !!x).sort().at(-1);
  const tile = (label: string, value: string, hint: string) => <div className="st-tile" key={label}><span>{label}</span><b>{value}</b><small>{hint}</small></div>;
  return (
    <section className="st-card bp-cache">
      <h3>Datos guardados</h3>
      <p className="st-hint">La renovación diaria de la cuota no borra ni vence nada de esto. «Puede actualizarse» no es «se borra»: sigue guardado y a la vista.</p>
      <h3 className="st-h3">Servidor (copia central compartida)</h3>
      {central === 'off' && <p className="st-hint">Este servidor todavía no tiene copia central: por ahora solo se usa la de este navegador.</p>}
      {(s || c) && <div className="st-tiles">
        {c && tile('Análisis guardados', n0(c.kinds.scan?.count), `siete frecuencias · ${n0(c.kinds.comp?.count)} de misma competición`)}
        {tile('Registros', n0((s?.stored_responses ?? 0) + kinds.reduce((a, k) => a + k.count, 0)), `${n0(s?.stored_responses)} respuestas del proveedor · ${n0(kinds.reduce((a, k) => a + k.count, 0))} datos listos para mostrar`)}
        {tile('Consultas reales hoy', n0(t.provider_call), 'las únicas que suman al contador API')}
        {tile('Consultas evitadas hoy', n0((t.cache_hit ?? 0) + (t.shared ?? 0)), `${n0(t.negative_hit)} por saber que no había datos`)}
        {tile('Lecturas de la copia central hoy', n0((t.central_hit ?? 0) + (t.central_stale ?? 0)), `${n0(t.central_missing)} veces no estaba lo pedido`)}
        {tile('Pueden actualizarse', n0((s?.stale_responses ?? 0) + kinds.reduce((a, k) => a + k.stale, 0)), 'se conservan igual')}
        {tile('Última actualización', stamp(last), s?.previous_odds ? `${n0(s.previous_odds)} precios anteriores archivados` : 'hora de Colombia')}
        {s?.file_bytes != null && tile('Espacio usado', mb(s.file_bytes), `${mb(s.disk_free_bytes)} libres${s.over_limit ? ' · superó el límite previsto' : ''}`)}
        {s?.persistent != null && tile('Volumen persistente', s.persistent ? 'SÍ' : 'NO', s.persistent ? 'sobrevive a reinicios y despliegues' : 'atención: se perdería al reiniciar')}
      </div>}
      <h3 className="st-h3">Este navegador</h3>
      {own && <div className="st-tiles">
        {tile('Análisis guardados', n0(own.byKind.scan), `${n0(own.byKind.hist)} temporadas · ${n0(own.byKind.odds)} cuotas`)}
        {tile('Registros', n0(own.total), `${n0(own.byKind.fixtures)} jornadas`)}
        {tile('Espacio usado', mb(own.bytes), own.persisted == null ? 'estimado' : own.persisted ? 'protegido contra limpieza automática' : 'el navegador podría limpiarlo si falta espacio')}
      </div>}
    </section>
  );
}

/** Solo propietario: copia al servidor lo que este navegador ya tiene. No consulta a API-Football ni borra nada. */
function SyncPanel({ onDone }: { onDone: () => void }) {
  const [plan, setPlan] = useState<SyncPlan | null>(null);
  const [result, setResult] = useState<SyncResult | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const ctrl = useRef<AbortController | null>(null);
  useEffect(() => () => ctrl.current?.abort(), []);
  const run = useCallback(async (label: string, task: (progress: (done: number, total: number) => void) => Promise<void>) => {
    setError(''); setBusy(label);
    try { await task((done, total) => setBusy(`${label} ${done.toLocaleString('es-CO')} de ${total.toLocaleString('es-CO')}`)); } catch (e) { setError(`${(e as Error).message} Lo de este navegador sigue igual; podés reintentar.`); }
    setBusy('');
  }, []);
  const compare = () => run('Comparando', async progress => { setResult(null); setPlan(await planSync(await listKeys('cache'), progress)); });
  const upload = (p: SyncPlan) => run('Subiendo', async progress => {
    ctrl.current = new AbortController();
    const keys = await listKeys('cache');
    setResult(await runSync(p.upload, keys, progress, ctrl.current.signal));
    setPlan(await planSync(keys));
    onDone();
  });
  return <SyncView plan={plan} result={result} busy={busy} error={error} onCompare={() => void compare()} onUpload={p => void upload(p)} onCancel={() => ctrl.current?.abort()} />;
}

export function SyncView({ plan, result, busy, error, onCompare, onUpload, onCancel }: { plan: SyncPlan | null; result: SyncResult | null; busy: string; error: string; onCompare: () => void; onUpload: (p: SyncPlan) => void; onCancel: () => void }) {
  return (
    <section className="st-card bp-cache">
      <h3>Sincronizar este navegador con el servidor</h3>
      <p className="st-hint">Copia al servidor los análisis, históricos y cuotas que ya están guardados acá, con sus fechas originales. No consulta a API-Football, no borra nada de este navegador y no incluye favoritos ni presets.</p>
      <div className="st-row wrap">
        <button type="button" className="st-btn ghost" disabled={!!busy} onClick={onCompare}>Comparar</button>
        {plan && plan.upload.length > 0 && <button type="button" className="st-btn primary" disabled={!!busy} onClick={() => onUpload(plan)}>Subir {n0(plan.upload.length)} {plan.upload.length === 1 ? 'registro' : 'registros'}</button>}
        {busy.startsWith('Subiendo') && <button type="button" className="st-btn ghost" onClick={onCancel}>Detener</button>}
        {busy && <span className="st-hint" role="status">{busy}…</span>}
      </div>
      {error && <p className="bp-warn">{error}</p>}
      {result && <p className="bp-note" role="status">{n0(result.uploaded)} registros subidos y {n0(result.verified)} verificados contra la copia central.
        {result.kept > 0 && ` ${n0(result.kept)} no hicieron falta: el servidor ya tenía uno más nuevo o más completo.`}
        {Object.keys(result.rejected).length > 0 && ` No aceptados: ${Object.entries(result.rejected).map(([why, n]) => `${n} (${why.replaceAll('_', ' ')})`).join(', ')}. Siguen en este navegador.`}
        {result.pending.length > 0 && ` ${n0(result.pending.length)} sin verificar: volvé a comparar.`}</p>}
      {plan && <div className="bp-cache-scroll"><table className="bp-ctab"><thead><tr><th>Datos</th><th>En este navegador</th><th>Ya en el servidor</th><th>Por subir</th></tr></thead>
        <tbody>{Object.entries(plan.byKind).map(([k, v]) => <tr key={k}><th>{KIND_LABELS[k] ?? k}</th><td>{n0(v.local)}</td><td>{n0(v.present)}</td><td>{n0(v.upload)}</td></tr>)}</tbody></table></div>}
      {plan && !plan.upload.length && <p className="st-hint">Todo lo de este navegador ya está en el servidor.</p>}
      {plan && plan.undated > 0 && <p className="st-hint">{n0(plan.undated)} sin subir por estar vacíos o no tener fecha. Siguen en este navegador.</p>}
    </section>
  );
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
            <tbody>{Object.entries(server.endpoints).filter(([id]) => !id.startsWith('central/')).map(([id, n]) => (
              <tr key={id}><th>{ENDPOINTS[id] ?? id}</th><td>{(n.cache_hit ?? 0) + (n.shared ?? 0)}</td><td><b>{n.provider_call ?? 0}</b></td><td>{n.missing ?? 0}</td><td>{n.expired ?? 0}</td><td>{n.manual ?? 0}</td><td>{n.provider_error ?? 0}</td><td>{n.quota_blocked ?? 0}</td></tr>
            ))}</tbody></table></div>
          <p className="st-hint">{server.stored_responses} respuestas guardadas · {(server.stored_bytes / 1_048_576).toFixed(1)} MB</p>
        </>
      )}
      <h3 className="st-h3">Este navegador</h3>
      {lanes.length ? (
        <div className="bp-cache-scroll"><table className="bp-ctab"><thead><tr><th>Datos</th><th>Este navegador</th><th>Copia central</th><th>No estaba</th><th>Vencido</th><th>Manual</th><th>Error</th><th>Copia anterior</th></tr></thead>
          <tbody>{lanes.map(([lane, n]) => (
            <tr key={lane}><th>{LANE_LABELS[lane]}</th><td>{n.cache ?? 0}</td><td>{n.central ?? 0}</td><td>{n.missing ?? 0}</td><td>{n.expired ?? 0}</td><td>{n.manual ?? 0}</td><td>{n.error ?? 0}</td><td>{n.stale ?? 0}</td></tr>
          ))}</tbody></table></div>
      ) : <p className="st-hint">Todavía no hubo lecturas hoy.</p>}
      <p className="st-hint">«No estaba», «Vencido» y «Manual» del navegador se piden al servidor, que solo consulta a API-Football si tampoco los tiene vigentes.</p>
    </section>
  );
}
