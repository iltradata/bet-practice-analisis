// RADAR DE CUOTAS: TOP VALUE BETS DEL DÍA e HISTORIAL Y AUDITORÍA. Muestra lo que calculó el servidor; no calcula nada.
import type { ReactNode } from 'react';
import { marketName, type MarketId } from './model';
import { NONE, ago, odds, percent, signedPercent, when } from './format';
import type { ValueClass, ValueRun, ValueSignal, Values } from './source';

const CLASS: Record<ValueClass, string> = { mercado: 'Valor de mercado', modelo: 'Valor del modelo', ambos: 'Mercado y modelo' };
const bet = (s: ValueSignal) => (s.yes ? 'Sí' : `${s.side === 'over' ? 'OVER' : 'UNDER'} ${s.line}`);
const count = (n: number) => n.toLocaleString('es-CO');

function Figure({ label, children, tone }: { label: string; children: ReactNode; tone?: string }) {
  return <div className="rq-fig"><small>{label}</small><b className={tone}>{children}</b></div>;
}

function Card({ s, now }: { s: ValueSignal; now?: number }) {
  const checks = Object.entries(s.checks), met = checks.filter(([, ok]) => ok).length;
  return (
    <article className={`rq-card rq-value ${s.verified ? 'verified' : 'trial'}`}>
      <p className="rq-tags">{now != null && <b>{s.rank}</b>}<span className={s.verified ? 'good' : 'trial'}>{s.verified ? 'Verificada' : 'Prueba experimental'}</span><span>{CLASS[s.class]}</span>{s.run != null && <span>Corrida {s.run}</span>}</p>
      <div className="rq-main">
        <span className="rq-who"><b>{s.player.name}</b><span>{s.event.home} – {s.event.away}</span><small>{s.sport} · {s.event.competition} · {when(s.event.kickoff)}</small></span>
        <span className="rq-bet"><span className="rq-mkt">{marketName(s.market)}</span><b>{bet(s)}</b><small>{s.house}</small></span>
        <span className="rq-figs">
          <Figure label="Cuota">{odds(s.odds)}</Figure>
          <Figure label="Cuota justa">{odds(s.fairOdds)}</Figure>
          <Figure label="Mínima de entrada">{odds(s.minimumOdds)}</Figure>
          <Figure label="Probabilidad">{percent(s.probability)}</Figure>
          <Figure label="EV" tone={s.ev > 0 ? 'good' : 'bad'}>{signedPercent(s.ev)}</Figure>
        </span>
      </div>
      <dl className="rq-facts">
        {s.providers?.length ? <div><dt>Procedencia</dt><dd>{s.providers.join(' y ')}</dd></div> : null}
        {s.sources?.sharp != null && <div><dt>Pinnacle sin margen</dt><dd>{percent(s.sources.sharp)}</dd></div>}
        <div><dt>Referencias</dt><dd>{s.references ? `${s.references} orígenes de precio` : 'Ninguna otra casa'}</dd></div>
        <div><dt>Consenso</dt><dd>{s.spread == null ? 'Sin consenso' : `Diferencia de ${percent(s.spread)} entre casas`}</dd></div>
        <div><dt>Identidad</dt><dd>{s.player.identity === 'confirmada' ? 'Confirmada' : 'Sin confirmar'}</dd></div>
        <div><dt>Modelo</dt><dd>{s.model ? `${s.model.version}, ${s.model.status}, ${s.model.games} partidos del jugador` : 'No se usó'}</dd></div>
        {now != null && <div><dt>Cuota</dt><dd>{ago(s.readAt, now)}</dd></div>}
      </dl>
      <p className="rq-checklist"><span>{met} de {checks.length} comprobaciones</span>{checks.map(([label, ok]) => <span key={label} className={ok ? 'ok' : undefined}><i aria-hidden="true">{ok ? '✓' : '?'}</i>{label}<span className="rq-sr">{ok ? ' cumplida' : ' pendiente'}</span></span>)}</p>
    </article>
  );
}

function State({ values, onRetry }: { values: Exclude<Values, { status: 'listo' }> | null; onRetry: () => void }) {
  if (!values) return <p className="rq-empty" role="status">Cargando…</p>;
  if (values.status === 'error') return <div className="rq-empty" role="alert"><b>No se pudo leer el ranking</b><span>{values.message}</span><button type="button" className="rq-clear" onClick={onRetry}>Reintentar</button></div>;
  return <div className="rq-empty"><b>Todavía no se analizó ningún partido</b><span>El ranking aparece después de la primera corrida de los modelos.</span></div>;
}

export function TopValue({ values, now, onRetry }: { values: Values | null; now: number; onRetry: () => void }) {
  if (values?.status !== 'listo') return <State values={values} onRetry={onRetry} />;
  const verified = values.signals.filter(s => s.verified), trial = values.signals.filter(s => !s.verified), run = values.runs[0];
  return (
    <>
      <p className="rq-lead">Ordenadas por EV, con menos puntaje cuando falta evidencia. Las verificadas van primero.</p>
      <section className="rq-block">
        <h2>Oportunidades verificadas</h2>
        {verified.length ? <div className="rq-list">{verified.map(s => <Card key={s.id} s={s} now={now} />)}</div>
          : <div className="rq-empty"><b>Ninguna oportunidad verificada</b><span>{run ? `En la última corrida se evaluaron ${count(run.evaluated)} cuotas de ${run.matches} partidos y ninguna cumplió todas las comprobaciones.` : 'Ninguna cuota cumple todas las comprobaciones.'}</span></div>}
      </section>
      {values.full && <section className="rq-block">
        <h2>Pruebas experimentales</h2>
        {trial.length ? <><p className="rq-sub">Sirven para probar el sistema. No son apuestas recomendadas.</p><div className="rq-list">{trial.map(s => <Card key={s.id} s={s} now={now} />)}</div></>
          : <div className="rq-empty"><b>Ninguna señal experimental vigente</b><span>Los descartes y sus motivos están en Historial y auditoría.</span></div>}
      </section>}
    </>
  );
}

export function Audit({ values, onRetry }: { values: Values | null; onRetry: () => void }) {
  if (values?.status !== 'listo') return <State values={values} onRetry={onRetry} />;
  return (
    <>
      <p className="rq-lead">Qué se analizó, qué se descartó y por qué. Ninguna corrida guardada se modifica.</p>
      {values.runs.map(r => <Run key={r.id} r={r} />)}
      {!values.runs.length && <div className="rq-empty"><b>Sin corridas para mostrar</b></div>}
      {values.history.length > 0 && <section className="rq-block"><h2>Señales anteriores</h2><p className="rq-sub">De partidos ya comenzados o de corridas reemplazadas por una más nueva.</p><div className="rq-list">{values.history.map(s => <Card key={`${s.run}${s.id}`} s={s} />)}</div></section>}
      {values.full && <p className="rq-foot">Telegram: {values.telegram.ready ? `listo en modo ${values.telegram.mode}` : 'preparado y apagado, falta configurar el bot propio'}. Nada se envía solo.</p>}
    </>
  );
}

function Run({ r }: { r: ValueRun }) {
  const cells: [string, string][] = [['Partidos', `${r.matches}, ${r.withOdds} con cuotas`], ['Jugadores con predicción', count(r.players)], ['Predicciones', count(r.predictions)], ['Cuotas de jugador recibidas', count(r.playerQuotes)], ['Cuotas con EV calculado', count(r.evaluated)],
    ['Consultas a API-Football', `${r.usage.apiFootballToday} en esta prueba, ${r.usage.apiFootball} de ${r.usage.apiFootballCap} en total`], ['Créditos de The Odds API', String(r.usage.theOddsApi)]];
  return (
    <section className="rq-panel">
      <h3>Corrida {r.id} · {when(r.at)}</h3>
      <p className="rq-sub">{r.series}. {Object.entries(r.leagues).map(([n, l]) => `${n}: ${l.partidos} partidos, modelo entrenado con ${l.entrenados}`).join('. ')}.{r.note && ` ${r.note}`}</p>
      <dl className="rq-facts wide">{cells.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <div className="rq-scroll"><table className="rq-why">
        <thead><tr><th scope="col">Motivo del descarte</th><th scope="col">Cuotas</th><th scope="col">Ejemplos</th></tr></thead>
        <tbody>{Object.entries(r.discarded).sort((a, b) => b[1] - a[1]).map(([why, n]) => <tr key={why}><th scope="row">{why}</th><td>{count(n)}</td><td>{r.examples[why]?.slice(0, 3).join(' · ') ?? NONE}</td></tr>)}</tbody>
      </table></div>
      <p className="rq-sub end">Modelos: {Object.entries(r.models).map(([m, v]) => `${marketName(m as MarketId)} ${v}`).join(', ')}. Control del cálculo con {r.control.name.toLowerCase()}: {count(r.control.computed)} cuotas de {r.control.houses} casas, {r.control.positive} con valor y EV medio de {signedPercent(r.control.meanEv)}. Huella {r.hash}.</p>
    </section>
  );
}
