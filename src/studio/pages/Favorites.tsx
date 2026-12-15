// Favoritos: próximos partidos guardados e historial con su resultado real en el mercado elegido al guardarlos.
// Cada favorito cuenta como 1U a la cuota de la casa que había al marcarlo; sin cuota guardada no suma ni resta.
import { useMemo, useState } from 'react';
import { statusKind } from '../../realApi';
import { loadFixtures, type StudioFixture } from '../data';
import { MARKET_BY_ID, orientFixture, type HistMatch } from '../engine';
import { useStudio } from '../store';
import { dateKey, go, hour, odd, shortDate } from '../ui';

type Outcome = 'won' | 'lost' | 'noalert' | 'pending' | 'void';
type Item = { f: StudioFixture; outcome: Outcome; units: number; strategy: string; marketLabel: string };
const RANGES = [['7', '7 días'], ['30', '30 días'], ['month', 'Este mes'], ['all', 'Todo']] as const;

function evaluate(f: StudioFixture): Item {
  const pick = f.pick;
  const market = MARKET_BY_ID.get(pick?.marketId ?? 'ht_over05');
  const strategy = pick?.strategy ?? 'Sin perfil';
  const base = { f, strategy, marketLabel: market?.label ?? '—' };
  if (statusKind(f.status.short) !== 'finished' || f.goals.home == null || f.goals.away == null || !market) {
    return { ...base, outcome: ['PST', 'CANC', 'ABD'].includes(f.status.short) ? 'void' : 'pending', units: 0 };
  }
  const m = { ft: { home: f.goals.home, away: f.goals.away }, ht: f.halftime?.home != null && f.halftime.away != null ? { home: f.halftime.home, away: f.halftime.away } : null } as HistMatch;
  const hit = market.test(orientFixture(m));
  if (hit == null) return { ...base, outcome: 'void', units: 0 };
  if (!pick?.odd) return { ...base, outcome: 'noalert', units: 0 };
  return { ...base, outcome: hit ? 'won' : 'lost', units: hit ? pick.odd - 1 : -1 };
}

export function Favorites({ vip = false }: { vip?: boolean } = {}) {
  const { favFixtures: allFav, favTeams, toggleFavFixture, toggleFavTeam, replaceAll, notify } = useStudio();
  const [tab, setTab] = useState<'next' | 'hist' | 'teams'>('next');
  const [busy, setBusy] = useState(false);
  const [range, setRange] = useState<(typeof RANGES)[number][0]>('30');
  const [strategy, setStrategy] = useState('all');
  const [bank, setBank] = useState(10000);
  const [unit, setUnit] = useState(100);
  const [filter, setFilter] = useState<'all' | Outcome>('all');
  // Favoritos VIP: los favoritos marcados con ♛ (misma base de datos; quitar la marca no borra el favorito).
  const favFixtures = useMemo(() => (vip ? allFav.filter(f => f.pick?.vip) : allFav), [allFav, vip]);
  const items = useMemo(() => favFixtures.map(evaluate), [favFixtures]);
  const next = items.filter(i => i.outcome === 'pending' && statusKind(i.f.status.short) !== 'finished').sort((a, b) => Date.parse(a.f.date) - Date.parse(b.f.date));
  const history = items.filter(i => i.outcome !== 'pending' || statusKind(i.f.status.short) === 'finished');

  async function refresh() {
    setBusy(true);
    const dates = [...new Set(allFav.map(f => dateKey(new Date(f.date))))];
    let updated = 0; let failed = 0;
    const out = [...allFav]; // siempre la base completa: en VIP no se pierden los demás favoritos
    for (const d of dates) {
      try {
        const r = await loadFixtures(d, true);
        for (let i = 0; i < out.length; i++) {
          const fresh = r.items.find(x => x.id === out[i].id);
          if (fresh) { out[i] = { ...fresh, pick: out[i].pick }; updated++; }
        }
      } catch { failed++; }
    }
    await replaceAll({ favFixtures: out });
    setBusy(false);
    notify(failed ? `${updated} actualizados; ${failed} fechas no disponibles` : `${updated} favoritos actualizados`, failed ? 'error' : 'ok');
  }

  const now = Date.now();
  const inRange = (i: Item) => {
    const t = Date.parse(i.f.date);
    if (range === 'all') return true;
    if (range === 'month') { const d = new Date(); return t >= new Date(d.getFullYear(), d.getMonth(), 1).getTime(); }
    return t >= now - Number(range) * 86400_000;
  };
  const ranged = history.filter(inRange);
  const strategies = [...new Set(history.map(i => i.strategy))];
  const scoped = ranged.filter(i => strategy === 'all' || i.strategy === strategy);
  const sum = (list: Item[]) => {
    const settled = list.filter(i => i.outcome === 'won' || i.outcome === 'lost');
    const won = settled.filter(i => i.outcome === 'won').length;
    const units = settled.reduce((s, i) => s + i.units, 0);
    const odds = settled.map(i => i.f.pick?.odd ?? 0);
    return {
      settled: settled.length, won, lost: settled.length - won, units, rate: settled.length ? won / settled.length : null,
      yieldPct: settled.length ? (units / settled.length) * 100 : null, avgOdd: odds.length ? odds.reduce((a, b) => a + b, 0) / odds.length : null,
      noalert: list.filter(i => i.outcome === 'noalert').length,
    };
  };
  const s = sum(scoped);
  const chrono = scoped.filter(i => i.outcome === 'won' || i.outcome === 'lost').sort((a, b) => Date.parse(a.f.date) - Date.parse(b.f.date));
  let acc = 0;
  const curve = chrono.map(i => (acc += i.units));
  let bestRun = 0; let run = 0; let current = 0;
  for (const i of chrono) { run = i.outcome === 'won' ? run + 1 : 0; bestRun = Math.max(bestRun, run); }
  for (let k = chrono.length - 1; k >= 0; k--) { if (chrono[k].outcome === 'won') current++; else break; }
  const tableRows = scoped.filter(i => filter === 'all' || i.outcome === filter).sort((a, b) => Date.parse(b.f.date) - Date.parse(a.f.date));
  const sign = (v: number, d = 2) => `${v >= 0 ? '+' : ''}${v.toFixed(d)}`;

  return (
    <div className="bp-page">
      <div className="bp-row between" style={{ marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>{vip ? '♛ Favoritos VIP' : '⭐ Favoritos'}</h2>
        <div className="bp-row" style={{ flexWrap: 'wrap' }}>
          <button type="button" className={`bp-pill sm ${tab === 'next' ? 'on' : ''}`} onClick={() => setTab('next')}>Próximos ({next.length})</button>
          <button type="button" className={`bp-pill sm ${tab === 'hist' ? 'on' : ''}`} onClick={() => setTab('hist')}>Historial ({history.length})</button>
          <button type="button" className={`bp-pill sm ${tab === 'teams' ? 'on' : ''}`} onClick={() => setTab('teams')}>Equipos ({favTeams.length})</button>
          <button type="button" className="bp-pill sm" disabled={busy || !favFixtures.length} onClick={() => void refresh()}>{busy ? 'Actualizando…' : '↻ Actualizar resultados'}</button>
        </div>
      </div>

      {tab === 'next' && (next.length ? (
        <div style={{ overflowX: 'auto' }}>
          <table className="bp-dt">
            <thead><tr><th>Fecha</th><th>Hora</th><th className="l">Partido</th><th className="l">Liga</th><th className="l">Mercado</th><th>Cuota</th><th className="l">Perfil</th><th /></tr></thead>
            <tbody>{next.map(i => (
              <tr key={i.f.id}>
                <td>{shortDate(i.f.date)}</td><td>{hour(i.f.date)}</td>
                <td className="l"><button type="button" className="bp-a" style={{ color: 'var(--text)' }} onClick={() => go(`explorar/partido/${dateKey(new Date(i.f.date))}/${i.f.id}`)}>{i.f.home_team.name} vs {i.f.away_team.name}</button></td>
                <td className="l bp-muted">{i.f.competition}</td><td className="l">{i.marketLabel}</td>
                <td>{i.f.pick?.odd ? odd(i.f.pick.odd) : <span className="bp-muted">sin cuota</span>}</td><td className="l">{i.strategy}</td>
                <td><button type="button" className="bp-star on" onClick={() => toggleFavFixture(i.f)} aria-label="Quitar de favoritos">★</button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <p className="bp-note" style={{ textAlign: 'center', marginTop: 30 }}>No tenés partidos guardados por jugarse. En <b>Pre partido</b> tocá la estrella ☆ de un partido para guardarlo acá. Cuando terminan pasan al <b>Historial</b>.</p>)}

      {tab === 'hist' && (
        <>
          <div className="bp-row" style={{ flexWrap: 'wrap' }}>
            {RANGES.map(([id, label]) => <button type="button" key={id} className={`bp-pill sm ${range === id ? 'on' : ''}`} onClick={() => setRange(id)}>{label}</button>)}
          </div>
          <div className="bp-strats">
            {['all', ...strategies].map(st => {
              const x = sum(ranged.filter(i => st === 'all' || i.strategy === st));
              return (
                <button type="button" key={st} className={`bp-strat ${strategy === st ? 'on' : ''}`} onClick={() => setStrategy(st)}>
                  <b>{st === 'all' ? 'Todas' : st}</b>
                  <span className={x.units >= 0 ? 'ok' : 'ko'} style={{ fontWeight: 700 }}>{sign(x.units)}U</span> <small className="bp-muted">{x.settled} apuestas</small>
                </button>
              );
            })}
          </div>
          <div className="bp-row" style={{ flexWrap: 'wrap', marginBottom: 10, fontSize: 12 }}>
            <label className="bp-row">Bank inicial $<input type="number" value={bank} onChange={e => setBank(Number(e.target.value) || 0)} style={{ width: 90 }} /></label>
            <label className="bp-row">1U = $<input type="number" value={unit} onChange={e => setUnit(Number(e.target.value) || 0)} style={{ width: 70 }} /></label>
            <span className="bp-muted">Monto por apuesta: 1U a la cuota guardada al marcar el favorito.</span>
          </div>
          <div className="bp-kpis">
            <div className="bp-kpi"><span>Tasa de acierto</span><b style={{ color: 'var(--accent)' }}>{s.rate == null ? '—' : `${(s.rate * 100).toFixed(1)}%`}</b><small>{s.won} ganadas · {s.lost} perdidas</small></div>
            <div className="bp-kpi"><span>Yield</span><b className={(s.yieldPct ?? 0) >= 0 ? 'ok' : 'ko'}>{s.yieldPct == null ? '—' : `${sign(s.yieldPct, 1)}%`}</b><small>{s.yieldPct == null ? '—' : s.yieldPct >= 0 ? 'Rentable' : 'En pérdida'}</small></div>
            <div className="bp-kpi"><span>Unidades</span><b className={s.units >= 0 ? 'ok' : 'ko'}>{sign(s.units)}U</b><small>{s.settled.toFixed(2)}U apostadas</small></div>
            <div className="bp-kpi"><span>Cuota media guardada</span><b>{odd(s.avgOdd)}</b><small>de los liquidados</small></div>
            <div className="bp-kpi"><span>Bank inicial</span><b>$ {bank.toLocaleString('es-CO')}</b><small>1U = $ {unit}</small></div>
            <div className="bp-kpi"><span>Beneficio</span><b className={s.units >= 0 ? 'ok' : 'ko'}>{s.units >= 0 ? '+' : '-'}$ {Math.abs(Math.round(s.units * unit)).toLocaleString('es-CO')}</b><small>en el período</small></div>
            <div className="bp-kpi"><span>Saldo</span><b>$ {Math.round(bank + s.units * unit).toLocaleString('es-CO')}</b><small>bank + beneficio</small></div>
            <div className="bp-kpi"><span>Sin cuota</span><b className="bp-muted">{s.noalert}</b><small>no suman ni restan</small></div>
          </div>
          <div className="bp-2col">
            <div className="bp-box"><h4>Beneficio <small className={s.units >= 0 ? 'ok' : 'ko'}>{sign(s.units)}U</small></h4><Curve values={curve} /></div>
            <div className="bp-box"><h4>Rendimiento</h4>
              <div className="bp-donut"><Donut rate={s.rate} /></div>
              <div className="bp-row between" style={{ textAlign: 'center' }}>
                <div><b className="ok" style={{ fontSize: 20 }}>{s.won}</b><br /><small className="bp-muted">ganadas</small></div>
                <div><b className="ko" style={{ fontSize: 20 }}>{s.lost}</b><br /><small className="bp-muted">perdidas</small></div>
                <div><b style={{ fontSize: 20, color: 'var(--warn)' }}>{next.length}</b><br /><small className="bp-muted">pendientes</small></div>
              </div>
              <div className="bp-row between" style={{ textAlign: 'center', marginTop: 10, fontSize: 12 }}>
                <div><b style={{ color: 'var(--warn)' }}>{odd(s.avgOdd)}</b><br /><small className="bp-muted">Cuota media</small></div>
                <div><b>+{bestRun}</b><br /><small className="bp-muted">Mejor racha</small></div>
                <div><b className="ok">+{current}</b><br /><small className="bp-muted">Racha actual</small></div>
              </div>
            </div>
          </div>
          <div className="bp-2col">
            <div className="bp-box">
              <div className="bp-row between" style={{ flexWrap: 'wrap' }}><h4>Partidos</h4>
                <div className="bp-row" style={{ flexWrap: 'wrap' }}>
                  {([['all', 'Todos'], ['won', 'Ganadas'], ['lost', 'Perdidas'], ['noalert', 'Sin cuota'], ['void', 'Nulos']] as const).map(([id, l]) => (
                    <button type="button" key={id} className={`bp-pill xs ${filter === id ? 'on' : ''}`} onClick={() => setFilter(id)}>{l}</button>
                  ))}
                </div>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table className="bp-dt">
                  <thead><tr><th>Fecha</th><th className="l">Partido</th><th className="l">Mercado</th><th>Cuota</th><th>Resultado</th><th>Unidades</th><th /></tr></thead>
                  <tbody>{tableRows.map(i => (
                    <tr key={i.f.id}>
                      <td>{shortDate(i.f.date)}</td>
                      <td className="l">{i.f.home_team.name} vs {i.f.away_team.name}<br /><small className="bp-muted">{i.f.competition} · 1T {i.f.halftime?.home ?? '—'}-{i.f.halftime?.away ?? '—'} · FT {i.f.goals.home ?? '—'}-{i.f.goals.away ?? '—'}</small></td>
                      <td className="l">{i.marketLabel}</td>
                      <td>{i.f.pick?.odd ? odd(i.f.pick.odd) : '—'}</td>
                      <td><span className={`bp-res ${i.outcome === 'won' ? 'w' : i.outcome === 'lost' ? 'l' : 'd'}`}>{i.outcome === 'won' ? 'Ganada' : i.outcome === 'lost' ? 'Perdida' : i.outcome === 'noalert' ? 'Sin cuota' : i.outcome === 'void' ? 'Nulo' : 'Pendiente'}</span></td>
                      <td className={i.units > 0 ? 'ok' : i.units < 0 ? 'ko' : 'bp-muted'}>{i.units ? `${sign(i.units)}U` : '—'}</td>
                      <td><button type="button" className="bp-linkbtn" aria-label="Quitar" onClick={() => toggleFavFixture(i.f)}>🗑</button></td>
                    </tr>
                  ))}</tbody>
                </table>
                {!tableRows.length && <p className="bp-note">Sin partidos en este período. Tocá «Actualizar resultados» para traer los marcadores finales.</p>}
              </div>
            </div>
            <div className="bp-box"><h4>Por estrategia</h4>
              <table className="bp-dt"><thead><tr><th className="l">Estrategia</th><th>Apuestas</th><th>Acierto</th><th>Yield</th></tr></thead>
                <tbody>{strategies.map(st => { const x = sum(ranged.filter(i => i.strategy === st)); return (
                  <tr key={st}><td className="l">{st}</td><td>{x.settled}</td><td>{x.rate == null ? '—' : `${Math.round(x.rate * 100)}%`}</td><td className={(x.yieldPct ?? 0) >= 0 ? 'ok' : 'ko'}>{x.yieldPct == null ? '—' : `${sign(x.yieldPct, 1)}%`}</td></tr>
                ); })}</tbody></table>
              <p className="bp-note">La estrategia es el perfil activo al guardar el favorito. Cada favorito cuenta como 1U a la cuota guardada; sin cuota no suma ni resta.</p>
            </div>
          </div>
        </>
      )}

      {tab === 'teams' && (favTeams.length ? (
        <table className="bp-dt"><thead><tr><th className="l">Equipo</th><th className="l">Liga</th><th /></tr></thead>
          <tbody>{favTeams.map(t => (
            <tr key={t.id}><td className="l">{t.name}</td><td className="l bp-muted">{t.league ?? '—'}</td>
              <td><button type="button" className="bp-linkbtn" onClick={() => toggleFavTeam(t)}>Quitar</button>
                {t.leagueId && t.season && <button type="button" className="bp-a" onClick={() => go(`explorar/liga/${t.leagueId}/${t.season}`)}>Ver liga</button>}</td></tr>
          ))}</tbody></table>
      ) : <p className="bp-note">Sin equipos favoritos. Se agregan desde el Explorador.</p>)}
    </div>
  );
}

function Curve({ values }: { values: number[] }) {
  if (values.length < 2) return <p className="bp-note">Hacen falta al menos dos favoritos liquidados con cuota para el gráfico.</p>;
  const w = 600; const h = 200; const pad = 24;
  const min = Math.min(0, ...values); const max = Math.max(0, ...values);
  const x = (i: number) => pad + (i / (values.length - 1)) * (w - pad * 2);
  const y = (v: number) => h - pad - ((v - min) / (max - min || 1)) * (h - pad * 2);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 'auto' }} role="img" aria-label="Beneficio acumulado">
      <line x1={pad} x2={w - pad} y1={y(0)} y2={y(0)} stroke="#2a323d" />
      <path d={`${d} L${x(values.length - 1)},${y(min)} L${x(0)},${y(min)} Z`} fill="rgba(126,231,135,.12)" />
      <path d={d} fill="none" stroke="#56c26b" strokeWidth={2.5} />
      <text x={4} y={y(max) + 4} fill="#8b949e" fontSize={11}>{max.toFixed(1)}U</text>
      <text x={4} y={y(min) + 4} fill="#8b949e" fontSize={11}>{min.toFixed(1)}U</text>
    </svg>
  );
}

function Donut({ rate }: { rate: number | null }) {
  const r = 52; const c = 2 * Math.PI * r; const p = rate ?? 0;
  return (
    <svg width={140} height={140} viewBox="0 0 140 140" role="img" aria-label="Tasa de acierto">
      <circle cx={70} cy={70} r={r} fill="none" stroke="#3b1c1f" strokeWidth={12} />
      {p > 0 && <circle cx={70} cy={70} r={r} fill="none" stroke="#3fb6ff" strokeWidth={12} strokeDasharray={`${c * p} ${c}`} transform="rotate(-90 70 70)" strokeLinecap="round" />}
      <text x={70} y={76} textAnchor="middle" fill="#e6edf3" fontSize={26} fontWeight={700}>{rate == null ? '—' : `${Math.round(p * 100)}%`}</text>
    </svg>
  );
}
