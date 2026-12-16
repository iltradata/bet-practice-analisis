import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, AlertTriangle, Heart, RefreshCw, Search } from 'lucide-react';
import type { Bet, Page } from '../domain';
import {
  bestOdd,
  formatBogota,
  HT_OVER05_LABEL,
  HT_OVER05_MARKET,
  htSampleFromAnalysis,
  marketNames,
  REAL_API_BASE,
  RealApiError,
  realApi,
  statusKind,
  valuePercent,
  type RealAnalysis,
  type RealFixture,
  type RealFixtureStats,
  type RealOdds,
} from '../realApi';
import { getValue, safeSetValue } from '../storage';

type Loadable<T> = { status: 'idle' | 'loading' | 'ok' | 'error'; data?: T; error?: string; at?: string };
type SavedFixtures = { date: string; items: RealFixture[]; updatedAt: string };

type Props = {
  page: Page;
  date: string;
  search: string;
  setSearch: (v: string) => void;
  league: string;
  setLeague: (v: string) => void;
  onTrack: (bet: Bet) => void;
  notify: (msg: string, kind?: 'info' | 'error') => void;
};

const LIVE_REFRESH_SECONDS = 90;
const LIVE_AUTO_MAX_MINUTES = 15;

function errorText(err: unknown): string {
  if (err instanceof RealApiError) {
    if (err.kind === 'connection') return 'Sin conexión con el backend de datos reales. No se muestran datos ficticios en su lugar.';
    if (err.kind === 'rate_limit') return `${err.message}${err.retryAfter ? ` Reintenta en ${err.retryAfter} s.` : ''}`;
    return err.message;
  }
  return err instanceof Error ? err.message : 'Error desconocido';
}

export function SourceBadge({ kind, at }: { kind: 'real' | 'unavailable' | 'saved'; at?: string }) {
  const label = kind === 'real' ? 'DATOS REALES' : kind === 'saved' ? 'COPIA GUARDADA (NO ACTUAL)' : 'DATOS NO DISPONIBLES';
  return (
    <span className={`source-badge ${kind}`}>
      <i /> {label}
      {at && <small> · Última actualización {formatBogota(at, { dateStyle: 'short', timeStyle: 'short' })}</small>}
    </span>
  );
}

export function RealDataView({ page, date, search, setSearch, league, setLeague, onTrack, notify }: Props) {
  const [fixtures, setFixtures] = useState<Loadable<RealFixture[]>>({ status: 'idle' });
  const [saved, setSaved] = useState<SavedFixtures | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [favorites, setFavorites] = useState<RealFixture[]>([]);
  const [analysis, setAnalysis] = useState<Record<number, Loadable<RealAnalysis>>>({});
  const [odds, setOdds] = useState<Record<number, Loadable<RealOdds>>>({});
  const [stats, setStats] = useState<Record<number, Loadable<RealFixtureStats>>>({});
  const [oddsMarket, setOddsMarket] = useState(HT_OVER05_MARKET);
  const [stake, setStake] = useState(1);
  const [liveAuto, setLiveAuto] = useState(false);
  const autoUntil = useRef(0);
  const inflight = useRef(new Set<string>());

  // Favoritos reales persistidos localmente (instantánea del partido, sin consultas adicionales).
  useEffect(() => {
    void getValue('favorites', 'realFixtures', [] as RealFixture[]).then(v => setFavorites(Array.isArray(v) ? v : []));
  }, []);

  const loadFixtures = useCallback(
    async (signal?: AbortSignal) => {
      setFixtures(prev => ({ ...prev, status: 'loading' }));
      try {
        const res = await realApi.fixtures(date, signal);
        setFixtures({ status: 'ok', data: res.items, at: res.updated_at });
        const snapshot: SavedFixtures = { date, items: res.items, updatedAt: res.updated_at };
        void safeSetValue('cache', `real-fixtures-${date}`, snapshot);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setFixtures({ status: 'error', error: errorText(err) });
        const copy = await getValue('cache', `real-fixtures-${date}`, null as SavedFixtures | null);
        setSaved(copy && Array.isArray(copy.items) ? copy : null);
      }
    },
    [date],
  );

  // Una sola consulta por fecha (el backend además cachea 60 s); nada por renderizado.
  useEffect(() => {
    setSaved(null);
    const controller = new AbortController();
    void loadFixtures(controller.signal);
    return () => controller.abort();
  }, [loadFixtures]);

  // En vivo: actualización opcional cada 90 s, se detiene sola a los 15 min o al salir de la página.
  useEffect(() => {
    if (page !== 'En vivo' || !liveAuto) return;
    autoUntil.current = Date.now() + LIVE_AUTO_MAX_MINUTES * 60_000;
    const timer = window.setInterval(() => {
      if (Date.now() > autoUntil.current || document.hidden) {
        if (Date.now() > autoUntil.current) setLiveAuto(false);
        return;
      }
      void loadFixtures();
    }, LIVE_REFRESH_SECONDS * 1000);
    return () => window.clearInterval(timer);
  }, [page, liveAuto, loadFixtures]);

  const fetchOnce = useCallback(
    async <T,>(
      kind: string,
      id: number,
      current: Loadable<T> | undefined,
      setter: (fn: (prev: Record<number, Loadable<T>>) => Record<number, Loadable<T>>) => void,
      fn: (id: number) => Promise<T>,
      force = false,
    ) => {
      const key = `${kind}-${id}`;
      if (inflight.current.has(key) || (!force && current?.status === 'ok')) return;
      inflight.current.add(key);
      setter(prev => ({ ...prev, [id]: { ...prev[id], status: 'loading' } }));
      try {
        const data = await fn(id);
        setter(prev => ({ ...prev, [id]: { status: 'ok', data, at: new Date().toISOString() } }));
      } catch (err) {
        setter(prev => ({ ...prev, [id]: { status: 'error', error: errorText(err) } }));
      } finally {
        inflight.current.delete(key);
      }
    },
    [],
  );

  const loadAnalysis = (id: number, force = false) => void fetchOnce('analysis', id, analysis[id], setAnalysis, i => realApi.analysis(i), force);
  const loadOdds = (id: number, force = false) => void fetchOnce('odds', id, odds[id], setOdds, i => realApi.odds(i), force);
  const loadStats = (id: number, force = false) => void fetchOnce('stats', id, stats[id], setStats, i => realApi.stats(i), force);

  const showingSaved = fixtures.status === 'error' && saved;
  const allItems = useMemo(
    () => (page === 'Favoritos' ? favorites : fixtures.data ?? (showingSaved ? saved!.items : [])),
    [page, favorites, fixtures.data, showingSaved, saved],
  );
  const leagues = useMemo(() => [...new Set(allItems.map(f => f.competition))].sort(), [allItems]);
  const items = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems
      .filter(f => (page === 'En vivo' ? statusKind(f.status.short) === 'live' : true))
      .filter(f => league === 'Todas' || f.competition === league)
      .filter(f => !q || `${f.home_team.name} ${f.away_team.name} ${f.competition} ${f.country ?? ''}`.toLowerCase().includes(q))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [allItems, page, league, search]);
  const selected = items.find(f => f.id === selectedId) ?? allItems.find(f => f.id === selectedId) ?? null;

  async function toggleFavorite(f: RealFixture) {
    const exists = favorites.some(x => x.id === f.id);
    const next = exists ? favorites.filter(x => x.id !== f.id) : [...favorites, f];
    setFavorites(next);
    const r = await safeSetValue('favorites', 'realFixtures', next);
    notify(r.ok ? (exists ? 'Quitado de favoritos' : 'Agregado a favoritos') : r.error ?? 'No se pudo guardar', r.ok ? 'info' : 'error');
  }

  function track(f: RealFixture, market: string, label: string, bookmaker: string, odd: number) {
    onTrack({
      fixtureId: f.id,
      marketId: `real:${market}:${label}`,
      marketLabel: `${market} · ${label} (datos reales)`,
      home: f.home_team.name,
      away: f.away_team.name,
      league: f.competition,
      country: f.country ?? '',
      kickoff: f.date,
      bookmaker,
      odds: odd,
      stake: stake > 0 ? stake : 1,
      createdAt: new Date().toISOString(),
      status: 'pending',
      source: 'real',
    });
  }

  const headerBadge =
    page === 'Favoritos' ? (
      <SourceBadge kind="real" />
    ) : fixtures.status === 'ok' ? (
      <SourceBadge kind="real" at={fixtures.at} />
    ) : showingSaved ? (
      <SourceBadge kind="saved" at={saved!.updatedAt} />
    ) : fixtures.status === 'error' ? (
      <SourceBadge kind="unavailable" />
    ) : null;

  const needsSelection = page === 'Mercados' || page === 'Cuotas' || page === 'Estadísticas';

  return (
    <div className="real-view">
      <section className="panel real-toolbar">
        <div className="real-toolbar-row">
          {headerBadge}
          <span className="muted">Fuente: backend ILTRA DATA → API-Football · {REAL_API_BASE.replace(/^https?:\/\//, '')}</span>
        </div>
        <div className="filters">
          <label className="searchbox">
            <Search size={14} />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar equipo, liga o país" />
          </label>
          <select value={league} onChange={e => setLeague(e.target.value)} aria-label="Competición">
            <option value="Todas">Todas las competiciones</option>
            {leagues.map(l => (
              <option key={l}>{l}</option>
            ))}
          </select>
          {page !== 'Favoritos' && (
            <button type="button" className="btn secondary" onClick={() => void loadFixtures()} disabled={fixtures.status === 'loading'}>
              <RefreshCw size={14} /> {fixtures.status === 'loading' ? 'Consultando…' : 'Actualizar'}
            </button>
          )}
          {page === 'En vivo' && (
            <label className="min-value" title={`Actualiza cada ${LIVE_REFRESH_SECONDS} s durante ${LIVE_AUTO_MAX_MINUTES} min como máximo`}>
              <input type="checkbox" checked={liveAuto} onChange={e => setLiveAuto(e.target.checked)} /> Auto {LIVE_REFRESH_SECONDS}s
            </label>
          )}
        </div>
        {fixtures.status === 'error' && page !== 'Favoritos' && (
          <p className="form-error">
            <AlertTriangle size={13} /> {fixtures.error}
          </p>
        )}
        {page === 'En vivo' && (
          <p className="muted">
            Estado, minuto y marcador reales del listado diario del proveedor (caché del backend de 60 s). No incluye xG ni tiros en vivo: esos
            filtros solo existen en el modo demostración.
          </p>
        )}
      </section>

      <div className={`real-layout ${selected ? 'with-detail' : ''}`}>
        <section className="table-wrap">
          <div className="table-head">
            <div>
              <h2>{page === 'Favoritos' ? 'Partidos favoritos (reales)' : page === 'En vivo' ? 'Partidos en juego' : 'Agenda del día'}</h2>
              <span>
                {items.length} partidos {needsSelection && '· selecciona uno para ver el detalle'}
                {page === 'Favoritos' && ' · estado y marcador guardados al marcar el favorito (no actualizados)'}
              </span>
            </div>
          </div>
          <div className="table-scroll">
            <table className="real-table">
              <thead>
                <tr>
                  <th>HORA</th>
                  <th>PARTIDO</th>
                  <th>COMPETICIÓN</th>
                  <th>ESTADO</th>
                  <th>MARCADOR</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map(f => {
                  const kind = statusKind(f.status.short);
                  const fav = favorites.some(x => x.id === f.id);
                  return (
                    <tr key={f.id} className={selectedId === f.id ? 'selected-row' : ''} onClick={() => setSelectedId(f.id)}>
                      <td className="time">
                        {kind === 'live' && <i className="live-dot" />}
                        {formatBogota(f.date)}
                      </td>
                      <td>
                        <div className="teams">
                          <b>
                            {f.home_team.name} <span>vs</span> {f.away_team.name}
                          </b>
                        </div>
                      </td>
                      <td>
                        <div className="teams">
                          <b>{f.competition}</b>
                          <small>{f.country ?? '—'}</small>
                        </div>
                      </td>
                      <td>
                        {kind === 'live' ? <span className="red-text">{f.status.elapsed ?? '—'}′ {f.status.short}</span> : f.status.long}
                      </td>
                      <td>{f.goals.home === null || f.goals.away === null ? '—' : `${f.goals.home} - ${f.goals.away}`}</td>
                      <td>
                        <button
                          type="button"
                          className={`icon star-button ${fav ? 'is-fav' : ''}`}
                          aria-label={fav ? 'Quitar de favoritos' : 'Agregar a favoritos'}
                          onClick={e => {
                            e.stopPropagation();
                            void toggleFavorite(f);
                          }}
                        >
                          <Heart size={15} fill={fav ? 'currentColor' : 'none'} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!items.length && (
              <div className="empty">
                <Activity size={22} />
                <b>
                  {fixtures.status === 'loading'
                    ? 'Consultando partidos reales…'
                    : page === 'Favoritos'
                      ? 'Aún no hay favoritos reales'
                      : page === 'En vivo'
                        ? 'No hay partidos en juego en este momento para la fecha elegida'
                        : fixtures.status === 'error'
                          ? 'Datos no disponibles'
                          : 'No hay partidos para esta fecha o filtros'}
                </b>
              </div>
            )}
          </div>
        </section>

        {selected && (
          <section className="panel real-detail">
            <div className="panel-title">
              <div>
                <h2>
                  {selected.home_team.name} vs {selected.away_team.name}
                </h2>
                <p>
                  {selected.competition} · {formatBogota(selected.date, { dateStyle: 'medium', timeStyle: 'short' })} (Bogotá)
                </p>
              </div>
            </div>

            {(page === 'Mercados' || page === 'Pre partido' || page === 'Favoritos' || page === 'En vivo') && (
              <MarketBlock
                analysis={analysis[selected.id]}
                odds={odds[selected.id]}
                onLoad={() => {
                  loadAnalysis(selected.id);
                  loadOdds(selected.id);
                }}
                onTrack={(bk, odd) => track(selected, HT_OVER05_MARKET, HT_OVER05_LABEL, bk, odd)}
                stake={stake}
                setStake={setStake}
              />
            )}

            {page === 'Cuotas' && (
              <OddsBlock
                odds={odds[selected.id]}
                market={oddsMarket}
                setMarket={setOddsMarket}
                onLoad={force => loadOdds(selected.id, force)}
                onTrack={(m, l, bk, odd) => track(selected, m, l, bk, odd)}
                stake={stake}
                setStake={setStake}
              />
            )}

            {page === 'Estadísticas' && <StatsBlock stats={stats[selected.id]} onLoad={force => loadStats(selected.id, force)} />}
          </section>
        )}
      </div>
    </div>
  );
}

function StakeInput({ stake, setStake }: { stake: number; setStake: (v: number) => void }) {
  return (
    <label className="min-value">
      Stake <input type="number" min={0.1} step={0.1} value={stake} onChange={e => setStake(Number(e.target.value))} />
    </label>
  );
}

function MarketBlock({
  analysis,
  odds,
  onLoad,
  onTrack,
  stake,
  setStake,
}: {
  analysis?: Loadable<RealAnalysis>;
  odds?: Loadable<RealOdds>;
  onLoad: () => void;
  onTrack: (bookmaker: string, odd: number) => void;
  stake: number;
  setStake: (v: number) => void;
}) {
  const a = analysis?.data;
  const sample = a ? htSampleFromAnalysis(a) : null;
  const best = bestOdd(odds?.data ?? null, HT_OVER05_MARKET, HT_OVER05_LABEL);
  const value = valuePercent(best?.odd ?? null, sample?.fair ?? null);
  return (
    <div className="real-block">
      <h3>Mercados</h3>
      {!analysis && (
        <button type="button" className="btn primary" onClick={onLoad}>
          Calcular con datos reales (consulta el backend)
        </button>
      )}
      {analysis?.status === 'loading' && <p className="muted">Consultando historial real…</p>}
      {analysis?.status === 'error' && (
        <p className="form-error">
          {analysis.error} <SourceBadge kind="unavailable" />
        </p>
      )}
      {a && sample && (
        <>
          <SourceBadge kind="real" at={analysis!.at} />
          <table className="mini-table">
            <thead>
              <tr>
                <th>MERCADO</th>
                <th>MUESTRA</th>
                <th>FRECUENCIA</th>
                <th>CUOTA JUSTA</th>
                <th>MEJOR CUOTA</th>
                <th>VALOR</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  Más de 0,5 goles HT
                </td>
                <td>{sample.n ? `${sample.hits}/${sample.n}` : '—'}</td>
                <td>{sample.rate === null ? 'No disponible' : `${(sample.rate * 100).toFixed(1)}%`}</td>
                <td>{sample.fair ?? 'No estimable'}</td>
                <td>{best ? `${best.odd.toFixed(2)} · ${best.bookmaker}` : odds?.status === 'loading' ? '…' : 'No disponible'}</td>
                <td>{value === null ? '—' : <span className={`value ${value >= 0 ? 'positive' : 'negative'}`}>{value > 0 ? '+' : ''}{value}%</span>}</td>
              </tr>
              <tr className="unavailable-row">
                <td colSpan={6}>
                  Otros mercados (1X2, BTTS, más de 1,5/2,5, córners, tarjetas): <b>datos no disponibles</b> — el backend solo calcula muestra
                  histórica real para Más de 0,5 HT. Sus cuotas justas pueden verse en Cuotas.
                </td>
              </tr>
            </tbody>
          </table>
          <p className="muted">
            Muestra deduplicada por partido de los siete indicadores del Escáner. Estado: {a.data_status}
            {a.historical_warning ? ` · ${a.historical_warning}` : ''}
          </p>
          <details>
            <summary>Siete indicadores (promedio descriptivo {a.descriptive_average ?? '—'}%)</summary>
            <ul className="indicator-list">
              {a.indicators.map(i => (
                <li key={i.key}>
                  {i.label}: {i.percentage === null ? 'sin datos' : `${i.percentage}%`} · {i.hits}/{i.sample_size}
                  {i.sample_size < i.requested_size && <em> (muestra parcial de {i.requested_size})</em>}
                </li>
              ))}
            </ul>
          </details>
          {best && (
            <div className="track-inline">
              <StakeInput stake={stake} setStake={setStake} />
              <button type="button" className="btn secondary" onClick={() => onTrack(best.bookmaker, best.odd)}>
                Registrar en Mis partidos ({best.odd.toFixed(2)})
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function OddsBlock({
  odds,
  market,
  setMarket,
  onLoad,
  onTrack,
  stake,
  setStake,
}: {
  odds?: Loadable<RealOdds>;
  market: string;
  setMarket: (m: string) => void;
  onLoad: (force: boolean) => void;
  onTrack: (market: string, label: string, bookmaker: string, odd: number) => void;
  stake: number;
  setStake: (v: number) => void;
}) {
  const data = odds?.data ?? null;
  const names = marketNames(data);
  const rows = (data?.bookmakers ?? [])
    .map(b => ({ name: b.name, market: b.markets.find(m => m.name === market) }))
    .filter(r => r.market);
  const labels = [...new Set(rows.flatMap(r => r.market!.values.map(v => v.label)))].sort((x, y) => {
    const nx = parseFloat(x.replace(/[^0-9.]/g, '')), ny = parseFloat(y.replace(/[^0-9.]/g, ''));
    return Number.isFinite(nx) && Number.isFinite(ny) && nx !== ny ? nx - ny : x.localeCompare(y);
  });
  return (
    <div className="real-block">
      <h3>Cuotas del proveedor</h3>
      {!odds && (
        <button type="button" className="btn primary" onClick={() => onLoad(false)}>
          Cargar cuotas justas
        </button>
      )}
      {odds?.status === 'loading' && <p className="muted">Consultando cuotas…</p>}
      {odds?.status === 'error' && <p className="form-error">{odds.error}</p>}
      {data && (
        <>
          <div className="real-toolbar-row">
            {data.bookmakers.length ? <SourceBadge kind="real" at={odds!.at} /> : <SourceBadge kind="unavailable" />}
            {data.provider_updated_at && <span className="muted">Proveedor: {formatBogota(data.provider_updated_at, { dateStyle: 'short', timeStyle: 'short' })}</span>}
          </div>
          {!data.bookmakers.length ? (
            <p className="muted">El proveedor no publica cuotas para este partido (respuesta vacía válida).</p>
          ) : (
            <>
              <div className="market-filter-inline">
                <select value={market} onChange={e => setMarket(e.target.value)} aria-label="Mercado">
                  {!names.includes(market) && <option value={market}>{market} (no disponible)</option>}
                  {names.map(n => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
                <StakeInput stake={stake} setStake={setStake} />
              </div>
              {!rows.length ? (
                <p className="muted">Mercado no disponible para este partido.</p>
              ) : (
                <div className="table-scroll">
                  <table className="mini-table">
                    <thead>
                      <tr>
                        <th>CASA</th>
                        {labels.map(l => (
                          <th key={l}>{l}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map(r => (
                        <tr key={r.name}>
                          <td>{r.name}</td>
                          {labels.map(l => {
                            const v = r.market!.values.find(x => x.label === l);
                            return (
                              <td key={l}>
                                {v ? (
                                  <button type="button" className="odd-btn" title="Registrar en Mis partidos" onClick={() => onTrack(market, l, r.name, v.odd)}>
                                    {v.odd.toFixed(2)}
                                  </button>
                                ) : (
                                  '—'
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

function StatsBlock({ stats, onLoad }: { stats?: Loadable<RealFixtureStats>; onLoad: (force: boolean) => void }) {
  const data = stats?.data;
  return (
    <div className="real-block">
      <h3>Estadísticas reales (HT)</h3>
      {!stats && (
        <button type="button" className="btn primary" onClick={() => onLoad(false)}>
          Cargar estadísticas reales
        </button>
      )}
      {stats?.status === 'loading' && <p className="muted">Consultando estadísticas…</p>}
      {stats?.status === 'error' && <p className="form-error">{stats.error}</p>}
      {data && (
        <>
          <SourceBadge kind="real" at={stats!.at} />
          <table className="mini-table">
            <thead>
              <tr>
                <th>EQUIPO</th>
                <th>MUESTRA</th>
                <th>% GOL HT</th>
                <th>RACHA</th>
                <th>GOLES HT PROM.</th>
                <th>GOLES TOTALES PROM.</th>
                <th>ÚLTIMOS 10 HT</th>
              </tr>
            </thead>
            <tbody>
              {data.teams.map(t => (
                <tr key={t.team_id}>
                  <td>
                    {t.team_name}
                    {t.warning && <small className="muted"> {t.warning}</small>}
                  </td>
                  <td>
                    {t.sample_size} {t.missing_ht ? <small className="muted">({t.missing_ht} sin HT)</small> : null}
                  </td>
                  <td>{t.goals_ht_percentage === null ? 'No disponible' : `${t.goals_ht_percentage}%`}</td>
                  <td>
                    {t.current_streak_type === 'unavailable'
                      ? '—'
                      : `${t.current_streak} ${t.current_streak_type === 'with_goal' ? 'con gol' : 'sin gol'}`}
                  </td>
                  <td>{t.average_ht_goals ?? '—'}</td>
                  <td>{t.average_total_goals ?? '—'}</td>
                  <td className="ht-dots">
                    {t.last_10_ht.map((v, i) => (
                      <i key={i} className={v === null ? 'na' : v ? 'yes' : 'no'} title={v === null ? 'Sin dato' : v ? 'Con gol HT' : 'Sin gol HT'} />
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
