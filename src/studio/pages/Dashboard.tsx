import { useMemo, useState } from 'react';
import { BarChart3, CalendarDays, Compass, Gauge, Radio, Star } from 'lucide-react';
import { statusKind } from '../../realApi';
import { useFixtures, type StudioFixture } from '../data';
import { fixtureRef, useAnalyses } from '../analysis';
import { MARKET_BY_ID, STREAKS, currentStreak, type StreakDef } from '../engine';
import { useStudio } from '../store';
import { CountryStrip } from './shared';
import { DateNav, Empty, Logo, MissingSeasons, Notice, dateKey, go, hour, pct, odd, stamp, tone } from '../ui';

const TREND_MARKETS = ['over25', 'btts_yes', 'ht_over05', 'home_win', 'over15', 'away_win'];
const DEFAULT_LEAGUE_LIMIT = 12;

export function Dashboard() {
  const { profile, settings } = useStudio();
  const [date, setDate] = useState(dateKey());
  const [refresh, setRefresh] = useState(0);
  const fx = useFixtures(date, refresh);
  const [group, setGroup] = useState<StreakDef['group']>('FT');
  const [allLeagues, setAllLeagues] = useState(false);

  const upcoming = useMemo(() => fx.items.filter(f => statusKind(f.status.short) !== 'finished'), [fx.items]);
  const leagueOrder = useMemo(() => {
    const counts = new Map<number, number>();
    for (const f of upcoming) if (f.league_id != null) counts.set(f.league_id, (counts.get(f.league_id) ?? 0) + 1);
    const fav = new Set(settings.favoriteLeagues);
    return [...counts.entries()].sort((a, b) => Number(fav.has(b[0])) - Number(fav.has(a[0])) || b[1] - a[1]).map(([id]) => id);
  }, [upcoming, settings.favoriteLeagues]);
  const chosen = useMemo(() => new Set(allLeagues ? leagueOrder : leagueOrder.slice(0, DEFAULT_LEAGUE_LIMIT)), [allLeagues, leagueOrder]);
  const scoped = useMemo(() => upcoming.filter(f => f.league_id != null && chosen.has(f.league_id)), [upcoming, chosen]);
  const { analyses, indexFor, hist, keys } = useAnalyses(scoped, profile, TREND_MARKETS);

  const counts = useMemo(() => ({
    total: fx.items.length,
    leagues: new Set(fx.items.map(f => f.league_id ?? f.competition)).size,
    live: fx.items.filter(f => statusKind(f.status.short) === 'live').length,
    finished: fx.items.filter(f => statusKind(f.status.short) === 'finished').length,
  }), [fx.items]);

  const streakCards = useMemo(() => STREAKS.filter(s => s.group === group).map(def => {
    const rows: { fx: StudioFixture; team: string; logo: string | null; opponent: string; value: number }[] = [];
    for (const f of scoped) {
      const ref = fixtureRef(f);
      if (!ref || !analyses.get(f.id)?.ready) continue;
      for (const side of ['home', 'away'] as const) {
        const teamId = side === 'home' ? ref.homeId : ref.awayId;
        const value = currentStreak(indexFor(f), teamId, def.market, ref.t);
        if (value >= 2) {
          const team = side === 'home' ? f.home_team : f.away_team;
          const opp = side === 'home' ? f.away_team : f.home_team;
          rows.push({ fx: f, team: team.name, logo: team.logo, opponent: opp.name, value });
        }
      }
    }
    return { def, rows: rows.sort((a, b) => b.value - a.value).slice(0, 5) };
  }), [group, scoped, analyses, indexFor]);

  const trends = useMemo(() => TREND_MARKETS.map(id => {
    const rows = scoped.map(f => ({ f, e: analyses.get(f.id)?.estimates.get(id) }))
      .filter(r => r.e?.prob != null).sort((a, b) => (b.e!.prob as number) - (a.e!.prob as number)).slice(0, 5);
    return { market: MARKET_BY_ID.get(id)!, rows };
  }), [scoped, analyses]);

  const loaded = keys.length - hist.pending;
  return (
    <div className="st-page">
      <div className="st-toolbar">
        <DateNav value={date} onChange={setDate} />
        <button type="button" className="st-btn ghost" onClick={() => setRefresh(r => r + 1)}>Actualizar</button>
        <span className="st-hint">Actualizado {stamp(fx.updatedAt)}{fx.stale ? ' · COPIA GUARDADA (NO ACTUAL)' : ''}</span>
      </div>
      {fx.error && <Notice kind={fx.stale ? 'warn' : 'error'}>{fx.error}</Notice>}
      <MissingSeasons hist={hist} />

      <section className="st-section">
        <h2 className="st-h2">Partidos por país</h2>
        <CountryStrip fixtures={fx.items} onPick={country => go(`prepartido?date=${date}&country=${encodeURIComponent(country)}`)} />
      </section>

      <div className="st-tiles">
        <button type="button" className="st-tile" onClick={() => go(`prepartido?date=${date}`)}><span>Partidos</span><b>{counts.total}</b><small>{longLabel(date)}</small></button>
        <div className="st-tile"><span>Competiciones</span><b>{counts.leagues}</b><small>con partidos en la fecha</small></div>
        <button type="button" className="st-tile live" onClick={() => go('en-vivo')}><span>En vivo</span><b>{counts.live}</b><small>marcador real</small></button>
        <div className="st-tile"><span>Finalizados</span><b>{counts.finished}</b><small>en la fecha</small></div>
      </div>

      <div className="st-quick">
        {[['prepartido', 'Prepartido', CalendarDays], ['explorar', 'Explorador', Compass], ['cuota-real', 'Cuota Justa', Gauge], ['en-vivo', 'En vivo', Radio], ['backtesting', 'Backtesting', BarChart3], ['favoritos', 'Favoritos', Star]].map(([id, label, Icon]) => {
          const I = Icon as typeof Star;
          return <button type="button" key={id as string} onClick={() => go(id as string)}><I size={16} />{label as string}</button>;
        })}
      </div>

      <section className="st-section">
        <div className="st-row between">
          <h2 className="st-h2">Rachas del día</h2>
          <div className="st-seg">
            {(['FT', 'HT', 'Otros'] as const).map(g => <button type="button" key={g} className={group === g ? 'on' : ''} onClick={() => setGroup(g)}>{g}</button>)}
          </div>
        </div>
        <p className="st-hint">
          Rachas vigentes de los equipos que juegan en la fecha, calculadas con partidos finalizados de su liga (temporadas del perfil “{profile.name}”).
          Ligas analizadas: {chosen.size} de {leagueOrder.length} · históricos {loaded}/{keys.length}.
          {!allLeagues && leagueOrder.length > DEFAULT_LEAGUE_LIMIT && (
            <button type="button" className="st-link" onClick={() => setAllLeagues(true)}>Analizar las {leagueOrder.length} ligas ({leagueOrder.length - DEFAULT_LEAGUE_LIMIT} consultas más)</button>
          )}
        </p>
        <div className="st-cards">
          {streakCards.map(({ def, rows }) => (
            <article key={def.id} className="st-card">
              <h3>{def.label}</h3>
              {rows.length ? (
                <ol className="st-rank">
                  {rows.map(r => (
                    <li key={`${r.fx.id}-${r.team}`} onClick={() => go(`explorar/partido/${date}/${r.fx.id}`)}>
                      <Logo src={r.logo} alt={r.team} /><span><b>{r.team}</b><small>vs {r.opponent} · {hour(r.fx.date)}</small></span><em>{r.value}</em>
                    </li>
                  ))}
                </ol>
              ) : <Empty title={hist.pending ? 'Calculando…' : 'Sin rachas ≥ 2'} />}
            </article>
          ))}
        </div>
      </section>

      <section className="st-section">
        <h2 className="st-h2">Tendencias · mayores probabilidades</h2>
        <div className="st-cards">
          {trends.map(({ market, rows }) => (
            <article key={market.id} className="st-card">
              <h3>{market.label}</h3>
              {rows.length ? (
                <ol className="st-rank">
                  {rows.map(({ f, e }) => (
                    <li key={f.id} onClick={() => go(`explorar/partido/${date}/${f.id}`)}>
                      <span><b>{f.home_team.name} – {f.away_team.name}</b><small>{f.competition} · {hour(f.date)} · n {e!.home.n}/{e!.away.n}</small></span>
                      <em className={`st-pill ${tone(e!.prob)}`}>{pct(e!.prob)}<small>{odd(e!.fair)}</small></em>
                    </li>
                  ))}
                </ol>
              ) : <Empty title={hist.pending ? 'Calculando…' : 'Sin datos suficientes'} />}
            </article>
          ))}
        </div>
      </section>
      {!fx.loading && !fx.items.length && !fx.error && <Empty title="No hay partidos en esta fecha" />}
    </div>
  );
}

function longLabel(key: string) {
  return key === dateKey() ? 'hoy' : key;
}
