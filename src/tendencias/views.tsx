// Las seis vistas de TENDENCIAS. Solo dibujan lo que calcula model.ts; no leen datos por su cuenta.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Marked } from '../finder/Marked';
import { useList } from '../finder/core';
import type { StreakGap } from '../studio/completeHistory';
import { shortDate } from '../studio/ui';
import {
  AVERAGE, MARKET, MARKETS, MIN_LEAGUE, ROLLING, WINDOWS, avg, first, freq, gaps, leagueFreq, leagueMean, mean, rate, rolling, second, streak, strengths, total,
  type Average, type Freq, type League, type Market, type Mean, type Rank, type Row, type Side, type Window,
} from './model';
import { ALIGN_FLOOR, COMBO_WINDOW, cardLabel, type Coincidence } from './ranking';

export const VIEWS = [['resumen', 'Resumen'], ['mercados', 'Mercados'], ['condicion', 'Local y visitante'], ['evolucion', 'Evolución y rachas'], ['tiempos', 'Tiempos y minutos'], ['partidos', 'Partidos']] as const;
export type View = (typeof VIEWS)[number][0];
/** Un equipo con sus partidos ya filtrados por condición. `rows` no está recortado a la ventana. */
export type Team = { side: Side; id: number; name: string; logo: string | null; every: Row[]; rows: Row[]; at: Record<Side, Row[]>; venue: 'all' | Side; /** Falta un partido reciente o su HT no es verificable: sin rachas vigentes. */ gap?: StreakGap | null };
type Pair = readonly [Team, Team];

const NA = 's/d';
const VENUE = { all: 'en general', home: 'de local', away: 'de visitante' } as const;
const pc = (v: number | null) => (v == null ? NA : `${Math.round(v * 100)}%`);
const dec = (v: number | null) => (v == null ? NA : v.toFixed(2));
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const sample = (n: number, size: number) => (n < size ? `${n} de ${size} partidos (muestra parcial)` : plural(n, 'partido', 'partidos'));
const result = (r: Row) => (r.gf > r.ga ? 'G' : r.gf === r.ga ? 'E' : 'P');

export function Views({ view, teams, size, league, ranks, alignment }: { view: View; teams: Pair; size: Window; league: League | null; ranks: Rank[][]; alignment: Alignment }) {
  if (view === 'resumen') return <Summary teams={teams} size={size} league={league} ranks={ranks} />;
  if (view === 'mercados') return <><Aligned teams={teams} alignment={alignment} /><Both teams={teams}>{t => <Markets t={t} league={league} />}</Both></>;
  if (view === 'condicion') return <Both teams={teams}>{t => <Venues t={t} size={size} league={league} />}</Both>;
  if (view === 'evolucion') return <><Evolution teams={teams} size={size} league={league} /><Both teams={teams}>{t => <Streaks t={t} size={size} />}</Both></>;
  if (view === 'tiempos') return <><Both teams={teams}>{t => <Halves t={t} size={size} league={league} />}</Both>
    <section className="td-card td-wait"><h3>Intervalos de 15 minutos: todavía no disponibles</h3><p>Los partidos guardados no incluyen el minuto de los goles. Esta parte queda pendiente hasta tener datos verificables; no se muestran estimaciones.</p></section></>;
  return <Both teams={teams}>{t => <Matches t={t} size={size} />}</Both>;
}

// ---------- piezas ----------
export function Empty({ title, children }: { title: string; children?: ReactNode }) { return <div className="td-empty" role="status"><b>{title}</b>{children && <span>{children}</span>}</div>; }
export function Seg<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return <div className="td-field"><span>{label}</span><span className="td-seg" role="group" aria-label={label}>{options.map(([v, l]) => <button type="button" key={v} aria-pressed={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>)}</span></div>;
}
export function Form({ rows }: { rows: Row[] }) {
  return <span className="td-form" aria-label="Últimos resultados, del más reciente al más antiguo">{rows.map(r => <i key={r.id} className={result(r)} title={`${shortDate(r.date)} · ${r.opponent} · ${r.gf}-${r.ga}`}>{result(r)}</i>)}</span>;
}
const Both = ({ teams, children }: { teams: Pair; children: (t: Team) => ReactNode }) => <div className="td-two">{teams.map(t => <div key={t.side} className={t.side}>{children(t)}</div>)}</div>;
function Title({ t, children }: { t: Team; children: ReactNode }) { return <><h3><i className="td-key" aria-hidden="true" /> {t.name} <small>{t.side === 'home' ? 'LOCAL' : 'VISITANTE'}</small></h3><p className="td-sub">{children}</p></>; }
const Who = ({ t }: { t: Team }) => <span className={t.side}><i className="td-key" aria-hidden="true" /> <b>{t.name}</b></span>;
/** Porcentaje con sus aciertos y su muestra; sin datos, lo dice. */
const Pct = ({ f }: { f: Freq }) => (f.n ? <><b>{pc(rate(f))}</b> <small>{f.hits}/{f.n}</small></> : <em>{NA}</em>);
const Avg = ({ m }: { m: Mean }) => (m.n ? <><b>{dec(avg(m))}</b> <small>{m.sum}/{m.n}</small></> : <em>{NA}</em>);
/** `neutral`: sin color, porque más o menos no es mejor ni peor. */
function Delta({ a, b, pct, better }: { a: number | null; b: number | null; pct?: boolean; better?: 'high' | 'low' | 'neutral' }) {
  if (a == null || b == null) return <em>{NA}</em>;
  const d = pct ? Math.round((a - b) * 100) : Math.round((a - b) * 100) / 100;
  const big = Math.abs(d) >= (pct ? 10 : 0.3) && better !== 'neutral';
  return <span className={big ? ((d > 0) === (better !== 'low') ? 'up' : 'dn') : ''}>{d > 0 ? '+' : d < 0 ? '−' : ''}{pct ? Math.abs(d) : Math.abs(d).toFixed(2)}</span>;
}

export function Warnings({ teams, size, view, seasons, league, cup }: { teams: Pair; size: number; view: View; seasons: number[]; league: League | null; cup: boolean }) {
  const out: string[] = [];
  for (const t of teams) {
    const used = view === 'condicion' ? [...new Map([...t.every.slice(0, size), ...t.at.home.slice(0, size), ...t.at.away.slice(0, size)].map(r => [r.id, r])).values()] : t.rows.slice(0, size);
    if (view === 'condicion') {
      const short = (['home', 'away'] as const).filter(v => t.at[v].length < size).map(v => `${t.at[v].length} ${VENUE[v]}`);
      if (short.length) out.push(`${t.name}: ${short.join(' y ')}, menos de los ${size} pedidos.`);
    } else if (used.length < size) out.push(`${t.name}: hay ${plural(used.length, 'partido', 'partidos')} ${VENUE[t.venue]} de los ${size} pedidos.`);
    const g = gaps(used);
    if (g.missing) out.push(`${t.name}: ${plural(g.missing, 'partido', 'partidos')} sin resultado del 1.er tiempo; no ${g.missing === 1 ? 'cuenta' : 'cuentan'} en los datos por tiempo.`);
    if (g.bad) out.push(`${t.name}: ${plural(g.bad, 'partido', 'partidos')} con resultados por tiempo contradictorios; no se ${g.bad === 1 ? 'usa' : 'usan'} en los datos por tiempo.`);
  }
  if (seasons.length) out.push(`Sin guardar: ${seasons.length === 1 ? 'temporada' : 'temporadas'} ${[...seasons].sort().join(', ')} de esta competición. Se calcula solo con lo guardado.`);
  if (league && league.matches < MIN_LEAGUE) out.push(`La competición tiene ${plural(league.matches, 'partido guardado', 'partidos guardados')}: no alcanza para mostrar su promedio (mínimo ${MIN_LEAGUE}).`);
  if (cup && view === 'resumen') out.push('Es una copa: los equipos juegan pocos partidos y contra rivales muy distintos. Tomá las comparaciones con cuidado.');
  return out.length ? <details className="td-warn" key={view} open={out.length < 4}><summary>Datos incompletos ({out.length})</summary><ul>{out.map(x => <li key={x}>{x}</li>)}</ul></details> : null;
}

// ---------- 1. Resumen ----------
type Metric = { label: string; show: (v: number | null) => string; of: (rows: Row[]) => { v: number | null; note: string }; league: (l: League | null) => number | null; top?: number };
const pctMetric = (id: string): Metric => { const m = MARKET.get(id) as Market; return { label: m.label, show: pc, top: 1,
  of: rows => { const f = freq(rows, m.test); return { v: rate(f), note: `${f.hits}/${f.n}` }; }, league: l => { const f = leagueFreq(l, m, 'all'); return f && rate(f); } }; };
const avgMetric = (id: string): Metric => { const m = AVERAGE.get(id) as Average; return { label: m.label, show: dec,
  of: rows => { const x = mean(rows, m.value); return { v: avg(x), note: `${x.sum}/${x.n}` }; }, league: l => { const x = leagueMean(l, m, 'all'); return x && avg(x); } }; };
const DUEL = [...['gf', 'ga', 'tot', 'ht', 'pts'].map(avgMetric), ...['o25', 'btts', 'clean'].map(pctMetric)];

/** La racha vigente menos habitual en la competición; solo de 3 o más partidos. */
function notable(t: Team, league: League | null) {
  let best: { m: Market; n: number; open: boolean; score: number } | null = null;
  for (const m of MARKETS) {
    if (m.id === 'o15' || m.id === 'nolose') continue;
    const s = streak(t.rows, m.test), base = leagueFreq(league, m, t.venue), score = s.current * (1 - ((base && rate(base)) ?? 0.5));
    if (s.on && s.current >= 3 && (!best || score > best.score)) best = { m, n: s.current, open: s.open, score };
  }
  return best;
}
function Summary({ teams, size, league, ranks }: { teams: Pair; size: Window; league: League | null; ranks: Rank[][] }) {
  const cut = teams.map(t => t.rows.slice(0, size));
  const o25 = MARKET.get('o25') as Market, base = leagueFreq(league, o25, 'all');
  return (
    <>
      <section className="td-card">
        <h3>Lectura rápida</h3><p className="td-sub">Frases armadas con los datos guardados; no son un pronóstico</p>
        <ul className="td-read">
          {teams.map(t => { const s = t.gap ? null : notable(t, league); return <li key={t.side} className={t.side}><b>{t.name}</b>{s ? <>: {s.n} partidos seguidos{t.venue === 'all' ? '' : ` ${VENUE[t.venue]}`} con «{s.m.label}»{s.open ? ' (todos los que hay guardados)' : ''}.</> : t.gap ? ': racha vigente sin confirmar, falta actualizar el histórico.' : ': sin rachas vigentes de 3 partidos o más.'}</li>; })}
          <li>Más de 2,5 goles: {teams.map((t, i) => { const f = freq(cut[i], o25.test); return <span key={t.side}>{i ? ' y ' : ''}<b>{f.hits} de {f.n}</b> en {t.name}</span>; })}{base ? <>. En la competición: <b>{pc(rate(base))}</b> de {base.n} partidos.</> : '. Sin promedio de la competición.'}</li>
        </ul>
      </section>
      <section className="td-card">
        <h3>Comparación directa</h3>
        <p className="td-sub"><Who t={teams[0]} /> {VENUE[teams[0].venue]}, {sample(cut[0].length, size)} · <Who t={teams[1]} /> {VENUE[teams[1].venue]}, {sample(cut[1].length, size)}</p>
        <div className="td-duel">
          {DUEL.map(m => {
            const [h, a] = cut.map(m.of), top = m.top ?? Math.max(3, h.v ?? 0, a.v ?? 0), L = m.league(league);
            return (
              <div className="td-drow" key={m.label}>
                <span className="v"><b>{m.show(h.v)}</b><small>{h.note}</small></span>
                <span className="t home"><i style={{ width: `${((h.v ?? 0) / top) * 100}%` }} /></span>
                <span className="l">{m.label}<small>{L == null ? 'sin promedio' : `competición ${m.show(L)}`}</small></span>
                <span className="t away"><i style={{ width: `${((a.v ?? 0) / top) * 100}%` }} /></span>
                <span className="v"><b>{m.show(a.v)}</b><small>{a.note}</small></span>
              </div>
            );
          })}
        </div>
      </section>
      <div className="td-two">{teams.map((t, i) => <div key={t.side} className={t.side}><Profile t={t} rows={cut[i]} ranks={ranks[i]} size={size} /></div>)}</div>
    </>
  );
}
function Profile({ t, rows, ranks, size }: { t: Team; rows: Row[]; ranks: Rank[]; size: number }) {
  const { strong, weak } = strengths(ranks);
  const wdl = ['G', 'E', 'P'].map(x => rows.filter(r => result(r) === x).length);
  const line = (r: Rank, k: 'up' | 'dn') => <li key={r.id}><span>{r.label}</span><span className={k}>{k === 'up' ? '▲' : '▼'} {r.place}.º de {r.teams}</span><b>{r.kind === 'pct' ? pc(r.value) : dec(r.value)}</b></li>;
  return (
    <section className="td-card">
      <Title t={t}>Perfil {VENUE[t.venue]}, {sample(rows.length, size)}</Title>
      <dl className="td-facts"><div><dt>Ganó · empató · perdió</dt><dd>{wdl.join(' · ')}</dd></div><div><dt>Partidos de 2 a 4 goles</dt><dd><Pct f={freq(rows, r => total(r) >= 2 && total(r) <= 4)} /></dd></div></dl>
      {!ranks.length ? <p className="td-sub td-end">Sin comparación con la competición: hacen falta 8 partidos del equipo y 6 equipos con esa misma muestra.</p> : <>
        <h4>Fortalezas: mejor tercio de la competición</h4><ul className="td-rank">{strong.length ? strong.slice(0, 4).map(r => line(r, 'up')) : <li className="none">Ninguna con estos filtros.</li>}</ul>
        <h4>Debilidades: peor tercio de la competición</h4><ul className="td-rank">{weak.length ? weak.slice(0, 4).map(r => line(r, 'dn')) : <li className="none">Ninguna con estos filtros.</li>}</ul>
      </>}
    </section>
  );
}

// ---------- 2. Mercados ----------
const GROUPS = [...new Set(MARKETS.map(m => m.group))];
/** Lo que muestra el recuadro: solo coincidencias alineadas. `custom`: se eligió otra condición, otros datos u otro equipo. */
export type Alignment = { list: readonly Coincidence[]; unsure: boolean; custom: boolean };
/** Tendencias que coinciden entre los dos equipos, con cada muestra por separado. */
function Aligned({ teams, alignment: { list, unsure, custom } }: { teams: Pair; alignment: Alignment }) {
  const short = teams.filter(t => t.rows.length < COMBO_WINDOW), shown = unsure ? [] : list;
  return (
    <section className="td-card">
      <h3>Oponente alineado</h3>
      <p className="td-sub">{unsure ? <b className="td-unsure">COINCIDENCIAS SIN CONFIRMAR</b> : shown.length ? plural(shown.length, 'coincidencia', 'coincidencias') : 'Ninguna coincidencia'} en los últimos {COMBO_WINDOW}: <Who t={teams[0]} /> {VENUE[teams[0].venue]} y <Who t={teams[1]} /> {VENUE[teams[1].venue]}. Hace falta {ALIGN_FLOOR}% o más en los dos y {COMBO_WINDOW} partidos completos</p>
      {unsure ? <p className="td-sub">Al histórico le falta un partido o un resultado verificable: no se puede saber si hay tendencias alineadas hasta que se actualice.</p> : null}
      {!shown.length && short.length > 0 && <p className="td-sub">Muestra incompleta: {short.map(t => `${t.name} tiene ${plural(t.rows.length, 'partido', 'partidos')}`).join(' y ')}.</p>}
      {custom && <p className="td-sub">Con la selección actual. El indicador verde usa «General» y «Esta competición» con los equipos del partido.</p>}
      {shown.length > 0 && <div className="td-scroll"><table className="td-al">
        <thead><tr><th>Tendencia</th><th>{teams[0].name}</th><th>{teams[1].name}</th><th>Tipo</th><th>Estado</th></tr></thead>
        <tbody>{shown.map(c => { const cell = (side: 0 | 1) => (side === c.main ? <>{c.trend.label} <Pct f={c.own} /></> : <>{c.trend.rivalLabel} <Pct f={c.rival} /></>);
          return <tr key={`${c.id}${c.main}`}><td><b>{cardLabel(c)}</b></td><td data-team={teams[0].name}>{cell(0)}</td><td data-team={teams[1].name}>{cell(1)}</td><td>{c.trend.kind === 'shared' ? 'Compartida' : 'Complementaria'}</td>
            <td><span className="td-st ok">✓ Alineado</span></td></tr>; })}</tbody>
      </table></div>}
    </section>
  );
}
function Markets({ t, league }: { t: Team; league: League | null }) {
  useList({ items: MARKETS, order: t.side === 'home' ? 1 : 2, fields: m => [m.label, m.group, t.name], hit: m => ({ id: `td-${t.side}:${m.id}`, place: '', title: m.label, note: `${m.group} · ${t.name}`, right: pc(rate(freq(t.rows.slice(0, 20), m.test))) }) });
  return (
    <section className="td-card">
      <Title t={t}>Datos {VENUE[t.venue]}: porcentaje y aciertos sobre partidos</Title>
      <div className="td-scroll"><table>
        <thead><tr><th>Mercado</th>{WINDOWS.map(n => <th key={n}>Últ. {n}</th>)}<th title="Promedio de la competición en la misma condición">Comp.</th><th title="Últimos 20 menos el promedio de la competición, en puntos">Dif.</th></tr></thead>
        {GROUPS.map(g => <tbody key={g}><tr className="g"><th colSpan={6}>{g}</th></tr>{MARKETS.filter(m => m.group === g).map(m => {
          const base = leagueFreq(league, m, t.venue), last = freq(t.rows.slice(0, 20), m.test);
          return <Marked as="tr" find={`td-${t.side}:${m.id}`} key={m.id}><td>{m.label}</td>{WINDOWS.map(n => <td key={n}><Pct f={freq(t.rows.slice(0, n), m.test)} /></td>)}
            <td title={base ? `${base.hits} de ${base.n}` : `Menos de ${MIN_LEAGUE} partidos guardados`}>{base ? pc(rate(base)) : <em>{NA}</em>}</td><td><Delta pct a={rate(last)} b={base && rate(base)} /></td></Marked>;
        })}</tbody>)}
      </table></div>
      <p className="td-sub td-end">«Comp.» es el promedio de la competición{t.venue === 'all' ? '' : ' en la misma condición'} y «Dif.», los últimos 20 menos ese promedio, en puntos. Verde o rojo: 10 puntos o más por encima o por debajo; no significa bueno o malo.</p>
    </section>
  );
}

// ---------- 3. Local y visitante ----------
const VENUE_ROWS: ['avg' | 'pct', string, 'high' | 'low' | 'neutral'][] = [['avg', 'gf', 'high'], ['avg', 'ga', 'low'], ['avg', 'tot', 'neutral'], ['avg', 'pts', 'high'], ['pct', 'win', 'high'], ['pct', 'for05', 'high'], ['pct', 'clean', 'high'], ['pct', 'o25', 'neutral'], ['pct', 'btts', 'neutral'], ['pct', 'ht05', 'neutral']];
function Venues({ t, size, league }: { t: Team; size: number; league: League | null }) {
  const set = [t.every.slice(0, size), t.at.home.slice(0, size), t.at.away.slice(0, size)];
  return (
    <section className="td-card">
      <Title t={t}>Últimos {size} en cada condición: {set[0].length} en general, {set[1].length} de local y {set[2].length} de visitante</Title>
      <div className="td-scroll"><table>
        <thead><tr><th>Indicador</th><th>General</th><th>Local</th><th>Visitante</th><th title="Local menos visitante">Dif.</th><th title="Diferencia entre locales y visitantes en toda la competición">Dif. comp.</th></tr></thead>
        <tbody>{VENUE_ROWS.map(([kind, id, better]) => {
          if (kind === 'pct') {
            const m = MARKET.get(id) as Market, [g, h, a] = set.map(r => freq(r, m.test)), lh = leagueFreq(league, m, 'home'), la = leagueFreq(league, m, 'away');
            return <tr key={id}><td>{m.label}</td><td><Pct f={g} /></td><td><Pct f={h} /></td><td><Pct f={a} /></td><td><Delta pct a={rate(h)} b={rate(a)} better={better} /></td><td>{m.scope === 'match' ? '—' : <Delta pct a={lh && rate(lh)} b={la && rate(la)} better="neutral" />}</td></tr>;
          }
          const m = AVERAGE.get(id) as Average, [g, h, a] = set.map(r => mean(r, m.value)), lh = leagueMean(league, m, 'home'), la = leagueMean(league, m, 'away');
          return <tr key={id}><td>{m.label}</td><td><Avg m={g} /></td><td><Avg m={h} /></td><td><Avg m={a} /></td><td><Delta a={avg(h)} b={avg(a)} better={better} /></td><td>{m.scope === 'match' ? '—' : <Delta a={lh && avg(lh)} b={la && avg(la)} better="neutral" />}</td></tr>;
        })}</tbody>
      </table></div>
      <p className="td-sub td-end">«Dif.» es local menos visitante: verde si rinde mejor en casa y rojo si rinde mejor afuera, desde 10 puntos o 0.30. «Dif. comp.» es lo habitual en la competición.</p>
    </section>
  );
}

// ---------- 4. Evolución y rachas ----------
const LINES = ['tot', 'gf', 'ga', 'ht'];
const H = 230, L = 30, R = 52, B = 22, T = 12;
function Evolution({ teams, size, league }: { teams: Pair; size: number; league: League | null }) {
  const [metric, setMetric] = useState('tot');
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(960);
  const [hover, setHover] = useState<number | null>(null);
  const m = AVERAGE.get(metric) as Average;
  const lines = teams.map(t => rolling(t.rows, m.value, size));
  const n = Math.max(...lines.map(l => l.length)), drawn = n > 1;
  useEffect(() => {
    if (!box.current || typeof ResizeObserver === 'undefined') return;
    const o = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    o.observe(box.current);
    return () => o.disconnect();
  }, [drawn]);
  const ref = leagueMean(league, m, teams[0].venue === teams[1].venue ? teams[0].venue : 'all'), base = ref && avg(ref);
  const max = Math.ceil(Math.max(2, base ?? 0, ...lines.flat().map(p => p.value)));
  const x = (i: number) => L + (i * (W - L - R)) / (n - 1), y = (v: number) => H - B - (v / max) * (H - B - T);
  const ends = lines.map(l => l.at(-1)?.value ?? null);
  const near = ends[0] != null && ends[1] != null && Math.abs(y(ends[0]) - y(ends[1])) < 14;
  // Dos finales pegados: se separan las cifras; si son iguales, alcanza con una.
  const shift = (k: number) => (!near || ends[0] === ends[1] ? 0 : (ends[k] as number) > (ends[1 - k] as number) ? -6 : 7);
  return (
    <section className="td-card">
      <h3>Evolución</h3>
      <p className="td-sub">Promedio móvil: cada punto resume {ROLLING} partidos seguidos, hasta esa fecha</p>
      <Seg label="Indicador" value={metric} onChange={setMetric} options={LINES.map(id => [id, AVERAGE.get(id)?.label ?? id] as const)} />
      <p className="td-legend">{teams.map(t => <span key={t.side} className={t.side}><i className="td-line" aria-hidden="true" /> {t.name}</span>)}{base != null && <span><i className="td-line ref" aria-hidden="true" /> Competición {dec(base)}</span>}</p>
      {!drawn ? <p className="td-sub">Hacen falta al menos {ROLLING + 1} partidos para dibujar la evolución.</p> : (
        <div className="td-chart" ref={box} onMouseLeave={() => setHover(null)}
          onMouseMove={e => { const r = e.currentTarget.getBoundingClientRect(); setHover(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left - L) / (W - L - R)) * (n - 1))))); }}>
          <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${m.label}. ${teams.map((t, i) => `${t.name} termina en ${dec(ends[i])}`).join('; ')}`}>
            {Array.from({ length: max + 1 }, (_, i) => <g key={i}><line className="grid" x1={L} x2={W - R + 8} y1={y(i)} y2={y(i)} /><text x={L - 8} y={y(i) + 4} textAnchor="end">{i}</text></g>)}
            {base != null && <line className="ref" x1={L} x2={W - R + 8} y1={y(base)} y2={y(base)} />}
            {hover != null && <line className="cross" x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} />}
            {lines.map((l, k) => { const end = ends[k]; return end != null && <g key={k} className={teams[k].side}>
              <path d={l.map((p, i) => `${i ? 'L' : 'M'}${x(i + n - l.length).toFixed(1)} ${y(p.value).toFixed(1)}`).join('')} />
              <circle cx={x(n - 1)} cy={y(end)} r={4.5} />
              {!(k === 1 && ends[0] === ends[1]) && <text className="end" x={x(n - 1) + 10} y={y(end) + 4 + shift(k)}>{dec(end)}</text>}
            </g>; })}
            <text x={L} y={H - 4}>Más antiguo</text><text x={W - R} y={H - 4} textAnchor="end">Último partido</text>
          </svg>
          {hover != null && <div className="td-tip" style={x(hover) > W / 2 ? { right: W - x(hover) + 12 } : { left: x(hover) + 12 }}>{lines.map((l, k) => { const p = l[hover - (n - l.length)]; return p && <div key={k} className={teams[k].side}><i className="td-key" /> <b>{dec(p.value)}</b> {teams[k].name}<small>hasta {shortDate(p.row.date)} · {p.row.opponent} {p.row.gf}-{p.row.ga}</small></div>; })}</div>}
        </div>
      )}
    </section>
  );
}
const STREAKS = ['o25', 'btts', 'for05', 'ag05', 'ht05', 'win'];
function Streaks({ t, size }: { t: Team; size: number }) {
  const rows = t.rows.slice(0, size), old = [...rows].reverse();
  return (
    <section className="td-card">
      <Title t={t}>Rachas {VENUE[t.venue]}, {sample(rows.length, size)}. Cada bloque es un partido, del más antiguo al más reciente</Title>
      {STREAKS.map(id => {
        const m = MARKET.get(id) as Market, now = streak(t.rows, m.test), all = freq(rows, m.test), last = freq(rows.slice(0, 5), m.test);
        return (
          <div className="td-streak" key={id}>
            <div><b>{m.label}</b><small>{all.hits}/{all.n}{rows.length > 5 && last.n ? <> · últ. 5: {last.hits}/{last.n}</> : null}</small></div>
            <span className="td-blocks">{old.map(r => { const v = m.test(r); return <i key={r.id} className={v == null ? 'na' : v ? 'y' : 'n'} title={`${shortDate(r.date)} · ${r.opponent} · ${r.gf}-${r.ga}${v == null ? ' · sin dato' : v ? ' · se cumplió' : ' · no se cumplió'}`} />; })}</span>
            <div className="r">{t.gap ? <em title="Falta un partido reciente o su resultado HT no es verificable">sin confirmar</em> : now.n ? <><b className={now.on ? 'up' : ''}>{now.on ? (now.current === 1 ? 'Se dio en el último' : `${now.current} seguidos`) : `${now.current} sin darse`}</b><small>{now.open ? 'todos los guardados' : `máxima guardada: ${now.best}`}</small></> : <em>{NA}</em>}</div>
          </div>
        );
      })}
    </section>
  );
}

// ---------- 5. Tiempos y minutos ----------
type Test = (r: Row) => boolean | null;
const over = (value: (r: Row) => number | null, line: number): Test => r => { const v = value(r); return v == null ? null : v > line; };
const HALF: [string, Test, Test][] = [
  ['Hay al menos un gol', over(first, 0), over(second, 0)],
  ['El equipo marca', over(r => r.hf, 0), over(r => (r.hf == null ? null : r.gf - r.hf), 0)],
  ['El equipo recibe', over(r => r.ha, 0), over(r => (r.ha == null ? null : r.ga - r.ha), 0)],
  ['Hay 2 goles o más', over(first, 1), over(second, 1)],
];
function Halves({ t, size, league }: { t: Team; size: number; league: League | null }) {
  const rows = t.rows.slice(0, size), ok = rows.filter(r => r.ht === 'ok');
  if (!ok.length) return <section className="td-card"><Title t={t}>Datos {VENUE[t.venue]}</Title><p className="td-sub">Ninguno de los {rows.length} partidos tiene el resultado del primer tiempo.</p></section>;
  const sum = (value: (r: Row) => number | null) => mean(ok, value).sum;
  const bar = (label: string, a: number, b: number) => (
    <div className="td-half"><span>{label}: <b>{a + b}</b> {a + b === 1 ? 'gol' : 'goles'}</span>
      {a + b > 0 && <div role="img" aria-label={`${a} en el primer tiempo y ${b} en el segundo`}>{a > 0 && <i style={{ flex: a }}>{a}</i>}{b > 0 && <i className="s" style={{ flex: b }}>{b}</i>}</div>}</div>);
  const gap = (r: Row) => (first(r) ?? 0) - (second(r) ?? 0), lead = (r: Row) => Math.sign((r.hf ?? 0) - (r.ha ?? 0));
  const L1 = leagueMean(league, AVERAGE.get('ht') as Average, 'all'), L2 = leagueMean(league, AVERAGE.get('st') as Average, 'all');
  return (
    <section className="td-card">
      <Title t={t}>Datos {VENUE[t.venue]}: {ok.length} de {rows.length} partidos con resultado por tiempo</Title>
      <p className="td-legend"><span><i className="td-sw" /> 1.er tiempo</span><span><i className="td-sw s" /> 2.º tiempo</span></p>
      {bar('Marcados', sum(r => r.hf), sum(r => r.gf - (r.hf ?? 0)))}{bar('Recibidos', sum(r => r.ha), sum(r => r.ga - (r.ha ?? 0)))}
      <div className="td-scroll"><table>
        <thead><tr><th>Frecuencia</th><th>1.er tiempo</th><th>2.º tiempo</th></tr></thead>
        <tbody>{HALF.map(([label, a, b]) => <tr key={label}><td>{label}</td><td><Pct f={freq(rows, a)} /></td><td><Pct f={freq(rows, b)} /></td></tr>)}
          <tr><td>Goles por partido</td><td><Avg m={mean(rows, first)} /></td><td><Avg m={mean(rows, second)} /></td></tr>
          <tr className="ref"><td>Promedio de la competición</td><td>{L1 ? dec(avg(L1)) : <em>{NA}</em>}</td><td>{L2 ? dec(avg(L2)) : <em>{NA}</em>}</td></tr></tbody>
      </table></div>
      <dl className="td-facts three"><div><dt>Más goles en el 1.º</dt><dd><Pct f={freq(ok, r => gap(r) > 0)} /></dd></div><div><dt>Igual en ambos</dt><dd><Pct f={freq(ok, r => gap(r) === 0)} /></dd></div><div><dt>Más goles en el 2.º</dt><dd><Pct f={freq(ok, r => gap(r) < 0)} /></dd></div></dl>
      <dl className="td-facts three">
        {([['Ganando al descanso', 1], ['Empatando al descanso', 0], ['Perdiendo al descanso', -1]] as const).map(([label, s]) => { const list = ok.filter(r => lead(r) === s); return <div key={label}><dt>{label}</dt><dd>{list.length ? <>Ganó <b>{list.filter(r => r.gf > r.ga).length}</b> de {list.length}</> : <small>No se dio</small>}</dd></div>; })}
      </dl>
    </section>
  );
}

// ---------- 6. Partidos ----------
function Matches({ t, size }: { t: Team; size: number }) {
  const rows = useMemo(() => t.rows.slice(0, size), [t.rows, size]);
  useList({ items: rows, order: t.side === 'home' ? 1 : 2, fields: r => [r.opponent, t.name, r.competition, shortDate(r.date), `${r.gf}-${r.ga}`], hit: (r, i) => ({ id: `td-${t.side}:${r.id}`, place: i + 1, title: r.home ? t.name : r.opponent, vs: r.home ? r.opponent : t.name, note: r.competition ?? undefined, right: shortDate(r.date) }) });
  return (
    <section className="td-card">
      <Title t={t}>Partidos usados en los cálculos, {VENUE[t.venue]}: {sample(rows.length, size)}</Title>
      <div className="td-scroll"><table className="td-games">
        <thead><tr><th>Fecha</th><th>Rival</th><th title="Local o visitante">L/V</th><th>Final</th><th>1.er T</th><th>2.º T</th><th aria-label="Resultado" /></tr></thead>
        <tbody>{rows.map(r => (
          <Marked as="tr" find={`td-${t.side}:${r.id}`} key={r.id}><td>{shortDate(r.date)}</td><td title={`${r.opponent}${r.competition ? ` · ${r.competition}` : ''}`}><span className="op">{r.opponent}</span><small>{r.competition}</small></td><td>{r.home ? 'L' : 'V'}</td><td><b>{r.gf}-{r.ga}</b></td>
            {r.hf != null && r.ha != null ? <><td>{r.hf}-{r.ha}</td><td>{r.gf - r.hf}-{r.ga - r.ha}</td></> : <td colSpan={2}><em>{r.ht === 'bad' ? 'contradictorio' : 'sin dato'}</em></td>}
            <td><Form rows={[r]} /></td></Marked>))}</tbody>
      </table></div>
      <p className="td-sub td-end">Los marcadores se leen desde {t.name}: primero sus goles. Resultado a los 90 minutos: no incluye prórroga ni penales.</p>
    </section>
  );
}
