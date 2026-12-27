// RADAR DE CUOTAS: tarjeta de una oportunidad y su detalle ampliado. Solo muestra lo que recibe; no calcula nada.
import { useId, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { PERIODS, checks, priceGroups, marketName, type Opportunity } from './model';
import { LineComparison, Movement, PriceComparison } from './Comparison';
import { NONE, ago, gap, line, odds, percent, signedPercent, when } from './format';

const STATUS = { abierto: 'Mercado abierto', suspendido: 'Mercado suspendido', cerrado: 'Mercado cerrado' };
const CHECK = { ok: '✓', no: '✕', 'sin-dato': '?' };
const CHECK_TEXT = { ok: 'confirmado', no: 'no coincide', 'sin-dato': 'sin confirmar' };

function Figure({ label, children, tone }: { label: string; children: ReactNode; tone?: string }) {
  return <div className="rq-fig"><small>{label}</small><b className={tone}>{children}</b></div>;
}

export function OpportunityCard({ o, now }: { o: Opportunity; now: number }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const q = o.offered, side = q.side === 'over' ? 'OVER' : 'UNDER';
  const ev = o.kind === 'desactualizada' ? null : o.ev;
  const refs = priceGroups(o);
  const marketState = o.kind === 'desactualizada' ? (o.status ? STATUS[o.status] : 'Estado del mercado sin dato') : q.available === false ? 'Cuota no disponible' : null;
  return (
    <article className={`rq-card ${open ? 'open' : ''}`}>
      <button type="button" className="rq-main" aria-expanded={open} aria-controls={id} onClick={() => setOpen(v => !v)}>
        <span className="rq-who">
          <b>{o.player.name}</b>
          <span>{o.event.home} – {o.event.away}</span>
          <small>{o.event.competition} · {when(o.event.kickoff)}</small>
        </span>
        <span className="rq-bet">
          <span className="rq-mkt">{marketName(o.market)}</span>
          <b>{side} {line(q.line)}</b>
          <small>{PERIODS[o.period]}</small>
        </span>
        <span className="rq-figs">
          <Figure label="Casa" tone="house">{q.house.name}{q.house.colombian && <i className="rq-co">CO</i>}</Figure>
          <Figure label="Cuota">{odds(q.odds)}</Figure>
          {o.kind === 'linea' && <><Figure label="Consenso">{line(o.consensusLine)}</Figure><Figure label="Diferencia">{gap(q.line, o.consensusLine)}</Figure></>}
          {o.kind === 'precio' && (o.fairOdds != null
            ? <><Figure label="Cuota justa">{odds(o.fairOdds)}</Figure><Figure label="Prob. justa">{percent(o.fairProbability)}</Figure></>
            : <><Figure label="Referencia">{odds(o.referenceOdds)}</Figure><Figure label="Diferencia">{signedPercent(q.odds != null && o.referenceOdds ? q.odds / o.referenceOdds - 1 : null)}</Figure></>)}
          {o.kind === 'desactualizada' && <><Figure label="Consenso">{line(o.consensusLine)} · {odds(o.consensusOdds)}</Figure><Figure label="Movimiento detectado">{when(o.marketMovedAt)}</Figure></>}
          {ev != null && <Figure label="EV estimado" tone={ev > 0 ? 'good' : 'bad'}>{signedPercent(ev)}</Figure>}
        </span>
        <ChevronDown size={16} className="rq-chev" aria-hidden="true" />
      </button>
      <p className="rq-state"><span>{ago(q.capturedAt, now)}</span>{marketState && <span className={o.kind === 'desactualizada' && o.status === 'abierto' ? 'good' : undefined}>{marketState}</span>}<span>{refs} {refs === 1 ? 'grupo de precio' : 'grupos de precio'} de referencia</span><span>{o.comparability === 'comparable' ? 'Comparable' : 'Comparable con reservas'}</span></p>
      {open && <div className="rq-detail" id={id}><Detail o={o} /></div>}
    </article>
  );
}

function Detail({ o }: { o: Opportunity }) {
  const q = o.offered, groups = priceGroups(o);
  return (
    <>
      <section className="rq-wide">
        {o.kind === 'linea' && <><h4>Comparación de líneas</h4><LineComparison o={o} mark={o.consensusLine} /></>}
        {o.kind === 'precio' && <><h4>Comparación de cuotas</h4><PriceComparison o={o} mark={o.fairOdds ?? o.referenceOdds} markLabel={o.fairOdds != null ? 'Cuota justa' : 'Referencia'} /></>}
        {o.kind === 'desactualizada' && <>
          <h4>Movimiento de {q.house.name}</h4>
          <Movement label="Línea" before={o.previousLine} now={q.line} market={o.consensusLine} format={line} />
          <Movement label="Cuota" before={o.previousOdds} now={q.odds} market={o.consensusOdds} format={odds} />
          <h4>Cuotas de las demás casas</h4><PriceComparison o={o} mark={o.consensusOdds} markLabel="Referencia" />
        </>}
      </section>
      <section>
        <h4>¿Es la misma apuesta?</h4>
        <ul className="rq-checks">{checks(o).map(c => <li key={c.label} className={c.state}><i aria-hidden="true">{CHECK[c.state]}</i>{c.label}<small>{c.note ?? CHECK_TEXT[c.state]}</small></li>)}</ul>
        <dl className="rq-data">
          {o.kind === 'linea' && o.probability != null && <div><dt>Probabilidad estimada</dt><dd>{percent(o.probability)}</dd></div>}
          {o.kind === 'precio' && <div><dt>Probabilidad implícita</dt><dd>{percent(o.implied)}</dd></div>}
          {o.kind !== 'desactualizada' && o.ev == null && <div><dt>EV</dt><dd>Sin calcular: falta OVER y UNDER de la misma línea en varias casas</dd></div>}
          <div><dt>Equipo</dt><dd>{o.player.team ?? NONE}</dd></div>
          {o.kind === 'linea' && <div><dt>{line(o.consensusLine)} en {q.house.name}</dt><dd>{o.alternativeOdds == null ? 'No la ofrece' : odds(o.alternativeOdds)}</dd></div>}
          <div><dt>Grupos de precio de referencia</dt><dd>{groups || 'Sin confirmar'}</dd></div>
          <div><dt>Independencia de las casas</dt><dd>Desconocida</dd></div>
          <div><dt>Hora de la casa</dt><dd>{when(q.sourceAt)}</dd></div>
          <div><dt>Última lectura</dt><dd>{when(q.capturedAt)}</dd></div>
          {q.changedAt && <div><dt>Último cambio de precio</dt><dd>{when(q.changedAt)}</dd></div>}
          {q.limit != null && <div><dt>Límite de la casa</dt><dd>{q.limit}</dd></div>}
          {q.providers?.length ? <div><dt>Procedencia</dt><dd>{q.providers.join(' y ')}</dd></div> : null}
          <div><dt>Reglas de {q.house.name}</dt><dd>{q.rules?.summary ?? 'No las informa el proveedor'}</dd></div>
        </dl>
      </section>
    </>
  );
}
