// Panel ESCÁNER dentro de BET PRACTICE: muestra el resultado del motor original del Escáner
// (mismo endpoint del backend, mismas siete frecuencias, sin recalcular nada aquí) junto al
// indicador independiente «solo competición» y una auditoría técnica plegada para depuración.
import { useEffect, useState, type ReactNode } from 'react';
import type { RealAnalysis, RealFixtureStats, RealIndicator, RealTeamStats } from '../../realApi';
import { cachedScanner, loadScanner, loadStats, type StudioFixture } from '../data';
import type { MarketDef, TeamIndex } from '../engine';
import { compareSources, competitionAudit, type CriteriaResult } from '../prematch';
import { shortDate } from '../ui';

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
export function scannerStatus(a: RealAnalysis | null | undefined): { cls: string; label: string } {
  if (!a) return { cls: 'none', label: 'Sin consultar' };
  if (a.data_status === 'available') return { cls: 'ok', label: 'Disponible' };
  if (a.data_status === 'partial') return { cls: 'partial', label: 'Muestra parcial' };
  if (a.data_status === 'historical_reference_only') return { cls: 'partial', label: 'Solo referencia histórica' };
  return { cls: 'err', label: 'Sin datos' };
}
export const competitionLabel = (name: string) => `SOLO ${name.toUpperCase()}`;
export const seasonsText = (seasons: number[]) => `temporadas ${seasons.join(' y ')}`;
const REASONS: Record<string, string> = {
  invalid_date: 'fecha inválida', not_before_kickoff: 'no es anterior al partido', not_finished: 'no finalizado', friendly: 'amistoso',
  team_not_in_fixture: 'el equipo no juega', duplicate: 'duplicado', missing_halftime: 'sin HT válido', outside_requested_sample: 'fuera de la muestra pedida',
  season_out_of_range: 'otra temporada', missing_result_for_market: 'sin resultado válido para el mercado',
};

function Indicator({ ind }: { ind: RealIndicator }) {
  const incomplete = ind.sample_size < ind.requested_size;
  return (
    <div className="bp-ind">
      <span>{ind.label}{incomplete && <sup title={`Muestra incompleta: ${ind.sample_size} de ${ind.requested_size}`}>*</sup>}</span>
      <b style={{ color: frequencyColor(ind.percentage) }}>{ind.percentage == null ? '—' : `${Math.round(ind.percentage)}%`}</b>
      <small>{ind.hits}/{ind.sample_size} con gol al descanso{incomplete ? ` · de ${ind.requested_size} pedidos` : ''}</small>
      <i><em style={{ width: `${Math.max(0, Math.min(100, ind.percentage ?? 0))}%`, background: frequencyColor(ind.percentage) }} /></i>
    </div>
  );
}

function TeamStats({ stats }: { stats: RealTeamStats | undefined }) {
  if (!stats) return null;
  if (stats.availability_status === 'pending' || stats.availability_status === 'no_history') {
    return <p className="bp-note">{stats.warning ?? 'Estadísticas complementarias pendientes.'}</p>;
  }
  const streak = stats.current_streak_type === 'with_goal' ? 'CON gol 1T' : stats.current_streak_type === 'without_goal' ? 'SIN gol 1T' : 'sin datos 1T';
  return (
    <div className="bp-scan-stats">
      <div className="bp-row between"><span className="bp-muted">RACHA ACTUAL</span><b className={stats.current_streak_type === 'with_goal' ? 'ok' : 'ko'}>{stats.current_streak || '—'} <small>{streak}</small></b></div>
      <div className="bp-last10" aria-label="Últimos diez primeros tiempos">
        {stats.last_10_ht.map((v, i) => <i key={i} className={v == null ? 'u' : v ? 'p' : 'f'} title={v == null ? 'HT ausente' : v ? 'Con gol 1T' : 'Sin gol 1T'} />)}
      </div>
      {stats.no_goal_record != null && <div className="bp-row between"><span>Récord sin gol 1T</span><b>{stats.no_goal_record}</b></div>}
      {([['Goles x partido', stats.average_total_goals], ['A favor', stats.average_goals_for], ['En contra', stats.average_goals_against], ['Goles 1T', stats.average_ht_goals]] as const).map(([l, v]) => (
        <div key={l} className="bp-row between"><span>{l}</span><b>{v == null ? '—' : v.toFixed(2)}</b></div>
      ))}
      <small className="bp-muted">{stats.goals_ht_hits}/{stats.sample_size} con gol 1T{stats.seasons?.length ? ` · temp. ${stats.seasons.join(' / ')}` : ''} · complementario, independiente de las siete frecuencias</small>
    </div>
  );
}

export type CompetitionInfo = { name: string; seasons: number[]; market: MarketDef; result: CriteriaResult | null; index: TeamIndex; t: number; homeId: number; awayId: number };

/** Vista pura (sin efectos): se prueba con renderToStaticMarkup. */
export function ScannerView({ fx, analysis, stats, competition, error, loading }: {
  fx: StudioFixture; analysis: RealAnalysis | null; stats: RealFixtureStats | null; competition: CompetitionInfo; error?: string; loading?: boolean;
}) {
  const st = scannerStatus(analysis);
  const ind = (keys: string[]) => (analysis?.indicators ?? []).filter(i => keys.includes(i.key));
  const teamStats = (id: number | null) => stats?.teams.find(t => t.team_id === id);
  const comps = (analysis?.competitions_included ?? []).map(c => String(c.name ?? c.competition_id ?? '')).filter(Boolean);
  const comp = competition.result;
  const cmp = analysis ? compareSources(analysis.indicators, comp) : [];
  const card = (title: string, sub: string, children: ReactNode) => (
    <section className="bp-scan-card"><header><b>{title}</b><span>{sub}</span></header>{children}</section>
  );
  return (
    <div className="bp-scan">
      <div className="bp-scan-head">
        <div>
          <div className="bp-scan-kicker">ESCÁNER · TODAS LAS COMPETICIONES</div>
          <div className="bp-muted" style={{ fontSize: 12 }}>Más de 0,5 goles al descanso · siete frecuencias equiponderadas · sin amistosos</div>
        </div>
        <div className="bp-scan-index">
          <b style={{ color: frequencyColor(analysis?.descriptive_average ?? null) }}>{analysis?.descriptive_average == null ? '—' : `${Math.round(analysis.descriptive_average)}%`}</b>
          <span className={`bp-avail ${st.cls}`}>{loading ? 'Consultando…' : st.label}</span>
        </div>
      </div>
      {error && <div className="bp-warn">{error}</div>}
      {loading && !analysis && <p className="bp-note">Calculando los siete indicadores con el motor del Escáner…</p>}
      {analysis && (
        <>
          <p className="bp-note" style={{ marginTop: 0 }}>{analysis.indicators_with_data} de {analysis.indicator_count} indicadores con datos · promedio descriptivo, no es una probabilidad calibrada.
            {comps.length > 0 && <> Competiciones incluidas: {comps.join(', ')}.</>}</p>
          <div className="bp-scan-grid">
            {card(fx.home_team.name, 'local', <>{ind(['home_last_20', 'home_last_10_home', 'home_last_6']).map(i => <Indicator key={i.key} ind={i} />)}<TeamStats stats={teamStats(fx.home_team.id)} /></>)}
            {card(fx.away_team.name, 'visitante', <>{ind(['away_last_20', 'away_last_10_away', 'away_last_6']).map(i => <Indicator key={i.key} ind={i} />)}<TeamStats stats={teamStats(fx.away_team.id)} /></>)}
            {card('Enfrentamientos directos', 'H2H · últimos 10 válidos', <>{ind(['head_to_head']).map(i => <Indicator key={i.key} ind={i} />)}</>)}
          </div>
          {analysis.indicators.some(i => i.sample_size < i.requested_size) && <p className="bp-note"><b>* Muestra incompleta.</b> El porcentaje usa solo los partidos válidos disponibles; no se completó con ceros ni se inventaron registros.</p>}
          {analysis.historical_warning && <div className="bp-warn">{analysis.historical_warning}</div>}
          {analysis.data_status === 'partial' && <p className="bp-note">Cobertura histórica parcial; revisá la cantidad real de partidos de cada frecuencia.</p>}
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

/** Contenedor: reutiliza el resultado en memoria o lo pide una sola vez al backend (que además lo guarda 24 h). */
export function ScannerPanel({ fx, competition, onLoaded }: { fx: StudioFixture; competition: CompetitionInfo; onLoaded: (a: RealAnalysis | 'error') => void }) {
  const [analysis, setAnalysis] = useState<RealAnalysis | null>(() => cachedScanner(fx.id));
  const [stats, setStats] = useState<RealFixtureStats | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(!analysis);
  useEffect(() => {
    let alive = true;
    (async () => {
      if (!analysis) {
        try { const a = await loadScanner(fx.id); if (!alive) return; setAnalysis(a); onLoaded(a); }
        catch (e) { if (!alive) return; setError(`El Escáner no pudo calcular este partido: ${(e as Error).message}`); onLoaded('error'); }
      }
      if (alive) setLoading(false);
      try { const s = await loadStats(fx.id); if (alive) setStats(s); } catch { /* complementario: su fallo no afecta las siete frecuencias */ }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fx.id]);
  return <ScannerView fx={fx} analysis={analysis} stats={stats} competition={competition} error={error} loading={loading} />;
}
