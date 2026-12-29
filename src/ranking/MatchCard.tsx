import { memo, useState } from 'react';
import { useMark } from '../finder/core';
import { Logo } from '../studio/ui';
import { NAMES, REASONS, STALE, chip, clock, dayMonth, decimal, fair, fullDay, kindText, metText, percent, shareText, usableOdds, whyRecommended, type Match, type Rules, type Streak, type Team } from './model';
import { Marks } from './parts';
import { MatchDetail } from './MatchDetail';

const STATE: Partial<Record<Match['state'], string>> = { aplazado: 'Aplazado o cancelado' };
/** Terminado hace poco: el resultado se usa recién 48 h después, cuando el proveedor ya no lo corrige. */
const stateText = (m: Match) => (m.state !== 'sin_resultado' ? STATE[m.state] : ['FT', 'AET', 'PEN'].includes(m.status) ? 'Terminado, resultado en espera de 48 h' : Date.now() / 1000 < m.kickoff + 3 * 3600 ? 'Ya empezó, sin resultado guardado' : 'Ya se jugó, resultado sin guardar');

export const MatchCard = memo(function MatchCard({ m, rules, long }: { m: Match; rules: Rules; long: boolean }) {
  const [open, setOpen] = useState(false);
  const mark = useMark(`rk-${m.id}`), found = mark['data-found']; // resultado abierto con el buscador
  const met = m.criteria.filter(c => c.points), unknown = m.criteria.filter(c => c.met === null);
  const p = m.probability, odds = usableOdds(m);
  return (
    <article id={`rk-${m.id}`} className={`rk-card${m.recommended ? ' pick' : ''}${found ? ' found' : ''}`} {...mark} aria-label={`${m.home.name} contra ${m.away.name}`}>
      <header>
        <p><Logo src={m.league.flag} alt={m.league.country ?? m.league.name} size={15} /><span>{[m.league.country, m.league.name].filter(Boolean).join(' · ')}</span></p>
        <time dateTime={new Date(m.kickoff * 1000).toISOString()}>{long && `${dayMonth(m.kickoff)} · `}{clock(m.kickoff)}</time>
        <strong className={m.points ? 'on' : undefined}>{m.points}<small> {m.points === 1 ? 'punto' : 'puntos'}</small></strong>
      </header>
      {(m.recommended || stateText(m) || m.result.full) && <p className="rk-tags">
        {m.recommended && <b className="rk-pick" title={whyRecommended(m)}>RECOMENDADO</b>}
        {m.recommended && <span>{whyRecommended(m)}</span>}
        {m.result.full && <Outcome m={m} />}
        {stateText(m) && <span className="rk-dim">{stateText(m)}</span>}
        {m.result.early && <span className="rk-dim">Primer tiempo {m.result.early.join('-')}, provisorio: todavía no cuenta</span>}
      </p>}
      <div className="rk-score">
        {met.length ? <p><b>{met.map(c => c.points).join(' + ')}{met.length > 1 ? ` = ${m.points}` : ''}</b> {met.map(c => metText(c, m, rules)).join(' · ')}</p> : <p>No suma puntos.</p>}
        {unknown.length > 0 && <p className="rk-dim">Sin evaluar: {unknown.map(c => `${NAMES[c.key].toLowerCase()} (${REASONS[c.reason ?? ''] ?? 'sin dato'})`).join(' · ')}</p>}
      </div>
      <div className="rk-teams"><TeamBox t={m.home} role="Local" venue="en casa" rules={rules} /><TeamBox t={m.away} role="Visitante" venue="fuera" rules={rules} /></div>
      <dl className="rk-nums">
        <div><dt>Probabilidad estimada</dt><dd>{p.value == null ? <small>No disponible: {REASONS[p.reason ?? '']}</small> : <><b className={p.value >= rules.probability ? 'good' : undefined}>{Math.round(p.value * 100)} %</b> <small>{p.home[0] + p.away[0]} de {p.home[1] + p.away[1]}, liga {percent({ hits: p.base[0], n: p.base[1] })}</small></>}</dd></div>
        <div><dt>Cuota justa gol 1T</dt><dd><b>{fair(p.value)}</b></dd></div>
        <div><dt>Cuota de más de 2,5</dt><dd>{m.odds ? <><b className={odds == null ? 'rk-dim' : undefined}>{decimal(m.odds.price)}</b> <small>{m.odds.house} · {odds == null ? 'no vigente, ' : ''}leída el {dayMonth(m.odds.read)} {clock(m.odds.read)}</small></> : <small>No disponible</small>}</dd></div>
      </dl>
      <footer>
        <button type="button" className="rk-btn" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Ocultar estadísticas' : 'Ver estadísticas'}</button>
        <Copy m={m} rules={rules} />
      </footer>
      {open && <MatchDetail m={m} />}
    </article>
  );
});

function Outcome({ m }: { m: Match }) {
  const r = m.result;
  return <span className={r.goal == null ? 'rk-dim' : r.goal ? 'good' : 'bad'}>{r.goal == null ? 'Primer tiempo sin verificar' : `${r.goal ? 'Con gol' : 'Sin gol'} en el 1T (${r.half!.join('-')})`} · final {r.full!.join('-')}</span>;
}

function TeamBox({ t, role, venue, rules }: { t: Team; role: string; venue: string; rules: Rules }) {
  const tone = t.stale || !t.kind ? 'na' : t.kind === '1' ? 'yes' : 'no';
  const own = t.kind === '0' ? t.streaks.without : t.streaks.with, top = Math.max(own.length, own.record);
  const e = t.episodes, wins = e ? [...e.after].filter(c => c === '1').length : 0;
  return (
    <section>
      <h4><Logo src={t.logo} alt={t.name} size={20} /><span>{t.name}</span><small>{role}</small></h4>
      {!t.sample ? <p className="rk-dim">Sin partidos guardados de esta competición.</p> : <>
        <p className={`rk-run ${tone}`}>{t.cut && t.kind ? 'Al menos ' : ''}{kindText(t.kind, t.length)}</p>
        {t.stale && <p className="rk-dim">Racha pendiente de confirmar: {STALE[t.stale]}.</p>}
        <p className="rk-meter" aria-hidden="true">{Array.from({ length: Math.min(top, 24) }, (_, i) => <i key={i} className={i < own.length ? tone : undefined} />)}</p>
        <p className="rk-records"><Record label="Récord con gol" s={t.streaks.with} t={t} rules={rules} /><Record label="Récord sin gol" s={t.streaks.without} t={t} rules={rules} /></p>
        <p className="rk-last"><span>Últimos {t.last.length}</span><Marks list={t.last} label={`Últimos ${t.last.length} de ${t.name}, del más viejo al más reciente`} /></p>
        <p className="rk-dim">Solo {venue}: {t.venue.kind ? `${t.venue.cut ? 'al menos ' : ''}${kindText(t.venue.kind, t.venue.length)}` : 'sin dato'}</p>
        {e && <div className="rk-after">{!e.after.length ? <p>{t.length === 1 ? 'No hay antecedentes de esta racha.' : `Es la primera vez en ${t.seasons.length === 1 ? 'esta temporada' : 'estas temporadas'} que llega a ${e.size} ${t.kind === '1' ? 'con' : 'sin'} gol.`}</p>
          : <><p>Llegó antes {e.after.length} {e.after.length === 1 ? 'vez' : 'veces'} a {e.size} {t.kind === '1' ? 'con' : 'sin'} gol. En el partido siguiente hubo gol en el 1T en <b>{wins} de {e.after.length}</b>.</p>
            <Marks square list={e.after} label="Partidos siguientes" /></>}</div>}
        <p className="rk-dim">{t.verified} partidos de esta liga, {t.seasons.length === 1 ? `temporada ${t.seasons[0]}` : `temporadas ${t.seasons.join(' y ')}`}{t.verified < t.sample ? ` (${t.sample - t.verified} sin primer tiempo)` : ''}. {t.at ? `${t.stale ? 'Datos' : 'Confirmado'} hasta el ${fullDay(t.at)}` : 'Fecha no disponible'}.</p>
      </>}
    </section>
  );
}

function Record({ label, s, t, rules }: { label: string; s: Streak; t: Team; rules: Rules }) {
  const tag = chip(s, t, rules);
  return <span>{label} <b>{s.exact ? '' : 'al menos '}{Math.max(s.record, s.length)}</b>{tag && <i className={s.state === 'superando' ? 'new' : undefined}>{tag}</i>}</span>;
}

function Copy({ m, rules }: { m: Match; rules: Rules }) {
  const [state, setState] = useState<'' | 'ok' | 'no'>('');
  const copy = async () => {
    try { await navigator.clipboard.writeText(shareText(m, rules)); setState('ok'); } catch { setState('no'); }
    window.setTimeout(() => setState(''), 2500);
  };
  return <button type="button" className={`rk-btn ${state}`} onClick={() => void copy()}><span role="status">{state === 'ok' ? 'Copiado' : state === 'no' ? 'No se pudo copiar' : 'Copiar para la comunidad'}</span></button>;
}
