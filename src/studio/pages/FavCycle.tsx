// FAVORITOS → HISTORIAL: cuentas del ciclo vigente y lo archivado que no conserva todos sus datos.
import { Marked } from '../../finder/Marked';
import { useList } from '../../finder/core';
import { hitRate, type CycleCounts, type CycleItem } from '../favCycle';
import { hour, shortDate } from '../ui';

const since = (iso: string) => new Date(iso).toLocaleString('es-CO', { timeZone: 'America/Bogota', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
export function CyclePanel({ counts }: { counts: CycleCounts }) {
  const facts: [string, string | number, string][] = [
    ['Agregados', counts.added, 'en total'], ['Liquidados', counts.settled, `${counts.void} anulados`],
    ['Gol en el 1T', hitRate(counts), `${counts.with_goal} con gol · ${counts.without_goal} sin gol`], ['Siguen activos', counts.active, `${counts.removed} quitados a mano`],
  ];
  return (
    <section className="bp-cycle" aria-label="Resumen de favoritos">
      <div className="bp-kpis">{facts.map(([k, v, s]) => <div className="bp-kpi" key={k}><span>{k}</span><b>{v}</b><small>{s}</small></div>)}</div>
      {counts.starts_at && <p className="bp-note">Favoritos desde el {since(counts.starts_at)} (Colombia).</p>}
    </section>
  );
}

const RESULT = { GANADA: 'Ganada', PERDIDA: 'Perdida', ANULADA: 'Anulada', 'NO APOSTADA': 'Sin apuesta' } as const;
export function ArchivedList({ items }: { items: CycleItem[] }) {
  useList({
    items, order: 9, fields: i => [i.match?.home, i.match?.away, i.match?.competition, i.match?.kickoff && `${shortDate(i.match.kickoff)} ${hour(i.match.kickoff)}`, i.key.split(':')[1]],
    hit: (i, n) => ({ id: `archivo:${i.key}-${n}`, place: n + 1, title: i.match?.home ?? `Partido ${i.key.split(':')[1]}`, vs: i.match?.away ?? undefined, note: `Quitados y sin detalle${i.match?.competition ? ` · ${i.match.competition}` : ''}`, right: i.match?.kickoff ? shortDate(i.match.kickoff) : '' }),
  });
  if (!items.length) return null;
  return (
    <div className="bp-box" style={{ marginTop: 12 }}>
      <h4>Quitados y registros sin detalle ({items.length})</h4>
      <div className="bp-cycle-scroll">
        <table className="bp-dt"><thead><tr><th className="l">Partido</th><th className="l">Competición</th><th>Fecha</th><th>1T</th><th>Resultado</th><th>Salida</th></tr></thead>
          <tbody>{items.map((i, n) => (
            <Marked as="tr" find={`archivo:${i.key}-${n}`} key={`${i.key}-${n}`}><td className="l">{i.match?.home ? `${i.match.home} vs ${i.match.away}` : `Partido ${i.key.split(':')[1]}, sin datos guardados`}</td><td className="l bp-muted">{i.match?.competition ?? '—'}</td>
              <td>{i.match?.kickoff ? `${shortDate(i.match.kickoff)} ${hour(i.match.kickoff)}` : '—'}</td><td>{i.half?.join('-') ?? '—'}</td><td>{i.result ? RESULT[i.result] : '—'}</td>
              <td>{i.reason === 'quitado' ? 'Quitado' : 'Liquidado'} {shortDate(i.settled_at ?? i.ended_at)}</td></Marked>
          ))}</tbody></table>
      </div>
    </div>
  );
}
