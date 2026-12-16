import { useEffect, useMemo, useState } from 'react';
import { Copy, Play, Plus, Save, Trash2, X } from 'lucide-react';
import { loadLeagues, useFixtures, useSavedHistories, type LeagueInfo } from '../data';
import {
  EMPTY_FILTERS, MARKETS, MARKET_BY_ID, SAMPLE_LABELS, runBacktest, seasonsFor,
  type BacktestFilters, type BacktestResult, type BacktestSystem,
} from '../engine';
import { uid, useStudio } from '../store';
import { Empty, LineChart, Loading, Logo, MissingSeasons, Notice, dateKey, num, odd, pct, shortDate, signed } from '../ui';

const newSystem = (profile: BacktestSystem['profile']): BacktestSystem => ({
  id: uid(), name: 'Nuevo sistema', comments: '', leagues: [], seasons: [], marketId: 'over25', profile,
  filters: { ...EMPTY_FILTERS }, stake: 1, fixedOdd: 1.9, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
});

export function Backtesting() {
  const { systems, saveSystems, profile, profiles, notify } = useStudio();
  const [sys, setSys] = useState<BacktestSystem>(() => systems[0] ?? newSystem(profile));
  const [runKey, setRunKey] = useState<BacktestSystem | null>(null);
  const saved = systems.some(s => s.id === sys.id);
  const set = (patch: Partial<BacktestSystem>) => setSys(s => ({ ...s, ...patch }));
  const setF = (patch: Partial<BacktestFilters>) => setSys(s => ({ ...s, filters: { ...s.filters, ...patch } }));

  function save() {
    const next = { ...sys, updatedAt: new Date().toISOString() };
    saveSystems(saved ? systems.map(s => (s.id === sys.id ? next : s)) : [...systems, next]);
    setSys(next);
    notify(`Sistema “${sys.name}” guardado`);
  }

  return (
    <div className="st-page st-bt">
      <aside className="st-card st-systems">
        <div className="st-row between"><h3>Sistemas</h3><button type="button" className="st-btn ghost sm" onClick={() => { setSys(newSystem(profile)); setRunKey(null); }}><Plus size={13} /> Nuevo</button></div>
        {systems.length === 0 && <small className="st-hint">Aún no hay sistemas guardados.</small>}
        <ul className="st-list">{systems.map(s => (
          <li key={s.id} className={`clickable ${s.id === sys.id ? 'on' : ''}`} onClick={() => { setSys(s); setRunKey(null); }}>
            <span><b>{s.name}</b><small>{MARKET_BY_ID.get(s.marketId)?.label} · {s.leagues.length} ligas · {s.seasons.join(', ')}</small></span>
          </li>
        ))}</ul>
      </aside>

      <section className="st-bt-main">
        <div className="st-card">
          <div className="st-row between wrap">
            <h3>Constructor de sistemas</h3>
            <div className="st-row">
              <button type="button" className="st-btn primary" disabled={!sys.leagues.length || !sys.seasons.length} onClick={() => setRunKey({ ...sys })}><Play size={13} /> Ejecutar backtest</button>
              <button type="button" className="st-btn ghost" onClick={save}><Save size={13} /> Guardar</button>
              <button type="button" className="st-btn ghost" onClick={() => setSys({ ...sys, id: uid(), name: `${sys.name} (copia)`, createdAt: new Date().toISOString() })}><Copy size={13} /> Duplicar</button>
              {saved && <button type="button" className="st-btn danger" onClick={() => { saveSystems(systems.filter(s => s.id !== sys.id)); setSys(newSystem(profile)); setRunKey(null); }}><Trash2 size={13} /> Eliminar</button>}
            </div>
          </div>
          <div className="st-form-grid">
            <label>Nombre<input value={sys.name} onChange={e => set({ name: e.target.value })} /></label>
            <label>Mercado<select value={sys.marketId} onChange={e => set({ marketId: e.target.value })}>{MARKETS.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}</select></label>
            <label>Perfil de muestras
              <select value="" onChange={e => { const p = profiles.find(x => x.id === e.target.value); if (p) set({ profile: { ...p } }); }}>
                <option value="">{sys.profile.name} · {SAMPLE_LABELS[sys.profile.sample]}</option>
                {profiles.map(p => <option key={p.id} value={p.id}>Usar “{p.name}”</option>)}
              </select>
            </label>
            <label>Importe por selección<input type="number" min={0.01} step={0.5} value={sys.stake} onChange={e => set({ stake: Math.max(0.01, Number(e.target.value) || 1) })} /></label>
            <label>Cuota fija de liquidación<input type="number" min={1.01} step={0.01} value={sys.fixedOdd} onChange={e => set({ fixedOdd: Math.max(1.01, Number(e.target.value) || 1.01) })} /></label>
            <label className="span2">Comentarios<input value={sys.comments} onChange={e => set({ comments: e.target.value })} /></label>
          </div>
          <Notice kind="warn">API-Football no conserva cuotas históricas de temporadas pasadas. Aciertos, fallos, rachas y la cuota de equilibrio son reales; el beneficio, el yield y el drawdown se calculan con la <b>cuota fija que declaras</b> (hipótesis), nunca con cuotas inventadas.</Notice>
          <LeagueSeasonPicker sys={sys} onChange={set} />
          <h3 className="st-h3">Filtros</h3>
          <div className="st-form-grid">
            <Range label="Probabilidad calculada %" min={sys.filters.minProb} max={sys.filters.maxProb} onChange={(a, b) => setF({ minProb: a, maxProb: b })} />
            <Single label="Frecuencia del local ≥ %" value={sys.filters.minHomeRate} onChange={v => setF({ minHomeRate: v })} />
            <Single label="Frecuencia del visitante ≥ %" value={sys.filters.minAwayRate} onChange={v => setF({ minAwayRate: v })} />
            <Single label="Racha vigente del local ≥" value={sys.filters.minHomeStreak} onChange={v => setF({ minHomeStreak: v })} />
            <Single label="Racha vigente del visitante ≥" value={sys.filters.minAwayStreak} onChange={v => setF({ minAwayStreak: v })} />
            <Range label="PPG del local" min={sys.filters.minHomePpg} max={sys.filters.maxHomePpg} step={0.1} onChange={(a, b) => setF({ minHomePpg: a, maxHomePpg: b })} />
            <Range label="PPG del visitante" min={sys.filters.minAwayPpg} max={sys.filters.maxAwayPpg} step={0.1} onChange={(a, b) => setF({ minAwayPpg: a, maxAwayPpg: b })} />
          </div>
          <p className="st-hint">Localía: la muestra del local y del visitante sigue el perfil ({sys.profile.homeAs} / {sys.profile.awayAs}). Las rachas y frecuencias usan solo partidos anteriores a cada encuentro (sin mirar el futuro).</p>
        </div>
        {runKey && <Results system={runKey} onExclude={(id) => setF({ excludedTeams: [...sys.filters.excludedTeams, id] })} />}
      </section>
    </div>
  );
}

function Single({ label, value, onChange }: { label: string; value: number | null; onChange: (v: number | null) => void }) {
  return <label>{label}<input type="number" value={value ?? ''} placeholder="—" onChange={e => onChange(e.target.value === '' ? null : Number(e.target.value))} /></label>;
}
function Range({ label, min, max, step = 1, onChange }: { label: string; min: number | null; max: number | null; step?: number; onChange: (a: number | null, b: number | null) => void }) {
  const p = (v: string) => (v === '' ? null : Number(v));
  return (
    <label>{label}
      <span className="st-range"><input type="number" step={step} value={min ?? ''} placeholder="desde" onChange={e => onChange(p(e.target.value), max)} />
        <input type="number" step={step} value={max ?? ''} placeholder="hasta" onChange={e => onChange(min, p(e.target.value))} /></span>
    </label>
  );
}

function LeagueSeasonPicker({ sys, onChange }: { sys: BacktestSystem; onChange: (p: Partial<BacktestSystem>) => void }) {
  const [leagues, setLeagues] = useState<LeagueInfo[]>([]);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const today = useFixtures(dateKey());
  useEffect(() => { loadLeagues().then(setLeagues).catch(e => setErr((e as Error).message)); }, []);
  const byId = useMemo(() => new Map(leagues.map(l => [l.id, l])), [leagues]);
  const suggestions = useMemo(() => {
    if (q) return leagues.filter(l => `${l.country} ${l.name}`.toLowerCase().includes(q.toLowerCase())).slice(0, 30);
    const ids = new Set<number>();
    return today.items.filter(f => f.league_id != null && !ids.has(f.league_id) && ids.add(f.league_id))
      .map(f => byId.get(f.league_id as number) ?? { id: f.league_id as number, name: f.competition, country: f.country, logo: f.league_logo ?? null, flag: null, current_season: f.league_season ?? new Date().getFullYear() })
      .slice(0, 24);
  }, [q, leagues, today.items, byId]);
  const maxSeason = Math.max(...sys.leagues.map(l => byId.get(l.id)?.current_season ?? 0), new Date().getFullYear() - (new Date().getMonth() < 6 ? 1 : 0));
  const seasons = [0, 1, 2, 3, 4].map(d => maxSeason - d);
  return (
    <div className="st-bt-leagues">
      <div>
        <b>Competiciones</b>
        <div className="st-chips">{sys.leagues.map(l => (
          <span key={l.id} className="st-chip on">{l.country} · {l.name}<button type="button" aria-label="Quitar" onClick={() => onChange({ leagues: sys.leagues.filter(x => x.id !== l.id) })}><X size={11} /></button></span>
        ))}{!sys.leagues.length && <small className="st-hint">Añade al menos una competición.</small>}</div>
        <label className="st-search wide"><input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar competición (todas las activas)" /></label>
        {err && <Notice kind="error">{err}</Notice>}
        <div className="st-chips">{suggestions.filter(l => !sys.leagues.some(x => x.id === l.id)).map(l => (
          <button type="button" key={l.id} className="st-chip" onClick={() => onChange({ leagues: [...sys.leagues, { id: l.id, name: l.name, country: l.country }] })}><Logo src={l.logo} alt={l.name} size={14} /> {l.country} · {l.name}</button>
        ))}</div>
      </div>
      <div>
        <b>Temporadas a evaluar</b>
        <div className="st-chips">{seasons.map(s => (
          <label key={s} className={`st-chip ${sys.seasons.includes(s) ? 'on' : ''}`}>
            <input type="checkbox" checked={sys.seasons.includes(s)} onChange={() => onChange({ seasons: sys.seasons.includes(s) ? sys.seasons.filter(x => x !== s) : [...sys.seasons, s].sort((a, b) => b - a) })} /> {s}
          </label>
        ))}</div>
        <small className="st-hint">Consultas necesarias: {sys.leagues.length * new Set(sys.seasons.flatMap(s => seasonsFor(sys.profile.sample, s))).size} (temporadas evaluadas + anteriores para las muestras; con caché).</small>
      </div>
    </div>
  );
}

function Results({ system, onExclude }: { system: BacktestSystem; onExclude: (teamId: number) => void }) {
  const keys = useMemo(() => {
    const seasons = new Set(system.seasons.flatMap(s => seasonsFor(system.profile.sample, s)));
    return system.leagues.flatMap(l => [...seasons].map(season => ({ leagueId: l.id, season })));
  }, [system]);
  const hist = useSavedHistories(keys);
  const [period, setPeriod] = useState<'all' | 'last'>('all');
  const [page, setPage] = useState(0);
  const result: BacktestResult | null = useMemo(() => (hist.pending || hist.missing ? null : runBacktest(system, hist.matches)), [hist.pending, hist.missing, hist.matches, system]);
  const lastSeason = Math.max(...system.seasons);
  const view = useMemo(() => {
    if (!result || period === 'all') return result;
    const picks = result.picks.filter(p => p.season === lastSeason);
    return { ...result, picks } as BacktestResult;
  }, [result, period, lastSeason]);
  const stats = useMemo(() => {
    if (!view) return null;
    const n = view.picks.length;
    const hits = view.picks.filter(p => p.hit).length;
    const profit = view.picks.reduce((s, p) => s + p.profit, 0);
    let peak = 0; let run = 0; let dd = 0;
    for (const p of view.picks) { run += p.profit; peak = Math.max(peak, run); dd = Math.max(dd, peak - run); }
    return { n, hits, profit, rate: n ? hits / n : null, yieldPct: n ? (profit / (n * system.stake)) * 100 : null, dd };
  }, [view, system.stake]);
  const teams = useMemo(() => {
    const m = new Map<number, string>();
    for (const x of hist.matches) { m.set(x.home.id, x.home.name ?? ''); m.set(x.away.id, x.away.name ?? ''); }
    return m;
  }, [hist.matches]);
  const leagueName = (id: number) => system.leagues.find(l => l.id === id)?.name ?? String(id);
  const errors = [...hist.errors.values()];
  if (hist.pending) return <div className="st-card"><Loading label={`Cargando históricos reales (${keys.length - hist.pending}/${keys.length})…`} /></div>;
  if (hist.missing) return <div className="st-card"><MissingSeasons hist={hist} /></div>;
  if (!result || !view || !stats) return null;
  return (
    <div className="st-bt-results">
      {errors.length > 0 && <Notice kind="warn">Temporadas sin cargar (excluidas): {errors.join(' · ')}</Notice>}
      <div className="st-card">
        <div className="st-row between wrap"><h3>Informe del sistema · {MARKET_BY_ID.get(system.marketId)?.label}</h3>
          <div className="st-seg"><button type="button" className={period === 'all' ? 'on' : ''} onClick={() => setPeriod('all')}>Todo</button><button type="button" className={period === 'last' ? 'on' : ''} onClick={() => setPeriod('last')}>Temporada {lastSeason}</button></div></div>
        <div className="st-tiles">
          <div className="st-tile"><span>Yield</span><b className={stats.profit >= 0 ? 'pos' : 'neg'}>{signed(stats.yieldPct, 2, '%')}</b><small>cuota fija {odd(system.fixedOdd)}</small></div>
          <div className="st-tile"><span>Unidades</span><b className={stats.profit >= 0 ? 'pos' : 'neg'}>{signed(stats.profit, 2)}</b><small>apostado {num(stats.n * system.stake)}</small></div>
          <div className="st-tile"><span>Tasa de acierto</span><b>{pct(stats.rate, 1)}</b><small>{stats.hits} aciertos · {stats.n - stats.hits} fallos</small></div>
          <div className="st-tile"><span>Muestra</span><b>{stats.n}</b><small>de {result.examined} partidos examinados</small></div>
          <div className="st-tile"><span>Cuota de equilibrio</span><b>{odd(stats.hits ? stats.n / stats.hits : null)}</b><small>cuota justa media {odd(result.avgFair)}</small></div>
          <div className="st-tile"><span>Drawdown máx.</span><b className="neg">-{num(stats.dd)}</b><small>rachas: {result.longestWin} G / {result.longestLoss} P</small></div>
        </div>
        <p className="st-hint">Excluidos: {result.skippedNoData} sin dato necesario (p. ej. sin marcador HT) · {result.skippedSample} sin muestra previa suficiente.</p>
        {view.picks.length > 1 && <LineChart series={[{ name: 'Beneficio acumulado', color: '#2dd4bf', points: view.picks.reduce<number[]>((acc, p) => [...acc, (acc.at(-1) ?? 0) + p.profit], []) }]} yMax={0} format={v => v.toFixed(1)} />}
      </div>
      <div className="st-grid-2">
        <section className="st-card"><h3>Resultados por competición</h3>
          <table className="st-dtable"><thead><tr><th>Liga</th><th>Muestra</th><th>Acierto</th><th>Beneficio</th><th>Yield</th></tr></thead>
            <tbody>{result.byLeague.map(l => <tr key={l.leagueId}><td>{leagueName(l.leagueId)}</td><td>{l.n}</td><td>{pct(l.hits / l.n)}</td><td className={l.profit >= 0 ? 'pos' : 'neg'}>{signed(l.profit, 2)}</td><td>{signed((l.profit / (l.n * system.stake)) * 100, 1, '%')}</td></tr>)}</tbody></table></section>
        <section className="st-card"><h3>Resultados por temporada</h3>
          <table className="st-dtable"><thead><tr><th>Temporada</th><th>Muestra</th><th>Acierto</th><th>Beneficio</th><th>Yield</th></tr></thead>
            <tbody>{result.bySeason.map(s => <tr key={s.season}><td>{s.season}</td><td>{s.n}</td><td>{pct(s.hits / s.n)}</td><td className={s.profit >= 0 ? 'pos' : 'neg'}>{signed(s.profit, 2)}</td><td>{signed((s.profit / (s.n * system.stake)) * 100, 1, '%')}</td></tr>)}</tbody></table></section>
      </div>
      <section className="st-card">
        <h3>Selecciones del sistema ({view.picks.length})</h3>
        {view.picks.length ? (
          <>
            <div className="st-scroll-x"><table className="st-dtable">
              <thead><tr><th>Fecha</th><th>Liga</th><th>Local</th><th>Visitante</th><th>Resultado</th><th>Prob.</th><th>C. real</th><th>L / V</th><th>Estado</th><th>Unid.</th></tr></thead>
              <tbody>{[...view.picks].reverse().slice(page * 50, page * 50 + 50).map(p => (
                <tr key={p.matchId}><td>{shortDate(p.date)}</td><td>{leagueName(p.leagueId)}</td><td>{p.home}</td><td>{p.away}</td><td>{p.score}</td><td>{pct(p.prob)}</td><td>{odd(p.fair)}</td>
                  <td>{pct(p.homeRate)} / {pct(p.awayRate)}</td><td className={p.hit ? 'pos' : 'neg'}>{p.hit ? 'Acierto' : 'Fallo'}</td><td className={p.profit >= 0 ? 'pos' : 'neg'}>{signed(p.profit, 2)}</td></tr>
              ))}</tbody>
            </table></div>
            {view.picks.length > 50 && <div className="st-pager">{Array.from({ length: Math.ceil(view.picks.length / 50) }, (_, i) => <button type="button" key={i} className={i === page ? 'on' : ''} onClick={() => setPage(i)}>{i + 1}</button>)}</div>}
          </>
        ) : <Empty title="Ningún partido cumple los filtros" />}
      </section>
      <section className="st-card">
        <h3>Excluir equipos</h3>
        <ExcludeTeams teams={teams} excluded={system.filters.excludedTeams} onExclude={onExclude} />
        <small className="st-hint">Al excluir un equipo se modifica el sistema en el constructor; vuelve a ejecutar para recalcular.</small>
      </section>
    </div>
  );
}

function ExcludeTeams({ teams, excluded, onExclude }: { teams: Map<number, string>; excluded: number[]; onExclude: (id: number) => void }) {
  const [q, setQ] = useState('');
  const rows = q ? [...teams.entries()].filter(([id, n]) => !excluded.includes(id) && n.toLowerCase().includes(q.toLowerCase())).slice(0, 12) : [];
  return (
    <>
      <div className="st-chips">{excluded.map(id => <span key={id} className="st-chip">{teams.get(id) ?? id}</span>)}</div>
      <label className="st-search"><input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar equipo" /></label>
      <div className="st-chips">{rows.map(([id, n]) => <button type="button" key={id} className="st-chip" onClick={() => onExclude(id)}>Excluir {n}</button>)}</div>
    </>
  );
}
