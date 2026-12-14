import { useMemo, useState } from 'react';
import { Bookmark, Trash2 } from 'lucide-react';
import type { Bet, BetStatus, Fixture } from '../domain';
import { marketById } from '../markets';

type MyMatchesPanelProps = {
  bets: Bet[];
  fixtures: Fixture[];
  onStatus: (index: number, status: BetStatus) => void;
  onRemove: (index: number) => void;
};

export function MyMatchesPanel({ bets, fixtures, onStatus, onRemove }: MyMatchesPanelProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | BetStatus>('all');

  const summary = useMemo(() => {
    let totalStaked = 0;
    let settledStaked = 0;
    let totalReturn = 0;
    let wonReturn = 0;
    let voidRefund = 0;
    let netProfit = 0;
    let wonCount = 0;
    let lostCount = 0;
    let voidCount = 0;
    let pendingCount = 0;

    for (const b of bets) {
      const status = b.status ?? 'pending';
      totalStaked += b.stake;
      if (status === 'won') {
        wonCount++;
        settledStaked += b.stake;
        const ret = b.stake * b.odds;
        wonReturn += ret;
        totalReturn += ret;
        netProfit += b.stake * (b.odds - 1);
      } else if (status === 'lost') {
        lostCount++;
        settledStaked += b.stake;
        netProfit -= b.stake;
      } else if (status === 'void') {
        voidCount++;
        voidRefund += b.stake;
        totalReturn += b.stake;
      } else {
        pendingCount++;
      }
    }

    const roi = settledStaked > 0 ? (netProfit / settledStaked) * 100 : 0;
    return {
      totalStaked,
      settledStaked,
      totalReturn,
      wonReturn,
      voidRefund,
      netProfit,
      roi,
      wonCount,
      lostCount,
      voidCount,
      pendingCount,
    };
  }, [bets]);

  const indexedBets = useMemo(
    () =>
      bets
        .map((bet, index) => ({ bet, index }))
        .filter(({ bet }) => statusFilter === 'all' || (bet.status ?? 'pending') === statusFilter),
    [bets, statusFilter],
  );

  if (!bets.length) {
    return (
      <section className="panel">
        <div className="empty">
          <Bookmark />
          <b>Sin partidos seguidos</b>
          <span>Desde Pre partido, Cuotas o Favoritos agrega un encuentro para registrar cuota, mercado e importe.</span>
        </div>
      </section>
    );
  }

  return (
    <section className="panel my-matches-panel">
      <div className="panel-title">
        <div>
          <h2>Seguimientos guardados</h2>
          <p>Registro local con snapshot del partido, liquidación manual y rendimiento neto.</p>
        </div>
        <span className="pill">{bets.length} SEGUIDOS</span>
      </div>

      <div className="summary-grid compact">
        <div className="summary-card">
          <span>INVERSIÓN TOTAL</span>
          <strong>{summary.totalStaked.toFixed(2)}</strong>
          <small>
            Resuelta: {summary.settledStaked.toFixed(2)} · Pend.: {summary.pendingCount}
          </small>
        </div>
        <div className="summary-card">
          <span>RETORNO BRUTO</span>
          <strong>{summary.totalReturn.toFixed(2)}</strong>
          <small>
            Ganadas: {summary.wonReturn.toFixed(2)} · Anuladas: {summary.voidRefund.toFixed(2)}
          </small>
        </div>
        <div className="summary-card">
          <span>GANANCIA NETA</span>
          <strong className={summary.netProfit >= 0 ? 'green-text' : 'red-text'}>
            {summary.netProfit >= 0 ? '+' : ''}
            {summary.netProfit.toFixed(2)}
          </strong>
          <small>
            G: {summary.wonCount} · P: {summary.lostCount} · A: {summary.voidCount}
          </small>
        </div>
        <div className="summary-card">
          <span>ROI (YIELD)</span>
          <strong className={summary.roi >= 0 ? 'green-text' : 'red-text'}>
            {summary.settledStaked > 0 ? `${summary.roi >= 0 ? '+' : ''}${summary.roi.toFixed(1)}%` : '—'}
          </strong>
          <small>Sobre apuestas ganadas/perdidas</small>
        </div>
      </div>

      <div className="market-tabs">
        {(
          [
            ['all', `Todas (${bets.length})`],
            ['pending', `Pendientes (${summary.pendingCount})`],
            ['won', `Ganadas (${summary.wonCount})`],
            ['lost', `Perdidas (${summary.lostCount})`],
            ['void', `Anuladas (${summary.voidCount})`],
          ] as const
        ).map(([key, label]) => (
          <button type="button" key={key} className={statusFilter === key ? 'chosen' : ''} onClick={() => setStatusFilter(key)}>
            {label}
          </button>
        ))}
      </div>

      <div className="table-scroll">
        <table className="tracked-table">
          <thead>
            <tr>
              <th>PARTIDO / MERCADO</th>
              <th>CASA</th>
              <th>CUOTA</th>
              <th>IMPORTE</th>
              <th>ESTADO</th>
              <th>NETO</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {indexedBets.map(({ bet: b, index }) => {
              const f = fixtures.find(x => x.id === b.fixtureId);
              const home = b.home ?? f?.home;
              const away = b.away ?? f?.away;
              const league = b.league ?? f?.league ?? 'Competición local';
              const marketLabel = b.marketLabel ?? marketById(b.marketId)?.label ?? b.marketId;
              const status = b.status ?? 'pending';
              const profit =
                status === 'won' ? b.stake * (b.odds - 1) : status === 'lost' ? -b.stake : status === 'void' ? 0 : null;
              const matchTitle = home && away ? `${home} vs ${away}` : `Partido #${b.fixtureId}`;

              return (
                <tr key={`${b.fixtureId}-${b.marketId}-${b.createdAt}`}>
                  <td>
                    <b>{matchTitle}</b>{' '}
                    <span className={`source-tag ${b.source === 'real' ? 'real' : 'demo'}`}>{b.source === 'real' ? 'REAL' : b.source === 'imported' ? 'IMPORTADO' : 'DEMO'}</span>
                    <small>
                      {marketLabel} · {league} · {new Date(b.createdAt).toLocaleDateString('es-CO')}
                    </small>
                  </td>
                  <td>{b.bookmaker === 'best' ? 'Mejor cuota' : b.bookmaker}</td>
                  <td>{b.odds.toFixed(2)}</td>
                  <td>{b.stake.toFixed(2)}</td>
                  <td>
                    <select
                      aria-label={`Estado de ${matchTitle}`}
                      value={status}
                      onChange={e => onStatus(index, e.target.value as BetStatus)}
                    >
                      <option value="pending">Pendiente</option>
                      <option value="won">Ganada</option>
                      <option value="lost">Perdida</option>
                      <option value="void">Anulada</option>
                    </select>
                  </td>
                  <td className={profit == null ? '' : profit > 0 ? 'green-text' : profit < 0 ? 'red-text' : ''}>
                    {profit === null ? '—' : `${profit > 0 ? '+' : ''}${profit.toFixed(2)}`}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="icon"
                      aria-label={`Quitar seguimiento de ${matchTitle}`}
                      onClick={() => onRemove(index)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {!indexedBets.length && (
        <div className="empty">
          <b>No hay apuestas en ese estado</b>
          <span>Cambia el filtro superior para ver otros seguimientos guardados.</span>
        </div>
      )}
    </section>
  );
}
