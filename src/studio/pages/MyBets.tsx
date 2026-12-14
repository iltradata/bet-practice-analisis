import { useMemo } from 'react';
import { MyMatchesPanel } from '../../components/MyMatchesPanel';
import { useStudio } from '../store';
import { Empty, Notice, num, pct, signed } from '../ui';

export function MyBets() {
  const { bets, setBetStatus, removeBet } = useStudio();
  const byMarket = useMemo(() => {
    const m = new Map<string, { label: string; n: number; won: number; staked: number; profit: number }>();
    for (const b of bets) {
      if (!b.status || b.status === 'pending' || b.status === 'void') continue;
      const r = m.get(b.marketId) ?? { label: b.marketLabel ?? b.marketId, n: 0, won: 0, staked: 0, profit: 0 };
      r.n++; r.staked += b.stake;
      if (b.status === 'won') { r.won++; r.profit += b.stake * (b.odds - 1); } else r.profit -= b.stake;
      m.set(b.marketId, r);
    }
    return [...m.values()].sort((a, b) => b.n - a.n);
  }, [bets]);
  return (
    <div className="st-page">
      <Notice kind="info">Registro de práctica guardado solo en este navegador. La liquidación es manual: marca cada registro como ganado, perdido o nulo cuando conozcas el resultado.</Notice>
      {bets.length ? <MyMatchesPanel bets={bets} fixtures={[]} onStatus={setBetStatus} onRemove={removeBet} /> : <Empty title="Aún no hay registros" text="Usa el icono de boleto en Prepartido o “Registrar” en el Explorador." />}
      {byMarket.length > 0 && (
        <section className="st-card">
          <h3>Rendimiento por mercado (liquidados)</h3>
          <table className="st-dtable"><thead><tr><th>Mercado</th><th>Registros</th><th>Acierto</th><th>Apostado</th><th>Beneficio</th><th>Yield</th></tr></thead>
            <tbody>{byMarket.map(r => <tr key={r.label}><td>{r.label}</td><td>{r.n}</td><td>{pct(r.won / r.n)}</td><td>{num(r.staked)}</td>
              <td className={r.profit >= 0 ? 'pos' : 'neg'}>{signed(r.profit, 2)}</td><td>{signed((r.profit / r.staked) * 100, 1, '%')}</td></tr>)}</tbody></table>
        </section>
      )}
    </div>
  );
}
