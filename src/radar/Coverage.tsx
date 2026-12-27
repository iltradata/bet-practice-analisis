// RADAR DE CUOTAS: estado de la conexión y cobertura auditada.
import { MARKETS as ALL_MARKETS } from './model';
import { when } from './format';
import { AUDIT, type Snapshot } from './source';

const MARKETS = ALL_MARKETS.filter(m => m[0] !== 'roja'); // la auditoría no midió la tarjeta roja por separado

export function CoverageStatus({ snap }: { snap: Snapshot | null }) {
  const live = snap?.status === 'listo' ? snap : null;
  const co = live?.houses.filter(h => h.colombian).length;
  const cells: [string, string, string?][] = [
    ['Proveedor', live ? live.provider : snap?.status === 'error' ? 'Con error' : snap ? 'Sin conectar' : '…', live ? 'good' : 'off'],
    ['Casas colombianas', live ? String(co) : '—'],
    ['Casas internacionales', live ? String(live.houses.length - co!) : '—'],
    ['Última lectura', live ? when(live.readAt) : '—'],
    [live?.oddsPapi ? 'Créditos The Odds API' : 'Créditos del mes', live ? `${live.credits.used} de ${live.credits.limit}` : '—'],
    ...(live?.oddsPapi ? [['Solicitudes OddsPapi', `${live.oddsPapi.credits.used} de ${live.oddsPapi.credits.limit}`] as [string, string]] : []),
  ];
  return <dl className="rq-status" aria-label="Cobertura">{cells.map(([k, v, tone]) => <div key={k}><dt>{k}</dt><dd className={tone}>{v}</dd></div>)}</dl>;
}

/** Qué incluye el plan de OddsPapi, según la cuenta. */
export function OddsPapiPlan({ snap }: { snap: Snapshot }) {
  const plan = snap.status === 'listo' ? snap.oddsPapi?.plan : null;
  if (!plan) return null;
  return (
    <section className="rq-panel">
      <h3>Cobertura de OddsPapi</h3>
      <p className="rq-sub">{plan.houses} casas en el plan, {plan.props} con mercados de jugador y {plan.live ? `${plan.live} con cuotas en vivo` : 'ninguna con cuotas en vivo'}. Usadas {plan.used} de {plan.limit} solicitudes del mes según la última consulta de la cuenta.</p>
      <ul className="rq-contents">{plan.included.map(h => <li key={h}>{h}</li>)}</ul>
      <p className="rq-sub end">{plan.pinnacle ? 'Pinnacle está incluida. Que esté permitida no garantiza que publique mercados de jugador: cada partido leído dice si los trajo.' : 'El plan no incluye mercados de jugador de Pinnacle.'}</p>
    </section>
  );
}

export function AuditedCoverage() {
  return (
    <section className="rq-panel">
      <h3>Cobertura auditada en casas colombianas</h3>
      <p className="rq-sub">Número de competiciones en las que {AUDIT.source} observó cada mercado de jugador durante 30 días. Registro del {AUDIT.date}: no es una lectura en vivo ni incluye jugadores, líneas o cuotas.</p>
      <div className="rq-scroll"><table className="rq-audit">
        <thead><tr><th scope="col">Casa</th>{MARKETS.map(([id, label]) => <th scope="col" key={id}>{label}</th>)}</tr></thead>
        <tbody>{AUDIT.rows.map(r => <tr key={r.house}><th scope="row">{r.house}{(r.origin || r.shared) && <small>{r.origin ? `Origen ${r.origin}` : 'Clave de varios países'}</small>}</th>{MARKETS.map(([id]) => <td key={id}>{r.seen[id] ?? <span title="No observado">–</span>}</td>)}</tr>)}</tbody>
      </table></div>
      <p className="rq-sub end">Sin ninguno de estos mercados: {AUDIT.without}. BetPlay y Rushbet comparten origen, así que no cuentan como dos confirmaciones. En las casas con clave de varios países falta probar que las cuotas sean las de Colombia.</p>
    </section>
  );
}
