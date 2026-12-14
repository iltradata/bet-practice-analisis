import { useMemo, useState } from 'react';
import { RefreshCw, Star } from 'lucide-react';
import { statusKind } from '../../realApi';
import { loadFixtures, useHistories } from '../data';
import { buildTeamIndex, ppg, resultFor, teamSample } from '../engine';
import { useStudio } from '../store';
import { Empty, FormDots, Logo, Notice, dateKey, go, hour, num, shortDate , OTHER_STATUS } from '../ui';

export function Favorites() {
  const { favFixtures, favTeams, toggleFavFixture, toggleFavTeam, replaceAll, notify } = useStudio();
  const [tab, setTab] = useState<'partidos' | 'equipos'>('partidos');
  const [busy, setBusy] = useState(false);
  const sorted = useMemo(() => [...favFixtures].sort((a, b) => Date.parse(a.date) - Date.parse(b.date)), [favFixtures]);

  async function refresh() {
    setBusy(true);
    const dates = [...new Set(favFixtures.map(f => dateKey(new Date(f.date))))];
    let updated = 0;
    let failed = 0;
    const next = [...favFixtures];
    for (const d of dates) {
      try {
        const r = await loadFixtures(d, true);
        for (let i = 0; i < next.length; i++) {
          const fresh = r.items.find(x => x.id === next[i].id);
          if (fresh) { next[i] = fresh; updated++; }
        }
      } catch { failed++; }
    }
    await replaceAll({ favFixtures: next });
    setBusy(false);
    notify(failed ? `${updated} actualizados; ${failed} fechas no disponibles` : `${updated} favoritos actualizados`, failed ? 'error' : 'ok');
  }

  const teamKeys = useMemo(() => favTeams.filter(t => t.leagueId && t.season).map(t => ({ leagueId: t.leagueId as number, season: t.season as number })), [favTeams]);
  const hist = useHistories(tab === 'equipos' ? teamKeys : []);
  const index = useMemo(() => buildTeamIndex(hist.matches), [hist.matches]);

  return (
    <div className="st-page">
      <div className="st-toolbar">
        <div className="st-seg"><button type="button" className={tab === 'partidos' ? 'on' : ''} onClick={() => setTab('partidos')}>Partidos ({favFixtures.length})</button>
          <button type="button" className={tab === 'equipos' ? 'on' : ''} onClick={() => setTab('equipos')}>Equipos ({favTeams.length})</button></div>
        {tab === 'partidos' && <button type="button" className="st-btn ghost" disabled={busy || !favFixtures.length} onClick={() => void refresh()}><RefreshCw size={14} /> {busy ? 'Actualizando…' : 'Actualizar datos'}</button>}
      </div>
      <Notice kind="info">Los favoritos se guardan solo en este navegador. Los partidos guardan una instantánea; “Actualizar datos” consulta su fecha y renueva estado y marcador.</Notice>
      {tab === 'partidos' ? (
        sorted.length ? (
          <ul className="st-list">{sorted.map(f => (
            <li key={f.id} className="clickable" onClick={() => go(`explorar/partido/${dateKey(new Date(f.date))}/${f.id}`)}>
              <span><b>{f.home_team.name} – {f.away_team.name}</b><small>{f.country} · {f.competition} · {shortDate(f.date)} {hour(f.date)} · {statusKind(f.status.short) === 'scheduled' ? 'Programado' : OTHER_STATUS[f.status.short] ?? `${f.status.long}${f.goals.home != null ? ` ${f.goals.home}-${f.goals.away}` : ''}`}</small></span>
              <button type="button" className="st-icon fav" aria-label="Quitar favorito" onClick={e => { e.stopPropagation(); toggleFavFixture(f); }}><Star size={14} /></button>
            </li>
          ))}</ul>
        ) : <Empty title="Sin partidos favoritos" text="Usa la estrella en Prepartido, Explorador o En vivo." />
      ) : favTeams.length ? (
        <ul className="st-list">{favTeams.map(t => {
          const recent = teamSample(index, t.id, 'both', 'current', Infinity, t.season ?? 0);
          return (
            <li key={t.id}>
              <Logo src={t.logo} alt={t.name} size={22} />
              <span><b>{t.name}</b><small>{t.league ?? 'Liga sin dato'} · {t.season ?? '—'} · PPG {num(ppg(recent, t.id))} · {recent.length} partidos</small></span>
              <FormDots results={recent.slice(0, 6).map(m => resultFor(m, t.id))} />
              <button type="button" className="st-btn ghost sm" disabled={!t.leagueId} onClick={() => go(`explorar/liga/${t.leagueId}/${t.season}`)}>Liga</button>
              <button type="button" className="st-icon fav" aria-label="Quitar equipo" onClick={() => toggleFavTeam(t)}><Star size={14} /></button>
            </li>
          );
        })}</ul>
      ) : <Empty title="Sin equipos favoritos" text="Marca equipos con la estrella en el Explorador de partidos." />}
    </div>
  );
}
