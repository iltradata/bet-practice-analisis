// Panel ESCÁNER dentro de BET PRACTICE: muestra el resultado del motor original del Escáner
// (mismo endpoint del backend, mismas siete frecuencias, sin recalcular nada aquí) junto al
// indicador independiente «solo competición» y una auditoría técnica plegada para depuración.
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Clock3, MapPin, Trophy } from 'lucide-react';
import type { RealAnalysis, RealFixtureStats, RealIndicator, RealTeamStats } from '../../realApi';
import { cachedScanner, loadScanner, loadStats, savedScanners, savedStats, type StudioFixture } from '../data';
import { CALLS_PER_SCAN } from '../dayAnalysis';
import { refreshUsage } from '../usage';
import type { MarketDef, TeamIndex } from '../engine';
import { compareSources, competitionAudit, type CriteriaResult } from '../prematch';
import { dateTime, shortDate } from '../ui';
import { competitionEs, countryEs } from '../competitions';

// ---------- estado de apertura (puro, probado) ----------
export type PanelState = { open: boolean; fixtureId: number | null };
export type PanelAction = { type: 'open'; fixtureId: number } | { type: 'close' };
export function panelReducer(state: PanelState, action: PanelAction): PanelState {
  if (action.type === 'open') return { open: true, fixtureId: action.fixtureId };
  return state.open ? { open: false, fixtureId: null } : state;
}

// ---------- utilidades de presentación (mismos tramos de color que el Escáner) ----------
export function frequencyColor(value: number | null): string {
  if (value === null) return 'transparent';
  const pct = Math.max(0, Math.min(100, value));
  const stops = [
    { at: 0, h: 23, s: 92, l: 48 }, { at: 70, h: 23, s: 92, l: 51 }, { at: 80, h: 48, s: 88, l: 48 },
    { at: 90, h: 145, s: 68, l: 47 }, { at: 100, h: 153, s: 72, l: 52 },
  ];
  const ui = stops.findIndex(x => x.at >= pct);
  const up = stops[Math.max(1, ui)];
  const lo = stops[Math.max(0, ui - 1)];
  const k = (pct - lo.at) / (up.at - lo.at || 1);
  return `hsl(${lo.h + (up.h - lo.h) * k} ${lo.s + (up.s - lo.s) * k}% ${lo.l + (up.l - lo.l) * k}%)`;
}
/** Disponibilidad del análisis del Escáner (no es el porcentaje, ni el promedio, ni los siete puntos de criterios).
 *  none = sin consultar (gris) · ok = available (verde) · partial = partial o historical_reference_only (naranja) ·
 *  err = unavailable, sin datos (rojo) · error de consulta → SCANNER_FETCH_ERROR (rojo). */
export type ScannerStatus = { cls: 'none' | 'ok' | 'partial' | 'err'; label: string; tip: string };
export function scannerStatus(a: RealAnalysis | null | undefined): ScannerStatus {
  if (!a) return { cls: 'none', label: 'Sin consultar', tip: 'Análisis todavía no consultado.' };
  if (a.data_status === 'available') return { cls: 'ok', label: 'Disponible', tip: 'Análisis del Escáner disponible con datos completos.' };
  if (a.data_status === 'partial') return { cls: 'partial', label: 'Muestra parcial', tip: 'Análisis disponible con muestra parcial. Algunos datos están incompletos.' };
  if (a.data_status === 'historical_reference_only') return { cls: 'partial', label: 'Solo referencia histórica', tip: 'Análisis disponible con muestra parcial. Algunos datos están incompletos (solo referencia histórica).' };
  return { cls: 'err', label: 'Sin datos', tip: 'El Escáner no tiene datos suficientes para este partido.' };
}
export const SCANNER_FETCH_ERROR: ScannerStatus = { cls: 'err', label: 'Error al consultar', tip: 'No se pudo recuperar el análisis del Escáner.' };
export const competitionLabel = (name: string) => `MISMA COMP. · ${name.toUpperCase()}`;
export const seasonsText = (seasons: number[]) => `temporadas ${seasons.join(' y ')}`;
const REASONS: Record<string, string> = {
  invalid_date: 'fecha inválida', not_before_kickoff: 'no es anterior al partido', not_finished: 'no finalizado', friendly: 'amistoso',
  team_not_in_fixture: 'el equipo no juega', duplicate: 'duplicado', missing_halftime: 'sin HT válido', outside_requested_sample: 'fuera de la muestra pedida',
  season_out_of_range: 'otra temporada', missing_result_for_market: 'sin resultado válido para el mercado',
};

const TZ = 'America/Bogota';
const kickoff = (iso: string) => new Intl.DateTimeFormat('es-CO', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)).replace(/\./g, '');
const consultTime = (s: RealFixtureStats) => {
  const last = s.teams.reduce((acc, t) => (t.updated_at > acc ? t.updated_at : acc), '');
  return last ? new Intl.DateTimeFormat('es-CO', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(last)).replace(/\./g, '') : '—';
};
const statSeasons = (s: RealFixtureStats) => Array.from(new Set(s.teams.flatMap(t => t.seasons ?? []))).sort((a, b) => b - a).join(' / ');

function Crest({ name, logo }: { name: string; logo: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!logo || failed) return <span className="bp-sc-crest fallback" aria-label={`Escudo no disponible: ${name}`}>{name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase() || '—'}</span>;
  return <img className="bp-sc-crest" src={logo} alt={`Escudo de ${name}`} loading="lazy" onError={() => setFailed(true)} />;
}

function Bar({ value }: { value: number | null }) {
  return <i className="bp-sc-bar"><em style={{ width: `${Math.max(0, Math.min(100, value ?? 0))}%`, background: frequencyColor(value) }} /></i>;
}

function Indicator({ ind }: { ind: RealIndicator }) {
  const incomplete = ind.sample_size < ind.requested_size;
  return (
    <div className="bp-sc-ind">
      <strong>{ind.label}{incomplete && <sup title={`Muestra incompleta: ${ind.sample_size} de ${ind.requested_size}`}>*</sup>}</strong>
      <b style={{ color: frequencyColor(ind.percentage) }}>{ind.percentage == null ? '—' : `${Math.round(ind.percentage)}%`}</b>
      <span>{ind.hits}/{ind.sample_size} partidos con gol al descanso{incomplete ? ` · de ${ind.requested_size} solicitados` : ''}</span>
      <Bar value={ind.percentage} />
    </div>
  );
}

function TeamStatsCard({ stats, side }: { stats: RealTeamStats | undefined; side: string }) {
  if (!stats) return <section className="bp-sc-team-card"><p className="bp-note">Sin estadísticas complementarias para este equipo.</p></section>;
  const head = (
    <div className="bp-sc-team-head"><div><strong>{stats.team_name}</strong><span>{side}</span></div>
      {stats.seasons?.length ? <small>TEMP. {stats.seasons.join(' / ')}</small> : null}</div>
  );
  if (stats.availability_status === 'pending' || stats.availability_status === 'no_history') {
    return <section className="bp-sc-team-card">{head}<p className="bp-note">{stats.availability_status === 'pending'
      ? 'Estadísticas complementarias pendientes por disponibilidad del proveedor. No hay una muestra válida para mostrar.'
      : 'No hay partidos históricos con datos válidos en las temporadas consultadas.'}</p>{stats.warning && <p className="bp-note">{stats.warning}</p>}</section>;
  }
  const kind = stats.current_streak_type === 'with_goal' ? 'with' : stats.current_streak_type === 'without_goal' ? 'without' : '';
  const label = kind === 'with' ? 'CON gol 1T' : kind === 'without' ? 'SIN gol 1T' : 'Sin datos 1T';
  const pctHt = stats.goals_ht_percentage;
  return (
    <section className="bp-sc-team-card">
      {head}
      <div className="bp-sc-streak"><span>RACHA ACTUAL</span><b className={kind}>{stats.current_streak || '—'} <small className={kind}>{label}</small></b></div>
      <div className="bp-sc-last10" aria-label="Últimos diez resultados del primer tiempo">
        {stats.last_10_ht.map((v, i) => <i key={i} className={v == null ? 'missing' : v ? 'scored' : 'scoreless'} title={v == null ? 'Marcador del descanso ausente' : v ? 'Con gol al descanso' : 'Sin goles al descanso'} />)}
      </div>
      <div className="bp-sc-statbar">
        <div><span>+0,5 1T{stats.availability_status === 'partial' ? ' *' : ''}</span><strong style={{ color: frequencyColor(pctHt) }}>{stats.goals_ht_hits}/{stats.sample_size} · {pctHt == null ? '—' : `${Math.round(pctHt)}%`}</strong></div>
        <Bar value={pctHt} />
      </div>
      <div className="bp-sc-rows">
        <div><span>Racha máxima con gol 1T</span><strong>{stats.goal_record ?? '—'}</strong></div>
        <div><span>Récord sin gol 1T</span><strong>{stats.no_goal_record ?? '—'}</strong></div>
        {([['Goles x partido', stats.average_total_goals], ['A favor', stats.average_goals_for], ['En contra', stats.average_goals_against], ['Goles 1T', stats.average_ht_goals]] as const).map(([l, v]) => (
          <div key={l}><span>{l}</span><strong>{v == null ? '—' : v.toFixed(2)}</strong></div>
        ))}
      </div>
    </section>
  );
}

export type CompetitionInfo = { name: string; seasons: number[]; market: MarketDef; result: CriteriaResult | null; index: TeamIndex; t: number; homeId: number; awayId: number };

/** Vista pura (sin efectos): se prueba con renderToStaticMarkup. */
export function ScannerView({ fx, analysis, stats, competition, error, loading }: {
  fx: StudioFixture; analysis: RealAnalysis | null; stats: RealFixtureStats | null; competition: CompetitionInfo; error?: string; loading?: boolean;
}) {
  const st = scannerStatus(analysis);
  const teamStats = (id: number | null) => stats?.teams.find(t => t.team_id === id);
  const comps = (analysis?.competitions_included ?? []).map(c => String(c.name ?? c.competition_id ?? '')).filter(Boolean);
  const comp = competition.result;
  const cmp = analysis ? compareSources(analysis.indicators, comp) : [];
  return (
    <div className="bp-scan">
      <article className="bp-sc-card">
        <div className="bp-sc-league"><Trophy size={14} aria-hidden="true" /><strong>{competitionEs(fx.league_id, fx.competition)}</strong></div>
        <div className="bp-sc-matchup">
          <div className="bp-sc-team"><Crest name={fx.home_team.name} logo={fx.home_team.logo} /><span>{fx.home_team.name}</span></div>
          <span className="bp-sc-vs">VS</span>
          <div className="bp-sc-team"><Crest name={fx.away_team.name} logo={fx.away_team.logo} /><span>{fx.away_team.name}</span></div>
          <strong className={`bp-sc-index ${analysis ? 'ready' : 'unknown'}`} title={st.label}>
            {analysis ? (analysis.descriptive_average == null ? '—' : `${Math.round(analysis.descriptive_average)}%`) : loading ? '· · ·' : '—'}
          </strong>
        </div>
        <div className="bp-sc-footer">
          <span><MapPin size={13} aria-hidden="true" />{countryEs(fx.country)}{fx.round ? ` · ${fx.round}` : ''}</span>
          <span><Clock3 size={13} aria-hidden="true" />{kickoff(fx.date)}</span>
        </div>

        <details className="bp-sc-details" open>
          <summary><span>Ver indicadores y estadísticas complementarias</span><ChevronDown size={14} aria-hidden="true" /></summary>
          <div className="bp-sc-avail"><span className={`bp-avail ${st.cls}`}>{loading ? 'Consultando…' : st.label}</span><span className="bp-muted">ESCÁNER · TODAS LAS COMPETICIONES · sin amistosos</span></div>
          {error && <div className="bp-warn">{error}</div>}
          {loading && !analysis && <p className="bp-note">Calculando los siete indicadores con el motor del Escáner…</p>}

          {stats && stats.teams.length > 0 && (
            <div className="bp-sc-comp">
              <div className="bp-sc-comp-head"><strong>Estadísticas complementarias · +0,5 goles HT</strong><span>Temporadas {statSeasons(stats) || '—'}</span></div>
              <div className="bp-sc-stats-grid">
                {[fx.home_team.id, fx.away_team.id].map((id, i) => <TeamStatsCard key={id ?? i} stats={teamStats(id)} side={i === 0 ? 'Local' : 'Visitante'} />)}
              </div>
              <p className="bp-sc-prov">Consulta: {consultTime(stats)} · consulta complementaria independiente de los siete indicadores.</p>
            </div>
          )}

          {analysis && (
            <>
              <div className="bp-sc-title">
                <strong>{analysis.market} · {analysis.descriptive_average == null ? '—' : `${Math.round(analysis.descriptive_average)}%`} promedio descriptivo</strong>
                <span>{analysis.indicators_with_data} de {analysis.indicator_count} indicadores disponibles · no es una probabilidad calibrada{comps.length > 0 ? ` · competiciones: ${comps.join(', ')}` : ''}</span>
              </div>
              <div className="bp-sc-grid">
                {analysis.indicators.map(i => <Indicator key={i.key} ind={i} />)}
              </div>
              {analysis.indicators.some(i => i.sample_size < i.requested_size) && <p className="bp-note"><b>* Muestra incompleta.</b> El porcentaje usa solo los partidos válidos disponibles; no se completó con ceros ni se inventaron registros.</p>}
              <p className="bp-sc-method">Se excluyen amistosos; se incluyen partidos de liga y copa anteriores al inicio del encuentro. H2H utiliza los últimos diez cruces disponibles con marcador HT válido.</p>
              {analysis.historical_warning && <div className="bp-warn">{analysis.historical_warning}</div>}
              {analysis.data_status === 'partial' && <p className="bp-sc-method">Cobertura histórica parcial; revisá la cantidad real de partidos de cada frecuencia.</p>}
          <details className="bp-scan-used">
            <summary>Ver partidos usados por el Escáner</summary>
            {analysis.indicators.map(i => (
              <section key={i.key}>
                <b>{i.label}: {i.hits}/{i.sample_size}{i.percentage != null ? ` (${Math.round(i.percentage)}%)` : ''} · {i.sample_size}/{i.requested_size} pedidos</b>
                {i.used_matches.length ? (
                  <table className="bp-dt"><tbody>{i.used_matches.map(m => (
                    <tr key={m.fixture_id}><td>{shortDate(m.date)}</td><td className="l">{m.home_team} {m.fulltime_home != null ? `${m.fulltime_home}-${m.fulltime_away}` : 'vs'} {m.away_team}</td>
                      <td>HT {m.halftime_home}-{m.halftime_away}</td><td className="l bp-muted">{m.league_name ?? ''}{m.league_season != null ? ` ${m.league_season}` : ''}</td>
                      <td className={m.had_goal ? 'ok' : 'ko'}>{m.had_goal ? 'gol' : 'sin gol'}</td></tr>
                  ))}</tbody></table>
                ) : <p className="bp-note">Sin partidos elegibles para este criterio.</p>}
              </section>
            ))}
          </details>
            </>
          )}
        </details>
      </article>

      <div className="bp-scan-head" style={{ marginTop: 14 }}>
        <div>
          <div className="bp-scan-kicker comp">{competitionLabel(competition.name)}</div>
          <div className="bp-muted" style={{ fontSize: 12 }}>{competition.market.label} · solo partidos de {competition.name} · {seasonsText(competition.seasons)} · mismos siete tramos</div>
        </div>
        <div className="bp-scan-index"><b style={{ color: frequencyColor(comp?.avg == null ? null : comp.avg * 100) }}>{comp?.avg == null ? '—' : `${Math.round(comp.avg * 100)}%`}</b></div>
      </div>
      {comp ? (
        <table className="bp-dt">
          <thead><tr><th className="l">Tramo</th><th>Escáner (todas)</th><th>{competition.name}</th><th>Diferencia</th></tr></thead>
          <tbody>{(cmp.length ? cmp : comp.items.map(c => ({ key: c.key, label: c.label, scanner: null, scannerN: 0, competition: c.rate == null ? null : Math.round(c.rate * 1000) / 10, competitionN: c.n, diff: null }))).map(r => (
            <tr key={r.key}><td className="l">{r.label}</td>
              <td>{r.scanner == null ? '—' : `${Math.round(r.scanner)}%`} <small className="bp-muted">({r.scannerN})</small></td>
              <td>{r.competition == null ? '—' : `${Math.round(r.competition)}%`} <small className="bp-muted">({r.competitionN})</small></td>
              <td className={r.diff == null ? 'bp-muted' : r.diff >= 0 ? 'ok' : 'ko'}>{r.diff == null ? '—' : `${r.diff > 0 ? '+' : ''}${Math.round(r.diff)}`}</td></tr>
          ))}</tbody>
        </table>
      ) : <p className="bp-note">Los partidos de {competition.name} todavía no se cargaron para este encuentro.</p>}
      <p className="bp-note">Los dos porcentajes son independientes: el Escáner usa todas las competiciones oficiales (sin amistosos); «{competitionLabel(competition.name).toLowerCase()}» usa solo esa competición (league.id) en las temporadas indicadas.</p>

      <details className="bp-scan-used">
        <summary>Auditoría técnica (depuración)</summary>
        <h4>A · Escáner, todas las competiciones</h4>
        {analysis?.audit?.length ? (
          <div style={{ overflowX: 'auto' }}><table className="bp-dt">
            <thead><tr><th>Ámbito</th><th>Fixture</th><th>Fecha</th><th className="l">Rival</th><th className="l">Competición</th><th>ID</th><th>Temp.</th><th>L/V</th><th>HT</th><th>Acierto</th><th>Incluido</th><th className="l">Motivo / tramos</th></tr></thead>
            <tbody>{analysis.audit.map((r, i) => (
              <tr key={`${r.scope}-${r.fixture_id}-${i}`} className={r.included ? '' : 'bp-muted'}>
                <td>{r.scope}</td><td>{r.fixture_id ?? '—'}</td><td>{r.date ? shortDate(r.date) : '—'}</td><td className="l">{r.opponent ?? '—'}</td>
                <td className="l">{r.league_name ?? '—'}</td><td>{r.league_id ?? '—'}</td><td>{r.league_season ?? '—'}</td><td>{r.venue === 'home' ? 'L' : r.venue === 'away' ? 'V' : '—'}</td>
                <td>{r.halftime_home != null ? `${r.halftime_home}-${r.halftime_away}` : '—'}</td><td>{r.had_goal == null ? '—' : r.had_goal ? '✓' : '✗'}</td>
                <td>{r.included ? 'sí' : 'no'}</td><td className="l">{r.included ? r.indicators.join(', ') : REASONS[r.reason ?? ''] ?? r.reason}</td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <p className="bp-note">{analysis ? 'El backend no devolvió auditoría para este análisis (versión anterior o caché).' : 'Sin análisis del Escáner.'}</p>}
        <h4>B · {competition.name}, {seasonsText(competition.seasons)}</h4>
        {[competition.homeId, competition.awayId].map(id => {
          const rows = competitionAudit(competition.index, id, competition.t, competition.market, comp, competition.seasons);
          return (
            <div key={id} style={{ overflowX: 'auto' }}><table className="bp-dt">
              <thead><tr><th>Fixture</th><th>Fecha</th><th className="l">Equipo</th><th className="l">Rival</th><th>ID comp.</th><th>Temp.</th><th>L/V</th><th>HT</th><th>Acierto</th><th>Incluido</th><th className="l">Motivo / tramos</th></tr></thead>
              <tbody>{rows.map(r => (
                <tr key={r.fixtureId} className={r.included ? '' : 'bp-muted'}>
                  <td>{r.fixtureId}</td><td>{shortDate(r.date)}</td><td className="l">{r.team}</td><td className="l">{r.opponent}</td><td>{r.leagueId}</td><td>{r.season}</td>
                  <td>{r.venue === 'home' ? 'L' : 'V'}</td><td>{r.ht}</td><td>{r.hit == null ? '—' : r.hit ? '✓' : '✗'}</td><td>{r.included ? 'sí' : 'no'}</td>
                  <td className="l">{r.included ? r.criteria.join(', ') : REASONS[r.reason ?? ''] ?? r.reason}</td>
                </tr>
              ))}</tbody>
            </table>{!rows.length && <p className="bp-note">Sin partidos de este equipo en la competición cargada.</p>}</div>
          );
        })}
      </details>
    </div>
  );
}

/** Contenedor: abrirlo nunca consulta a API-Football. Muestra lo guardado (memoria, este navegador o la copia central);
 *  lo que falte —el análisis o las estadísticas complementarias— se pide con su botón. */
export function ScannerPanel({ fx, competition, saved, onLoaded }: { fx: StudioFixture; competition: CompetitionInfo; saved?: RealAnalysis; onLoaded: (a: RealAnalysis | 'error') => void }) {
  const [analysis, setAnalysis] = useState<RealAnalysis | null>(() => cachedScanner(fx.id) ?? saved ?? null);
  const [stats, setStats] = useState<RealFixtureStats | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(!analysis);
  const [statsState, setStatsState] = useState<'reading' | 'missing' | 'loading' | 'error' | 'ready'>('reading');
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    if (!analysis) void savedScanners([fx.id]).then(m => {
      if (!alive.current) return;
      const a = m.get(fx.id)?.data;
      if (a) { setAnalysis(a); onLoaded(a); }
      setLoading(false);
    });
    void savedStats([fx.id]).then(m => {
      if (!alive.current) return;
      const s = m.get(fx.id);
      if (s) setStats(s.data);
      setStatsState(s ? 'ready' : 'missing');
    });
    return () => { alive.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fx.id]);
  async function askStats() {
    setStatsState('loading');
    try { const s = await loadStats(fx.id); if (alive.current) { setStats(s); setStatsState('ready'); } }
    catch { if (alive.current) setStatsState('error'); } // complementario: su fallo no afecta las siete frecuencias
    refreshUsage();
  }
  async function calculate() {
    setLoading(true); setError('');
    try { const a = await loadScanner(fx.id); if (alive.current) { setAnalysis(a); onLoaded(a); } }
    catch (e) { if (alive.current) { setError(`El Escáner no pudo calcular este partido: ${(e as Error).message}`); onLoaded('error'); } }
    if (alive.current) setLoading(false);
    refreshUsage();
  }
  return (
    <>
      <p className="bp-note" role="status">
        {analysis ? `Análisis calculado el ${dateTime(analysis.updated_at)}.` : loading ? 'Buscando el análisis guardado…' : 'Este partido todavía no tiene análisis guardado.'}
        {!analysis && !loading && <> <button type="button" className="bp-a" onClick={() => void calculate()}>Calcular (≈ {CALLS_PER_SCAN} consultas)</button></>}
        {analysis && (statsState === 'missing' || statsState === 'error') && <> {statsState === 'error' ? 'No se pudieron cargar las estadísticas complementarias.' : 'Sin estadísticas complementarias guardadas.'} <button type="button" className="bp-a" onClick={() => void askStats()}>Cargarlas (usa consultas)</button></>}
        {statsState === 'loading' && ' Cargando estadísticas complementarias…'}
      </p>
      <ScannerView fx={fx} analysis={analysis} stats={stats} competition={competition} error={error} loading={loading} />
    </>
  );
}
