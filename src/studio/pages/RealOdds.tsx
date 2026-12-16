import { useMemo, useState } from 'react';
import { Copy, Plus, Save, Star, Trash2 } from 'lucide-react';
import { statusKind } from '../../realApi';
import { useFixtures } from '../data';
import { useAnalyses } from '../analysis';
import { DEFAULT_PROFILE, MARKETS, SAMPLE_LABELS, VENUE_LABELS, type RealOddsProfile, type SampleMode, type VenueSel } from '../engine';
import { uid, useStudio } from '../store';
import { Empty, Loading, MissingSeasons, Notice, dateKey, hour, odd, pct, tone } from '../ui';

export function RealOdds() {
  const { profiles, saveProfiles, settings, updateSettings, notify } = useStudio();
  const [editing, setEditing] = useState<RealOddsProfile>(profiles.find(p => p.id === settings.activeProfileId) ?? profiles[0]);
  const exists = profiles.some(p => p.id === editing.id);
  const set = (patch: Partial<RealOddsProfile>) => setEditing(e => ({ ...e, ...patch }));

  function save() {
    if (!editing.name.trim()) return notify('El perfil necesita un nombre', 'error');
    const next = exists ? profiles.map(p => (p.id === editing.id ? editing : p)) : [...profiles, editing];
    saveProfiles(next);
    notify(`Perfil “${editing.name}” guardado`);
  }

  return (
    <div className="st-page st-split">
      <aside className="st-card st-profiles">
        <div className="st-row between"><h3>Perfiles de Cuota Justa</h3>
          <button type="button" className="st-btn ghost sm" onClick={() => setEditing({ ...DEFAULT_PROFILE, id: uid(), name: 'Nuevo perfil' })}><Plus size={13} /> Nuevo</button></div>
        <ul className="st-list">
          {profiles.map(p => (
            <li key={p.id} className={`clickable ${editing.id === p.id ? 'on' : ''}`} onClick={() => setEditing(p)}>
              <span><b>{p.name}{settings.activeProfileId === p.id ? ' · activo' : ''}</b><small>{SAMPLE_LABELS[p.sample]} · L {VENUE_LABELS[p.homeAs]} · V {VENUE_LABELS[p.awayAs]}</small></span>
              <button type="button" className={`st-icon ${settings.activeProfileId === p.id ? 'fav' : ''}`} aria-label="Usar como activo" onClick={e => { e.stopPropagation(); updateSettings({ activeProfileId: p.id }); }}><Star size={13} /></button>
            </li>
          ))}
        </ul>
        <p className="st-hint">La cuota justa es 1 / probabilidad, donde la probabilidad es la media de la frecuencia del mercado en la muestra del local y en la del visitante. Solo se usan partidos finalizados anteriores al encuentro.</p>
      </aside>

      <section className="st-card">
        <h3>{exists ? 'Modificar perfil' : 'Crear perfil'}</h3>
        <div className="st-form-grid">
          <label>Nombre<input value={editing.name} onChange={e => set({ name: e.target.value })} /></label>
          <label>Registros de la base
            <select value={editing.sample} onChange={e => set({ sample: e.target.value as SampleMode })}>
              {Object.entries(SAMPLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label>Local
            <select value={editing.homeAs} onChange={e => set({ homeAs: e.target.value as VenueSel })}>
              {(['home', 'away', 'both'] as VenueSel[]).map(v => <option key={v} value={v}>{VENUE_LABELS[v]}</option>)}
            </select>
          </label>
          <label>Visitante
            <select value={editing.awayAs} onChange={e => set({ awayAs: e.target.value as VenueSel })}>
              {(['away', 'home', 'both'] as VenueSel[]).map(v => <option key={v} value={v}>{VENUE_LABELS[v]}</option>)}
            </select>
          </label>
          <label>Muestra mínima por equipo<input type="number" min={1} max={40} value={editing.minSample} onChange={e => set({ minSample: Math.max(1, Number(e.target.value) || 1) })} /></label>
        </div>
        <p className="st-hint">Temporadas: “Últimos N” toma los N partidos más recientes de la temporada actual y la anterior. Cada temporada extra es una consulta (con caché).</p>
        <div className="st-row">
          <button type="button" className="st-btn primary" onClick={save}><Save size={13} /> Guardar</button>
          <button type="button" className="st-btn ghost" onClick={() => setEditing({ ...editing, id: uid(), name: `${editing.name} (copia)` })}><Copy size={13} /> Duplicar</button>
          {exists && profiles.length > 1 && (
            <button type="button" className="st-btn danger" onClick={() => {
              const next = profiles.filter(p => p.id !== editing.id);
              saveProfiles(next);
              if (settings.activeProfileId === editing.id) updateSettings({ activeProfileId: next[0].id });
              setEditing(next[0]);
              notify('Perfil eliminado');
            }}><Trash2 size={13} /> Eliminar</button>
          )}
        </div>
        <Preview profile={editing} />
      </section>
    </div>
  );
}

function Preview({ profile }: { profile: RealOddsProfile }) {
  const fx = useFixtures(dateKey());
  const upcoming = useMemo(() => fx.items.filter(f => statusKind(f.status.short) === 'scheduled' && f.league_id != null), [fx.items]);
  const [id, setId] = useState<number | null>(null);
  const fixture = upcoming.find(f => f.id === id) ?? null;
  const list = useMemo(() => (fixture ? [fixture] : []), [fixture]);
  const ids = useMemo(() => MARKETS.map(m => m.id), []);
  const { analyses, hist } = useAnalyses(list, profile, ids);
  const a = fixture ? analyses.get(fixture.id) : undefined;
  return (
    <div className="st-preview">
      <h3>Vista previa con un partido real de hoy</h3>
      {fx.loading ? <Loading /> : (
        <select value={id ?? ''} onChange={e => setId(Number(e.target.value) || null)}>
          <option value="">Elige un partido…</option>
          {upcoming.map(f => <option key={f.id} value={f.id}>{hour(f.date)} · {f.home_team.name} – {f.away_team.name} ({f.competition})</option>)}
        </select>
      )}
      {fixture && <MissingSeasons hist={hist} />}
      {fixture && hist.pending > 0 && <Loading label="Cargando muestras…" />}
      {fixture && a?.ready && (
        <table className="st-dtable">
          <thead><tr><th>Mercado</th><th>Local</th><th>Visitante</th><th>Probabilidad</th><th>Cuota justa</th></tr></thead>
          <tbody>{MARKETS.map(m => {
            const e = a.estimates.get(m.id);
            return <tr key={m.id}><td>{m.label}</td><td>{pct(e?.home.rate)} <small>{e?.home.hits}/{e?.home.n}</small></td><td>{pct(e?.away.rate)} <small>{e?.away.hits}/{e?.away.n}</small></td>
              <td><span className={`st-pill ${tone(e?.prob)}`}>{pct(e?.prob, 1)}</span></td><td className="b">{odd(e?.fair)}</td></tr>;
          })}</tbody>
        </table>
      )}
      {fixture && !hist.pending && !hist.missing && !a?.ready && <Empty title="Sin históricos para este partido" />}
      {fx.error && <Notice kind="error">{fx.error}</Notice>}
    </div>
  );
}
