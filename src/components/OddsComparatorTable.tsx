import { Bookmark, Star } from 'lucide-react';
import { BOOKMAKERS, type AnalysisProfile, type Fixture, type HistoricalMatch, type Metric } from '../domain';
import { calculateMarketValue } from '../engine';
import { marketById } from '../markets';
import { getBookmakerOdds, getMetric, oddsLabel, valueLabel } from '../metrics';

type OddsComparatorTableProps = {
  fixtures: Fixture[];
  marketId: string;
  history: HistoricalMatch[];
  profile: AnalysisProfile;
  favoriteIds: number[];
  metricsByFixture: Map<number, Record<string, Metric>>;
  onToggleFavorite: (id: number) => void;
  onOpenSample: (f: Fixture) => void;
  onOpenOdds: (f: Fixture) => void;
  onOpenTrack: (f: Fixture) => void;
};

export function OddsComparatorTable({
  fixtures,
  marketId,
  history,
  profile,
  favoriteIds,
  metricsByFixture,
  onToggleFavorite,
  onOpenSample,
  onOpenOdds,
  onOpenTrack,
}: OddsComparatorTableProps) {
  const market = marketById(marketId);
  const favoriteHouses = BOOKMAKERS.filter(b => profile.favorites.bookmakers.includes(b));
  const visibleHouses = favoriteHouses.length > 0 ? favoriteHouses : [...BOOKMAKERS];

  return (
    <div className="table-scroll">
      <table className="comparator-table">
        <thead>
          <tr>
            <th>COMPETICIÓN / HORA</th>
            <th>PARTIDO</th>
            <th>PROB. / JUSTA</th>
            {visibleHouses.map(house => (
              <th key={house}>
                {house.toUpperCase()}
                {favoriteHouses.includes(house) && favoriteHouses.length < BOOKMAKERS.length ? ' ★' : ''}
              </th>
            ))}
            <th>MEJOR CUOTA</th>
            <th>VALOR</th>
            <th>ACCIONES</th>
          </tr>
        </thead>
        <tbody>
          {fixtures.map(f => {
            const metric = metricsByFixture.get(f.id)?.[marketId] ?? getMetric(f, marketId, profile, 'best', history);
            const bestQuote = getBookmakerOdds(f, marketId, 'best', profile.favorites.bookmakers);
            const bestValue = calculateMarketValue(bestQuote.odds ?? undefined, metric.fair);
            const isFav = favoriteIds.includes(f.id);
            const allOdds = f.odds[marketId] ?? {};

            return (
              <tr key={f.id}>
                <td>
                  <b className="league-cell">{f.league}</b>
                  <small>
                    {f.country} · {new Date(f.kickoff).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}
                  </small>
                </td>
                <td>
                  <div className="teams">
                    <b>
                      {f.home} <span>vs</span> {f.away}
                    </b>
                    <small>{market?.label ?? marketId}</small>
                  </div>
                </td>
                <td>
                  <div className="num-cell">
                    <b>{oddsLabel(metric.fair)}</b>
                    <small className="cell-sample">
                      {Math.round(metric.rate)}% · n={metric.n}
                    </small>
                  </div>
                </td>
                {visibleHouses.map(house => {
                  const price = allOdds[house];
                  const houseVal = calculateMarketValue(price, metric.fair);
                  const isBest = bestQuote.house === house && price != null;
                  return (
                    <td key={house} className={isBest ? 'best-house-cell' : ''}>
                      <b>{oddsLabel(price)}</b>
                      <small className={`cell-sample ${houseVal != null && houseVal >= 0 ? 'green-text' : ''}`}>
                        {valueLabel(houseVal)}
                      </small>
                    </td>
                  );
                })}
                <td>
                  <b>{oddsLabel(bestQuote.odds)}</b>
                  <small className="cell-sample">{bestQuote.house ?? '—'}</small>
                </td>
                <td>
                  <span className={`value ${bestValue == null ? '' : bestValue >= 0 ? 'positive' : 'negative'}`}>
                    {valueLabel(bestValue)}
                  </span>
                </td>
                <td>
                  <div className="row-actions">
                    <button
                      type="button"
                      className={`icon star-button ${isFav ? 'is-fav' : ''}`}
                      onClick={() => onToggleFavorite(f.id)}
                      title={isFav ? 'Quitar de favoritos' : 'Guardar en favoritos'}
                    >
                      <Star size={15} fill={isFav ? 'currentColor' : 'none'} />
                    </button>
                    <button type="button" className="icon" onClick={() => onOpenSample(f)} title="Ver muestra histórica">
                      n
                    </button>
                    <button type="button" className="icon" onClick={() => onOpenOdds(f)} title="Detalle de todas las casas">
                      ↗
                    </button>
                    <button type="button" className="icon tracked" onClick={() => onOpenTrack(f)} title="Seguir en Mis partidos">
                      <Bookmark size={15} />
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
