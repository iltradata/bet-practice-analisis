import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Columns3, Filter, Plus, Save, SlidersHorizontal, Star, Ticket, Trash2, X } from 'lucide-react';
import { statusKind, type RealOdds } from '../../realApi';
import { cachedOdds, loadOdds, useFixtures, type StudioFixture } from '../data';
import { leagueCode, useAnalyses } from '../analysis';
import { MARKETS, MARKET_BY_ID, bookOddsFor, valuePct, type MarketEstimate } from '../engine';
import { uid, useStudio, type SortKey, type StatFilter } from '../store';
import { BetDialog, CountryStrip, TeamCell } from './shared';
import {
  DateNav, Empty, Loading, Logo, OTHER_STATUS, MarketPicker, Notice, Popover, dateKey, go, hour, odd, pct, signed, stamp, tone, type Route,
} from '../ui';

const SORTS: Record<SortKey, string> = { time: 'Hora', prob: 'Probabilidad (1ª columna)', value: 'Valor (1ª columna)', league: 'Competición' };

export function Coupon({ route }: { route: Route }) {
  const { settings, updateSettings, profile, profiles, presets, savePresets, favFixtures, toggleFavFixture, notify } = useStudio();
  const [date, setDate] = useState(route.query.get('date') ?? dateKey());
  const [refresh, setRefresh] = useState(0);
  const fx = useFixtures(date, refresh);
  const [country, setCountry] = useState<string | null>(route.query.get('country'));
  const [leagues, setLeagues] = useState<number[]>([]);
  const [search, setSearch] = useState('');
  const [hideFinished, setHideFinished] = useState(true);
  const [statFilters, setStatFilters] = useState<StatFilter[]>([]);
  const [minValue, setMinValue] = useState<number | null>(null);
  const [sort, setSort] = useState<SortKey>('time');
  const [page, setPage] = useState(0);
  const [panel, setPanel] = useState<'leagues' | 'markets' | 'stats' | 'presets' | null>(null);
  const [calcAll, setCalcAll] = useState(false);
  const [odds, setOdds] = useState<Map<number, RealOdds>>(new Map());
  const [oddsBusy, setOddsBusy] = useState(false);
  const [betFor, setBetFor] = useState<StudioFixture | null>(null);
  const [mobileFilters, setMobileFilters] = useState(false);
  const markets = settings.markets;

  useEffect(() => { setPage(0); }, [date, country, leagues, search, statFilters, minValue, sort, hideFinished]);
  useEffect(() => { setCalcAll(false); }, [date]);
  useEffect(() => {
    if (!mobileFilters) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMobileFilters(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileFilters]);

  const leagueList = useMemo(() => {
    const map = new Map<number, { id: number; name: string; country: string; flag: string | null; count: number }>();
    for (const f of fx.items) {
      if (f.league_id == null) continue;
      const l = map.get(f.league_id) ?? { id: f.league_id, name: f.competition, country: f.country ?? 'World', flag: f.country_flag ?? null, count: 0 };
      l.count++;
      map.set(f.league_id, l);
    }
    return [...map.values()].sort((a, b) => a.country.localeCompare(b.country) || a.name.localeCompare(b.name));
  }, [fx.items]);

  const base = useMemo(() => {
    const q = search.trim().toLowerCase();
    return fx.items.filter(f =>
      (!hideFinished || statusKind(f.status.short) !== 'finished') &&
      (!country || (f.country ?? 'World') === country) &&
      (!leagues.length || (f.league_id != null && leagues.includes(f.league_id))) &&
      (!q || `${f.home_team.name} ${f.away_team.name} ${f.competition} ${f.country}`.toLowerCase().includes(q)),
    ).sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  }, [fx.items, hideFinished, country, leagues, search]);

  const needAll = statFilters.length > 0 || sort === 'prob' || sort === 'value' || minValue != null;
  const pageSize = settings.pageSize;
  const scopeFixtures = useMemo(
    () => (needAll && calcAll ? base : base.slice(page * pageSize, page * pageSize + pageSize)),
    [needAll, calcAll, base, page, pageSize],
  );
  const filterMarkets = useMemo(() => [...new Set([...markets, ...statFilters.map(f => f.marketId)])], [markets, statFilters]);
  const { analyses, hist, keys } = useAnalyses(scopeFixtures, profile, filterMarkets);
  const allLeagueCount = useMemo(() => new Set(base.map(f => f.league_id).filter(Boolean)).size, [base]);
  const dayLeagueCount = useMemo(() => new Set(fx.items.map(f => f.league_id).filter(Boolean)).size, [fx.items]);

  useEffect(() => {
    const next = new Map<number, RealOdds>();
    for (const f of scopeFixtures) { const o = cachedOdds(f.id); if (o) next.set(f.id, o); }
    if (next.size) setOdds(prev => new Map([...prev, ...next]));
  }, [scopeFixtures]);

  const best = useCallback((fid: number, marketId: string) => bookOddsFor(odds.get(fid), MARKET_BY_ID.get(marketId)!)[0] ?? null, [odds]);

  const list = useMemo(() => {
    if (!(needAll && calcAll)) return scopeFixtures;
    const first = markets[0];
    const passes = (f: StudioFixture) => {
      const a = analyses.get(f.id);
      if (!a?.ready) return false;
      for (const sf of statFilters) {
        const e = a.estimates.get(sf.marketId);
        const v = sf.side === 'avg' ? e?.prob : sf.side === 'home' ? e?.home.rate : e?.away.rate;
        if (v == null || v * 100 < sf.min) return false;
      }
      if (minValue != null) {
        const e = a.estimates.get(first);
        const v = valuePct(best(f.id, first)?.odd, e?.prob ?? null);
        if (v == null || v < minValue) return false;
      }
      return true;
    };
    const rows = base.filter(passes);
    const key = (f: StudioFixture) => {
      const e = analyses.get(f.id)?.estimates.get(first);
      return sort === 'prob' ? -(e?.prob ?? -1) : sort === 'value' ? -(valuePct(best(f.id, first)?.odd, e?.prob ?? null) ?? -999) : 0;
    };
    if (sort === 'league') rows.sort((a, b) => a.competition.localeCompare(b.competition));
    else if (sort !== 'time') rows.sort((a, b) => key(a) - key(b));
    return rows;
  }, [needAll, calcAll, scopeFixtures, base, analyses, statFilters, minValue, markets, sort, best]);

  const shown = needAll && calcAll ? list.slice(page * pageSize, page * pageSize + pageSize) : list;
  const total = needAll && calcAll ? list.length : base.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));

  async function loadPageOdds() {
    setOddsBusy(true);
    let failed = 0;
    await Promise.all(shown.map(async f => {
      try {
        const o = await loadOdds(f.id);
        setOdds(prev => new Map(prev).set(f.id, o));
      } catch { failed++; }
    }));
    setOddsBusy(false);
    notify(failed ? `Cuotas cargadas con ${failed} errores (proveedor o límite).` : 'Cuotas de la página cargadas', failed ? 'error' : 'ok');
  }

  function savePreset(name: string) {
    if (!name.trim()) return;
    savePresets([...presets, { id: uid(), name: name.trim(), markets, leagues, statFilters, minValue, sort, createdAt: new Date().toISOString() }]);
    notify(`Preset “${name.trim()}” guardado`);
  }

  const favIds = useMemo(() => new Set(favFixtures.map(f => f.id)), [favFixtures]);
  const sidebar = (
    <aside className={`st-filters ${mobileFilters ? 'open' : ''}`}>
      <div className="st-filters-head"><b>Filtros</b><button type="button" className="st-icon st-only-mobile" onClick={() => setMobileFilters(false)} aria-label="Cerrar filtros"><X size={16} /></button></div>
      <div className="st-filter-menu">
        <button type="button" className={panel === 'leagues' ? 'on' : ''} onClick={() => setPanel(p => (p === 'leagues' ? null : 'leagues'))}>Ligas {leagues.length ? <em>{leagues.length}</em> : null}</button>
        <button type="button" className={panel === 'markets' ? 'on' : ''} onClick={() => setPanel(p => (p === 'markets' ? null : 'markets'))}>Mercados <em>{markets.length}</em></button>
        <button type="button" className={panel === 'stats' ? 'on' : ''} onClick={() => setPanel(p => (p === 'stats' ? null : 'stats'))}>Estadísticas {statFilters.length ? <em>{statFilters.length}</em> : null}</button>
        <button type="button" className={panel === 'presets' ? 'on' : ''} onClick={() => setPanel(p => (p === 'presets' ? null : 'presets'))}>Presets {presets.length ? <em>{presets.length}</em> : null}</button>
      </div>
      <label className="st-field">Ordenar
        <select value={sort} onChange={e => setSort(e.target.value as SortKey)}>{Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </label>
      <label className="st-field">Perfil de Cuota Real
        <select value={profile.id} onChange={e => updateSettings({ activeProfileId: e.target.value })}>{profiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      </label>
      <label className="st-field">Valor mínimo % (1ª columna)
        <input type="number" value={minValue ?? ''} placeholder="Sin filtro" onChange={e => setMinValue(e.target.value === '' ? null : Number(e.target.value))} />
      </label>
      <label className="st-check"><input type="checkbox" checked={hideFinished} onChange={e => setHideFinished(e.target.checked)} /> Ocultar finalizados</label>
      {(leagues.length > 0 || statFilters.length > 0 || country || minValue != null || search) && (
        <button type="button" className="st-btn ghost sm" onClick={() => { setLeagues([]); setStatFilters([]); setCountry(null); setMinValue(null); setSearch(''); }}>Limpiar filtros</button>
      )}
      <div className="st-active-filters">
        {statFilters.length === 0 ? <small className="st-hint">No has añadido filtros.</small> : statFilters.map(sf => (
          <span key={sf.id} className="st-chip on">{MARKET_BY_ID.get(sf.marketId)?.short} {sf.side === 'avg' ? 'media' : sf.side === 'home' ? 'local' : 'visit.'} ≥ {sf.min}%
            <button type="button" aria-label="Quitar filtro" onClick={() => setStatFilters(statFilters.filter(x => x.id !== sf.id))}><X size={11} /></button></span>
        ))}
      </div>

      <Popover open={panel === 'leagues'} onClose={() => setPanel(null)} className="st-pop-leagues">
        <LeaguePanel list={leagueList} selected={leagues} onChange={setLeagues} favorites={settings.favoriteLeagues}
          onFavorite={id => updateSettings({ favoriteLeagues: settings.favoriteLeagues.includes(id) ? settings.favoriteLeagues.filter(x => x !== id) : [...settings.favoriteLeagues, id] })} />
      </Popover>
      <Popover open={panel === 'markets'} onClose={() => setPanel(null)} className="st-pop-markets">
        <MarketPicker selected={markets} onChange={ids => updateSettings({ markets: ids })} onClose={() => setPanel(null)} />
      </Popover>
      <Popover open={panel === 'stats'} onClose={() => setPanel(null)}>
        <StatFilterForm onAdd={f => { setStatFilters([...statFilters, f]); setPanel(null); }} />
      </Popover>
      <Popover open={panel === 'presets'} onClose={() => setPanel(null)}>
        <PresetPanel onSave={savePreset} presets={presets} onLoad={p => {
          updateSettings({ markets: p.markets }); setLeagues(p.leagues); setStatFilters(p.statFilters); setMinValue(p.minValue); setSort(p.sort); setPanel(null);
          notify(`Preset “${p.name}” aplicado`);
        }} onDelete={id => savePresets(presets.filter(p => p.id !== id))} />
      </Popover>
    </aside>
  );

  return (
    <div className="st-coupon">
      {mobileFilters && <div className="st-scrim st-filter-scrim" onClick={() => setMobileFilters(false)} />}
      {sidebar}
      <section className="st-coupon-main">
        <div className="st-toolbar">
          <button type="button" className="st-btn ghost st-only-mobile" onClick={() => setMobileFilters(true)}><Filter size={14} /> Filtros</button>
          <DateNav value={date} onChange={d => { setDate(d); go(`prepartido?date=${d}`); }} />
          <label className="st-search"><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar equipo o liga" /></label>
          <button type="button" className="st-btn ghost" onClick={() => setRefresh(r => r + 1)}>Actualizar</button>
        </div>
        <CountryStrip compact fixtures={fx.items} active={country} onPick={c => setCountry(cur => (cur === c ? null : c))} />
        {fx.error && <Notice kind={fx.stale ? 'warn' : 'error'}>{fx.error}{fx.stale ? ` Mostrando COPIA GUARDADA (NO ACTUAL) de ${stamp(fx.updatedAt)}.` : ''}</Notice>}
        <div className="st-counter">
          Mostrando <b>{shown.length}</b> de <b>{total}</b> partidos en <b>{allLeagueCount}</b> ligas
          <small>(de un total de {fx.items.length} partidos en {dayLeagueCount} ligas en la fecha · actualizado {stamp(fx.updatedAt)})</small>
          <span className="st-hint"> · históricos {keys.length - hist.pending}/{keys.length}</span>
        </div>
        {needAll && !calcAll && (
          <Notice kind="info">
            Los filtros estadísticos, el valor mínimo y el orden por probabilidad necesitan los históricos de <b>{allLeagueCount}</b> ligas
            (hasta {allLeagueCount} consultas, con caché). <button type="button" className="st-btn primary sm" onClick={() => setCalcAll(true)}>Calcular todas</button>
          </Notice>
        )}
        <div className="st-coupon-actions">
          <button type="button" className="st-btn ghost sm" onClick={() => setPanel('markets')}><Columns3 size={13} /> Columnas</button>
          <button type="button" className="st-btn ghost sm" onClick={() => setPanel('stats')}><SlidersHorizontal size={13} /> Añadir filtro</button>
          <button type="button" className="st-btn ghost sm" disabled={oddsBusy || !shown.length} onClick={() => void loadPageOdds()}>{oddsBusy ? 'Cargando cuotas…' : `Cargar cuotas de la página (${shown.length})`}</button>
          <span className="st-hint">Cuota real = 1 / probabilidad ({profile.name}). Valor = cuota casa × probabilidad − 1.</span>
        </div>

        {fx.loading && !fx.items.length ? <Loading label="Cargando partidos…" /> : (
          <div className="st-table" role="table" style={{ '--cols': markets.length } as CSSProperties}>
            <div className="st-thead" role="row">
              <div className="st-th-match">Partido</div>
              {markets.map(id => (
                <div key={id} className="st-th-market">
                  <span>{MARKET_BY_ID.get(id)?.label}</span>
                  <button type="button" aria-label="Quitar columna" onClick={() => updateSettings({ markets: markets.filter(x => x !== id) })}><X size={10} /></button>
                </div>
              ))}
              <div className="st-th-actions" />
            </div>
            {shown.map(f => {
              const a = analyses.get(f.id);
              const kind = statusKind(f.status.short);
              return (
                <div key={f.id} className="st-tr" role="row">
                  <div className="st-match" onClick={() => go(`explorar/partido/${date}/${f.id}`)} role="button" tabIndex={0}
                    onKeyDown={e => e.key === 'Enter' && go(`explorar/partido/${date}/${f.id}`)}>
                    <div className="st-match-head">
                      <span className="st-league" title={`${f.country ?? ''} · ${f.competition}`}><Logo src={f.country_flag ?? f.league_logo} alt={f.country ?? ''} size={18} />{leagueCode(f.country, f.competition)}</span>
                      <span className={`st-time ${kind}`}>{kind === 'live' ? `${f.status.elapsed ?? ''}' ${f.goals.home}-${f.goals.away}` : kind === 'finished' ? `${f.goals.home}-${f.goals.away}` : OTHER_STATUS[f.status.short] ?? hour(f.date)}</span>
                    </div>
                    <TeamCell name={f.home_team.name} logo={f.home_team.logo} ppg={a?.homePpg ?? null} showPpg={settings.showPpg} />
                    <TeamCell name={f.away_team.name} logo={f.away_team.logo} ppg={a?.awayPpg ?? null} showPpg={settings.showPpg} />
                  </div>
                  {markets.map(id => <MarketCell key={id} e={a?.estimates.get(id)} ready={!!a?.ready} noLeague={f.league_id == null}
                    book={settings.showBook ? best(f.id, id) : null} showValue={settings.showValue} />)}
                  <div className="st-row-actions">
                    <button type="button" className={`st-icon ${favIds.has(f.id) ? 'fav' : ''}`} aria-label="Favorito" onClick={() => toggleFavFixture(f)}><Star size={15} /></button>
                    <button type="button" className="st-icon" aria-label="Registrar en Mis partidos" onClick={() => setBetFor(f)}><Ticket size={15} /></button>
                  </div>
                </div>
              );
            })}
            {!shown.length && !fx.loading && <Empty title="No hay partidos con estos filtros" text={needAll && calcAll && hist.pending ? 'Calculando históricos…' : undefined} />}
          </div>
        )}
        {pages > 1 && (
          <div className="st-pager">
            {Array.from({ length: pages }, (_, i) => i).filter(i => Math.abs(i - page) < 4 || i === 0 || i === pages - 1).map(i => (
              <button type="button" key={i} className={i === page ? 'on' : ''} onClick={() => setPage(i)}>{i + 1}</button>
            ))}
          </div>
        )}
      </section>
      {betFor && <BetDialog fixture={betFor} odds={odds.get(betFor.id) ?? null} defaultMarket={markets[0]} onClose={() => setBetFor(null)} />}
    </div>
  );
}

function MarketCell({ e, ready, book, showValue, noLeague }: { e?: MarketEstimate; ready: boolean; book: { bookmaker: string; odd: number } | null; showValue: boolean; noLeague: boolean }) {
  if (noLeague) return <div className="st-cell muted" title="El partido no trae liga/temporada">s/d</div>;
  if (!ready) return <div className="st-cell muted"><span className="st-skel" /></div>;
  if (!e || e.prob == null) {
    return <div className="st-cell muted" title={`Muestra insuficiente (local ${e?.home.n ?? 0}, visitante ${e?.away.n ?? 0})`}>—<small>n {e?.home.n ?? 0}/{e?.away.n ?? 0}</small></div>;
  }
  const value = valuePct(book?.odd, e.prob);
  return (
    <div className={`st-cell ${tone(e.prob)}`} title={`Local ${pct(e.home.rate)} (${e.home.hits}/${e.home.n}) · Visitante ${pct(e.away.rate)} (${e.away.hits}/${e.away.n})`}>
      <b>{pct(e.prob)}</b>
      <span className="st-real">CR {odd(e.fair)}</span>
      {book && <span className="st-book" title={book.bookmaker}>{odd(book.odd)}</span>}
      {book && showValue && <span className={`st-value ${value != null && value > 0 ? 'pos' : 'neg'}`}>{signed(value, 1, '%')}</span>}
    </div>
  );
}

function LeaguePanel({ list, selected, onChange, favorites, onFavorite }: {
  list: { id: number; name: string; country: string; flag: string | null; count: number }[];
  selected: number[]; onChange: (ids: number[]) => void; favorites: number[]; onFavorite: (id: number) => void;
}) {
  const [q, setQ] = useState('');
  const [onlyFav, setOnlyFav] = useState(false);
  const rows = list.filter(l => (!onlyFav || favorites.includes(l.id)) && `${l.country} ${l.name}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="st-panel-list">
      <div className="st-row">
        <label className="st-search"><input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar liga o país" /></label>
        <label className="st-check"><input type="checkbox" checked={onlyFav} onChange={e => setOnlyFav(e.target.checked)} /> Favoritas</label>
      </div>
      <div className="st-row"><button type="button" className="st-link" onClick={() => onChange(rows.map(r => r.id))}>Seleccionar visibles</button><button type="button" className="st-link" onClick={() => onChange([])}>Todas</button></div>
      <ul>
        {rows.map(l => (
          <li key={l.id}>
            <label className={selected.includes(l.id) ? 'on' : ''}>
              <input type="checkbox" checked={selected.includes(l.id)} onChange={() => onChange(selected.includes(l.id) ? selected.filter(x => x !== l.id) : [...selected, l.id])} />
              <span>{l.country} · {l.name}</span><em>{l.count}</em>
            </label>
            <button type="button" className={`st-icon ${favorites.includes(l.id) ? 'fav' : ''}`} aria-label="Liga favorita" onClick={() => onFavorite(l.id)}><Star size={12} /></button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function StatFilterForm({ onAdd }: { onAdd: (f: StatFilter) => void }) {
  const [marketId, setMarketId] = useState('over25');
  const [side, setSide] = useState<StatFilter['side']>('avg');
  const [min, setMin] = useState(60);
  return (
    <div className="st-form-grid one">
      <b>Nuevo filtro estadístico</b>
      <label>Mercado<select value={marketId} onChange={e => setMarketId(e.target.value)}>{MARKETS.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}</select></label>
      <label>Sobre<select value={side} onChange={e => setSide(e.target.value as StatFilter['side'])}>
        <option value="avg">Media de ambos (probabilidad)</option><option value="home">Muestra del local</option><option value="away">Muestra del visitante</option></select></label>
      <label>Mínimo %<input type="number" min={0} max={100} value={min} onChange={e => setMin(Number(e.target.value))} /></label>
      <button type="button" className="st-btn primary" onClick={() => onAdd({ id: uid(), marketId, side, min })}><Plus size={13} /> Añadir</button>
    </div>
  );
}

function PresetPanel({ presets, onSave, onLoad, onDelete }: {
  presets: ReturnType<typeof useStudio>['presets']; onSave: (name: string) => void;
  onLoad: (p: ReturnType<typeof useStudio>['presets'][number]) => void; onDelete: (id: string) => void;
}) {
  const [name, setName] = useState('');
  return (
    <div className="st-form-grid one">
      <b>Presets de Prepartido</b>
      <div className="st-row"><input value={name} onChange={e => setName(e.target.value)} placeholder="Nombre del preset" />
        <button type="button" className="st-btn primary sm" disabled={!name.trim()} onClick={() => { onSave(name); setName(''); }}><Save size={13} /> Guardar vista</button></div>
      {presets.length === 0 && <small className="st-hint">Aún no has guardado presets.</small>}
      <ul className="st-list">
        {presets.map(p => (
          <li key={p.id}><span><b>{p.name}</b><small>{p.markets.length} mercados · {p.statFilters.length} filtros · {p.leagues.length || 'todas las'} ligas</small></span>
            <button type="button" className="st-btn ghost sm" onClick={() => onLoad(p)}>Aplicar</button>
            <button type="button" className="st-icon" aria-label="Eliminar preset" onClick={() => onDelete(p.id)}><Trash2 size={13} /></button></li>
        ))}
      </ul>
    </div>
  );
}
