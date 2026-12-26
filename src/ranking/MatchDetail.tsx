import { useState, type ReactNode } from 'react';
import { NAMES, NONE, REASONS, auditText, decimal, fullDay, percent, type Detail, type Match, type Sums, type Table } from './model';
import { useDetail } from './source';
import { Marks, Wait } from './parts';

const add = (a: Sums, b: Sums) => ({ n: a.n + b.n, known: a.known + b.known, hits: a.hits + b.hits, goals: a.goals + b.goals, half: a.half + b.half });
const Share = ({ s }: { s: { hits: number; known: number } }) => (s.known ? <><b>{percent({ hits: s.hits, n: s.known })}</b> <small>{s.hits} de {s.known}</small></> : <small>Sin dato</small>);
const mean = (sum: number, n: number) => (n ? decimal(sum / n) : NONE);

export function MatchDetail({ m }: { m: Match }) {
  const detail = useDetail(m.id);
  return <div className="rk-detail"><Wait of={detail} what="las estadísticas">{d => <Loaded d={d} m={m} />}</Wait></div>;
}

export function Loaded({ d, m }: { d: Detail; m: Match }) {
  const [both, setBoth] = useState(false);
  return (
    <>
      <div className="rk-tabs" role="group" aria-label="Período">
        <button type="button" className={both ? undefined : 'on'} aria-pressed={!both} onClick={() => setBoth(false)}>Temporada {d.season}</button>
        <button type="button" className={both ? 'on' : undefined} aria-pressed={both} disabled={d.stored.length < 2} onClick={() => setBoth(true)}>{d.stored.length < 2 ? 'Temporada anterior no guardada' : `${d.stored.join(' y ')}`}</button>
      </div>
      <StatsTable t={both ? d.tables.both : d.tables.current} m={m} />
      <Points m={m} />
      {d.teams.map(t => (
        <section key={t.id}>
          <h5>{t.name}</h5>
          <ul className="rk-reach">{t.reach.map(r => { const yes = [...r.after].filter(c => c === '1').length; return (
            <li key={r.kind + r.size}><span>Llegó a {r.size} {r.kind === '1' ? 'con' : 'sin'} gol</span>{r.after.length ? <><b>{r.after.length} {r.after.length === 1 ? 'vez' : 'veces'}</b><span>Después hubo gol en {yes} de {r.after.length} ({percent({ hits: yes, n: r.after.length })})</span><Marks square list={r.after} label="Partidos siguientes" /></> : <span className="rk-dim">Sin antecedentes con partido siguiente</span>}</li>); })}</ul>
          <p className="rk-dim">{Object.entries(t.seasons).map(([s, v]) => `Temporada ${s}: récord de ${v.with} con gol y ${v.without} sin gol en ${v.known} partidos`).join('. ')}.</p>
          <details><summary>Los {t.matches.length} partidos usados</summary><div className="rk-scroll"><table><thead><tr><th>Fecha</th><th>Partido</th><th>1T</th><th>Final</th></tr></thead><tbody>
            {t.matches.map(x => <tr key={x.id}><td>{fullDay(x.t)}</td><td>{x.home} - {x.away}</td><td className={x.mark === '1' ? 'good' : x.mark === '0' ? 'bad' : 'rk-dim'}>{x.half ? x.half.join('-') : x.broken ? 'Contradictorio' : 'Sin dato'}</td><td>{x.full.join('-')}</td></tr>)}
          </tbody></table></div></details>
        </section>
      ))}
    </>
  );
}

export function Points({ m }: { m: Match }) {
  return (
    <section>
      <h5>De dónde sale cada punto</h5>
      <div className="rk-scroll"><table className="rk-audit"><thead><tr><th>Criterio</th><th>Observado</th><th>Necesario</th><th>Fuente</th><th>Puntos</th></tr></thead><tbody>
        {m.criteria.map(c => { const [seen, needed, source] = auditText(c, m); return <tr key={c.key}><th scope="row">{NAMES[c.key]}</th><td>{seen}</td><td>{needed}</td><td>{source}</td><td><b>{c.points}</b>{c.met === null && <small>{REASONS[c.reason ?? ''] ?? 'sin dato'}</small>}</td></tr>; })}
      </tbody></table></div>
    </section>
  );
}

export function StatsTable({ t, m }: { t: Table; m: Match }) {
  const venue = add(t.home, t.away), all = add(t.homeAll, t.awayAll), last = add(t.homeLast, t.awayLast);
  const rows: [string, string, ReactNode, ReactNode, ReactNode][] = [
    ['Gol en el 1T', 'casa / fuera', <Share s={t.home} />, <Share s={t.away} />, <Share s={venue} />],
    ['Gol en el 1T', 'todos sus partidos', <Share s={t.homeAll} />, <Share s={t.awayAll} />, <Share s={all} />],
    ['Gol en el 1T', 'últimos 6', <Share s={t.homeLast} />, <Share s={t.awayLast} />, <Share s={last} />],
    ['Goles por partido', 'casa / fuera', mean(t.home.goals, t.home.n), mean(t.away.goals, t.away.n), mean(venue.goals, venue.n)],
    ['Goles en el 1T por partido', 'casa / fuera', mean(t.home.half, t.home.known), mean(t.away.half, t.away.known), mean(venue.half, venue.known)],
    ['Anota / recibe', 'casa / fuera', `${mean(t.home.scored, t.home.n)} / ${mean(t.home.conceded, t.home.n)}`, `${mean(t.away.scored, t.away.n)} / ${mean(t.away.conceded, t.away.n)}`, ''],
    ['Goles por partido', 'todos sus partidos', mean(t.homeAll.goals, t.homeAll.n), mean(t.awayAll.goals, t.awayAll.n), mean(all.goals, all.n)],
  ];
  return (
    <>
      <div className="rk-scroll"><table className="rk-stats"><thead><tr><th>Estadística</th><th>{m.home.name}<small>en casa</small></th><th>{m.away.name}<small>fuera</small></th><th>Total</th></tr></thead>
        <tbody>{rows.map(([a, b, ...c], i) => <tr key={i}><th scope="row">{a}<small>{b}</small></th>{c.map((x, j) => <td key={j}>{x}</td>)}</tr>)}</tbody></table></div>
      <p className="rk-dim">{t.from && t.to ? `Del ${fullDay(t.from)} al ${fullDay(t.to)}. ` : ''}En esta liga hubo gol en el 1T en {percent({ hits: t.league.hits, n: t.league.known })} de los partidos ({t.league.hits} de {t.league.known}). Solo partidos de {m.league.name}. {m.odds ? `Cuota de más de 2,5 goles: ${decimal(m.odds.price)}, que equivale a ${Math.round(100 / m.odds.price)} % con el margen de la casa incluido. ` : ''}Un enfrentamiento entre los dos cuenta en las dos columnas.</p>
    </>
  );
}
