// RADAR DE CUOTAS: señales de MERCADOS DE PARTIDO, su historial y la evaluación con historiales. Muestra lo que calculó el servidor.
import { useState } from 'react';
import { NONE, ago, line, odds, percent, signedPercent, when } from './format';
import { scanLeagues, type Interval, type MatchMarketsData, type MatchSignal, type MatchValidation, type ScanCredits, type SignalState } from './source';

type Listed = Extract<MatchMarketsData, { status: 'listo' }>;
const HOUSE = { betplay: 'BetPlay', rushbet: 'Rushbet', betano: 'Betano' } as const;
const LABEL: Record<MatchSignal['label'], string> = { experimental: 'Candidata experimental', mercado: 'Value de mercado', modelo: 'Value de modelo', validada: 'Value validada' };
const STATE: Record<SignalState, string> = { vigente: 'Vigente', vencida: 'La cuota bajó de la mínima', suspendida: 'Suspendida por la casa', retirada: 'Retirada por la casa', 'sin-referencia': 'Sin referencia de Pinnacle', 'sin-lectura-reciente': 'Sin lectura reciente' };
const signed = (v: number) => (v > 0 ? `+${line(v)}` : line(v).replace('-', '−'));
const bet = (s: MatchSignal) => (s.market === 'goles' ? `${s.side === 'over' ? 'Más' : 'Menos'} de ${line(s.line)} goles` : `${s.side === 'home' ? s.event.home : s.event.away} ${signed(s.line)}`);
const houses = (s: MatchSignal) => [s.house, ...s.alsoAt].map(h => HOUSE[h]).join(' y ');
const interval = (v: Interval | null) => (v ? `${signedPercent(v[0])} (entre ${signedPercent(v[1])} y ${signedPercent(v[2])})` : NONE);

/** Lee de una vez todos los partidos de cinco ligas. Dice lo que cuesta antes de usarse. */
export function ScanPanel({ credits: saved, onRead }: { credits: ScanCredits; onRead: () => void }) {
  const [credits, setCredits] = useState(saved), [busy, setBusy] = useState(false), [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const scan = async (group: 'europa-y-australia' | 'grandes-ligas') => {
    setBusy(true); setNote(null);
    try {
      const r = await scanLeagues(group);
      setCredits(r.credits);
      setNote({ text: r.read ? `${r.matches} partidos comparados y ${r.signals} ${r.signals === 1 ? 'señal nueva' : 'señales nuevas'}.` : 'Estas ligas se leyeron hace menos de 10 minutos: no se gastaron solicitudes.' });
      if (r.read) onRead();
    } catch (e) { setNote({ text: (e as Error).message, bad: true }); }
    setBusy(false);
  };
  return (
    <section className="rq-read" aria-label="Leer partidos">
      <button type="button" className="rq-clear" disabled={busy} onClick={() => scan('grandes-ligas')}>España, Italia, Alemania, Francia y MLS · 2 solicitudes</button>
      <button type="button" className="rq-clear" disabled={busy} onClick={() => scan('europa-y-australia')}>Championship, Escocia, Bélgica, Australia y Serie B · 2 solicitudes</button>
      <p role="status" className={note?.bad ? 'bad' : undefined}>{busy ? 'Consultando a OddsPapi…' : `${note ? `${note.text} ` : ''}Quedan ${credits.available} solicitudes de este mes. No hay lecturas automáticas.`}</p>
    </section>
  );
}

function Signal({ s, now }: { s: MatchSignal; now: number }) {
  return (
    <article className={`rq-card rq-value ${s.label === 'validada' ? 'verified' : 'trial'}`}>
      <p className="rq-tags"><b>{s.rank}</b><span className={s.label === 'validada' ? 'good' : 'trial'}>{LABEL[s.label]}</span></p>
      <div className="rq-main">
        <span className="rq-who"><b>{s.event.home} – {s.event.away}</b><small>{s.event.competition} · {when(s.event.kickoff)}</small></span>
        <span className="rq-bet"><span className="rq-mkt">{s.market === 'goles' ? 'Más/menos goles' : 'Hándicap asiático'}</span><b>{bet(s)}</b><small>{houses(s)}</small></span>
        <span className="rq-figs">
          <span className="rq-fig"><small>Cuota ahora</small><b>{odds(s.nowOdds)}</b></span>
          <span className="rq-fig"><small>Cuota justa</small><b>{odds(s.fairOdds)}</b></span>
          <span className="rq-fig"><small>Mínima de entrada</small><b>{odds(s.minimumOdds)}</b></span>
          <span className="rq-fig"><small>Probabilidad</small><b>{percent(s.probability)}</b></span>
          <span className="rq-fig"><small>EV</small><b className={(s.nowEv ?? 0) > 0 ? 'good' : 'bad'}>{signedPercent(s.nowEv)}</b></span>
        </span>
      </div>
      <dl className="rq-facts">
        <div><dt>Referencia</dt><dd>Pinnacle sin margen: 1 fuente</dd></div>
        <div><dt>Margen quitado</dt><dd>{percent(s.margin)}</dd></div>
        <div><dt>Primera señal</dt><dd>{odds(s.odds)} el {when(s.readAt)}</dd></div>
        <div><dt>Cuota</dt><dd>{ago(s.checkedAt, now)}</dd></div>
      </dl>
    </article>
  );
}

/** Señales vigentes. Van separadas de las de jugadores: se miden con otra referencia. */
export function MatchTop({ data, now }: { data: Listed; now: number }) {
  if (!data.signals) return null;
  const list = data.signals.current;
  return (
    <section className="rq-block">
      <h2>Señales en mercados de partido</h2>
      {list.length ? <><p className="rq-sub">No son apuestas recomendadas: todavía no se demostró que este método gane dinero. Estas diferencias suelen durar pocos minutos: revisá la cuota en la casa.</p><div className="rq-list">{list.map(s => <Signal key={s.id} s={s} now={now} />)}</div></>
        : <div className="rq-empty"><b>Ninguna señal vigente</b><span>Se necesita una lectura de los últimos 30 minutos y una cuota con EV de al menos {percent(data.minimumEv)}.</span></div>}
    </section>
  );
}

export function MatchHistory({ data }: { data: Listed }) {
  const { history = [], totals } = data.signals ?? {};
  if (!history.length || !totals) return null;
  return (
    <section className="rq-panel">
      <h3>Señales anteriores</h3>
      <p className="rq-sub">Se registran antes del partido y no se modifican. CLV: cuánto valía la cuota tomada según Pinnacle al cierre. El resultado es simulado, con 1 unidad por señal.</p>
      <dl className="rq-facts wide">
        <div><dt>Señales</dt><dd>{totals.signals}</dd></div>
        <div><dt>CLV medio</dt><dd>{totals.clvMatches ? `${signedPercent(totals.clv)} en ${totals.clvMatches} partidos` : 'Sin lecturas de cierre'}</dd></div>
        <div><dt>Resultado por unidad</dt><dd>{totals.settledMatches ? `${signedPercent(totals.profit)} en ${totals.settledMatches} partidos` : 'Sin partidos terminados'}</dd></div>
      </dl>
      <div className="rq-scroll" tabIndex={0} role="region" aria-label="Señales anteriores"><table className="rq-log">
        <thead><tr><th scope="col">Partido</th><th scope="col">Selección</th><th scope="col">Casa</th><th scope="col">Cuota</th><th scope="col">EV</th><th scope="col">CLV</th><th scope="col">Marcador</th><th scope="col">Unidades</th><th scope="col">Último estado</th></tr></thead>
        <tbody>{history.map(s => <tr key={s.id}><th scope="row">{s.event.home} – {s.event.away}<small>{when(s.event.kickoff)}</small></th><td>{bet(s)}</td><td>{houses(s)}</td><td>{odds(s.odds)}</td><td>{signedPercent(s.ev)}</td><td>{signedPercent(s.clv)}</td><td>{s.score ? s.score.join('-') : NONE}</td><td>{s.profit == null ? NONE : `${s.profit > 0 ? '+' : ''}${s.profit.toFixed(2)}`.replace('-', '−')}</td><td>{STATE[s.state]}</td></tr>)}</tbody>
      </table></div>
    </section>
  );
}

/** Qué dieron las mismas reglas aplicadas a partidos ya jugados, con todos los cambios de cuota. */
export function Evaluation({ v }: { v: MatchValidation }) {
  return (
    <section className="rq-panel">
      <h3>Evaluación con partidos ya jugados</h3>
      <p className="rq-sub">{v.summary}</p>
      <div className="rq-scroll" tabIndex={0} role="region" aria-label="EV de cada casa frente a Pinnacle"><table>
        <thead><tr><th scope="col">Casa</th><th scope="col">Mercado</th><th scope="col">Partidos</th><th scope="col">EV medio</th><th scope="col">EV al inicio</th><th scope="col">Tiempo con EV positivo</th></tr></thead>
        <tbody>{v.houses.map(g => <tr key={g.house + g.market}><th scope="row">{HOUSE[g.house]}</th><td>{g.market === 'goles' ? 'Más/menos goles' : 'Hándicap asiático'}</td><td>{g.matches}</td><td>{signedPercent(g.mean)}</td><td>{signedPercent(g.closing)}</td><td>{percent(g.positiveTime)}</td></tr>)}</tbody>
      </table></div>
      <h4>Señales simuladas</h4>
      <p className="rq-sub">La mejor de cada partido. Entre paréntesis, el rango en el que probablemente está el valor real.</p>
      <div className="rq-scroll" tabIndex={0} role="region" aria-label="Señales simuladas por mercado"><table className="rq-why">
        <thead><tr><th scope="col">Mercado</th><th scope="col">Partidos</th><th scope="col">CLV medio</th><th scope="col">Falsos positivos</th><th scope="col">Resultado por unidad</th><th scope="col">Duración mediana</th><th scope="col">Estado</th></tr></thead>
        <tbody>{v.signals.map(g => <tr key={g.name}><th scope="row">{g.name}</th><td>{g.matches}</td><td>{interval(g.clv)}</td><td>{percent(g.falsePositives)}</td><td>{interval(g.profit)}</td><td>{g.minutes == null ? NONE : `${Math.round(g.minutes)} min`}</td><td>{g.state}</td></tr>)}</tbody>
      </table></div>
    </section>
  );
}
