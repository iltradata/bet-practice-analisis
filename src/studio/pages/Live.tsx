import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RefreshCw, Star } from 'lucide-react';
import { statusKind, type RealFixtureStats } from '../../realApi';
import { loadStats, useFixtures, type StudioFixture } from '../data';
import { useAnalyses } from '../analysis';
import { MARKET_BY_ID } from '../engine';
import { useStudio } from '../store';
import { Empty, Loading, Notice, dateKey, go, num, odd, pct, stamp, tone } from '../ui';

const AUTO_EVERY = 60_000;
const AUTO_MAX = 15 * 60_000;
const LIVE_MARKETS = ['ht_over05', 'over15', 'over25', 'btts_yes', '2h_over05'];

export function Live() {
  const { profile, favFixtures, toggleFavFixture } = useStudio();
  const [refresh, setRefresh] = useState(0);
  const fx = useFixtures(dateKey(), refresh);
  const [auto, setAuto] = useState(false);
  const started = useRef(0);
  const [state, setState] = useState<'all' | '00' | 'draw' | 'one'>('all');
  const [minMinute, setMinMinute] = useState(0);
  const [onlyFav, setOnlyFav] = useState(false);
  const [league, setLeague] = useState('');
  const [stats, setStats] = useState<Map<number, RealFixtureStats | string>>(new Map());

  useEffect(() => {
    if (!auto) return;
    started.current = Date.now();
    const timer = window.setInterval(() => {
      if (Date.now() - started.current > AUTO_MAX) { setAuto(false); return; }
      setRefresh(r => r + 1);
    }, AUTO_EVERY);
    return () => window.clearInterval(timer);
  }, [auto]);

  const favIds = useMemo(() => new Set(favFixtures.map(f => f.id)), [favFixtures]);
  const live = useMemo(() => fx.items.filter(f => statusKind(f.status.short) === 'live'), [fx.items]);
  const leagues = useMemo(() => [...new Set(live.map(f => f.competition))].sort(), [live]);
  const rows = useMemo(() => live.filter(f => {
    const h = f.goals.home ?? 0;
    const a = f.goals.away ?? 0;
    if (state === '00' && h + a !== 0) return false;
    if (state === 'draw' && h !== a) return false;
    if (state === 'one' && Math.abs(h - a) !== 1) return false;
    if ((f.status.elapsed ?? 0) < minMinute) return false;
    if (onlyFav && !favIds.has(f.id)) return false;
    if (league && f.competition !== league) return false;
    return true;
  }).sort((a, b) => (b.status.elapsed ?? 0) - (a.status.elapsed ?? 0)), [live, state, minMinute, onlyFav, favIds, league]);
  const { analyses, hist } = useAnalyses(rows.slice(0, 30), profile, LIVE_MARKETS);

  async function getStats(f: StudioFixture) {
    try { const s = await loadStats(f.id); setStats(m => new Map(m).set(f.id, s)); } catch (e) { setStats(m => new Map(m).set(f.id, (e as Error).message)); }
  }

  return (
    <div className="st-page">
      <div className="st-toolbar">
        <button type="button" className="st-btn ghost" onClick={() => setRefresh(r => r + 1)}><RefreshCw size={14} /> Actualizar</button>
        <button type="button" className={`st-btn ${auto ? 'primary' : 'ghost'}`} onClick={() => setAuto(a => !a)}>{auto ? <Pause size={14} /> : <Play size={14} />} Auto cada 60 s (máx. 15 min)</button>
        <span className="st-hint">Actualizado {stamp(fx.updatedAt)} · caché del backend 60 s</span>
      </div>
      <div className="st-toolbar">
        <div className="st-seg">
          {([['all', 'Todos'], ['00', '0-0'], ['draw', 'Empate'], ['one', 'Dif. 1 gol']] as const).map(([k, l]) => <button type="button" key={k} className={state === k ? 'on' : ''} onClick={() => setState(k)}>{l}</button>)}
        </div>
        <label className="st-field inline">Minuto ≥<input type="number" min={0} max={130} value={minMinute} onChange={e => setMinMinute(Number(e.target.value) || 0)} /></label>
        <select value={league} onChange={e => setLeague(e.target.value)}><option value="">Todas las competiciones</option>{leagues.map(l => <option key={l}>{l}</option>)}</select>
        <label className="st-check"><input type="checkbox" checked={onlyFav} onChange={e => setOnlyFav(e.target.checked)} /> Solo favoritos</label>
      </div>
      {fx.error && <Notice kind={fx.stale ? 'warn' : 'error'}>{fx.error}</Notice>}
      <Notice kind="info">El proveedor entrega estado, minuto y marcador en el listado diario. Ataques, tiros y xG minuto a minuto no forman parte de esta integración; las estadísticas HT de cada equipo se cargan bajo demanda. La probabilidad prepartido (perfil “{profile.name}”) se muestra como referencia.</Notice>
      {fx.loading && !fx.items.length ? <Loading /> : !rows.length ? <Empty title="No hay partidos en directo con estos filtros" text={`${live.length} en directo en total`} /> : (
        <div className="st-live">
          {rows.map(f => {
            const a = analyses.get(f.id);
            const s = stats.get(f.id);
            return (
              <article key={f.id} className="st-live-card">
                <header><span className="st-league">{f.country} · {f.competition}</span>
                  <button type="button" className={`st-icon ${favIds.has(f.id) ? 'fav' : ''}`} onClick={() => toggleFavFixture(f)} aria-label="Favorito"><Star size={14} /></button></header>
                <div className="st-live-score" onClick={() => go(`explorar/partido/${dateKey()}/${f.id}`)} role="button" tabIndex={0}>
                  <span>{f.home_team.name}</span>
                  <b>{f.goals.home ?? 0} - {f.goals.away ?? 0}</b>
                  <span>{f.away_team.name}</span>
                </div>
                <div className="st-live-meta"><i className="st-live-dot" /> {f.status.short === 'HT' ? 'Descanso' : `${f.status.elapsed ?? '?'}'`} · {f.status.long}
                  {f.halftime && f.halftime.home != null && f.status.short !== '1H' ? ` · HT ${f.halftime.home}-${f.halftime.away}` : ''}</div>
                <div className="st-chips">
                  {LIVE_MARKETS.map(id => {
                    const e = a?.estimates.get(id);
                    return <span key={id} className={`st-chip ${tone(e?.prob)}`} title={`Prepartido · CR ${odd(e?.fair)}`}>{MARKET_BY_ID.get(id)?.short} {a?.ready ? pct(e?.prob) : hist.pending ? '…' : '—'}</span>;
                  })}
                </div>
                {typeof s === 'string' ? <small className="st-neg">{s}</small> : s ? (
                  <small className="st-hint">{s.teams.map(t => `${t.team_name}: gol HT ${t.goals_ht_percentage ?? '—'}% · goles ${num(t.average_total_goals)}`).join(' | ')}</small>
                ) : <button type="button" className="st-link" onClick={() => void getStats(f)}>Cargar estadísticas</button>}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
