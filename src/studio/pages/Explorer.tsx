import { useEffect, useMemo, useState } from 'react';
import { HOUSES } from '../bookmakers';
import { Star, Ticket } from 'lucide-react';
import type { RealFixtureStats, RealOdds } from '../../realApi';
import { loadLeagues, loadOdds, loadStats, useFixtures, useSavedHistories, type LeagueInfo, type StudioFixture } from '../data';
import { fixtureRef, useAnalyses } from '../analysis';
import {
  MARKETS, MARKET_BY_ID, MARKET_GROUPS, SAMPLE_LABELS, STREAKS, VENUE_LABELS, averages, bookOddsFor, buildTeamIndex, currentStreak,
  evolution, headToHead, leagueMarketRates, orient, ppg, resultFor, scoreDistribution, standings, teamSample, valuePct,
  type HistMatch, type RealOddsProfile, type TeamIndex,
} from '../engine';
import { useStudio } from '../store';
import { BetDialog } from './shared';
import {
  Bars, Empty, FormDots, LineChart, Loading, MissingSeasons, Logo, Notice, dateKey, go, hour, longDay, num, odd, pct, shortDate, signed, stamp, tone, type Route,
} from '../ui';

export function Explorer({ route }: { route: Route }) {
  const mode = route.parts[0] === 'liga' ? 'liga' : 'partido';
  return (
    <div className="st-page">
      <div className="st-mode">
        <span className={mode === 'liga' ? 'on' : ''} onClick={() => go('explorar/liga')}>Modo liga</span>
        <button type="button" role="switch" aria-checked={mode === 'partido'} aria-label="Cambiar entre modo liga y modo partido"
          className={`st-switch ${mode === 'partido' ? 'on' : ''}`} onClick={() => go(mode === 'liga' ? 'explorar/partido' : 'explorar/liga')}><i /></button>
        <span className={mode === 'partido' ? 'on' : ''} onClick={() => go('explorar/partido')}>Modo partido</span>
      </div>
      {mode === 'liga' ? <LeagueMode route={route} /> : <GameMode route={route} />}
    </div>
  );
}

// ======================= MODO PARTIDO =======================
function GameMode({ route }: { route: Route }) {
  const date = route.parts[1] ?? dateKey();
  const id = Number(route.parts[2]);
  const fx = useFixtures(date);
  const fixture = useMemo(() => fx.items.find(f => f.id === id) ?? null, [fx.items, id]);
  if (!id) return <FixturePicker date={date} items={fx.items} loading={fx.loading} />;
  if (fx.loading && !fixture) return <Loading label="Cargando partido…" />;
  if (!fixture) return <Notice kind="warn">No se encontró el partido {id} en la fecha {date}. {fx.error}</Notice>;
  return <FixtureView fixture={fixture} date={date} />;
}

function FixturePicker({ date, items, loading }: { date: string; items: StudioFixture[]; loading: boolean }) {
  const [q, setQ] = useState('');
  const rows = items.filter(f => `${f.home_team.name} ${f.away_team.name} ${f.competition}`.toLowerCase().includes(q.toLowerCase())).slice(0, 60);
  return (
    <section className="st-section">
      <h2 className="st-h2">Elige un partido · {longDay(date)}</h2>
      <label className="st-search wide"><input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar equipo o competición" autoFocus /></label>
      {loading ? <Loading /> : (
        <ul className="st-list">
          {rows.map(f => (
            <li key={f.id} onClick={() => go(`explorar/partido/${date}/${f.id}`)} className="clickable">
              <span><b>{f.home_team.name} – {f.away_team.name}</b><small>{f.country} · {f.competition} · {hour(f.date)}</small></span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const TABS = ['Mercados', 'Forma', 'H2H', 'Rachas', 'Distribución', 'Evolución', 'Estadísticas', 'Cuotas'] as const;

function FixtureView({ fixture, date }: { fixture: StudioFixture; date: string }) {
  const { profile: active, profiles, favTeams, toggleFavTeam, toggleFavFixture, favFixtures } = useStudio();
  const [profileId, setProfileId] = useState(active.id);
  const profile = profiles.find(p => p.id === profileId) ?? active;
  const [tab, setTab] = useState<(typeof TABS)[number]>('Mercados');
  const [marketId, setMarketId] = useState('over25');
  const [odds, setOdds] = useState<RealOdds | null>(null);
  const [oddsState, setOddsState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [oddsError, setOddsError] = useState('');
  const [bet, setBet] = useState(false);
  const allIds = useMemo(() => MARKETS.map(m => m.id), []);
  const fixtures = useMemo(() => [fixture], [fixture]);
  const { analyses, index, hist, keys } = useAnalyses(fixtures, profile, allIds);
  const a = analyses.get(fixture.id);
  const ref = fixtureRef(fixture);

  async function getOdds() {
    setOddsState('loading');
    try { setOdds(await loadOdds(fixture.id)); setOddsState('idle'); } catch (e) { setOddsError((e as Error).message); setOddsState('error'); }
  }

  const team = (side: 'home' | 'away') => (side === 'home' ? fixture.home_team : fixture.away_team);
  const isFavTeam = (tid: number | null) => favTeams.some(t => t.id === tid);
  const favTeam = (side: 'home' | 'away') => {
    const t = team(side);
    if (t.id == null) return;
    toggleFavTeam({ id: t.id, name: t.name, logo: t.logo, leagueId: fixture.league_id ?? null, season: fixture.league_season ?? null, league: fixture.competition });
  };

  return (
    <>
      <header className="st-fixture-head">
        <div className="st-fh-league"><Logo src={fixture.league_logo} alt={fixture.competition} size={22} /> {fixture.country} · {fixture.competition} · {fixture.round}</div>
        <div className="st-fh-teams">
          {(['home', 'away'] as const).map((side, i) => (
            <div key={side} className={`st-fh-team ${side}`}>
              <Logo src={team(side).logo} alt={team(side).name} size={44} />
              <b>{team(side).name}</b>
              <small>PPG {num(side === 'home' ? a?.homePpg : a?.awayPpg)} · {side === 'home' ? `como ${profile.homeAs === 'both' ? 'local/visit.' : profile.homeAs === 'home' ? 'local' : 'visitante'}` : `como ${profile.awayAs === 'both' ? 'local/visit.' : profile.awayAs === 'home' ? 'local' : 'visitante'}`}</small>
              <button type="button" className={`st-icon ${isFavTeam(team(side).id) ? 'fav' : ''}`} onClick={() => favTeam(side)} aria-label="Equipo favorito"><Star size={14} /></button>
              {i === 0 && <div className="st-fh-score">
                {fixture.status.short === 'NS' ? <><b>{hour(fixture.date)}</b><small>{longDay(date)}</small></> :
                  <><b>{fixture.goals.home ?? '-'} : {fixture.goals.away ?? '-'}</b><small>{fixture.status.long}{fixture.status.elapsed ? ` · ${fixture.status.elapsed}'` : ''}</small></>}
              </div>}
            </div>
          ))}
        </div>
        <div className="st-row wrap">
          <label className="st-field inline">Perfil
            <select value={profile.id} onChange={e => setProfileId(e.target.value)}>{profiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          </label>
          <span className="st-hint">{SAMPLE_LABELS[profile.sample]} · local {VENUE_LABELS[profile.homeAs]} · visitante {VENUE_LABELS[profile.awayAs]} · mínimo {profile.minSample}</span>
          <button type="button" className={`st-btn ghost sm ${favFixtures.some(f => f.id === fixture.id) ? 'on' : ''}`} onClick={() => toggleFavFixture(fixture)}><Star size={13} /> Favorito</button>
          <button type="button" className="st-btn ghost sm" onClick={() => setBet(true)}><Ticket size={13} /> Registrar</button>
          <button type="button" className="st-btn ghost sm" disabled={oddsState === 'loading'} onClick={() => void getOdds()}>{oddsState === 'loading' ? 'Cargando…' : odds ? 'Actualizar cuotas' : 'Cargar cuotas'}</button>
        </div>
        {fixture.league_id == null && <Notice kind="warn">El backend no informó liga/temporada para este partido: no se pueden calcular históricos.</Notice>}
        {oddsState === 'error' && <Notice kind="error">{oddsError}</Notice>}
        {odds && !odds.bookmakers.length && <Notice kind="info">El proveedor no publica cuotas para este partido (respuesta vacía válida). La cuota justa sigue calculándose con los históricos.</Notice>}
        {hist.pending > 0 && <Loading label={`Cargando históricos (${keys.length - hist.pending}/${keys.length})…`} />}
        <MissingSeasons hist={hist} />
        {[...hist.errors.values()].length > 0 && <Notice kind="warn">Algunas temporadas no se pudieron cargar: {[...hist.errors.values()].join(' · ')}</Notice>}
      </header>

      <nav className="st-tabs">{TABS.map(t => <button type="button" key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}</nav>

      {!a?.ready || !ref ? (hist.pending ? <Loading /> : <Empty title="Sin históricos disponibles para este partido" />) : (
        <>
          {tab === 'Mercados' && <MarketsTab a={a} odds={odds} onPick={id => { setMarketId(id); setTab('Evolución'); }} />}
          {tab === 'Forma' && <FormTab index={index} fixture={fixture} profile={profile} />}
          {tab === 'H2H' && <H2HTab fixture={fixture} baseIndex={index} />}
          {tab === 'Rachas' && <StreaksTab index={index} fixture={fixture} />}
          {tab === 'Distribución' && <DistributionTab index={index} fixture={fixture} profile={profile} />}
          {tab === 'Evolución' && <EvolutionTab index={index} fixture={fixture} profile={profile} marketId={marketId} setMarketId={setMarketId} />}
          {tab === 'Estadísticas' && <StatsTab fixtureId={fixture.id} />}
          {tab === 'Cuotas' && <OddsTab odds={odds} a={a} onLoad={() => void getOdds()} />}
        </>
      )}
      {bet && <BetDialog fixture={fixture} odds={odds} defaultMarket={marketId} onClose={() => setBet(false)} />}
    </>
  );
}

function MarketsTab({ a, odds, onPick }: { a: NonNullable<ReturnType<typeof useAnalyses>['analyses'] extends Map<number, infer V> ? V : never>; odds: RealOdds | null; onPick: (id: string) => void }) {
  return (
    <div className="st-grid-2">
      {MARKET_GROUPS.map(group => (
        <section key={group} className="st-card">
          <h3>{group}</h3>
          <table className="st-dtable">
            <thead><tr><th>Mercado</th><th>Local</th><th>Visit.</th><th>Prob.</th><th>C. real</th><th>Casa</th><th>Valor</th></tr></thead>
            <tbody>
              {MARKETS.filter(m => m.group === group).map(m => {
                const e = a.estimates.get(m.id);
                const book = bookOddsFor(odds, m)[0];
                const v = valuePct(book?.odd, e?.prob ?? null);
                return (
                  <tr key={m.id} onClick={() => onPick(m.id)} className="clickable">
                    <td>{m.label}</td>
                    <td title={`${e?.home.hits}/${e?.home.n}`}>{pct(e?.home.rate)}<small> {e?.home.n}</small></td>
                    <td title={`${e?.away.hits}/${e?.away.n}`}>{pct(e?.away.rate)}<small> {e?.away.n}</small></td>
                    <td><span className={`st-pill ${tone(e?.prob)}`}>{pct(e?.prob)}</span></td>
                    <td>{odd(e?.fair)}</td>
                    <td title={book?.bookmaker}>{book ? odd(book.odd) : '—'}</td>
                    <td className={v != null ? (v > 0 ? 'pos' : 'neg') : ''}>{signed(v, 1, '%')}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}

function MatchRow({ m, teamId }: { m: HistMatch; teamId?: number }) {
  const r = teamId != null ? resultFor(m, teamId) : null;
  return (
    <tr>
      <td>{shortDate(m.date)}</td>
      <td className={teamId === m.home.id ? 'b' : ''}>{m.home.name}</td>
      <td className="c">{m.ft.home}-{m.ft.away}<small> {m.ht ? `(${m.ht.home}-${m.ht.away})` : '(s/d HT)'}</small></td>
      <td className={teamId === m.away.id ? 'b' : ''}>{m.away.name}</td>
      {r && <td><FormDots results={[r]} /></td>}
    </tr>
  );
}

function teamBlock(index: TeamIndex, teamId: number, t: number, season: number) {
  const all = teamSample(index, teamId, 'both', 'current_last', t, season);
  const home = all.filter(m => m.home.id === teamId);
  const away = all.filter(m => m.away.id === teamId);
  const goals = (ms: HistMatch[]) => ms.length ? ms.reduce((s, m) => s + orient(m, teamId, 'home').h, 0) / ms.length : null;
  const against = (ms: HistMatch[]) => ms.length ? ms.reduce((s, m) => s + orient(m, teamId, 'home').a, 0) / ms.length : null;
  return { all, home, away, goals, against };
}

function FormTab({ index, fixture, profile }: { index: TeamIndex; fixture: StudioFixture; profile: RealOddsProfile }) {
  const ref = fixtureRef(fixture)!;
  return (
    <div className="st-grid-2">
      {(['home', 'away'] as const).map(side => {
        const teamId = side === 'home' ? ref.homeId : ref.awayId;
        const name = side === 'home' ? fixture.home_team.name : fixture.away_team.name;
        const b = teamBlock(index, teamId, ref.t, ref.season);
        const last10 = b.all.slice(0, 10);
        const sample = teamSample(index, teamId, side === 'home' ? profile.homeAs : profile.awayAs, profile.sample, ref.t, ref.season);
        return (
          <section key={side} className="st-card">
            <h3>{name}</h3>
            <div className="st-kpis">
              <div><span>PPG perfil</span><b>{num(ppg(sample, teamId))}</b><small>n {sample.length}</small></div>
              <div><span>PPG local</span><b>{num(ppg(b.home, teamId))}</b><small>n {b.home.length}</small></div>
              <div><span>PPG visitante</span><b>{num(ppg(b.away, teamId))}</b><small>n {b.away.length}</small></div>
              <div><span>Goles a favor</span><b>{num(b.goals(b.all))}</b><small>por partido</small></div>
              <div><span>Goles en contra</span><b>{num(b.against(b.all))}</b><small>por partido</small></div>
            </div>
            <p className="st-hint">Últimos 10 (liga, temporada actual y anterior): <FormDots results={last10.map(m => resultFor(m, teamId))} /></p>
            <table className="st-dtable"><tbody>{last10.map(m => <MatchRow key={m.id} m={m} teamId={teamId} />)}</tbody></table>
          </section>
        );
      })}
    </div>
  );
}

function H2HTab({ fixture, baseIndex }: { fixture: StudioFixture; baseIndex: TeamIndex }) {
  const ref = fixtureRef(fixture)!;
  // Al abrir la pestaña se muestran las temporadas anteriores ya guardadas; las que falten se piden con su botón.
  const [depth, setDepth] = useState(3);
  const extraKeys = useMemo(
    () => (fixture.league_id != null ? Array.from({ length: depth }, (_, i) => ({ leagueId: fixture.league_id as number, season: ref.season - 1 - i })) : []),
    [depth, fixture.league_id, ref.season],
  );
  const extra = useSavedHistories(extraKeys);
  const index = useMemo(() => {
    if (!extra.matches.length) return baseIndex;
    const byId = new Map<number, HistMatch>();
    for (const m of [...[...baseIndex.values()].flat(), ...extra.matches]) byId.set(m.id, m);
    return buildTeamIndex([...byId.values()]);
  }, [baseIndex, extra.matches]);
  const h2h = headToHead(index, ref.homeId, ref.awayId, ref.t, 10);
  const summary = ['home_win', 'draw', 'away_win', 'over25', 'btts_yes', 'ht_over05'].map(id => {
    const m = MARKET_BY_ID.get(id)!;
    const vals = h2h.map(x => m.test(orient(x, ref.homeId, 'home'))).filter((v): v is boolean => v != null);
    return { m, n: vals.length, rate: vals.length ? vals.filter(Boolean).length / vals.length : null };
  });
  return (
    <section className="st-card">
      <div className="st-row between"><h3>Enfrentamientos directos (máx. 10, finalizados)</h3>
        {depth === 3 && <button type="button" className="st-btn ghost sm" onClick={() => setDepth(6)}>Ampliar a 3 temporadas más</button>}</div>
      <MissingSeasons hist={extra} />
      <p className="st-hint">Fuente: partidos de esta competición, temporada actual y {depth} anteriores. Muestra real: {h2h.length} partido(s){h2h.length < 10 ? ' (parcial)' : ''}. Orientado a {fixture.home_team.name}.</p>
      {extra.pending > 0 && <Loading label="Cargando temporadas anteriores…" />}
      <div className="st-kpis">{summary.map(s => <div key={s.m.id}><span>{s.m.label}</span><b>{pct(s.rate)}</b><small>n {s.n}</small></div>)}</div>
      {h2h.length ? <table className="st-dtable"><tbody>{h2h.map(m => <MatchRow key={m.id} m={m} />)}</tbody></table> : <Empty title="Sin enfrentamientos en los datos cargados" />}
    </section>
  );
}

function StreaksTab({ index, fixture }: { index: TeamIndex; fixture: StudioFixture }) {
  const ref = fixtureRef(fixture)!;
  return (
    <section className="st-card">
      <h3>Rachas vigentes (partidos consecutivos más recientes)</h3>
      <table className="st-dtable">
        <thead><tr><th>Racha</th><th>{fixture.home_team.name}</th><th>{fixture.away_team.name}</th></tr></thead>
        <tbody>{STREAKS.map(s => {
          const h = currentStreak(index, ref.homeId, s.market, ref.t);
          const w = currentStreak(index, ref.awayId, s.market, ref.t);
          return <tr key={s.id}><td>{s.label} <small>({s.group})</small></td><td className={h >= 3 ? 'pos b' : ''}>{h}</td><td className={w >= 3 ? 'pos b' : ''}>{w}</td></tr>;
        })}</tbody>
      </table>
    </section>
  );
}

function DistributionTab({ index, fixture, profile }: { index: TeamIndex; fixture: StudioFixture; profile: RealOddsProfile }) {
  const ref = fixtureRef(fixture)!;
  const homeS = teamSample(index, ref.homeId, profile.homeAs, profile.sample, ref.t, ref.season);
  const awayS = teamSample(index, ref.awayId, profile.awayAs, profile.sample, ref.t, ref.season);
  const blocks = [
    { name: fixture.home_team.name, d: scoreDistribution(homeS, ref.homeId, 'home') },
    { name: fixture.away_team.name, d: scoreDistribution(awayS, ref.awayId, 'away') },
  ];
  return (
    <div className="st-grid-2">
      {blocks.map(b => (
        <section key={b.name} className="st-card">
          <h3>{b.name} · {b.d.n} partidos</h3>
          <p className="st-hint">Goles totales por partido (marcador orientado al partido analizado: local – visitante)</p>
          <Bars data={b.d.totals.map(t => ({ label: t.goals === 6 ? '6+' : String(t.goals), value: t.count }))} />
          <p className="st-hint">Marcadores más frecuentes</p>
          <div className="st-chips">{b.d.scores.slice(0, 10).map(s => <span key={s.score} className="st-chip">{s.score} <b>{s.count}</b> <small>{pct(s.count / b.d.n)}</small></span>)}</div>
        </section>
      ))}
    </div>
  );
}

function EvolutionTab({ index, fixture, profile, marketId, setMarketId }: { index: TeamIndex; fixture: StudioFixture; profile: RealOddsProfile; marketId: string; setMarketId: (id: string) => void }) {
  const ref = fixtureRef(fixture)!;
  const market = MARKET_BY_ID.get(marketId)!;
  const homeS = teamSample(index, ref.homeId, profile.homeAs, profile.sample, ref.t, ref.season);
  const awayS = teamSample(index, ref.awayId, profile.awayAs, profile.sample, ref.t, ref.season);
  const h = evolution(homeS, ref.homeId, 'home', market);
  const w = evolution(awayS, ref.awayId, 'away', market);
  return (
    <section className="st-card">
      <div className="st-row between"><h3>Evolución del indicador (frecuencia acumulada)</h3>
        <select value={marketId} onChange={e => setMarketId(e.target.value)}>{MARKETS.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}</select></div>
      <LineChart series={[{ name: fixture.home_team.name, color: '#2dd4bf', points: h.map(p => p.rate) }, { name: fixture.away_team.name, color: '#f59e0b', points: w.map(p => p.rate) }]} />
      <div className="st-legend"><span><i style={{ background: '#2dd4bf' }} />{fixture.home_team.name}: {pct(h.at(-1)?.rate)} ({h.filter(p => p.hit).length}/{h.length})</span>
        <span><i style={{ background: '#f59e0b' }} />{fixture.away_team.name}: {pct(w.at(-1)?.rate)} ({w.filter(p => p.hit).length}/{w.length})</span></div>
      <p className="st-hint">Secuencia (más antiguo → reciente): {fixture.home_team.name} {h.map(p => (p.hit ? '●' : '○')).join('')} · {fixture.away_team.name} {w.map(p => (p.hit ? '●' : '○')).join('')}</p>
    </section>
  );
}

function StatsTab({ fixtureId }: { fixtureId: number }) {
  const [data, setData] = useState<RealFixtureStats | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [err, setErr] = useState('');
  return (
    <section className="st-card">
      <div className="st-row between"><h3>Estadísticas complementarias del proveedor (HT)</h3>
        <button type="button" className="st-btn ghost sm" disabled={state === 'loading'} onClick={async () => {
          setState('loading');
          try { setData(await loadStats(fixtureId)); setState('idle'); } catch (e) { setErr((e as Error).message); setState('error'); }
        }}>{state === 'loading' ? 'Cargando…' : data ? 'Actualizar' : 'Cargar estadísticas'}</button></div>
      {state === 'error' && <Notice kind="error">{err}</Notice>}
      {data ? (
        <table className="st-dtable">
          <thead><tr><th>Equipo</th><th>Muestra</th><th>Gol HT %</th><th>Racha</th><th>Goles prom.</th><th>A favor</th><th>En contra</th><th>Goles HT</th></tr></thead>
          <tbody>{data.teams.map(t => (
            <tr key={t.team_id}><td>{t.team_name}</td><td>{t.sample_size}{t.missing_ht ? ` (${t.missing_ht} s/d HT)` : ''}</td><td>{t.goals_ht_percentage == null ? '—' : `${t.goals_ht_percentage}%`}</td>
              <td>{t.current_streak_type === 'unavailable' ? '—' : `${t.current_streak} ${t.current_streak_type === 'with_goal' ? 'con gol' : 'sin gol'}`}</td>
              <td>{num(t.average_total_goals)}</td><td>{num(t.average_goals_for)}</td><td>{num(t.average_goals_against)}</td><td>{num(t.average_ht_goals)}</td></tr>
          ))}</tbody>
        </table>
      ) : <p className="st-hint">Se cargan bajo demanda para no consumir cuota innecesariamente. Córners, tarjetas y xG por partido no están incluidos en este plan de datos.</p>}
    </section>
  );
}

function OddsTab({ odds, a, onLoad }: { odds: RealOdds | null; a: { estimates: Map<string, { prob: number | null; fair: number | null }> }; onLoad: () => void }) {
  if (!odds) return <section className="st-card"><Empty title="Cuotas no cargadas" /><button type="button" className="st-btn primary" onClick={onLoad}>Cargar cuotas del proveedor</button></section>;
  if (!odds.bookmakers.length) return <Notice kind="info">El proveedor no tiene cuotas para este partido (respuesta vacía válida).</Notice>;
  const markets = MARKETS.filter(m => bookOddsFor(odds, m).length);
  const books = HOUSES.map(h => h.label); // solo las casas autorizadas
  return (
    <section className="st-card st-scroll-x">
      <h3>Comparador de cuotas · actualizado {stamp(odds.provider_updated_at ?? odds.updated_at)}</h3>
      <table className="st-dtable">
        <thead><tr><th>Mercado</th><th>C. real</th>{books.map(b => <th key={b}>{b}</th>)}</tr></thead>
        <tbody>{markets.map(m => {
          const offers = new Map(bookOddsFor(odds, m).map(o => [o.bookmaker, o.odd]));
          const top = Math.max(...offers.values());
          const prob = a.estimates.get(m.id)?.prob ?? null;
          return (
            <tr key={m.id}><td>{m.label}</td><td>{odd(a.estimates.get(m.id)?.fair)}</td>
              {books.map(b => {
                const o = offers.get(b);
                const v = valuePct(o, prob);
                return <td key={b} className={o === top ? 'b' : ''} title={v != null ? `Valor ${signed(v, 1, '%')}` : ''}>{o ? odd(o) : '—'}{v != null && v > 0 ? <small className="pos"> {signed(v, 0, '%')}</small> : null}</td>;
              })}</tr>
          );
        })}</tbody>
      </table>
    </section>
  );
}

// ======================= MODO LIGA =======================
function LeagueMode({ route }: { route: Route }) {
  const leagueId = Number(route.parts[1]) || null;
  const seasonParam = Number(route.parts[2]) || null;
  const [leagues, setLeagues] = useState<LeagueInfo[] | null>(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const today = useFixtures(dateKey());
  useEffect(() => { loadLeagues().then(setLeagues).catch(e => setErr((e as Error).message)); }, []);
  const todayLeagues = useMemo(() => {
    const m = new Map<number, { id: number; name: string; country: string | null; season: number; logo: string | null }>();
    for (const f of today.items) if (f.league_id != null && f.league_season != null) m.set(f.league_id, { id: f.league_id, name: f.competition, country: f.country, season: f.league_season, logo: f.league_logo ?? null });
    return [...m.values()].sort((a, b) => `${a.country}${a.name}`.localeCompare(`${b.country}${b.name}`));
  }, [today.items]);
  const info = leagues?.find(l => l.id === leagueId) ?? null;
  const currentSeason = info?.current_season ?? todayLeagues.find(l => l.id === leagueId)?.season ?? null;
  const season = seasonParam ?? currentSeason;

  if (!leagueId || !season) {
    const rows = (q ? (leagues ?? []).filter(l => `${l.country} ${l.name}`.toLowerCase().includes(q.toLowerCase())).slice(0, 80) : []);
    return (
      <section className="st-section">
        <h2 className="st-h2">Análisis de liga</h2>
        <label className="st-search wide"><input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar competición o país (todas las ligas activas)" /></label>
        {err && <Notice kind="error">{err}</Notice>}
        {q && <ul className="st-list">{rows.map(l => (
          <li key={l.id} className="clickable" onClick={() => go(`explorar/liga/${l.id}/${l.current_season}`)}><Logo src={l.logo} alt={l.name} /><span><b>{l.name}</b><small>{l.country} · temporada {l.current_season}</small></span></li>
        ))}</ul>}
        <div className="st-pill-selects">
          <select aria-label="Competición con partidos hoy" value="" onChange={e => { const l = todayLeagues.find(x => String(x.id) === e.target.value); if (l) go(`explorar/liga/${l.id}/${l.season}`); }}>
            <option value="">Liga con partidos hoy ({todayLeagues.length}) ▾</option>
            {[...new Set(todayLeagues.map(l => l.country ?? 'Internacional'))].map(country => (
              <optgroup key={country} label={country}>
                {todayLeagues.filter(l => (l.country ?? 'Internacional') === country).map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
              </optgroup>
            ))}
          </select>
        </div>
        <p className="st-hint c">Elige una competición del día o busca cualquier liga activa. Cada temporada se carga una vez y queda en caché.</p>
      </section>
    );
  }
  return <LeagueView leagueId={leagueId} season={season} currentSeason={currentSeason ?? season} />;
}

function LeagueView({ leagueId, season, currentSeason }: { leagueId: number; season: number; currentSeason: number }) {
  const keys = useMemo(() => [{ leagueId, season }], [leagueId, season]);
  const hist = useSavedHistories(keys);
  const h = hist.histories.get(`${leagueId}:${season}`);
  const matches = useMemo(() => h?.matches ?? [], [h]);
  const rates = useMemo(() => leagueMarketRates(matches), [matches]);
  const table = useMemo(() => standings(matches), [matches]);
  const avg = useMemo(() => averages(matches), [matches]);
  const dist = useMemo(() => scoreDistribution(matches), [matches]);
  const status = hist.status.get(`${leagueId}:${season}`);
  return (
    <>
      <header className="st-league-head">
        <Logo src={h?.logo} alt={h?.name ?? ''} size={40} />
        <div><h2>{h?.name ?? `Liga ${leagueId}`}</h2><small>{h?.country} · temporada {season}{h?.closed ? ' (cerrada)' : ''} · {matches.length} partidos finalizados{h?.fromCache ? ' · copia local' : ''}</small></div>
        <select value={season} onChange={e => go(`explorar/liga/${leagueId}/${e.target.value}`)}>
          {[0, 1, 2, 3, 4].map(d => <option key={d} value={currentSeason - d}>{currentSeason - d}{d === 0 ? ' (actual)' : ''}</option>)}
        </select>
        <button type="button" className="st-btn ghost sm" onClick={() => go('explorar/liga')}>Cambiar liga</button>
      </header>
      {status === 'loading' && <Loading label="Cargando temporada…" />}
      <MissingSeasons hist={hist} />
      {status === 'error' && <Notice kind="error">{hist.errors.get(`${leagueId}:${season}`)}</Notice>}
      {status === 'ready' && !matches.length && <Notice kind="info">El proveedor no devolvió partidos finalizados para esta temporada.</Notice>}
      {matches.length > 0 && (
        <>
          <div className="st-tiles">
            <div className="st-tile"><span>Partidos</span><b>{avg.n}</b><small>finalizados</small></div>
            <div className="st-tile"><span>Goles por partido</span><b>{num(avg.goals)}</b><small>FT</small></div>
            <div className="st-tile"><span>Goles al descanso</span><b>{num(avg.htGoals)}</b><small>n {avg.htN} con HT</small></div>
            <div className="st-tile"><span>1 · X · 2</span><b className="sm">{['home_win', 'draw', 'away_win'].map(id => pct(rates.find(r => r.market.id === id)?.rate)).join(' · ')}</b><small>frecuencia real</small></div>
          </div>
          <div className="st-grid-2">
            <section className="st-card">
              <h3>Mercados en la liga</h3>
              <table className="st-dtable"><thead><tr><th>Mercado</th><th>%</th><th>Aciertos</th><th>C. real</th></tr></thead>
                <tbody>{rates.map(r => <tr key={r.market.id}><td>{r.market.label}</td><td><span className={`st-pill ${tone(r.rate)}`}>{pct(r.rate)}</span></td><td>{r.hits}/{r.n}</td><td>{odd(r.rate ? 1 / r.rate : null)}</td></tr>)}</tbody></table>
            </section>
            <section className="st-card">
              <h3>Clasificación calculada</h3>
              <p className="st-hint">Calculada con los partidos finalizados de la temporada (no incluye sanciones ni criterios de desempate oficiales).</p>
              <table className="st-dtable">
                <thead><tr><th>#</th><th>Equipo</th><th>PJ</th><th>G</th><th>E</th><th>P</th><th>GF</th><th>GC</th><th>Pts</th></tr></thead>
                <tbody>{table.map((r, i) => <tr key={r.teamId}><td>{i + 1}</td><td><Logo src={r.logo} alt={r.name} size={14} /> {r.name}</td><td>{r.p}</td><td>{r.w}</td><td>{r.d}</td><td>{r.l}</td><td>{r.gf}</td><td>{r.ga}</td><td className="b">{r.pts}</td></tr>)}</tbody>
              </table>
              <h3>Goles por partido</h3>
              <Bars data={dist.totals.map(t => ({ label: t.goals === 6 ? '6+' : String(t.goals), value: t.count }))} />
              <div className="st-chips">{dist.scores.slice(0, 12).map(s => <span key={s.score} className="st-chip">{s.score} <b>{s.count}</b></span>)}</div>
            </section>
          </div>
          <Notice kind="info">“Siguiente gol por tramo de minutos” requiere los eventos de cada partido (una consulta por partido); no se calcula para no consumir cuota de forma masiva.</Notice>
        </>
      )}
    </>
  );
}
