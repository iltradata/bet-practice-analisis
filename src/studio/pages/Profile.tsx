// Perfil: perfiles del usuario (cuota justa, PPG, estadísticas, rachas, criterios) y sus favoritos.
import { HOUSES } from '../bookmakers';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { loadLeagues, type LeagueInfo } from '../data';
import { DEFAULT_PROFILE, SAMPLE_LABELS, type RealOddsProfile, type SampleMode, type VenueSel } from '../engine';
import { CRITERIA, STANDARD_CRITERIA, STATS, STREAK_KINDS, type CriteriaSet, type SubSample } from '../prematch';
import { DEFAULT_USER_PROFILE, uid, useStudio, type UserProfile } from '../store';
import { LeaguePicker, MarketSection, PresetManager, SearchList } from './PrePartido';
import { go } from '../ui';

const SAMPLES: SampleMode[] = ['current', 'current_last', 'current_2last', 'last5', 'last8', 'last10', 'last15'];
const SHORT_SAMPLE: Record<SampleMode, string> = {
  current: 'Temporada actual', current_last: 'Actual + 1', current_2last: 'Actual + 2', last5: 'Últimos 5', last8: 'Últimos 8', last10: 'Últimos 10', last15: 'Últimos 15',
};
const VENUE: Record<VenueSel, string> = { both: 'Ambos', home: 'Local', away: 'Visitante' };
const BOOKS = HOUSES.map(h => h.label); // únicas casas autorizadas
const TEMPLATES: Omit<RealOddsProfile, 'id'>[] = [
  { name: 'Temp. actual + 1 · Ambos', sample: 'current_last', homeAs: 'both', awayAs: 'both', minSample: 3, method: 'pooled' },
  { name: 'Últimos 8 · Local/Visitante', sample: 'last8', homeAs: 'home', awayAs: 'away', minSample: 3, method: 'pooled' },
  { name: 'Temp. actual · Local/Visitante', sample: 'current', homeAs: 'home', awayAs: 'away', minSample: 3, method: 'pooled' },
];

function Box({ title, children, open = true }: { title: string; children: ReactNode; open?: boolean }) {
  return <details className="bp-sec" open={open} style={{ padding: '10px 12px' }}><summary>{title}</summary>{children}</details>;
}

export function Profile() {
  const { settings, updateSettings, profiles, saveProfiles, notify, presets, savePresets } = useStudio();
  const users = settings.userProfiles?.length ? settings.userProfiles : [DEFAULT_USER_PROFILE];
  const sets = settings.criteriaSets?.length ? settings.criteriaSets : [STANDARD_CRITERIA];
  const [selId, setSelId] = useState(settings.activeUserId);
  const sel = users.find(u => u.id === selId) ?? users[0];
  const [draft, setDraft] = useState<UserProfile>(sel);
  const [newName, setNewName] = useState('');
  const [leagues, setLeagues] = useState<LeagueInfo[]>([]);
  const [leagueErr, setLeagueErr] = useState('');
  useEffect(() => { setDraft(sel); }, [sel]);
  useEffect(() => { loadLeagues().then(setLeagues).catch(e => setLeagueErr((e as Error).message)); }, []);
  const dirty = JSON.stringify(draft) !== JSON.stringify(sel);
  const patch = (p: Partial<UserProfile>) => setDraft(d => ({ ...d, ...p }));

  function saveUsers(list: UserProfile[], extra: Partial<typeof settings> = {}) { updateSettings({ userProfiles: list, ...extra }); }
  function save() {
    const list = users.map(u => (u.id === draft.id ? draft : u));
    const active = draft.id === settings.activeUserId;
    saveUsers(list, active ? { activeProfileId: draft.realId, markets: draft.favMarkets.length ? draft.favMarkets : settings.markets } : {});
    notify(`Perfil «${draft.name}» guardado`);
  }
  function activate(u: UserProfile) { updateSettings({ activeUserId: u.id, activeProfileId: u.realId, markets: u.favMarkets.length ? u.favMarkets : settings.markets }); notify(`Perfil activo: ${u.name}`); }
  function create() {
    const name = newName.trim();
    if (!name) return;
    const u: UserProfile = { ...DEFAULT_USER_PROFILE, ...draft, id: uid(), name };
    saveUsers([...users, u]); setSelId(u.id); setNewName('');
  }
  function remove() {
    if (users.length <= 1) { notify('Tiene que quedar al menos un perfil.', 'error'); return; }
    if (!window.confirm(`¿Borrar el perfil «${sel.name}»?`)) return;
    const list = users.filter(u => u.id !== sel.id);
    saveUsers(list, sel.id === settings.activeUserId ? { activeUserId: list[0].id, activeProfileId: list[0].realId } : {});
    setSelId(list[0].id);
  }

  const tree = useMemo(() => leagues.map(l => ({ id: l.id, provider: l.name, country: l.country ?? 'World' })), [leagues]);

  return (
    <div className="bp-profile">
      <aside className="bp-profile-side">
        <h3>Mis perfiles</h3>
        <div className="bp-plist">
          {users.map(u => (
            <button type="button" key={u.id} className={u.id === sel.id ? 'on' : ''} onClick={() => setSelId(u.id)}>
              <span>{u.name}</span>
              {u.id === settings.activeUserId ? <span className="tag">activo</span> : <span className="act" onClick={e => { e.stopPropagation(); activate(u); }}>Activar</span>}
            </button>
          ))}
        </div>
        <div className="bp-row" style={{ marginTop: 10 }}>
          <input value={newName} onChange={e => setNewName(e.target.value)} placeholder="Nombre del perfil nuevo" style={{ flex: 1, minWidth: 0 }} />
          <button type="button" className="bp-pill sm" disabled={!newName.trim()} onClick={create}>Crear</button>
        </div>
        <h3 style={{ marginTop: 18 }}>Estrategias</h3>
        <PresetManager presets={presets} savePresets={savePresets} currentId={settings.activePresetId ?? ''}
          onLoad={p => updateSettings({ activePresetId: p.id })} />
        <p className="bp-note">7 CRITERIOS y RACHA SIN GOL HT 2+ vienen predeterminados. Los filtros y rangos se editan y guardan desde <button type="button" className="bp-a" onClick={() => go('prepartido')}>1 GOL PRIMER TIEMPO</button> → Filtros → Guardar cambios.</p>
        <p className="bp-note" style={{ marginTop: 14 }}>El perfil activo decide la muestra de la cuota justa, el PPG, las estadísticas, las rachas, los criterios y los mercados de «Mis mercados» en Pre partido.</p>
      </aside>
      <section className="bp-profile-main">
        <div className="bp-row between" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
          <input value={draft.name} onChange={e => patch({ name: e.target.value.toUpperCase() })} aria-label="Nombre del perfil"
            style={{ fontSize: 18, fontWeight: 700, background: 'transparent', border: '1px solid transparent', padding: '2px 4px', maxWidth: 360, flex: '1 1 180px', minWidth: 0 }} />
          <div className="bp-row">
            <button type="button" className="bp-linkbtn" onClick={remove}>Borrar</button>
            {sel.id !== settings.activeUserId && <button type="button" className="bp-pill sm" onClick={() => activate(sel)}>Activar</button>}
            <button type="button" className="bp-pill on" disabled={!dirty} onClick={save}>Guardar</button>
          </div>
        </div>
        <div className="bp-profile-cols">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Box title="Perfil de cuota justa">
              <RealOddsTable profiles={profiles} saveProfiles={saveProfiles} chosen={draft.realId} onChoose={id => patch({ realId: id })} />
            </Box>
            <Box title="Perfil de PPG (temporada actual)">
              <table className="bp-ptable"><thead><tr><th className="l">Nombre</th><th>Local como</th><th>Visitante como</th><th /></tr></thead>
                <tbody>{[false, true].map(split => (
                  <tr key={String(split)} className={draft.ppgSplit === split ? 'on' : ''}>
                    <td className="l">{draft.ppgSplit === split && '✓ '}{split ? 'Local/Visitante' : 'Ambos'}</td><td>{split ? 'Local' : 'Ambos'}</td><td>{split ? 'Visitante' : 'Ambos'}</td>
                    <td>{draft.ppgSplit === split ? <span className="bp-muted">Elegido</span> : <button type="button" className="bp-pill xs" onClick={() => patch({ ppgSplit: split })}>Seleccionar</button>}</td>
                  </tr>
                ))}</tbody></table>
            </Box>
            <Box title="Perfil de estadísticas"><SubSampleEditor value={draft.stats} onChange={stats => patch({ stats })} /></Box>
            <Box title="Perfil de rachas"><SubSampleEditor value={draft.streaks} onChange={streaks => patch({ streaks })} /></Box>
            <Box title="Criterios (método Escáner)">
              <CriteriaEditor sets={sets} chosen={draft.criteriaId} onChoose={id => patch({ criteriaId: id })} onSave={list => updateSettings({ criteriaSets: list })} />
            </Box>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Box title="Favoritos · Ligas">
              {leagueErr ? <p className="bp-note">No se pudo cargar la lista de ligas: {leagueErr}</p>
                : <LeaguePicker items={tree} selected={draft.favLeagues} onChange={favLeagues => patch({ favLeagues })} />}
              <p className="bp-note">Las ligas favoritas se calculan solas en Pre partido y forman el filtro «★ Favoritos».</p>
            </Box>
            <Box title={`Favoritos · Mercados (máx. 10)`}>
              <MarketSection markets={draft.favMarkets} favorites={draft.favMarkets} onChange={favMarkets => patch({ favMarkets })} />
            </Box>
            <Box title="Favoritos · Estadísticas (máx. 5)" open={false}>
              <SearchList items={STATS.map(s => ({ id: s.id, label: s.label, disabled: !s.available, note: s.available ? undefined : 'sin datos' }))}
                selected={draft.favStats} onToggle={id => patch({ favStats: draft.favStats.includes(id) ? draft.favStats.filter(x => x !== id) : draft.favStats.length < 5 ? [...draft.favStats, id] : draft.favStats })} />
            </Box>
            <Box title="Favoritos · Rachas (máx. 3)" open={false}>
              <SearchList items={STREAK_KINDS.map(k => ({ id: k.id, label: k.label }))}
                selected={draft.favStreaks} onToggle={id => patch({ favStreaks: draft.favStreaks.includes(id) ? draft.favStreaks.filter(x => x !== id) : draft.favStreaks.length < 3 ? [...draft.favStreaks, id] : draft.favStreaks })} />
            </Box>
            <Box title="Favoritos · Casas de apuestas">
              <p className="bp-note">La primera marcada es la casa por defecto en Pre partido. «Mejor cuota» toma la más alta entre Betano, 1xBet y Bet365.</p>
              <div className="bp-list">
                <label><input type="checkbox" checked={!draft.favBooks.length} onChange={() => patch({ favBooks: [] })} />Mejor cuota</label>
                {BOOKS.map(b => (
                  <label key={b}><input type="checkbox" checked={draft.favBooks.includes(b)} onChange={() => patch({ favBooks: draft.favBooks.includes(b) ? draft.favBooks.filter(x => x !== b) : [...draft.favBooks, b] })} />{b}</label>
                ))}
              </div>
            </Box>
          </div>
        </div>
      </section>
    </div>
  );
}

function RealOddsTable({ profiles, saveProfiles, chosen, onChoose }: { profiles: RealOddsProfile[]; saveProfiles: (p: RealOddsProfile[]) => void; chosen: string; onChoose: (id: string) => void }) {
  const [tab, setTab] = useState<'list' | 'new'>('list');
  const [edit, setEdit] = useState<RealOddsProfile | null>(null);
  const list = profiles.length ? profiles : [DEFAULT_PROFILE];
  function ensureTemplates() {
    const have = new Set(list.map(p => p.name));
    const add = TEMPLATES.filter(t => !have.has(t.name)).map(t => ({ ...t, id: uid() }));
    if (add.length) saveProfiles([...list, ...add]);
  }
  function store(p: RealOddsProfile) {
    saveProfiles(list.some(x => x.id === p.id) ? list.map(x => (x.id === p.id ? p : x)) : [...list, p]);
    setEdit(null); setTab('list');
  }
  return (
    <>
      <div className="bp-row" style={{ marginBottom: 8 }}>
        <button type="button" className={`bp-pill sm ${tab === 'list' ? 'on' : ''}`} onClick={() => setTab('list')}>Perfiles creados</button>
        <button type="button" className={`bp-pill sm ${tab === 'new' ? 'on' : ''}`} onClick={() => { setEdit({ id: uid(), name: '', sample: 'current_last', homeAs: 'both', awayAs: 'both', minSample: 3, method: 'pooled' }); setTab('new'); }}>Crear nuevo</button>
        {list.length < 3 && <button type="button" className="bp-a" onClick={ensureTemplates}>Agregar perfiles base</button>}
      </div>
      {tab === 'list' && !edit && (
        <div style={{ overflowX: 'auto' }}>
          <table className="bp-ptable"><thead><tr><th className="l">Nombre</th><th>Muestra</th><th>Local como</th><th>Visitante como</th><th>Cálculo</th><th /></tr></thead>
            <tbody>{list.map(p => (
              <tr key={p.id} className={p.id === chosen ? 'on' : ''}>
                <td className="l">{p.id === chosen && <span className="ok">✓ </span>}{p.name}</td>
                <td>{SHORT_SAMPLE[p.sample]}</td><td>{VENUE[p.homeAs]}</td><td>{VENUE[p.awayAs]}</td>
                <td>{p.method === 'pooled' ? 'Únicos' : 'Media'}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {p.id === chosen ? <span className="bp-muted">Elegido</span> : <button type="button" className="bp-pill xs" onClick={() => onChoose(p.id)}>Seleccionar</button>}
                  <button type="button" className="ghost" onClick={() => { setEdit(p); setTab('new'); }}>Editar</button>
                  {list.length > 1 && p.id !== chosen && <button type="button" className="ghost" aria-label="Borrar" onClick={() => saveProfiles(list.filter(x => x.id !== p.id))}>🗑</button>}
                </td>
              </tr>
            ))}</tbody></table>
        </div>
      )}
      {tab === 'new' && edit && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 8 }}>
          <label className="bp-note">Nombre<input className="full" value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} placeholder={`${SHORT_SAMPLE[edit.sample]} · ${VENUE[edit.homeAs]}`} /></label>
          <label className="bp-note">Muestra<select className="full" value={edit.sample} onChange={e => setEdit({ ...edit, sample: e.target.value as SampleMode })}>{SAMPLES.map(s => <option key={s} value={s}>{SAMPLE_LABELS[s]}</option>)}</select></label>
          <label className="bp-note">Local como<select className="full" value={edit.homeAs} onChange={e => setEdit({ ...edit, homeAs: e.target.value as VenueSel })}>{(['home', 'away', 'both'] as const).map(v => <option key={v} value={v}>{VENUE[v]}</option>)}</select></label>
          <label className="bp-note">Visitante como<select className="full" value={edit.awayAs} onChange={e => setEdit({ ...edit, awayAs: e.target.value as VenueSel })}>{(['home', 'away', 'both'] as const).map(v => <option key={v} value={v}>{VENUE[v]}</option>)}</select></label>
          <label className="bp-note">Cálculo<select className="full" value={edit.method ?? 'mean'} onChange={e => setEdit({ ...edit, method: e.target.value as 'pooled' | 'mean' })}>
            <option value="pooled">Partidos únicos (aciertos / partidos)</option><option value="mean">Media de las dos frecuencias</option></select></label>
          <label className="bp-note">Mínimo de partidos por equipo<input className="full" type="number" min={1} max={30} value={edit.minSample} onChange={e => setEdit({ ...edit, minSample: Math.max(1, Number(e.target.value) || 1) })} /></label>
          <div className="bp-row" style={{ gridColumn: '1/-1' }}>
            <button type="button" className="bp-pill on" onClick={() => store({ ...edit, name: edit.name.trim() || `${SHORT_SAMPLE[edit.sample]} · ${edit.homeAs === 'both' && edit.awayAs === 'both' ? 'Ambos' : 'Local/Visitante'}` })}>Guardar perfil</button>
            <button type="button" className="bp-linkbtn" onClick={() => { setEdit(null); setTab('list'); }}>Cancelar</button>
          </div>
        </div>
      )}
    </>
  );
}

function SubSampleEditor({ value, onChange }: { value: SubSample; onChange: (v: SubSample) => void }) {
  return (
    <table className="bp-ptable"><thead><tr><th className="l">Temporadas / partidos</th><th>Local como</th><th>Visitante como</th></tr></thead>
      <tbody><tr className="on">
        <td className="l"><select value={value.sample} onChange={e => onChange({ ...value, sample: e.target.value as SampleMode })}>{SAMPLES.map(s => <option key={s} value={s}>{SHORT_SAMPLE[s]}</option>)}</select></td>
        <td><select value={value.homeAs} onChange={e => onChange({ ...value, homeAs: e.target.value as VenueSel })}>{(['both', 'home', 'away'] as const).map(v => <option key={v} value={v}>{VENUE[v]}</option>)}</select></td>
        <td><select value={value.awayAs} onChange={e => onChange({ ...value, awayAs: e.target.value as VenueSel })}>{(['both', 'home', 'away'] as const).map(v => <option key={v} value={v}>{VENUE[v]}</option>)}</select></td>
      </tr></tbody></table>
  );
}

function CriteriaEditor({ sets, chosen, onChoose, onSave }: { sets: CriteriaSet[]; chosen: string; onChoose: (id: string) => void; onSave: (s: CriteriaSet[]) => void }) {
  const [edit, setEdit] = useState<CriteriaSet | null>(null);
  return (
    <>
      <p className="bp-note" style={{ marginTop: 0 }}>Como en el Escáner: cada criterio mira un tramo de partidos anteriores y cuenta cuántas veces se dio el <b>mercado principal</b>. Cumple si el % llega al mínimo. En Pre partido se ve el promedio y se puede filtrar y ordenar.</p>
      <table className="bp-ptable"><thead><tr><th className="l">Nombre</th><th>Activos</th><th /></tr></thead>
        <tbody>
          <tr className={chosen === 'none' ? 'on' : ''}><td className="l">{chosen === 'none' && '✓ '}Ninguno (no usar criterios)</td><td />
            <td>{chosen === 'none' ? <span className="bp-muted">Elegido</span> : <button type="button" className="bp-pill xs" onClick={() => onChoose('none')}>Seleccionar</button>}</td></tr>
          {sets.map(s => (
            <tr key={s.id} className={chosen === s.id ? 'on' : ''}>
              <td className="l">{chosen === s.id && <span className="ok">✓ </span>}{s.name}</td>
              <td>{s.active.filter(Boolean).length}/{CRITERIA.length}</td>
              <td style={{ whiteSpace: 'nowrap' }}>
                {chosen === s.id ? <span className="bp-muted">Elegido</span> : <button type="button" className="bp-pill xs" onClick={() => onChoose(s.id)}>Seleccionar</button>}
                <button type="button" className="ghost" onClick={() => setEdit(s)}>Editar</button>
                <button type="button" className="ghost" onClick={() => onSave([...sets, { ...s, id: uid(), name: `${s.name} (copia)` }])}>Duplicar</button>
                {sets.length > 1 && <button type="button" className="ghost" aria-label="Borrar" onClick={() => onSave(sets.filter(x => x.id !== s.id))}>🗑</button>}
              </td>
            </tr>
          ))}
        </tbody></table>
      {edit && (
        <div className="bp-fieldset" style={{ marginTop: 10 }}>
          <input value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} aria-label="Nombre de los criterios" style={{ marginBottom: 8 }} />
          <table className="bp-ptable"><thead><tr><th className="l">Criterio</th><th>Activo</th><th>Mínimo %</th></tr></thead>
            <tbody>{CRITERIA.map((c, i) => (
              <tr key={c.key}><td className="l">{c.label}</td>
                <td><input type="checkbox" checked={edit.active[i]} onChange={e => setEdit({ ...edit, active: edit.active.map((v, j) => (j === i ? e.target.checked : v)) })} /></td>
                <td><input type="number" min={0} max={100} value={edit.minPct[i]} style={{ width: 70 }} onChange={e => setEdit({ ...edit, minPct: edit.minPct.map((v, j) => (j === i ? Math.min(100, Math.max(0, Number(e.target.value) || 0)) : v)) })} /></td></tr>
            ))}</tbody></table>
          <div className="bp-row" style={{ marginTop: 8 }}>
            <button type="button" className="bp-pill on sm" onClick={() => { onSave(sets.map(s => (s.id === edit.id ? edit : s))); setEdit(null); }}>Guardar criterios</button>
            <button type="button" className="bp-linkbtn" onClick={() => setEdit(null)}>Cancelar</button>
          </div>
        </div>
      )}
    </>
  );
}
