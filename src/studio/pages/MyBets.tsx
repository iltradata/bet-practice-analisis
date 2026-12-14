import { useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { Bet, BetStatus } from '../../domain';
import { useStudio } from '../store';
import { Empty, Notice, dateKey, go, num, odd, pct, shortDate, signed } from '../ui';

const STATUS: Record<BetStatus, string> = { pending: 'Pendiente', won: 'Ganado', lost: 'Perdido', void: 'Nulo' };
const profitOf = (b: Bet) => (b.status === 'won' ? b.stake * (b.odds - 1) : b.status === 'lost' ? -b.stake : 0);

function summarize(bets: Bet[]) {
  const settled = bets.filter(b => b.status === 'won' || b.status === 'lost');
  const staked = settled.reduce((s, b) => s + b.stake, 0);
  const profit = settled.reduce((s, b) => s + profitOf(b), 0);
  const won = settled.filter(b => b.status === 'won').length;
  return {
    total: bets.length, pending: bets.filter(b => (b.status ?? 'pending') === 'pending').length,
    settled: settled.length, won, staked, profit,
    rate: settled.length ? won / settled.length : null, yieldPct: staked ? (profit / staked) * 100 : null,
    avgOdd: settled.length ? settled.reduce((s, b) => s + b.odds, 0) / settled.length : null,
  };
}

export function MyBets() {
  const { bets, setBetStatus, removeBet } = useStudio();
  const [filter, setFilter] = useState<'all' | BetStatus>('all');
  const rows = useMemo(() => bets.map((b, index) => ({ b, index }))
    .filter(({ b }) => filter === 'all' || (b.status ?? 'pending') === filter)
    .sort((x, y) => Date.parse(y.b.kickoff ?? y.b.createdAt) - Date.parse(x.b.kickoff ?? x.b.createdAt)), [bets, filter]);
  const s = useMemo(() => summarize(bets), [bets]);
  const byMarket = useMemo(() => {
    const m = new Map<string, Bet[]>();
    for (const b of bets) m.set(b.marketLabel ?? b.marketId, [...(m.get(b.marketLabel ?? b.marketId) ?? []), b]);
    return [...m.entries()].map(([label, list]) => ({ label, ...summarize(list) })).filter(r => r.settled).sort((a, b) => b.settled - a.settled);
  }, [bets]);

  return (
    <div className="st-page">
      <div className="st-tiles">
        <div className="st-tile"><span>Registros</span><b>{s.total}</b><small>{s.pending} pendientes · {s.settled} liquidados</small></div>
        <div className="st-tile"><span>Beneficio</span><b className={s.profit >= 0 ? 'pos' : 'neg'}>{signed(s.profit, 2)}</b><small>apostado {num(s.staked)}</small></div>
        <div className="st-tile"><span>Yield</span><b className={(s.yieldPct ?? 0) >= 0 ? 'pos' : 'neg'}>{signed(s.yieldPct, 2, '%')}</b><small>sobre liquidados</small></div>
        <div className="st-tile"><span>Acierto</span><b>{pct(s.rate, 1)}</b><small>{s.won} de {s.settled}</small></div>
        <div className="st-tile"><span>Cuota media</span><b>{odd(s.avgOdd)}</b><small>liquidados</small></div>
      </div>
      <Notice kind="info">Registro de práctica guardado solo en este navegador. La liquidación es manual: marca cada registro como ganado, perdido o nulo cuando conozcas el resultado. Los nulos no cuentan en el rendimiento.</Notice>
      <section className="st-card">
        <div className="st-row between wrap">
          <h3>Registros</h3>
          <div className="st-seg">
            {(['all', 'pending', 'won', 'lost', 'void'] as const).map(k => (
              <button type="button" key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{k === 'all' ? 'Todos' : STATUS[k]}</button>
            ))}
          </div>
        </div>
        {rows.length ? (
          <div className="st-scroll-x">
            <table className="st-dtable">
              <thead><tr><th>Fecha</th><th>Partido</th><th>Mercado</th><th>Casa</th><th>Cuota</th><th>Importe</th><th>Estado</th><th>Neto</th><th /></tr></thead>
              <tbody>{rows.map(({ b, index }) => (
                <tr key={`${b.createdAt}-${index}`}>
                  <td>{shortDate(b.kickoff ?? b.createdAt)}</td>
                  <td>
                    <button type="button" className="st-link" disabled={!b.kickoff}
                      onClick={() => b.kickoff && go(`explorar/partido/${dateKey(new Date(b.kickoff))}/${b.fixtureId}`)}>
                      {b.home && b.away ? `${b.home} – ${b.away}` : `Partido ${b.fixtureId}`}
                    </button>
                    <small> {b.league}</small>
                  </td>
                  <td>{b.marketLabel ?? b.marketId}</td>
                  <td>{b.bookmaker}</td>
                  <td className="b">{odd(b.odds)}</td>
                  <td>{num(b.stake)}</td>
                  <td>
                    <select className={`st-status ${b.status ?? 'pending'}`} value={b.status ?? 'pending'} onChange={e => setBetStatus(index, e.target.value as BetStatus)} aria-label="Estado">
                      {(Object.keys(STATUS) as BetStatus[]).map(k => <option key={k} value={k}>{STATUS[k]}</option>)}
                    </select>
                  </td>
                  <td className={profitOf(b) > 0 ? 'pos' : profitOf(b) < 0 ? 'neg' : ''}>{(b.status ?? 'pending') === 'pending' ? '—' : signed(profitOf(b), 2)}</td>
                  <td><button type="button" className="st-icon" aria-label="Eliminar registro" onClick={() => { if (window.confirm('¿Eliminar este registro?')) removeBet(index); }}><Trash2 size={14} /></button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <Empty title={bets.length ? 'Ningún registro con este estado' : 'Aún no hay registros'} text={bets.length ? undefined : 'Usa el icono de boleto en Prepartido o “Registrar” en el Explorador.'} />}
      </section>
      {byMarket.length > 0 && (
        <section className="st-card">
          <h3>Rendimiento por mercado (liquidados)</h3>
          <table className="st-dtable"><thead><tr><th>Mercado</th><th>Liquidados</th><th>Acierto</th><th>Apostado</th><th>Beneficio</th><th>Yield</th></tr></thead>
            <tbody>{byMarket.map(r => <tr key={r.label}><td>{r.label}</td><td>{r.settled}</td><td>{pct(r.rate)}</td><td>{num(r.staked)}</td>
              <td className={r.profit >= 0 ? 'pos' : 'neg'}>{signed(r.profit, 2)}</td><td>{signed(r.yieldPct, 1, '%')}</td></tr>)}</tbody></table>
        </section>
      )}
    </div>
  );
}
