// En vivo: partidos que van 0-0 en el 1er tiempo dentro de una ventana de minutos, con la referencia prepartido
// (cuota justa y criterios del perfil activo) y aviso con sonido cuando uno pasa el umbral.
// No consulta nada al abrir: solo con «Actualizar ahora» o el automático (que se apaga solo).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { statusKind } from '../../realApi';
import { loadFixtures, useSavedHistories, type StudioFixture } from '../data';
import { MARKET_BY_ID, buildLeagueIndexes, estimate, leagueIndex, seasonsFor } from '../engine';
import { competitionSeasons, criteriaFor } from '../prematch';
import { useStudio } from '../store';
import { MissingSeasons, dateKey, go, odd, stamp } from '../ui';

type LiveCfg = {
  from: number; to: number; minProb: number | null; minCrit: number | null; mode: 'any' | 'all';
  every: number; stopAfter: number; sound: boolean; leagues: 'all' | 'fav' | 'pick'; picked: number[];
};
const DEFAULT_CFG: LiveCfg = { from: 10, to: 40, minProb: 70, minCrit: null, mode: 'any', every: 120, stopAfter: 30, sound: true, leagues: 'all', picked: [] };
const KEY = 'bp:live-settings';
const readCfg = (): LiveCfg => { try { return { ...DEFAULT_CFG, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return DEFAULT_CFG; } };

function beep() {
  try {
    const ctx = new AudioContext();
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.frequency.value = 880; g.gain.value = 0.08; o.connect(g); g.connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + 0.25);
  } catch { /* sin audio */ }
}

export function Live() {
  const { profile, user, criteria, favFixtures, toggleFavFixture, notify } = useStudio();
  const [cfg, setCfg] = useState<LiveCfg>(readCfg);
  const [items, setItems] = useState<StudioFixture[]>([]);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [calls, setCalls] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [autoUntil, setAutoUntil] = useState<number | null>(null);
  const alerted = useRef(new Set<number>());
  const set = (p: Partial<LiveCfg>) => setCfg(c => { const n = { ...c, ...p }; localStorage.setItem(KEY, JSON.stringify(n)); return n; });

  const refresh = useCallback(async () => {
    setBusy(true); setError('');
    try {
      const r = await loadFixtures(dateKey(), true);
      setItems(r.items); setUpdatedAt(r.updatedAt); setCalls(c => c + 1);
      if (r.error) setError(r.error.message);
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  }, []);

  useEffect(() => {
    if (!autoUntil) return;
    const every = Math.max(60, cfg.every) * 1000;
    const timer = window.setInterval(() => {
      if (Date.now() > autoUntil) { setAutoUntil(null); notify('El automático de En vivo se apagó solo.'); return; }
      if (document.visibilityState === 'visible') void refresh();
    }, every);
    return () => window.clearInterval(timer);
  }, [autoUntil, cfg.every, refresh, notify]);

  const live = useMemo(() => items.filter(f => statusKind(f.status.short) === 'live'), [items]);
  const leagueOptions = useMemo(() => [...new Map(live.filter(f => f.league_id != null).map(f => [f.league_id as number, `${f.country ?? ''} · ${f.competition}`])).entries()], [live]);
  const rows = useMemo(() => live.filter(f => {
    if (f.status.short !== '1H') return false;
    if ((f.goals.home ?? 0) + (f.goals.away ?? 0) !== 0) return false;
    const m = f.status.elapsed ?? 0;
    if (m < cfg.from || m > cfg.to) return false;
    if (cfg.leagues === 'fav' && !(f.league_id != null && user.favLeagues.includes(f.league_id))) return false;
    if (cfg.leagues === 'pick' && !(f.league_id != null && cfg.picked.includes(f.league_id))) return false;
    return true;
  }).sort((a, b) => (b.status.elapsed ?? 0) - (a.status.elapsed ?? 0)), [live, cfg, user.favLeagues]);

  const keys = useMemo(() => {
    const out: { leagueId: number; season: number }[] = []; const seen = new Set<string>();
    for (const f of rows.slice(0, 40)) {
      if (f.league_id == null || f.league_season == null) continue;
      for (const s of seasonsFor('current_last', f.league_season)) { const k = `${f.league_id}:${s}`; if (!seen.has(k)) { seen.add(k); out.push({ leagueId: f.league_id, season: s }); } }
    }
    return out;
  }, [rows]);
  const hist = useSavedHistories(keys);
  const indexes = useMemo(() => buildLeagueIndexes(hist.matches), [hist.matches]);
  const market = MARKET_BY_ID.get('ht_over05')!;
  const calc = useMemo(() => new Map(rows.map(f => {
    if (f.home_team.id == null || f.away_team.id == null || f.league_season == null) return [f.id, null] as const;
    const ref = { homeId: f.home_team.id, awayId: f.away_team.id, t: Date.parse(f.date), season: f.league_season };
    const index = leagueIndex(indexes, f.league_id);
    const e = estimate(index, ref, profile, market);
    const c = criteria ? criteriaFor(index, ref.homeId, ref.awayId, ref.t, market, criteria, competitionSeasons(ref.season)) : null;
    const checks: boolean[] = [];
    if (cfg.minProb != null) checks.push(e.prob != null && e.prob * 100 >= cfg.minProb);
    if (cfg.minCrit != null) checks.push(c?.avg != null && c.avg * 100 >= cfg.minCrit);
    const pass = checks.length > 0 && (cfg.mode === 'all' ? checks.every(Boolean) : checks.some(Boolean));
    return [f.id, { e, c, pass }] as const;
  })), [rows, indexes, profile, market, criteria, cfg.minProb, cfg.minCrit, cfg.mode]);

  useEffect(() => {
    for (const [id, v] of calc) {
      if (v?.pass && !alerted.current.has(id)) { alerted.current.add(id); if (cfg.sound) beep(); }
    }
  }, [calc, cfg.sound]);

  const favIds = useMemo(() => new Set(favFixtures.map(f => f.id)), [favFixtures]);
  const num = (v: string) => (v.trim() === '' ? null : Number(v));

  return (
    <div className="bp-page">
      <h2 style={{ margin: '4px 0 6px', fontSize: 19, display: 'flex', alignItems: 'center', gap: 8 }}><i className="bp-dot" style={{ width: 14, height: 14 }} /> En vivo · 0-0 en el 1er tiempo</h2>
      <p className="bp-note">Muestra los partidos que van 0-0 en el primer tiempo dentro de la ventana de minutos, con la referencia prepartido del perfil activo. No baja nada solo: tocá <b>Actualizar ahora</b> o prendé la actualización automática.</p>
      <MissingSeasons hist={hist} />
      <details className="bp-live-set" open>
        <summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: 13 }}>⚙ Ajustes: ventana {cfg.from}'–{cfg.to}' · umbral · ligas</summary>
        <div className="bp-live-grid">
          <fieldset><legend>Ventana</legend>
            <label className="bp-kv">Desde el minuto<input type="number" min={0} max={45} value={cfg.from} onChange={e => set({ from: Number(e.target.value) || 0 })} /></label>
            <label className="bp-kv">Hasta el minuto<input type="number" min={0} max={50} value={cfg.to} onChange={e => set({ to: Number(e.target.value) || 45 })} /></label>
          </fieldset>
          <fieldset><legend>Umbral (vacío = no se usa)</legend>
            <label className="bp-kv">Prob. gol 1T prepartido % ≥<input type="number" min={0} max={100} value={cfg.minProb ?? ''} placeholder="apagado" onChange={e => set({ minProb: num(e.target.value) })} /></label>
            <label className="bp-kv">Criterios solo liga % ≥<input type="number" min={0} max={100} value={cfg.minCrit ?? ''} placeholder="apagado" onChange={e => set({ minCrit: num(e.target.value) })} /></label>
            <label className="bp-kv">Se cumple con<select value={cfg.mode} onChange={e => set({ mode: e.target.value as 'any' | 'all' })}><option value="any">cualquiera</option><option value="all">todas</option></select></label>
            <p className="bp-note">xG, tiros y corners en vivo no están disponibles en esta integración.</p>
          </fieldset>
          <fieldset><legend>Consultas</legend>
            <label className="bp-kv">Actualizar cada (seg)<input type="number" min={60} value={cfg.every} onChange={e => set({ every: Math.max(60, Number(e.target.value) || 60) })} /></label>
            <p className="bp-note" style={{ marginTop: -2 }}>mínimo 60</p>
            <label className="bp-kv">Apagar sola a los (min)<input type="number" min={1} max={180} value={cfg.stopAfter} onChange={e => set({ stopAfter: Math.max(1, Number(e.target.value) || 30) })} /></label>
            <label className="bp-row" style={{ fontSize: 12.5 }}><input type="checkbox" checked={cfg.sound} onChange={e => set({ sound: e.target.checked })} /> Sonido cuando uno pasa el umbral</label>
          </fieldset>
          <fieldset><legend>Ligas</legend>
            <div className="bp-row" style={{ flexWrap: 'wrap' }}>
              <button type="button" className={`bp-pill sm ${cfg.leagues === 'all' ? 'on' : ''}`} onClick={() => set({ leagues: 'all' })}>Todas</button>
              <button type="button" className={`bp-pill sm ${cfg.leagues === 'fav' ? 'on' : ''}`} onClick={() => set({ leagues: 'fav' })}>Favoritas del perfil ({user.favLeagues.length})</button>
              <button type="button" className={`bp-pill sm ${cfg.leagues === 'pick' ? 'on' : ''}`} onClick={() => set({ leagues: 'pick' })}>Elegidas ({cfg.picked.length})</button>
            </div>
            {cfg.leagues === 'pick' && (
              <div className="bp-list" style={{ maxHeight: 140 }}>
                {leagueOptions.length ? leagueOptions.map(([id, name]) => (
                  <label key={id}><input type="checkbox" checked={cfg.picked.includes(id)} onChange={() => set({ picked: cfg.picked.includes(id) ? cfg.picked.filter(x => x !== id) : [...cfg.picked, id] })} />{name}</label>
                )) : <p className="bp-note">Actualizá para ver las ligas en juego.</p>}
              </div>
            )}
          </fieldset>
        </div>
        <div className="bp-row between" style={{ marginTop: 8, flexWrap: 'wrap' }}>
          <button type="button" className="bp-a" onClick={() => set(DEFAULT_CFG)}>Volver a los valores por defecto</button>
          <small className="bp-muted">Cada actualización pide el listado del día al backend (caché de 60 s). En automático: ≈ {Math.round(3600 / Math.max(60, cfg.every))} por hora.</small>
        </div>
      </details>
      <div className="bp-row" style={{ flexWrap: 'wrap', margin: '6px 0 12px' }}>
        <button type="button" className="bp-pill on" disabled={busy} onClick={() => void refresh()}>↻ {busy ? 'Actualizando…' : 'Actualizar ahora'}</button>
        <button type="button" className={`bp-pill ${autoUntil ? 'on' : ''}`} onClick={() => { if (autoUntil) setAutoUntil(null); else { setAutoUntil(Date.now() + cfg.stopAfter * 60_000); void refresh(); } }}>
          {autoUntil ? '⏸ Detener automático' : `▶ Automático cada ${Math.max(60, cfg.every)} s por ${cfg.stopAfter} min`}
        </button>
        <small className="bp-muted">{updatedAt ? `Actualizado ${stamp(updatedAt)}` : 'Todavía no se actualizó'} · Consultas en esta sesión: <b>{calls}</b></small>
      </div>
      {error && <div className="bp-warn">{error}</div>}
      {updatedAt && (
        rows.length ? (
          <div style={{ overflowX: 'auto' }}>
            <table className="bp-dt">
              <thead><tr><th className="l">Liga</th><th>Min</th><th className="l">Partido</th><th>Marcador</th><th>Cuota justa 1T</th><th>Prob.</th><th>Criterios</th><th>Umbral</th><th /></tr></thead>
              <tbody>{rows.map(f => {
                const v = calc.get(f.id);
                return (
                  <tr key={f.id} style={v?.pass ? { outline: '1.5px solid var(--good)' } : undefined}>
                    <td className="l">{f.country_flag && <img src={f.country_flag} alt="" style={{ width: 14, height: 10, marginRight: 5 }} />}{f.competition}</td>
                    <td><b style={{ color: 'var(--accent)' }}>{f.status.elapsed}'</b></td>
                    <td className="l"><button type="button" className="bp-a" style={{ color: 'var(--text)' }} onClick={() => go(`explorar/partido/${dateKey()}/${f.id}`)}>{f.home_team.name} – {f.away_team.name}</button></td>
                    <td>{f.goals.home}-{f.goals.away}</td>
                    <td>{v ? odd(v.e.fair) : '—'}</td>
                    <td>{v?.e.prob != null ? `${Math.round(v.e.prob * 100)}%` : hist.pending ? '…' : '—'}</td>
                    <td>{v?.c?.avg != null ? `${Math.round(v.c.avg * 100)}%` : '—'}</td>
                    <td className={v?.pass ? 'ok' : 'bp-muted'}>{v?.pass ? '✓ pasa' : '—'}</td>
                    <td><button type="button" className={`bp-star ${favIds.has(f.id) ? 'on' : ''}`} onClick={() => toggleFavFixture(f)} aria-label="Favorito">{favIds.has(f.id) ? '★' : '☆'}</button></td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        ) : <p className="bp-note">Ningún partido 0-0 en el 1er tiempo entre el minuto {cfg.from} y el {cfg.to} ({live.length} en juego en total).</p>
      )}
    </div>
  );
}
