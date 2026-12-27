// RADAR DE CUOTAS: MERCADOS DE PARTIDO. Goles y hándicap asiático de BetPlay, Rushbet y Betano contra Pinnacle sin margen.
// Muestra lo que calculó el servidor con lecturas ya guardadas. No consulta a ningún proveedor ni comparte datos con los mercados de jugador.
import { useCallback, useEffect, useState } from 'react';
import { ago, line, odds, percent, signedPercent, when } from './format';
import { Evaluation, MatchHistory, MatchTop, ScanPanel } from './MatchSignals';
import { loadMatchMarkets, type MatchComparison, type MatchMarketsData, type MatchRow, type MatchTarget, type Movement, type RulesLevel, type TargetId } from './source';

const MARKET = { goles: 'Más/menos goles', handicap: 'Hándicap asiático' } as const;
const LEVEL = { comparable: 'Comparable', 'con-reservas': 'Con reservas', 'no-comparable': 'No comparable' } as const;
const TARGETS: [TargetId, string][] = [['betplay', 'BetPlay'], ['rushbet', 'Rushbet'], ['betano', 'Betano']];
const RULES: Record<RulesLevel, string> = { equivalente: 'Equivalente', 'equivalente-con-reservas': 'Equivalente con reservas', 'no-equivalente': 'No equivalente', 'informacion-insuficiente': 'Información insuficiente' };
type Listed = Extract<MatchMarketsData, { status: 'listo' }>;
type Choice = { market: '' | MatchRow['market']; house: '' | TargetId };
const MOVED: [Movement, string][] = [['movió', 'cambiaron'], ['estable', 'siguen iguales y activas'], ['atrasada', 'siguen iguales aunque Pinnacle cambió'], ['sin-novedad', 'llevan más de un día sin cambios y no se sabe si es la casa o el proveedor'], ['suspendida', 'suspendidas'], ['retirada', 'retiradas'], ['nueva', 'nuevas']];
const signed = (v: number) => (v > 0 ? `+${line(v)}` : line(v).replace('-', '−'));
const pick = (r: MatchRow, m: MatchComparison) => (r.market === 'goles' ? `${r.side === 'over' ? 'Más' : 'Menos'} de ${line(r.line)}` : `${r.side === 'home' ? m.event.home : m.event.away} ${signed(r.line)}`);
/** Pinnacle cotiza con tres decimales: se muestran si los trae. */
const exact = (v: number | undefined) => (v != null && Math.abs(v * 100 - Math.round(v * 100)) > 1e-6 ? v.toFixed(3) : odds(v));
/** Solo la hora si el cambio fue el día de la lectura. */
const changed = (iso: string | null, read: string) => { const a = when(iso); return a.slice(0, 5) === when(read).slice(0, 5) ? a.slice(6) : a; };

export function MatchMarkets({ load = loadMatchMarkets, now, only }: { load?: () => Promise<MatchMarketsData>; now: number; /** Solo las señales vigentes, para TOP VALUE BETS. */ only?: 'top' }) {
  const [data, setData] = useState<MatchMarketsData | null>(null);
  const read = useCallback((quiet = false) => {
    let alive = true;
    if (!quiet) setData(null);
    load().then(d => { if (alive) setData(d); }, e => { if (alive) setData({ status: 'error', message: (e as Error).message }); });
    return () => { alive = false; };
  }, [load]);
  useEffect(() => read(), [read]);
  if (only) return data?.status === 'listo' ? <MatchTop data={data} now={now} /> : null;
  return <MatchMarketsView data={data} now={now} onRetry={() => read()} onRead={() => read(true)} />;
}

export function MatchMarketsView({ data, now, onRetry, onRead }: { data: MatchMarketsData | null; now: number; onRetry: () => void; onRead?: () => void }) {
  const known = data && data.status !== 'error' ? data : null;
  return (
    <>
      <p className="rq-lead">Cuotas de casas de Colombia comparadas con Pinnacle sin margen, en la misma línea. Pinnacle es una referencia: no garantiza ganancias.</p>
      {known?.scan && <ScanPanel credits={known.scan} onRead={onRead ?? onRetry} />}
      {data == null ? <p className="rq-empty" role="status">Cargando…</p>
        : data.status === 'error' ? <div className="rq-empty" role="alert"><b>No se pudieron leer los mercados de partido</b><span>{data.message}</span><button type="button" className="rq-clear" onClick={onRetry}>Reintentar</button></div>
        : data.status === 'sin-lecturas' ? <div className="rq-empty"><b>Todavía no hay partidos leídos</b><span>Aparecen cuando hay una lectura guardada con goles o hándicap.</span></div>
        : <><MatchTop data={data} now={now} /><Matches data={data} now={now} /><MatchHistory data={data} /></>}
      {known?.validation && <Evaluation v={known.validation} />}
      {data?.status === 'listo' && <Rules data={data} />}
      {data?.status === 'listo' && <p className="rq-foot">Edge: cuánto paga la cuota por encima de la justa. EV: lo mismo contando que parte de la apuesta puede devolverse; en las líneas enteras y de cuarto no coinciden. BetPlay y Rushbet usan la plataforma Kambi y cuentan como un solo origen. Cuotas de {data.source}.</p>}
    </>
  );
}

function Matches({ data, now }: { data: Listed; now: number }) {
  const [choice, setChoice] = useState<Choice>({ market: '', house: '' });
  const quoted = TARGETS.filter(([h]) => data.matches.some(m => m.sites[h]));
  return (
    <>
      <div className="rq-filters" role="group" aria-label="Filtros de mercados de partido">
        <label><span>Mercado</span><select value={choice.market} onChange={e => setChoice({ ...choice, market: e.target.value as Choice['market'] })}><option value="">Todos</option>{Object.entries(MARKET).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
        <label><span>Casa</span><select value={choice.house} onChange={e => setChoice({ ...choice, house: e.target.value as Choice['house'] })}><option value="">Todas</option>{quoted.map(([h, n]) => <option key={h} value={h}>{n}</option>)}</select></label>
      </div>
      <h2 className="rq-title">Partidos leídos</h2>
      {data.matches.map(m => <Match key={m.event.id} m={m} now={now} choice={choice} open={data.matches.length < 3} />)}
    </>
  );
}

/** Compatibilidad de las reglas de cada casa colombiana con las de Pinnacle. */
function Rules({ data }: { data: Listed }) {
  return (
    <section className="rq-panel">
      <h3>Reglas de liquidación frente a Pinnacle</h3>
      <p className="rq-sub">Reglas oficiales de Colombia, leídas el {data.rulesDate.split('-').reverse().join('/')}. Coinciden en 90 minutos más el tiempo añadido, sin prórroga, con devolución y medias apuestas. Pueden diferir si el partido se abandona o se aplaza. Las de Pinnacle se leyeron en extractos de sus páginas oficiales, sin confirmar la versión vigente ni cómo cuenta los autogoles.</p>
      <div className="rq-scroll"><table>
        <thead><tr><th scope="col">Casa</th><th scope="col">Origen de precios</th><th scope="col">Cuotas de Colombia</th><th scope="col">{MARKET.goles}</th><th scope="col">{MARKET.handicap}</th></tr></thead>
        <tbody>{data.houses.filter(h => h.rules).map(h => <tr key={h.id}><th scope="row">{h.name}</th><td>{h.platform ?? 'Desconocido'}</td><td>{h.covered ? 'Disponibles' : h.id === 'betano' ? 'Sin cobertura: deshabilitada' : 'Sin leer en estos partidos'}</td><td>{RULES[h.rules!.goles]}</td><td>{RULES[h.rules!.handicap]}</td></tr>)}</tbody>
      </table></div>
    </section>
  );
}

function Match({ m, now, choice, open }: { m: MatchComparison; now: number; choice: Choice; open: boolean }) {
  const [all, setAll] = useState(false);
  const usable = m.rows.filter(r => r.comparability !== 'no-comparable'), confirmed = m.rows.filter(r => TARGETS.some(([h]) => r.targets[h]?.status === 'confirmada'));
  // Lo que vale para todas las filas se dice una sola vez, arriba.
  const common = (usable[0]?.reasons ?? []).filter(t => usable.every(r => r.reasons.includes(t)));
  const shown = m.rows.filter(r => !choice.market || r.market === choice.market), hidden = shown.filter(r => r.comparability === 'no-comparable').length;
  const houses = TARGETS.filter(([h]) => m.sites[h] && (!choice.house || h === choice.house));
  return (
    <details className="rq-panel rq-match" open={open}>
      <summary><h2>{m.event.home} – {m.event.away}</h2><span>{m.event.competition} · {when(m.event.kickoff)}</span><span>{houses.filter(([h]) => m.summary[h].computed).map(([h, name]) => `${name}: mejor EV ${signedPercent(m.summary[h].best)}`).join(' · ') || 'Sin EV calculado'}</span></summary>
      <p className="rq-sub">{m.event.competition} · {when(m.event.kickoff)} · {ago(m.readAt, now)} ({when(m.readAt)}){m.started && ' · El partido ya empezó: queda como observación'}</p>
      <dl className="rq-facts wide">
        <div><dt>Oportunidades confirmadas</dt><dd>{confirmed.length || 'Ninguna'}</dd></div>
        {houses.map(([h, name]) => { const s = m.summary[h]; return <div key={h}><dt>{name}</dt><dd>{s.computed ? `${s.computed} EV calculados · promedio ${signedPercent(s.mean)} · mejor ${signedPercent(s.best)} · ${s.positive} positivos` : 'Sin EV calculado'}</dd></div>; })}
      </dl>
      <p className="rq-sub">El promedio describe solo este partido: no es una conclusión sobre las casas.{common.length > 0 && ` Con reservas en todas las líneas: ${common.map(t => t.charAt(0).toLowerCase() + t.slice(1)).join('; ')}.`}</p>
      {m.previousAt && <p className="rq-sub">Desde la lectura anterior ({when(m.previousAt)}): {MOVED.map(([k, t]) => [m.movements.filter(x => x.state === k && (!choice.house || x.house === choice.house)).length, t] as const).filter(([n]) => n).map(([n, t]) => `${n} ${t}`).join(', ')}.</p>}
      {(['goles', 'handicap'] as const).filter(k => !choice.market || k === choice.market).map(k => <Table key={k} m={m} name={MARKET[k]} rows={shown.filter(r => r.market === k && (all || r.comparability !== 'no-comparable'))} common={common} houses={houses} />)}
      {hidden > 0 && <button type="button" className="rq-clear" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Ocultar las no comparables' : `Ver ${hidden} no comparables`}</button>}
    </details>
  );
}

function Table({ m, name, rows, common, houses }: { m: MatchComparison; name: string; rows: MatchRow[]; common: string[]; houses: [TargetId, string][] }) {
  return (
    <>
      <h3>{name}</h3>
      {!rows.length ? <p className="rq-sub">Ninguna línea comparable en esta lectura.</p> : (
        <div className="rq-scroll" tabIndex={0} role="region" aria-label={`${name}, ${m.event.home} – ${m.event.away}`}>
          <table className="rq-lines">
            <thead>
              <tr><th scope="col" rowSpan={2}>Línea</th><th scope="col" rowSpan={2}>Pinnacle</th><th scope="col" rowSpan={2}>Prob. justa</th><th scope="col" rowSpan={2}>Cuota justa</th>{houses.map(([h, n]) => <th key={h} scope="colgroup" colSpan={3} className="house">{n}<small>{h === 'betano' ? 'Kaizen' : 'Kambi'} · Colombia</small></th>)}<th scope="col" rowSpan={2} className="state">Comparabilidad</th></tr>
              <tr>{houses.map(([h]) => ['Cuota', 'Edge', 'EV'].map((t, i) => <th key={h + t} scope="col" className={i ? undefined : 'house'}>{t}</th>))}</tr>
            </thead>
            <tbody>{rows.map(r => {
              const own = r.reasons.filter(t => r.comparability === 'no-comparable' || !common.includes(t));
              return (
                <tr key={r.id} className={r.side === 'under' || r.side === 'away' ? 'pair' : undefined}>
                  <th scope="row">{pick(r, m)}</th>
                  <td>{exact(r.pinnacle?.odds)}<small>{r.pinnacle ? r.pinnacle.active ? changed(r.pinnacle.changedAt, m.readAt) : 'Inactiva' : ''}</small></td>
                  <td>{percent(r.probability)}</td>
                  <td>{odds(r.fairOdds)}</td>
                  {houses.map(([h]) => <Target key={h} t={r.targets[h]} read={m.readAt} />)}
                  <td className="state">{LEVEL[r.comparability]}{own.length > 0 && <small>{own.join('. ')}</small>}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      )}
      {rows.length > 0 && <p className="rq-sub end">Debajo de cada cuota, la hora de su último cambio en Colombia.</p>}
    </>
  );
}

function Target({ t, read }: { t?: MatchTarget; read: string }) {
  if (!t) return <><td className="house">—</td><td>—</td><td>—</td></>;
  const label = t.status === 'confirmada' ? 'Confirmada' : t.status === 'estimada' ? 'Sin confirmar' : null;
  return (
    <>
      <td className="house">{odds(t.odds)}<small>{t.active ? changed(t.changedAt, read) : 'Inactiva'}</small></td>
      <td>{signedPercent(t.edge)}</td>
      <td className={t.status === 'confirmada' ? 'good' : undefined}>{signedPercent(t.ev)}{label && <small>{label}</small>}</td>
    </>
  );
}
