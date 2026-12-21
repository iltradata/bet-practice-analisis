import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { INCOMPLETE_STREAK } from './completeHistory';
import { shortDate } from './ui';
import {
  MESSAGES, canRefresh, headline, onReports, planRefresh, prepareRefresh, refreshAllowed, refreshAllowedNow, reportFor, runRefresh, saveReport,
  type FixtureResult, type Outcome, type RefreshPlan, type RefreshSide, type RefreshTarget,
} from './historyRefresh';

const n = (x: number) => x.toLocaleString('es-CO');
const stop = (e: MouseEvent) => e.stopPropagation();

/** Franja de racha incompleta: el mismo aviso en 1 GOL, FAVORITOS y TENDENCIAS. */
export function StreakNotice({ items, title }: { items: { name: string; lastValid: string | null }[]; title?: string }) {
  if (!items.length) return null;
  const [label, detail] = INCOMPLETE_STREAK.split(' — ');
  return (
    <span title={title}><b>{label}</b> — <span className="st">{detail}</span>
      {items.map(x => <span key={x.name}> · {x.name}: {x.lastValid ? `último partido válido ${shortDate(x.lastValid)}` : 'sin partidos válidos'}</span>)}
    </span>
  );
}

/**
 * «ACTUALIZAR HISTÓRICO Y ANALIZAR»: el mismo componente en 1 GOL, FAVORITOS y TENDENCIAS. Primero muestra qué falta y
 * cuántas consultas haría falta (sin consultar); solo después de confirmar consulta, guarda en la copia compartida y la
 * fila se recalcula con los datos nuevos. Solo para partidos que todavía no empezaron. `sides`: el aviso actual de cada equipo (vacío si ya no hay aviso).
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
    if (!canRefresh(target)) { setTick(t => t + 1); return; } // empezó mientras la página estaba abierta
    if (!prepared.bodies.length) { setError(prepared.outside.length ? 'Lo que falta no pertenece al histórico de esta competición: no se puede completar desde aquí.' : 'No hay datos que consultar.'); return; }
    setStep('planning');
    try { setPlans(await planRefresh(prepared.bodies)); setStep('confirm'); } catch (x) { setError((x as Error).message); setStep('idle'); }
  };
  const confirm = async (e: MouseEvent) => {
    stop(e); setStep('running');
    const results = await runRefresh(prepared.bodies, plans);
    saveReport(target.fixtureId, { headline: headline(results), results, outside: prepared.outside, teams });
    setStep('idle'); setPlans([]);
  };
  const cancel = (e: MouseEvent) => { stop(e); setStep('idle'); setPlans([]); };

  // Cuentas comunes y partidos en juego, terminados, aplazados o cancelados: ni el botón ni el resumen.
  if (!allowed || !canRefresh(target)) return null;
  const total = plans.reduce((s, p) => s + p.requests, 0);
  const quota = plans[0];
  return (
    <div className={`bp-refresh${step === 'confirm' || (step === 'idle' && report) ? ' open' : ''}`} onClick={stop} role="group" aria-label="Actualización del histórico">
      {step === 'idle' && sides.length > 0 && <button type="button" className="bp-refresh-go" onClick={ask} title="Consulta a API-Football solo lo que falta, después de mostrar la estimación">ACTUALIZAR HISTÓRICO Y ANALIZAR</button>}
      {step === 'planning' && <span>Revisando el histórico guardado…</span>}
      {step === 'confirm' && quota && (
        <div className="av bp-refresh-plan">
          <div className="av-head"><b className="av-dot">{total === 0 ? 'Nada que consultar: la copia compartida ya tiene esos datos.' : `Consultas estimadas: ${n(total)}`}</b></div>
          <dl className="av-sum">
            <Fact label="Equipos" wide>{sides.map(s => s.name).join(' y ')}</Fact>
            <Fact label="Disponibles">{n(quota.available)}</Fact>
            <Fact label="Reserva protegida">{n(quota.reserve)}</Fact>
            <Fact label="Utilizables">{n(quota.usable)}</Fact>
          </dl>
          <div>
            {plans.map(p => (
              <div key={p.key}>Histórico {p.key.replace('hist:', 'liga ').replace(/:(\d{4})$/, ', temporada $1')}: {p.items.map(i => `ID ${i.id} (${i.state.replace('_', ' ')})`).join(', ') || 'sin partidos sueltos'}{p.sequence_teams.length ? ` · últimos partidos de ${p.sequence_teams.length === 2 ? 'ambos equipos' : sides.find(s => s.team === p.sequence_teams[0])?.name ?? 'un equipo'}` : ''}</div>
            ))}
            {prepared.outside.length > 0 && <div>Fuera de esta competición (no se consultan): {prepared.outside.map(o => `ID ${o.id}`).join(', ')}</div>}
            {plans.some(p => !p.allowed) && <div className="av-warn av-dot">{MESSAGES.cuota_insuficiente}: no alcanza sin tocar la reserva de {n(quota.reserve)}.</div>}
          </div>
          <div className="av-act">
            <button type="button" className="bp-refresh-go" onClick={confirm} disabled={plans.some(p => !p.allowed)}>{total === 0 ? 'USAR LA COPIA COMPARTIDA' : `CONFIRMAR ${n(total)} ${total === 1 ? 'CONSULTA' : 'CONSULTAS'}`}</button>
            <button type="button" onClick={cancel}>CANCELAR</button>
          </div>
        </div>
      )}
      {step === 'running' && <span>Consultando y guardando en la copia compartida…</span>}
      {error && <span className="bad">{error}</span>}
      {step === 'idle' && report && <Report report={report} still={sides} onAnalyze={onAnalyze} />}
    </div>
  );
}

const Fact = ({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) => <div className={wide ? 'wide' : undefined}><dt>{label}</dt><dd>{children}</dd></div>;

/** Color y explicación de cada resultado. El rojo queda solo para un error real de la consulta. */
const TONE: Record<Outcome, 'ok' | 'neutral' | 'warn' | 'error'> = {
  recuperado: 'ok', ya_verificado: 'neutral', error_consulta: 'error', ht_no_disponible: 'warn', no_devuelto: 'warn', no_finalizado: 'warn',
  discrepancia: 'warn', conflicto: 'warn', cuota_insuficiente: 'warn', no_ejecutada: 'warn',
};
const TAG: Record<Outcome, string> = {
  recuperado: 'HISTÓRICO ACTUALIZADO', ya_verificado: 'SIN CAMBIOS', error_consulta: 'ERROR', ht_no_disponible: 'HT NO DISPONIBLE', no_devuelto: 'SIN RESPUESTA DEL PARTIDO',
  no_finalizado: 'NO FINALIZADO', discrepancia: 'CONFLICTO', conflicto: 'CONFLICTO', cuota_insuficiente: 'NO EJECUTADA', no_ejecutada: 'NO EJECUTADA',
};
const WHY: Partial<Record<Outcome, string>> = {
  ht_no_disponible: 'El proveedor informó el partido terminado, pero todavía sin resultado del primer tiempo.',
  no_devuelto: 'La respuesta del proveedor no incluyó este partido.',
  no_finalizado: 'El proveedor todavía no lo informa como terminado.',
  discrepancia: 'Los equipos, la fecha o la competición recibidos no coinciden con el partido guardado.',
  conflicto: 'El resultado recibido no coincide con el guardado: se conserva el dato guardado.',
  error_consulta: 'La consulta no obtuvo una respuesta válida.',
  cuota_insuficiente: 'No se consultó: la cuota no alcanza sin tocar la reserva.',
  no_ejecutada: 'Esta consulta no llegó a enviarse.',
};

function Report({ report, still, onAnalyze }: { report: NonNullable<ReturnType<typeof reportFor>>; still: RefreshSide[]; onAnalyze?: () => void }) {
  const r = report.results;
  const rows = r.flatMap(x => x.results);
  const used = r.reduce((s, x) => s + x.requests_used, 0);
  const saved = r.some(x => x.synced);
  const isDone = (x: FixtureResult) => x.result === 'recuperado' || x.result === 'ya_verificado';
  const pending = rows.filter(x => !isDone(x)).length;
  // Con respuesta del proveedor o con error: se consultó. Lo ya verificado, lo no ejecutado y lo frenado por cuota, no.
  const asked = rows.filter(x => x.id && (x.status || !['ya_verificado', 'no_ejecutada', 'cuota_insuficiente'].includes(x.result))).length;
  const date = (team: number, k: 'last_valid_before' | 'last_valid_after') => {
    const d = r.map(x => x[k]?.[String(team)]).filter(Boolean).sort().pop();
    return d ? shortDate(d) : 'sin partidos válidos';
  };
  // «Completa» solo si nada quedó pendiente: ni aviso visible ni partidos sin resolver.
  const limits = [
    still.length > 0 && 'el aviso de racha incompleta continúa',
    pending > 0 && `${pending === 1 ? 'queda un dato' : `quedan ${pending} datos`} sin resolver; podés volver a pedirlo más adelante`,
    report.outside.length > 0 && 'hay partidos fuera de esta competición sin completar',
  ].filter(Boolean) as string[];
  const partial = saved && limits.length > 0;
  const main = (Object.keys(MESSAGES) as Outcome[]).find(o => MESSAGES[o] === report.headline) ?? 'ya_verificado';
  const tone = partial ? 'warn' : TONE[main];
  return (
    <div className="av bp-refresh-report">
      <div className={`av-head av-${tone}`}><b className="av-dot">{report.headline}</b><span className="av-tag">{partial ? 'ACTUALIZACIÓN PARCIAL' : TAG[main]}</span></div>
      <dl className="av-sum">
        <Fact label="Equipos revisados" wide>{report.teams.map(t => t.name).join(' y ')}</Fact>
        <Fact label="Fixtures consultados">{n(asked)}</Fact>
        <Fact label="Consultas usadas">{n(used)}</Fact>
        <Fact label="HT recuperados">{n(rows.filter(x => x.result === 'recuperado').length)}</Fact>
        <Fact label="Siguen sin HT">{n(rows.filter(x => x.id && !isDone(x)).length)}</Fact>
      </dl>
      {rows.length > 0 && <ul className="av-list">{rows.map((x, i) => <ResultLine key={i} x={x} team={report.teams.find(t => t.team === x.team)?.name} />)}</ul>}
      <div className="av-end">
        <div>
          {report.teams.map(t => <span key={t.team}>{t.name}: último HT válido {date(t.team, 'last_valid_before')} → <strong>{date(t.team, 'last_valid_after')}</strong></span>)}
          <span className={`av-dot av-${saved ? 'ok' : 'neutral'}`}>Histórico compartido: <strong>{saved ? 'HT verificado guardado y sincronizado' : 'no se modificó'}</strong></span>
          {r.some(x => x.error) && <span className={`av-dot av-${TONE[main] === 'error' || rows.some(x => x.result === 'error_consulta') ? 'error' : 'warn'}`}>{r.map(x => x.error?.message).filter(Boolean).join(' ')}</span>}
          <span>{limits.length ? `El análisis sigue con limitaciones: ${limits.join('; ')}.` : 'Rachas y últimos partidos recalculados: el análisis usa información completa.'}</span>
        </div>
        {onAnalyze && <button type="button" className="bp-refresh-open" onClick={e => { stop(e); onAnalyze(); }}>ABRIR ANÁLISIS</button>}
      </div>
    </div>
  );
}

const score = (s: FixtureResult['ft']) => (s ? `${s.home}-${s.away}` : 'no recibido');
/** Un partido consultado: qué respondió el proveedor y qué se hizo. */
function ResultLine({ x, team }: { x: FixtureResult; team?: string }) {
  const name = x.home && x.away ? `${x.home} vs ${x.away}` : x.id ? (x.result === 'ya_verificado' ? 'Partido revisado' : 'Partido consultado') : `Últimos partidos de ${team ?? 'un equipo'}`;
  return (
    <li className={`av-${TONE[x.result]}`}>
      <span className="nm">{name}{x.id && <small>ID {x.id}{x.status ? ` · estado ${x.status}` : ''}</small>}</span>
      <span className="sc">{x.status ? <>FT <strong>{score(x.ft)}</strong></> : null}</span>
      <span className="sc">{x.status ? <>HT <strong>{score(x.ht)}</strong></> : null}</span>
      <span className="res av-dot">{MESSAGES[x.result]}{WHY[x.result] && <small>{WHY[x.result]}</small>}</span>
    </li>
  );
}
