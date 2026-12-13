import { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import type { DataSourceMode, Fixture, HistoricalMatch } from '../domain';

type StatsDashboardProps = {
  fixtures: Fixture[];
  history: HistoricalMatch[];
  dataSource: DataSourceMode;
};

function StatCard({ title, value, detail }: { title: string; value: string; detail: string }) {
  return (
    <div className="summary-card">
      <span>{title}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </div>
  );
}

export function StatsDashboard({ fixtures: day, history: rows, dataSource }: StatsDashboardProps) {
  const [leagueFilter, setLeagueFilter] = useState('Todas');
  const leagues = useMemo(() => [...new Set(rows.map(m => m.league))], [rows]);
  const scopedRows = useMemo(
    () => (leagueFilter === 'Todas' ? rows : rows.filter(m => m.league === leagueFilter)),
    [rows, leagueFilter],
  );

  const avg = (get: (m: HistoricalMatch) => number) =>
    scopedRows.length ? scopedRows.reduce((a, m) => a + get(m), 0) / scopedRows.length : null;

  const avgGoals = avg(m => m.homeFt + m.awayFt);
  const avgCorners = avg(m => m.homeCorners + m.awayCorners);
  const htRate = scopedRows.length
    ? `${Math.round((100 * scopedRows.filter(m => m.homeHt + m.awayHt > 0).length) / scopedRows.length)}%`
    : '—';
  const bttsRate = scopedRows.length
    ? `${Math.round((100 * scopedRows.filter(m => m.homeFt > 0 && m.awayFt > 0).length) / scopedRows.length)}%`
    : '—';

  const comps = useMemo(() => [...new Set([...day.map(f => f.league), ...leagues])], [day, leagues]);

  return (
    <section className="stats-dashboard">
      <div className="panel filters">
        <label className="sidebar-select compact-select">
          Filtrar por competición
          <select value={leagueFilter} onChange={e => setLeagueFilter(e.target.value)}>
            <option value="Todas">Todas ({rows.length} partidos)</option>
            {leagues.map(l => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <span className="pill">{dataSource === 'demo' ? 'DATASET DEMO LOCAL' : 'DATASET IMPORTADO'}</span>
      </div>

      <div className="summary-grid">
        <StatCard
          title="MUESTRA HISTÓRICA"
          value={scopedRows.length.toLocaleString('es-CO')}
          detail={leagueFilter === 'Todas' ? 'Total en memoria local' : leagueFilter}
        />
        <StatCard title="PROMEDIO GOLES" value={avgGoals == null ? '—' : avgGoals.toFixed(2)} detail="Por partido · FT" />
        <StatCard title="GOL EN 1T" value={htRate} detail={`BTTS Sí: ${bttsRate}`} />
        <StatCard title="CÓRNERS" value={avgCorners == null ? '—' : avgCorners.toFixed(1)} detail="Promedio total por partido" />
      </div>

      <div className="panel">
        <div className="panel-title">
          <div>
            <h2>Resumen por competición</h2>
            <p>Partidos programados en la fecha seleccionada y frecuencias del historial cargado.</p>
          </div>
        </div>

        {!comps.length ? (
          <div className="empty">
            <BarChart3 />
            <b>Sin datos estadísticos disponibles</b>
            <span>Carga datos históricos o restaura el conjunto de demostración desde Perfil.</span>
          </div>
        ) : (
          <div className="league-stats">
            {comps.map(l => {
              const dayCount = day.filter(f => f.league === l).length;
              const leagueHistory = rows.filter(m => m.league === l);
              const htHits = leagueHistory.filter(m => m.homeHt + m.awayHt > 0).length;
              const over25Hits = leagueHistory.filter(m => m.homeFt + m.awayFt > 2.5).length;
              const htPct = leagueHistory.length ? `${Math.round((100 * htHits) / leagueHistory.length)}%` : '—';
              const o25Pct = leagueHistory.length ? `${Math.round((100 * over25Hits) / leagueHistory.length)}%` : '—';

              return (
                <div key={l}>
                  <b>{l}</b>
                  <span>{dayCount} partidos en fecha</span>
                  <span>{leagueHistory.length} históricos</span>
                  <span>
                    Over 0.5 1T: {htHits}/{leagueHistory.length} ({htPct}) · +2.5 FT: {o25Pct}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
