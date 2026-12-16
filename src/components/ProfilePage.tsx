import { useMemo, useState } from 'react';
import { Download, RotateCcw, Search, Trash2, Upload } from 'lucide-react';
import { BOOKMAKER_OPTIONS, type AnalysisProfile, type DataSourceMode, type VenueFilter } from '../domain';
import { marketById, markets, statisticDefinitions, streakDefinitions } from '../markets';
import { FIXTURES_CSV_TEMPLATE, HISTORICAL_CSV_TEMPLATE } from '../validation';

type SeasonOption = AnalysisProfile['realOdds']['sample'];
const sampleOptions: SeasonOption[] = ['last_8', 'current', 'current_plus_1', 'current_plus_2', 'current_plus_3'];
const sampleLabel = (x: SeasonOption) =>
  ({
    last_8: 'Últimos 8 partidos',
    current: 'Temporada actual',
    current_plus_1: 'Actual + anterior',
    current_plus_2: 'Actual + 2 anteriores',
    current_plus_3: 'Actual + 3 anteriores',
  })[x];

const venueOptions: VenueFilter[] = ['home', 'away', 'both', 'ignore'];
const venueLabel = (x: VenueFilter) =>
  ({ home: 'Como local', away: 'Como visitante', both: 'Local y visitante', ignore: 'Ignorar' })[x];

type ProfilePageProps = {
  profile: AnalysisProfile;
  setProfile: (p: AnalysisProfile) => void;
  profiles: AnalysisProfile[];
  profileTab: string;
  setProfileTab: (s: string) => void;
  onSave: () => void;
  onActivate: (p: AnalysisProfile) => void;
  onNew: (name: string) => void;
  onDelete: (name: string) => void;
  onExport: () => void;
  onImport: (file: File) => void;
  onImportDataset: (kind: 'history' | 'fixtures', file: File) => void;
  onRestoreDemo: () => void;
  dataSource: DataSourceMode;
  fixturesCount: number;
  historyCount: number;
  newProfile: boolean;
  setNewProfile: (b: boolean) => void;
  profileNameDraft: string;
  setProfileNameDraft: (s: string) => void;
  toggle: (key: 'markets' | 'statistics' | 'streaks' | 'leagues' | 'bookmakers', value: string) => void;
  leagues: string[];
};

function downloadTextFile(filename: string, content: string, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function ProfilePage(props: ProfilePageProps) {
  const {
    profile,
    setProfile,
    profiles,
    profileTab,
    setProfileTab,
    onSave,
    onActivate,
    onNew,
    onDelete,
    onExport,
    onImport,
    onImportDataset,
    onRestoreDemo,
    dataSource,
    fixturesCount,
    historyCount,
    newProfile,
    setNewProfile,
    profileNameDraft,
    setProfileNameDraft,
    toggle,
    leagues,
  } = props;

  const [leagueSearch, setLeagueSearch] = useState('');
  const [marketSearch, setMarketSearch] = useState('');
  const [marketCat, setMarketCat] = useState('Todos');
  const [bookmakerSearch, setBookmakerSearch] = useState('');

  const marketCategories = useMemo(() => ['Todos', ...new Set(markets.map(m => m.category))], []);
  const filteredLeagues = useMemo(
    () => leagues.filter(l => l.toLowerCase().includes(leagueSearch.toLowerCase())),
    [leagues, leagueSearch],
  );
  const filteredMarkets = useMemo(
    () =>
      markets.filter(
        m =>
          (marketCat === 'Todos' || m.category === marketCat) &&
          m.label.toLowerCase().includes(marketSearch.toLowerCase()),
      ),
    [marketCat, marketSearch],
  );
  const filteredBookmakers = useMemo(
    () =>
      BOOKMAKER_OPTIONS.filter(b => {
        const label = b === 'best' ? 'Mejor cuota' : b;
        return label.toLowerCase().includes(bookmakerSearch.toLowerCase());
      }),
    [bookmakerSearch],
  );

  const setOdds = (k: 'sample' | 'homeAs' | 'awayAs', v: string) =>
    setProfile({ ...profile, realOdds: { ...profile.realOdds, [k]: v } });
  const profileGroup = profileTab === 'Estadísticas' ? 'statistics' : 'streaks';

  return (
    <section className="panel profile-panel">
      <div className="panel-title">
        <div>
          <span className="eyebrow">PERFILES CREADOS</span>
          <h2>{profile.name}</h2>
          <p>Configura las cuatro submuestras, tus favoritos de columnas y el origen de datos local.</p>
        </div>
        <span className="pill">INDEXEDDB LOCAL</span>
      </div>

      <div className="profile-select-row">
        <select
          aria-label="Perfil activo"
          value={profile.name}
          onChange={e => {
            const p = profiles.find(x => x.name === e.target.value);
            if (p) onActivate(p);
          }}
        >
          {profiles.map(p => (
            <option key={p.name} value={p.name}>
              {p.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn secondary"
          onClick={() => {
            setProfileNameDraft('');
            setNewProfile(true);
          }}
        >
          Crear perfil
        </button>
        <button type="button" className="btn secondary" disabled={profiles.length < 2} onClick={() => onDelete(profile.name)}>
          <Trash2 size={14} /> Eliminar perfil
        </button>
        <button type="button" className="btn primary" onClick={onSave}>
          Guardar cambios
        </button>
      </div>

      {newProfile && (
        <div className="preset-create">
          <input
            autoFocus
            value={profileNameDraft}
            onChange={e => setProfileNameDraft(e.target.value)}
            placeholder="Nombre del perfil nuevo"
            onKeyDown={e => {
              if (e.key === 'Enter') onNew(profileNameDraft);
            }}
          />
          <button type="button" className="btn primary" onClick={() => onNew(profileNameDraft)}>
            Crear perfil
          </button>
          <button type="button" className="btn secondary" onClick={() => setNewProfile(false)}>
            Cancelar
          </button>
        </div>
      )}

      <div className="profile-tabs">
        {['Cuota justa', 'PPG', 'Estadísticas', 'Rachas', 'Favoritos', 'Respaldo'].map(t => (
          <button type="button" className={profileTab === t ? 'chosen' : ''} key={t} onClick={() => setProfileTab(t)}>
            {t === 'Respaldo' ? 'Datos y respaldo' : t}
          </button>
        ))}
      </div>

      {profileTab === 'Cuota justa' && (
        <div className="form-grid">
          <label>
            Muestra
            <select value={profile.realOdds.sample} onChange={e => setOdds('sample', e.target.value)}>
              {sampleOptions.map(x => (
                <option key={x} value={x}>
                  {sampleLabel(x)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Partidos del equipo local
            <select value={profile.realOdds.homeAs} onChange={e => setOdds('homeAs', e.target.value)}>
              {venueOptions.map(x => (
                <option key={x} value={x}>
                  {venueLabel(x)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Partidos del equipo visitante
            <select value={profile.realOdds.awayAs} onChange={e => setOdds('awayAs', e.target.value)}>
              {venueOptions.map(x => (
                <option key={x} value={x}>
                  {venueLabel(x)}
                </option>
              ))}
            </select>
          </label>
          <div className="profile-algorithm">
            <b>Algoritmo de cuota justa</b>
            <span>
              Combina las muestras, quita duplicados por partido, cuenta aciertos y calcula cuota = 1 / frecuencia. Considera solo
              partidos previos de la misma competición.
            </span>
          </div>
        </div>
      )}

      {profileTab === 'PPG' && (
        <div className="form-grid">
          <label>
            Local considerado como
            <select
              value={profile.ppg.homeAs}
              onChange={e => setProfile({ ...profile, ppg: { ...profile.ppg, homeAs: e.target.value as 'home' | 'both' } })}
            >
              <option value="home">Local</option>
              <option value="both">Local y visitante</option>
            </select>
          </label>
          <label>
            Visitante considerado como
            <select
              value={profile.ppg.awayAs}
              onChange={e => setProfile({ ...profile, ppg: { ...profile.ppg, awayAs: e.target.value as 'away' | 'both' } })}
            >
              <option value="away">Visitante</option>
              <option value="both">Local y visitante</option>
            </select>
          </label>
          <div className="profile-algorithm">
            <b>PPG de la temporada del partido</b>
            <span>(3 × victorias + empates) / partidos jugados.</span>
          </div>
        </div>
      )}

      {(profileTab === 'Estadísticas' || profileTab === 'Rachas') && (
        <div className="form-grid">
          <label>
            Temporadas
            <select
              value={profile[profileGroup].season}
              onChange={e =>
                setProfile({
                  ...profile,
                  [profileGroup]: { ...profile[profileGroup], season: e.target.value as 'current' | 'current_plus_1' },
                })
              }
            >
              <option value="current">Temporada actual</option>
              <option value="current_plus_1">Actual + anterior</option>
            </select>
          </label>
          <label>
            Equipo local
            <select
              value={profile[profileGroup].homeAs}
              onChange={e =>
                setProfile({ ...profile, [profileGroup]: { ...profile[profileGroup], homeAs: e.target.value as VenueFilter } })
              }
            >
              {venueOptions
                .filter(x => x !== 'ignore')
                .map(x => (
                  <option key={x} value={x}>
                    {venueLabel(x)}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Equipo visitante
            <select
              value={profile[profileGroup].awayAs}
              onChange={e =>
                setProfile({ ...profile, [profileGroup]: { ...profile[profileGroup], awayAs: e.target.value as VenueFilter } })
              }
            >
              {venueOptions
                .filter(x => x !== 'ignore')
                .map(x => (
                  <option key={x} value={x}>
                    {venueLabel(x)}
                  </option>
                ))}
            </select>
          </label>
        </div>
      )}

      {profileTab === 'Favoritos' && (
        <div className="favorite-settings">
          <div className="favorite-group">
            <div className="favorite-head">
              <b>Ligas favoritas ({profile.favorites.leagues.length} seleccionadas)</b>
              <small>Filtran las vistas cuando activas «Solo ligas del perfil» en Pre partido.</small>
              <label className="searchbox compact-search">
                <Search size={13} />
                <input placeholder="Buscar liga..." value={leagueSearch} onChange={e => setLeagueSearch(e.target.value)} />
              </label>
            </div>
            <div className="chip-row">
              {filteredLeagues.map(id => {
                const favorite = profile.favorites.leagues.includes(id);
                return (
                  <button type="button" className={`chip ${favorite ? 'selected' : ''}`} key={id} onClick={() => toggle('leagues', id)}>
                    {favorite ? '✓ ' : ''}
                    {id}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="favorite-group">
            <div className="favorite-head">
              <b>Casas de apuestas favoritas ({profile.favorites.bookmakers.length} activas)</b>
              <small>Determinan qué casas se priorizan en Mejor cuota y en el comparador de Cuotas.</small>
              <label className="searchbox compact-search">
                <Search size={13} />
                <input
                  placeholder="Buscar casa..."
                  value={bookmakerSearch}
                  onChange={e => setBookmakerSearch(e.target.value)}
                />
              </label>
            </div>
            <div className="chip-row">
              {filteredBookmakers.map(id => {
                const favorite = profile.favorites.bookmakers.includes(id);
                const label = id === 'best' ? 'Mejor cuota' : id;
                return (
                  <button
                    type="button"
                    className={`chip ${favorite ? 'selected' : ''}`}
                    key={id}
                    onClick={() => toggle('bookmakers', id)}
                  >
                    {favorite ? '✓ ' : ''}
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="favorite-group">
            <div className="favorite-head">
              <b>Mercados ({profile.favorites.markets.length}/10)</b>
              <div className="market-filter-inline">
                <select aria-label="Categoría de mercado" value={marketCat} onChange={e => setMarketCat(e.target.value)}>
                  {marketCategories.map(c => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <label className="searchbox compact-search">
                  <Search size={13} />
                  <input
                    placeholder="Buscar mercado..."
                    value={marketSearch}
                    onChange={e => setMarketSearch(e.target.value)}
                  />
                </label>
              </div>
            </div>
            <div className="chip-row scrollable-chips">
              {filteredMarkets.map(m => {
                const favorite = profile.favorites.markets.includes(m.id);
                return (
                  <button
                    type="button"
                    className={`chip ${favorite ? 'selected' : ''}`}
                    key={m.id}
                    onClick={() => toggle('markets', m.id)}
                  >
                    {favorite ? '✓ ' : ''}
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="favorite-group">
            <b>Estadísticas ({profile.favorites.statistics.length}/3)</b>
            <div className="chip-row">
              {statisticDefinitions.map(s => {
                const favorite = profile.favorites.statistics.includes(s.id);
                return (
                  <button
                    type="button"
                    className={`chip ${favorite ? 'selected' : ''}`}
                    key={s.id}
                    onClick={() => toggle('statistics', s.id)}
                  >
                    {favorite ? '✓ ' : ''}
                    {s.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="favorite-group">
            <b>Rachas por equipo o partido ({profile.favorites.streaks.length}/3)</b>
            <div className="chip-row">
              {streakDefinitions.map(s => {
                const favorite = profile.favorites.streaks.includes(s.id);
                const label = s.label || marketById(s.id)?.label || s.id;
                return (
                  <button
                    type="button"
                    className={`chip ${favorite ? 'selected' : ''}`}
                    key={s.id}
                    onClick={() => toggle('streaks', s.id)}
                  >
                    {favorite ? '✓ ' : ''}
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {profileTab === 'Respaldo' && (
        <div className="backup-stack">
          <div className="backup-panel">
            <div>
              <b>Exportar respaldo completo</b>
              <span>Descarga perfiles, favoritos, Mis partidos, presets y dataset actual en un archivo JSON local.</span>
              <button type="button" className="btn secondary" onClick={onExport}>
                <Download size={13} /> Descargar respaldo JSON
              </button>
            </div>
            <div>
              <b>Restaurar un respaldo</b>
              <span>Importa un archivo exportado por BET PRACTICE. Se valida el esquema completo antes de reemplazar datos.</span>
              <label className="btn secondary backup-picker">
                <Upload size={13} /> Elegir archivo JSON
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={e => {
                    const file = e.currentTarget.files?.[0];
                    if (file) onImport(file);
                    e.currentTarget.value = '';
                  }}
                />
              </label>
            </div>
          </div>

          <div className="backup-panel">
            <div>
              <b>Importar historial propio (CSV o JSON)</b>
              <span>
                Carga partidos históricos propios para calcular cuotas justas sin usar API externa. Activos: {historyCount} registros.
              </span>
              <div className="preset-actions">
                <label className="btn secondary backup-picker">
                  <Upload size={13} /> Importar historial
                  <input
                    type="file"
                    accept=".csv,.json,text/csv,application/json"
                    onChange={e => {
                      const file = e.currentTarget.files?.[0];
                      if (file) onImportDataset('history', file);
                      e.currentTarget.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  className="btn secondary"
                  onClick={() => downloadTextFile('plantilla-historial-bet-practice.csv', HISTORICAL_CSV_TEMPLATE)}
                >
                  Plantilla CSV
                </button>
              </div>
            </div>

            <div>
              <b>Importar agenda de partidos (CSV o JSON)</b>
              <span>
                Carga próximos encuentros y cuotas en formato local. Origen actual:{' '}
                <b>{dataSource === 'demo' ? 'Demostración' : 'Importado'}</b> ({fixturesCount} partidos).
              </span>
              <div className="preset-actions">
                <label className="btn secondary backup-picker">
                  <Upload size={13} /> Importar partidos
                  <input
                    type="file"
                    accept=".csv,.json,text/csv,application/json"
                    onChange={e => {
                      const file = e.currentTarget.files?.[0];
                      if (file) onImportDataset('fixtures', file);
                      e.currentTarget.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  className="btn secondary"
                  onClick={() => downloadTextFile('plantilla-partidos-bet-practice.csv', FIXTURES_CSV_TEMPLATE)}
                >
                  Plantilla CSV
                </button>
                <button type="button" className="btn secondary" onClick={onRestoreDemo}>
                  <RotateCcw size={13} /> Restaurar demo
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="form-footer">
        <span>Perfil activo: {profile.name}. Al guardar se sincronizan también las columnas activas en este navegador.</span>
        <button type="button" className="btn primary" onClick={onSave}>
          Guardar perfil
        </button>
      </div>
    </section>
  );
}
