// TENDENCIAS: cómo llegan local y visitante al partido, con sus últimos diez partidos oficiales válidos.
// General: universo del Escáner (todas las competiciones oficiales, sin amistosos) reutilizando su análisis (una consulta por partido, en caché).
// Misma competición: históricos de la competición exacta del partido (en caché). No modifica las frecuencias del Escáner.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { RealAnalysis } from '../../realApi';
import { loadLeagues, loadScanner, cachedScanner, savedScanners, useFixtures, useSavedHistories, type StudioFixture } from '../data';
import { buildLeagueIndexes, leagueIndex } from '../engine';
import { competitionSeasons } from '../prematch';
import { competitionEs, countryEs } from '../competitions';
import { TREND_SIZE, summarizeTrend, trendFromAnalysis, trendFromHistory, type TrendMatch, type TrendStat, type TrendSummary } from '../trends';
import { CALLS_PER_SCAN } from '../dayAnalysis';
import { refreshUsage } from '../usage';
import { Logo, MissingSeasons, dateKey, dateTime, hour, shiftDate, shortDate, type Route } from '../ui';

type Universe = 'general' | 'competition';
const EXTRA = ['Remates totales', 'Remates al arco', 'Córners', 'Tarjetas'];

export function Trends({ route }: { route: Route }) {
  const [date, setDate] = useState(route.query.get('date') ?? dateKey());
  const [fixtureId, setFixtureId] = useState<number | null>(Number(route.query.get('fixture')) || null);
  const [q, setQ] = useState('');
  const [universe, setUniverse] = useState<Universe>('general');
  const fx = useFixtures(date, 0, true);
  const fixture = fx.items.find(f => f.id === fixtureId) ?? null;
  const options = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return [...fx.items].sort((a, b) => Date.parse(a.date) - Date.parse(b.date))
      .filter(f => !needle || `${f.home_team.name} ${f.away_team.name} ${f.competition} ${countryEs(f.country ?? '')}`.toLowerCase().includes(needle));
  }, [fx.items, q]);

  return (
    <div className="bp-page bp-trends">
      <div className="bp-row wrap" style={{ gap: 8, marginBottom: 10 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>Tendencias</h2>
        <span className="bp-muted" style={{ fontSize: 12 }}>Últimos {TREND_SIZE} partidos oficiales válidos de cada equipo</span>
      </div>
      <div className="bp-daybar" style={{ marginBottom: 10 }}>
        <button type="button" className="bp-pill bp-sq" aria-label="Día anterior" onClick={() => { setDate(d => shiftDate(d, -1)); setFixtureId(null); }}>◀</button>
        <input type="date" value={date} onChange={e => { if (e.target.value) { setDate(e.target.value); setFixtureId(null); } }} aria-label="Fecha" />
        <button type="button" className="bp-pill bp-sq" aria-label="Día siguiente" onClick={() => { setDate(d => shiftDate(d, 1)); setFixtureId(null); }}>▶</button>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar equipo o competición…" aria-label="Buscar partido" style={{ flex: '1 1 180px', minWidth: 0 }} />
        <select value={fixtureId ?? ''} onChange={e => setFixtureId(Number(e.target.value) || null)} aria-label="Partido" style={{ flex: '2 1 260px', minWidth: 0 }}>
          <option value="">{fx.loading ? 'Cargando partidos…' : `— elegir partido (${options.length}) —`}</option>
          {options.map(f => <option key={f.id} value={f.id}>{hour(f.date)} · {f.home_team.name} vs {f.away_team.name} · {competitionEs(f.league_id, f.competition)}</option>)}
        </select>
        <span className="bp-seg">
          <button type="button" className={`bp-pill sm ${universe === 'general' ? 'on' : ''}`} onClick={() => setUniverse('general')}>General</button>
          <button type="button" className={`bp-pill sm ${universe === 'competition' ? 'on' : ''}`} onClick={() => setUniverse('competition')}>Misma competición</button>
        </span>
      </div>
      {fx.error && <div className="bp-warn">{fx.error}</div>}
      {!fixture ? <p className="bp-muted">Elegí un partido para ver cómo llegan los dos equipos.</p>
        : universe === 'general' ? <GeneralTrends fx={fixture} /> : <CompetitionTrends fx={fixture} />}
    </div>
  );
}

function GeneralTrends({ fx }: { fx: StudioFixture }) {
  const [a, setA] = useState<RealAnalysis | null>(() => cachedScanner(fx.id));
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    const c = cachedScanner(fx.id);
    setA(c); setErr('');
    if (c) return;
    let alive = true;
    setLoading(true);
    // Se muestra el análisis guardado, tenga la fecha que tenga. Si no existe, se calcula solo cuando el usuario lo pide.
    savedScanners([fx.id]).then(m => { if (alive) setA(m.get(fx.id)?.data ?? null); }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [fx.id]);
  const now = useRef(fx.id); now.current = fx.id;
  const calculate = () => {
    const id = fx.id;
    setLoading(true); setErr('');
    loadScanner(id).then(r => { if (now.current === id) setA(r); }).catch(e => { if (now.current === id) setErr((e as Error).message); }).finally(() => { if (now.current === id) setLoading(false); refreshUsage(); });
  };
  const home = useMemo(() => trendFromAnalysis(a, 'home', fx.home_team.name), [a, fx.home_team.name]);
  const away = useMemo(() => trendFromAnalysis(a, 'away', fx.away_team.name), [a, fx.away_team.name]);
  return (
    <>
    {!a && !loading && <p className="bp-note" role="status">Este partido todavía no tiene análisis guardado. <button type="button" className="bp-a" onClick={calculate}>Calcular (≈ {CALLS_PER_SCAN} consultas)</button></p>}
    <TrendView fx={fx} home={home} away={away} loading={loading} error={err}
      scope="GENERAL · todas las competiciones oficiales (sin amistosos), universo del Escáner"
      note={[a && Date.now() - Date.parse(a.updated_at) > 24 * 3600_000 ? `Análisis guardado el ${dateTime(a.updated_at)}.` : '', a?.data_status === 'partial' ? 'El Escáner informó muestra parcial para este partido.' : ''].filter(Boolean).join(' ') || null} />
    </>
  );
}

function CompetitionTrends({ fx }: { fx: StudioFixture }) {
  const [kind, setKind] = useState<'league' | 'cup' | null>(null);
  useEffect(() => {
    let alive = true;
    loadLeagues(true).then(ls => { if (alive) setKind(String(ls.find(l => l.id === fx.league_id)?.type ?? '').toLowerCase() === 'cup' ? 'cup' : 'league'); }).catch(() => { if (alive) setKind('league'); });
    return () => { alive = false; };
  }, [fx.league_id]);
  const seasons = useMemo(() => (fx.league_season != null && kind ? competitionSeasons(fx.league_season, kind) : []), [fx.league_season, kind]);
  const keys = useMemo(() => (fx.league_id == null ? [] : seasons.map(s => ({ leagueId: fx.league_id as number, season: s }))), [fx.league_id, seasons]);
  const hist = useSavedHistories(keys);
  const index = useMemo(() => leagueIndex(buildLeagueIndexes(hist.matches), fx.league_id), [hist.matches, fx.league_id]);
  const t = Date.parse(fx.date);
  const name = competitionEs(fx.league_id, fx.competition);
  const home = useMemo(() => (fx.home_team.id == null ? [] : trendFromHistory(index, fx.home_team.id, t, seasons, name)), [index, fx.home_team.id, t, seasons, name]);
  const away = useMemo(() => (fx.away_team.id == null ? [] : trendFromHistory(index, fx.away_team.id, t, seasons, name)), [index, fx.away_team.id, t, seasons, name]);
  return (
    <>
    <MissingSeasons hist={hist} />
    <TrendView fx={fx} home={home} away={away} loading={!kind || hist.pending > 0} error=""
      scope={`MISMA COMPETICIÓN · solo ${name} · ${kind === 'cup' ? 'copa: temporada actual y 4 anteriores' : 'liga: temporada actual y anterior'}`} note={hist.oldest ? `Históricos guardados el ${dateTime(hist.oldest)}.` : null} />
    </>
  );
}

function TrendView({ fx, home, away, loading, error, scope, note }: { fx: StudioFixture; home: TrendMatch[]; away: TrendMatch[]; loading: boolean; error: string; scope: string; note: string | null }) {
  const sh = useMemo(() => summarizeTrend(home), [home]);
  const sa = useMemo(() => summarizeTrend(away), [away]);
  return (
    <>
      <div className="bp-tr-head">
        <span><Logo src={fx.home_team.logo} alt="" size={18} /> <b>{fx.home_team.name}</b></span>
        <small>{hour(fx.date)} · {competitionEs(fx.league_id, fx.competition)}</small>
        <span><b>{fx.away_team.name}</b> <Logo src={fx.away_team.logo} alt="" size={18} /></span>
      </div>
      <p className="bp-tr-scope">{scope}{note ? <> · <span className="o">{note}</span></> : null}</p>
      {error && <div className="bp-warn">No se pudieron cargar las tendencias: {error}</div>}
      {loading && <p className="bp-muted">Cargando historial…</p>}
      <div className="bp-tr-compare">
        <div className="hd"><span>Indicador</span><span>LOCAL</span><span>VISITANTE</span></div>
        {sh.stats.map((s, i) => <CompareRow key={s.id} label={s.label} a={s} b={sa.stats[i]} />)}
        <div className="rw"><span>Tendencia de resultados</span><Form s={sh} /><Form s={sa} /></div>
        {EXTRA.map(l => <div className="rw na" key={l}><span>{l}</span><em>NO DISPONIBLE</em><em>NO DISPONIBLE</em></div>)}
      </div>
      <p className="bp-note">Remates, córners y tarjetas: NO DISPONIBLE — el servicio de datos de esta aplicación no consulta las estadísticas por partido de API-Football (no se estiman ni se inventan).</p>
      <div className="bp-tr-panels">
        <TeamPanel title="LOCAL" name={fx.home_team.name} logo={fx.home_team.logo} ms={home} s={sh} />
        <TeamPanel title="VISITANTE" name={fx.away_team.name} logo={fx.away_team.logo} ms={away} s={sa} />
      </div>
    </>
  );
}

const fmt = (s: TrendStat) => (s.value == null ? null : s.kind === 'pct' ? `${Math.round(s.value * 100)}%` : s.value.toFixed(2));
function Cell({ s }: { s: TrendStat }) {
  const v = fmt(s);
  if (v == null) return <em className="na">NO DISPONIBLE</em>;
  return <span><b>{v}</b> <small>{s.kind === 'pct' ? `${s.hits}/${s.n}` : `(${s.n})`}</small></span>;
}
function CompareRow({ label, a, b }: { label: string; a: TrendStat; b: TrendStat }) {
  return <div className="rw"><span>{label}</span><Cell s={a} /><Cell s={b} /></div>;
}
function Form({ s }: { s: TrendSummary }) {
  if (!s.results.n) return <em className="na">NO DISPONIBLE</em>;
  return (
    <span className="bp-form">
      {s.results.form.map((x, i) => <i key={i} className={x}>{x}</i>)}
      <small> {s.results.w}G {s.results.d}E {s.results.l}P</small>
    </span>
  );
}

function TeamPanel({ title, name, logo, ms, s }: { title: string; name: string; logo: string | null; ms: TrendMatch[]; s: TrendSummary }) {
  const maxGoals = Math.max(4, ...ms.map(m => (m.gf ?? 0) + (m.ga ?? 0)));
  return (
    <section className="bp-tr-panel">
      <header><small>{title}</small><span><Logo src={logo} alt="" size={16} /> <b>{name}</b></span><small>{s.n} / {TREND_SIZE} partidos{s.n < TREND_SIZE ? ' · muestra parcial' : ''}</small></header>
      {!ms.length ? <p className="bp-muted" style={{ padding: 10 }}>NO DISPONIBLE: sin partidos válidos en este universo.</p> : (
        <>
          <div className="bp-tr-chart" aria-label="Goles por partido (el tramo claro es el primer tiempo)">
            {[...ms].reverse().map(m => {
              const tot = m.gf != null && m.ga != null ? m.gf + m.ga : null;
              const ht = m.hf != null && m.ha != null ? m.hf + m.ha : null;
              return (
                <span key={m.id} title={`${shortDate(m.date)} · ${m.opponent} · FT ${tot ?? '—'} · HT ${ht ?? '—'}`}>
                  <i style={{ height: `${((tot ?? 0) / maxGoals) * 100}%` }}><em style={{ height: tot ? `${((ht ?? 0) / tot) * 100}%` : 0 }} /></i>
                  <small>{tot ?? '—'}</small>
                </span>
              );
            })}
          </div>
          <table className="bp-tr-table">
            <thead><tr><th>Fecha</th><th>Rival</th><th>Competición</th><th>L/V</th><th>FT</th><th>HT</th><th /></tr></thead>
            <tbody>
              {ms.map(m => {
                const res = m.gf == null || m.ga == null ? null : m.gf > m.ga ? 'G' : m.gf === m.ga ? 'E' : 'P';
                const htg = m.hf == null || m.ha == null ? null : m.hf + m.ha;
                return (
                  <tr key={m.id}>
                    <td>{shortDate(m.date)}</td>
                    <td className="opp" title={m.opponent}>{m.opponent}</td>
                    <td className="cmp" title={m.competition ?? ''}>{m.competition ?? '—'}</td>
                    <td>{m.venue === 'home' ? 'L' : 'V'}</td>
                    <td>{m.gf == null || m.ga == null ? 'N/D' : `${m.gf}-${m.ga}`}</td>
                    <td>{m.hf == null || m.ha == null ? 'N/D' : `${m.hf}-${m.ha}`}</td>
                    <td>{res && <i className={`bp-res ${res}`}>{res}</i>}{htg != null && <i className={`bp-ht ${htg > 0 ? 'g' : 'r'}`} title="Gol al primer tiempo">{htg > 0 ? '1T✓' : '1T✗'}</i>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}
