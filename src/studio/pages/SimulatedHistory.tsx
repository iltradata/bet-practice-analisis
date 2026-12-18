// FAVORITOS → HISTORIAL → Apuestas automáticas: bank, métricas y operaciones simuladas que registra el servidor.
// Solo lectura: no hay botones de apostar ni de confirmar; el servidor decide con sus reglas y esta vista lo muestra.
import { useEffect, useState } from 'react';
import { houseOf, htText, loadSimulated, sections, SOURCE_LABEL, stepText, usd, type SimAnswer, type SimCheck, type SimOperation, type SimSummary } from '../simulated';
import { dateTime, stamp } from '../ui';

const REFRESH_MS = 30_000; // solo relee el servidor; nunca consulta a API-Football
const STATE_CLASS: Record<string, string> = { GANADA: 'w', PERDIDA: 'l', APOSTADA: 'd', PENDIENTE: 'd', 'NO APOSTADA': 'd', ANULADA: 'd', 'EN OBSERVACIÓN': 'd' };

export function SimulatedHistory({ onDenied }: { onDenied?: () => void } = {}) {
  const [answer, setAnswer] = useState<SimAnswer | null>(null);
  useEffect(() => {
    let alive = true;
    const read = () => loadSimulated().then(a => { if (!alive) return; setAnswer(a); if (a.status === 'denied') onDenied?.(); });
    read();
    const t = window.setInterval(() => { if (document.visibilityState === 'visible') read(); }, REFRESH_MS);
    return () => { alive = false; window.clearInterval(t); };
  }, [onDenied]);
  return <SimulatedView answer={answer} />;
}

/** La vista, sin lecturas: lo que devolvió el servidor tal cual. */
export function SimulatedView({ answer }: { answer: SimAnswer | null }) {
  if (!answer) return <p className="bp-note">Cargando el bank simulado…</p>;
  if (answer.status === 'denied') return <p className="bp-note">El bank de apuestas automáticas es solo de las cuentas propietarias.</p>;
  if (answer.status === 'error') return <p className="bp-note">No se pudo leer el bank simulado ({answer.message}). Se vuelve a intentar solo.</p>;

  const d = answer.data;
  const m = d.metrics;
  const s = sections(d.operations);
  const profit = Number(m.profit);
  return (
    <div className="bp-sim">
      <WatcherBox d={d} />
      <div className="bp-sim-head">
        <span className="bp-muted">{d.market} · {SOURCE_LABEL} · entrada con cuota ≥ {d.min_odd}, 0-0 y primer tiempo · stake fijo {usd(d.stake)} (1U)</span>
      </div>
      {d.activated_at && <p className="bp-note">Activado el {dateTime(d.activated_at)}. Solo cuentan los favoritos agregados desde entonces. La entrada es la primera observación válida del servidor (consulta cada {d.settings.poll_seconds} s), no un registro instantáneo. Simulación: no hay apuestas reales.</p>}

      <h4 className="bp-sim-title">Bank</h4>
      <div className="bp-kpis">
        <div className="bp-kpi"><span>Bank inicial</span><b>{usd(d.bank_start)}</b><small>stake plano {usd(d.stake)}</small></div>
        <div className="bp-kpi"><span>Bank actual</span><b>{usd(m.bank)}</b><small>inicial + beneficio neto</small></div>
        <div className="bp-kpi"><span>Beneficio neto</span><b className={profit >= 0 ? 'ok' : 'ko'}>{usd(m.profit, true)}</b><small>{usd(m.staked)} apostados y liquidados</small></div>
        <div className="bp-kpi"><span>Unidades netas</span><b className={profit >= 0 ? 'ok' : 'ko'}>{Number(m.units) > 0 ? '+' : ''}{m.units}U</b><small>1U = {usd(d.unit)}</small></div>
      </div>

      <h4 className="bp-sim-title">Métricas</h4>
      <div className="bp-kpis">
        <div className="bp-kpi"><span>Apuestas</span><b>{m.bets}</b><small>{m.settled} liquidadas</small></div>
        <div className="bp-kpi"><span>Acierto</span><b style={{ color: 'var(--accent)' }}>{m.hit_rate == null ? '—' : `${m.hit_rate}%`}</b><small>{m.won} ganadas · {m.lost} perdidas</small></div>
        <div className="bp-kpi"><span>ROI</span><b className={Number(m.roi ?? 0) >= 0 ? 'ok' : 'ko'}>{m.roi == null ? '—' : `${Number(m.roi) > 0 ? '+' : ''}${m.roi}%`}</b><small>beneficio / stakes liquidados</small></div>
        <div className="bp-kpi"><span>En curso</span><b style={{ color: 'var(--warn)' }}>{m.open + m.pending}</b><small>{m.open} apostadas · {m.pending} pendientes</small></div>
        <div className="bp-kpi"><span>No apostadas</span><b className="bp-muted">{m.no_bet}</b><small>no suman ni restan</small></div>
        <div className="bp-kpi"><span>Anuladas</span><b className="bp-muted">{m.void}</b><small>no suman ni restan</small></div>
        <div className="bp-kpi"><span>En observación</span><b>{m.observing}</b><small>esperando cuota ≥ {d.min_odd}</small></div>
        <div className="bp-kpi"><span>Consultas del módulo</span><b>{d.consumption.today}</b><small>hoy · {d.consumption.total} en total</small></div>
      </div>

      <div className="bp-box" style={{ marginTop: 12 }}><h4>Evolución del bankroll</h4><BankCurve start={Number(d.bank_start)} points={d.evolution.map(e => Number(e.bank))} /></div>

      <OpsTable title="Operaciones apostadas" empty="No hay apuestas abiertas." ops={s.placed} />
      <OpsTable title="Operaciones pendientes" empty="Nada pendiente de liquidar." ops={s.pending} />
      <OpsTable title="Resultados liquidados" empty="Todavía no hay apuestas liquidadas." ops={s.settled} />
      <OpsTable title="Oportunidades no apostadas" empty="Ninguna." ops={s.notPlaced} />
      <OpsTable title="En observación" empty="No hay favoritos en observación." ops={s.observing} />
      <p className="bp-note">Fuente de cuotas: {SOURCE_LABEL}. API-Football no informa la casa de las cuotas en vivo; si una respuesta la trajera, se muestra tal cual. Liquidación con el marcador oficial del descanso; sin ese dato la operación queda pendiente. Última lectura del servidor: {d.watcher ? stamp(d.watcher.at) : '—'}.</p>
    </div>
  );
}

const STATUS_CLASS: Record<string, string> = { ACTIVADO: 'w', DESACTIVADO: 'd', 'CON ERROR DE CONEXIÓN': 'l' };

/** Estado del vigilante: si está vigilando, si no lo está y por qué, y cuándo vuelve a intentarlo. */
function WatcherBox({ d }: { d: SimSummary }) {
  const w = d.watcher_status;
  if (!w) return <p className="bp-note">El servidor todavía no informa el estado del vigilante.</p>;
  const a = d.alerts;
  return (
    <div className="bp-box bp-sim-watch" role="status">
      <div><span className="bp-muted">Vigilante</span> <span className={`bp-res ${STATUS_CLASS[w.status] ?? 'p'}`}>{w.status}</span> <span>{w.detail}</span></div>
      <div className="bp-muted">Próximo ciclo: <b>{w.next_at ? exactTime(w.next_at) : 'no previsto'}</b> · Último ciclo: {w.last_at ? exactTime(w.last_at) : 'ninguno'}</div>
      {a && (a.pending + a.ambiguous + a.failed > 0) && <div className="ko">Alertas de Telegram: {a.pending} por enviar · {a.ambiguous} sin confirmar (revisar el canal) · {a.failed} no enviadas</div>}
    </div>
  );
}

function OpsTable({ title, empty, ops }: { title: string; empty: string; ops: SimOperation[] }) {
  return (
    <div className="bp-box" style={{ marginTop: 12 }}>
      <h4>{title} <small className="bp-muted">({ops.length})</small></h4>
      {ops.length ? (
        <div style={{ overflowX: 'auto' }}>
          <table className="bp-dt">
            <thead><tr><th className="l">Partido</th><th>Inicio</th><th>Estado</th><th>Cuota</th><th>Minuto</th><th>Marcador</th><th className="l">Mercado · fuente</th><th>HT</th><th>Resultado</th></tr></thead>
            <tbody>{ops.map(o => (
              <tr key={o.fixture_id}>
                <td className="l"><b>{o.home ?? '—'}</b> vs <b>{o.away ?? '—'}</b><br /><small className="bp-muted">{o.competition ?? ''}{o.country ? ` · ${o.country}` : ''}</small></td>
                <td>{dateTime(o.kickoff)}</td>
                <td><span className={`bp-res ${STATE_CLASS[o.state] ?? 'd'}`}>{o.state}</span>{o.reason ? <><br /><small className="bp-muted">{o.reason}</small></> : null}</td>
                <td>{o.entry_odd ? <b>{o.entry_odd}</b> : o.last_observation?.odd ? <small className="bp-muted">última {o.last_observation.odd}</small> : '—'}</td>
                <td>{o.entry_minute != null ? `${o.entry_minute}'` : '—'}</td>
                <td>{o.entry_score ?? '—'}</td>
                <td className="l"><small>{o.market} · {houseOf(o)}</small>{o.entry_observed_at ? <><br /><small className="bp-muted">obs. {stamp(o.entry_observed_at)} · recibida {stamp(o.entry_received_at)}</small></> : null}{o.alert ? <><br /><small className={o.alert.state === 'ENVIADA' ? 'bp-muted' : 'ko'}>Alerta {o.alert.state}{o.alert.message_id != null ? ` · mensaje ${o.alert.message_id}` : ''}{o.alert.next_at ? ` · reintento ${exactTime(o.alert.next_at)}` : ''}</small></> : null}<Trace op={o} /></td>
                <td>{htText(o)}</td>
                <td>{o.profit != null ? <b className={Number(o.profit) >= 0 ? 'ok' : 'ko'}>{usd(o.profit, true)}</b> : '—'}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <p className="bp-note">{empty}</p>}
    </div>
  );
}

const exactTime = (iso: string | null) => (iso ? `${new Date(iso).toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'short', timeStyle: 'medium', hour12: false })} (Colombia)` : 'sin dato');
const shown = (v: SimCheck['observado']) => (v === null || v === undefined ? 'sin dato' : v === true ? 'sí' : v === false ? 'no' : String(v));

/** Por qué se aceptó la entrada y cómo se liquidó, tal como lo guardó el servidor. */
function Trace({ op }: { op: SimOperation }) {
  const e = op.entry_trace; const l = op.settlement_trace; const steps = op.transitions ?? [];
  if (!e && !l && !steps.length) return null;
  const line = (label: string, value: string) => <><span className="bp-muted">{label}</span><span>{value}</span></>;
  return (
    <details className="bp-sim-trace">
      <summary>Trazabilidad</summary>
      {e && <><h5>Entrada</h5><div className="bp-sim-grid">
        {line('Fixture ID', String(e.fixture_id))}
        {line('Fuente', `${e.fuente} · ${e.endpoint}?bet=${e.parametros.bet}`)}
        {line('Mercado', `${e.mercado_id} · ${e.mercado_nombre ?? 'sin nombre'} · ${e.seleccion}`)}
        {line('Cuota', e.cuota ?? 'sin dato')}
        {line('Casa', e.casa)}
        {line('Observada', exactTime(e.observada_at))}
        {line('Recibida', exactTime(e.recibida_at))}
        {line('Antigüedad', e.antiguedad_segundos == null ? 'sin dato' : `${e.antiguedad_segundos} s`)}
        {line('Partido', `${e.estado_partido ?? 'sin estado'} · ${e.minuto == null ? 'minuto sin dato' : `${e.minuto}'`} · ${e.marcador ?? 'sin marcador'}`)}
        {line('Suspendida', shown(e.seleccion_suspendida))}
        {line('Validación', e.validacion.resultado)}
      </div>
      <ul>{e.validacion.condiciones.map(c => <li key={c.condicion}>{c.cumple ? '✓' : '✗'} {c.condicion}: {shown(c.observado)} <span className="bp-muted">(exigido: {shown(c.exigido)})</span></li>)}</ul></>}
      {l && <><h5>Liquidación</h5><div className="bp-sim-grid">
        {line('Fuente', `${l.fuente} · ${l.endpoint}?${l.parametro}= · ${l.campo}`)}
        {line('HT oficial', l.marcador_ht ?? 'sin dato')}
        {line('Estado', l.estado_partido)}
        {line('Consultado', exactTime(l.consultado_at))}
        {line('Resultado', l.resultado)}
        {line('Neto', usd(l.neto, true))}
      </div></>}
      {steps.length > 0 && <><h5>Recorrido</h5><ul>{steps.map((s, i) => <li key={i}><span className="bp-muted">{exactTime(s.at)}</span> {stepText(s)}</li>)}</ul></>}
    </details>
  );
}

function BankCurve({ start, points }: { start: number; points: number[] }) {
  if (!points.length) return <p className="bp-note">El gráfico aparece con la primera apuesta liquidada.</p>;
  const values = [start, ...points];
  const w = 600; const h = 200; const pad = 28;
  const min = Math.min(...values); const max = Math.max(...values);
  const x = (i: number) => pad + (i / (values.length - 1)) * (w - pad * 2);
  const y = (v: number) => h - pad - ((v - min) / (max - min || 1)) * (h - pad * 2);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 'auto' }} role="img" aria-label="Evolución del bankroll">
      <line x1={pad} x2={w - pad} y1={y(start)} y2={y(start)} stroke="#2a323d" />
      <path d={d} fill="none" stroke="#3fb6ff" strokeWidth={2} />
      {values.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r={4} fill="#3fb6ff" stroke="#0d0d0d" strokeWidth={2}><title>{usd(v)}</title></circle>)}
      <text x={4} y={y(max) - 6} fill="#8b949e" fontSize={11}>{usd(max)}</text>
      <text x={4} y={y(min) + 14} fill="#8b949e" fontSize={11}>{usd(min)}</text>
    </svg>
  );
}
