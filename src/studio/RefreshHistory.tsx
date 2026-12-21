import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { shortDate } from './ui';
import {
  onReports, overall, planRefresh, prepareRefresh, refreshAllowed, refreshAllowedNow, reportFor, runRefresh, saveReport,
  type RefreshPlan, type RefreshSide, type RefreshTarget,
} from './historyRefresh';

const n = (x: number) => x.toLocaleString('es-CO');
const stop = (e: MouseEvent) => e.stopPropagation();

/**
 * «ACTUALIZAR HISTÓRICO Y ANALIZAR»: el mismo componente en 1 GOL, FAVORITOS y TENDENCIAS. Primero muestra qué falta y
 * cuántas consultas haría falta (sin consultar); solo después de confirmar consulta, guarda en la copia compartida y la
 * fila se recalcula con los datos nuevos. `sides`: el aviso actual de cada equipo (vacío si ya no hay aviso).
 */
export function RefreshHistory({ target, sides, onAnalyze }: { target: RefreshTarget; sides: RefreshSide[]; onAnalyze?: () => void }) {
  const [step, setStep] = useState<'idle' | 'planning' | 'confirm' | 'running'>('idle');
  const [plans, setPlans] = useState<RefreshPlan[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [, setTick] = useState(0);
  const [allowed, setAllowed] = useState(refreshAllowedNow() === true);
  useEffect(() => onReports(() => setTick(t => t + 1)), []);
  useEffect(() => { let alive = true; void refreshAllowed().then(v => alive && setAllowed(v)); return () => { alive = false; }; }, []);
  const prepared = useMemo(() => prepareRefresh(target, sides), [target, sides]);
  const report = reportFor(target.fixtureId);
  const teams = sides.map(s => ({ team: s.team, name: s.name }));

  const ask = async (e: MouseEvent) => {
    stop(e); setError(null);
    if (!prepared.bodies.length) { setError(prepared.outside.length ? 'Lo que falta no pertenece al histórico de esta competición: no se puede completar desde aquí.' : 'No hay datos que consultar.'); return; }
    setStep('planning');
    try { setPlans(await planRefresh(prepared.bodies)); setStep('confirm'); } catch (x) { setError((x as Error).message); setStep('idle'); }
  };
  const confirm = async (e: MouseEvent) => {
    stop(e); setStep('running');
    try {
      const results = await runRefresh(prepared.bodies, plans);
      saveReport(target.fixtureId, { at: Date.now(), status: overall(results), results, outside: prepared.outside, teams });
    } catch (x) {
      saveReport(target.fixtureId, { at: Date.now(), status: 'HISTÓRICO NO ACTUALIZADO', results: [], outside: prepared.outside, teams, error: (x as Error).message });
    }
    setStep('idle'); setPlans([]);
  };
  const cancel = (e: MouseEvent) => { stop(e); setStep('idle'); setPlans([]); };

  if (!allowed) return null; // cuentas comunes: ni el botón ni el resumen
  const total = plans.reduce((s, p) => s + p.requests, 0);
  const quota = plans[0];
  return (
    <div className="bp-refresh" onClick={stop} role="group" aria-label="Actualización del histórico">
      {step === 'idle' && sides.length > 0 && <button type="button" className="bp-refresh-go" onClick={ask} title="Consulta a API-Football solo lo que falta, después de mostrar la estimación">ACTUALIZAR HISTÓRICO Y ANALIZAR</button>}
      {step === 'planning' && <span>Revisando el histórico guardado…</span>}
      {step === 'confirm' && quota && (
        <div className="bp-refresh-plan">
          <b>{total === 0 ? 'Nada que consultar: la copia compartida ya tiene esos datos.' : `Consultas estimadas: ${n(total)}`}</b>
          <span>Disponibles: {n(quota.available)} · Reserva protegida: {n(quota.reserve)} · Utilizables: {n(quota.usable)}</span>
          <span>Equipos: {sides.map(s => s.name).join(' y ')}</span>
          {plans.map(p => (
            <span key={p.key}>Histórico {p.key.replace('hist:', 'liga ').replace(/:(\d{4})$/, ', temporada $1')}: {p.items.map(i => `ID ${i.id} (${i.state.replace('_', ' ')})`).join(', ') || 'sin partidos sueltos'}{p.sequence_teams.length ? ` · últimos partidos de ${p.sequence_teams.length === 2 ? 'ambos equipos' : sides.find(s => s.team === p.sequence_teams[0])?.name ?? 'un equipo'}` : ''}</span>
          ))}
          {prepared.outside.length > 0 && <span>Fuera de esta competición (no se consultan): {prepared.outside.map(o => `ID ${o.id}`).join(', ')}</span>}
          {plans.some(p => !p.allowed) && <span className="bp-refresh-bad">No alcanza la cuota sin tocar la reserva de {n(quota.reserve)} consultas: no se consulta.</span>}
          <span className="bp-refresh-act">
            <button type="button" className="bp-refresh-go" onClick={confirm} disabled={plans.some(p => !p.allowed)}>{total === 0 ? 'USAR LA COPIA COMPARTIDA' : `CONFIRMAR ${n(total)} ${total === 1 ? 'CONSULTA' : 'CONSULTAS'}`}</button>
            <button type="button" onClick={cancel}>CANCELAR</button>
          </span>
        </div>
      )}
      {step === 'running' && <span>Consultando y guardando en la copia compartida…</span>}
      {error && <span className="bp-refresh-bad">{error}</span>}
      {step === 'idle' && report && <Report report={report} still={sides} onAnalyze={onAnalyze} />}
    </div>
  );
}

function Report({ report, still, onAnalyze }: { report: NonNullable<ReturnType<typeof reportFor>>; still: RefreshSide[]; onAnalyze?: () => void }) {
  const r = report.results;
  const ids = (k: 'recovered' | 'still_missing' | 'conflicts') => r.flatMap(x => x[k]);
  const used = r.reduce((s, x) => s + x.requests_used, 0);
  const asked = r.reduce((s, x) => s + Object.keys(x.outcomes).length, 0);
  const date = (team: number, k: 'last_valid_before' | 'last_valid_after') => {
    const d = r.map(x => x[k]?.[String(team)]).filter(Boolean).sort().pop();
    return d ? shortDate(d) : 'sin partidos válidos';
  };
  // «Completa» solo si nada quedó pendiente: ni aviso visible, ni HT faltantes, ni conflictos, ni consultas fallidas.
  const limits = [
    still.length > 0 && 'el aviso de histórico incompleto continúa',
    ids('still_missing').length > 0 && 'hay partidos que siguen sin HT',
    ids('conflicts').length > 0 && 'hay conflictos pendientes de validación',
    (report.error || r.some(x => x.error)) && 'una parte de la actualización no se pudo completar',
    report.outside.length > 0 && 'hay partidos fuera de esta competición sin completar',
  ].filter(Boolean) as string[];
  const complete = limits.length === 0 && (report.status === 'HISTÓRICO ACTUALIZADO' || report.status === 'HISTÓRICO SIN CAMBIOS');
  return (
    <div className={`bp-refresh-report${report.status === 'HISTÓRICO ACTUALIZADO' ? ' ok' : ''}`}>
      <b>{report.status}</b>
      {report.error ? <span>{report.error}</span> : <>
        <span>Equipos revisados: {report.teams.map(t => t.name).join(' y ')} · Fixtures consultados: {n(asked)} · Consultas usadas: {n(used)}</span>
        <span>HT nuevos: {ids('recovered').length ? ids('recovered').map(i => `ID ${i}`).join(', ') : 'ninguno'} · Siguen sin HT: {ids('still_missing').length ? ids('still_missing').map(i => `ID ${i}`).join(', ') : 'ninguno'} · Conflictos: {ids('conflicts').length ? ids('conflicts').map(i => `ID ${i}`).join(', ') : 'ninguno'}</span>
        {report.teams.map(t => <span key={t.team}>{t.name}: último HT válido {date(t.team, 'last_valid_before')} → {date(t.team, 'last_valid_after')}</span>)}
        <span>Copia compartida del servidor: {r.some(x => x.synced) ? 'guardada y sincronizada' : 'sin cambios'}</span>
        {r.some(x => x.error) && <span className="bp-refresh-bad">{r.map(x => x.error?.message).filter(Boolean).join(' ')}</span>}
      </>}
      <span>{complete ? 'Rachas y últimos partidos recalculados: el análisis usa información completa.' : `El análisis se recalculó y sigue con limitaciones: ${limits.length ? limits.join('; ') : 'la actualización no terminó'}.`}</span>
      {onAnalyze && <button type="button" onClick={e => { stop(e); onAnalyze(); }}>ABRIR ANÁLISIS</button>}
    </div>
  );
}
