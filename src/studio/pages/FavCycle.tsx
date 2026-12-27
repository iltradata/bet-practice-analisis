// Panel del ciclo de FAVORITOS: cuentas del ciclo elegido y lo archivado que no conserva todos sus datos.
import { hitRate, type CycleCounts, type CycleId, type CycleItem } from '../favCycle';
import { hour, shortDate } from '../ui';

const day = (iso: string) => new Date(iso).toLocaleDateString('es-CO', { timeZone: 'America/Bogota', day: '2-digit', month: '2-digit', year: 'numeric' });
export function CyclePanel({ counts, current, view, onView }: { /** Ciclo en pantalla; null mientras carga. */ counts: CycleCounts | null; current: CycleCounts; view: CycleId; onView: (v: CycleId) => void }) {
  const since = current.starts_at ? day(current.starts_at) : '';
  const facts: [string, string | number, string][] = counts ? [
    ['Agregados', counts.added, 'en este ciclo'], ['Liquidados', counts.settled, counts.void ? `${counts.void} anulados` : 'con cierre definitivo'],
    ['Gol en el 1T', hitRate(counts), `${counts.with_goal} con gol · ${counts.without_goal} sin gol`], ['Siguen activos', counts.active, `${counts.removed} quitados a mano`],
  ] : [];
  return (
    <section className="bp-cycle" aria-label="Ciclo del historial">
      <div className="bp-row" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
        <button type="button" className={`bp-pill sm ${view === 'actual' ? 'on' : ''}`} aria-pressed={view === 'actual'} onClick={() => onView('actual')}>Ciclo actual, desde el {since}</button>
        <button type="button" className={`bp-pill sm ${view === 'anterior' ? 'on' : ''}`} aria-pressed={view === 'anterior'} onClick={() => onView('anterior')}>Ciclo anterior</button>
      </div>
      {counts ? <div className="bp-kpis">{facts.map(([k, v, s]) => <div className="bp-kpi" key={k}><span>{k}</span><b>{v}</b><small>{s}</small></div>)}</div> : <p className="bp-note" role="status">Cargando el ciclo…</p>}
      <p className="bp-note">Cada favorito cuenta en el ciclo de su fecha de alta. Las apuestas automáticas y su bank no se reinician.</p>
    </section>
  );
}

const RESULT = { GANADA: 'Ganada', PERDIDA: 'Perdida', ANULADA: 'Anulada', 'NO APOSTADA': 'Sin apuesta' } as const;
export function ArchivedList({ items }: { items: CycleItem[] }) {
  if (!items.length) return null;
  return (
    <div className="bp-box" style={{ marginTop: 12 }}>
      <h4>Quitados y registros sin detalle ({items.length})</h4>
      <div className="bp-cycle-scroll">
        <table className="bp-dt"><thead><tr><th className="l">Partido</th><th className="l">Competición</th><th>Fecha</th><th>1T</th><th>Resultado</th><th>Salida</th></tr></thead>
          <tbody>{items.map((i, n) => (
            <tr key={`${i.key}-${n}`}><td className="l">{i.match?.home ? `${i.match.home} vs ${i.match.away}` : `Partido ${i.key.split(':')[1]}, sin datos guardados`}</td><td className="l bp-muted">{i.match?.competition ?? '—'}</td>
              <td>{i.match?.kickoff ? `${shortDate(i.match.kickoff)} ${hour(i.match.kickoff)}` : '—'}</td><td>{i.half?.join('-') ?? '—'}</td><td>{i.result ? RESULT[i.result] : '—'}</td>
              <td>{i.reason === 'quitado' ? 'Quitado' : 'Liquidado'} {shortDate(i.settled_at ?? i.ended_at)}</td></tr>
          ))}</tbody></table>
      </div>
    </div>
  );
}
