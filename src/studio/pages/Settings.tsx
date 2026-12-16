import { useEffect, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { REAL_API_BASE } from '../../realApi';
import { MARKET_BY_ID } from '../engine';
import { buildStudioBackup, validateStudioBackup } from '../backup';
import { exportFavorites, splitPresets } from '../privatePresets';
import { useStudio } from '../store';
import { MarketPicker, Notice, go } from '../ui';
import { CachePanel } from './CachePanel';

export function SettingsPage() {
  const studio = useStudio();
  const { settings, updateSettings, notify } = studio;
  const [picker, setPicker] = useState(false);
  const [withPrivate, setWithPrivate] = useState(false);
  const [caps, setCaps] = useState<string>('');

  useEffect(() => {
    fetch(`${REAL_API_BASE}/api/v1/betpractice/capabilities`).then(r => r.json()).then(j => setCaps(Object.keys(j.modules ?? {}).join(', '))).catch(() => setCaps('no disponible'));
  }, []);

  function exportBackup() {
    // Lo privado no sale en el archivo, salvo pedido expreso de una sesión autorizada.
    const include = studio.privateAllowed && withPrivate;
    const favFixtures = exportFavorites(studio.favFixtures, include);
    const presets = include ? studio.presets : splitPresets(studio.presets).open;
    const payload = buildStudioBackup({
      settings: studio.settings, profiles: studio.profiles, presets, systems: studio.systems,
      favFixtures, favTeams: studio.favTeams, bets: studio.bets,
    });
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `bet-practice-studio-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify(include ? 'Respaldo descargado CON la configuración privada: no lo compartas' : 'Respaldo descargado');
  }

  async function importBackup(file: File) {
    let raw: unknown;
    try { raw = JSON.parse(await file.text()); } catch { notify('El archivo no es JSON válido. No se modificó nada.', 'error'); return; }
    const res = validateStudioBackup(raw);
    if (!res.ok) { notify(`Respaldo rechazado: ${res.error} No se modificó nada.`, 'error'); return; }
    const d = res.data;
    await studio.replaceAll(Object.fromEntries(Object.entries(d).filter(([, v]) => v != null)));
    notify(res.legacy ? 'Respaldo anterior importado (Mis partidos y favoritos reales).' : 'Respaldo restaurado y validado.');
  }

  return (
    <div className="st-page st-grid-2">
      <section className="st-card">
        <h3>Columnas y mercados favoritos</h3>
        <div className="st-chips">{settings.markets.map(id => <span key={id} className="st-chip on">{MARKET_BY_ID.get(id)?.label}</span>)}</div>
        <button type="button" className="st-btn ghost sm" onClick={() => setPicker(p => !p)}>Elegir mercados</button>
        {picker && <MarketPicker selected={settings.markets} onChange={ids => updateSettings({ markets: ids })} onClose={() => setPicker(false)} />}
        <h3 className="st-h3">Columnas de Pre partido</h3>
        <label className="st-check"><input type="checkbox" checked={settings.showPpg} onChange={e => updateSettings({ showPpg: e.target.checked })} /> PPG junto a cada equipo</label>
        <label className="st-check"><input type="checkbox" checked={settings.showBook} onChange={e => updateSettings({ showBook: e.target.checked })} /> Mejor cuota de las casas (si se cargó)</label>
        <label className="st-check"><input type="checkbox" checked={settings.showValue} onChange={e => updateSettings({ showValue: e.target.checked })} /> Valor %</label>
        <label className="st-field">Partidos por página
          <select value={settings.pageSize} onChange={e => updateSettings({ pageSize: Number(e.target.value) })}>{[20, 40, 60, 100].map(n => <option key={n}>{n}</option>)}</select>
        </label>
        <p className="st-hint">Perfiles de Cuota Justa: <button type="button" className="st-link" onClick={() => go('cuota-real')}>gestionar perfiles</button> · Ligas favoritas: {settings.favoriteLeagues.length} (márcalas en Prepartido → Ligas).</p>
      </section>
      <section className="st-card">
        <h3>Respaldo</h3>
        <p className="st-hint">Incluye configuración, perfiles, presets, sistemas de backtesting, favoritos y Mis partidos. Se valida por completo antes de escribir; un archivo dañado se rechaza sin tocar tus datos. Acepta también respaldos del formato anterior.</p>
        <div className="st-row">
          <button type="button" className="st-btn primary" onClick={exportBackup}><Download size={14} /> Descargar respaldo JSON</button>
          <label className="st-btn ghost"><Upload size={14} /> Restaurar<input type="file" accept=".json,application/json" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void importBackup(f); e.target.value = ''; }} /></label>
        </div>
        {studio.privateAllowed && (
          <label className="st-check"><input type="checkbox" checked={withPrivate} onChange={e => setWithPrivate(e.target.checked)} /> Incluir presets privados (el archivo no va cifrado; el servidor ya guarda una copia)</label>
        )}
        <h3 className="st-h3">Datos</h3>
        <Notice kind="info">Fuente: API-Football a través del backend propio ({REAL_API_BASE.replace(/^https?:\/\//, '')}). Módulos reales: {caps || '…'}. Sin cuotas históricas, córners, tarjetas ni eventos minuto a minuto en esta integración.</Notice>
        <p className="st-hint">La versión anterior con datos de demostración sigue disponible: <a className="st-link" href="#/demo">abrir modo demostración</a>.</p>
      </section>
      <CachePanel />
    </div>
  );
}
