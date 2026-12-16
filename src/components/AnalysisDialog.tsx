import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { BOOKMAKERS, type AnalysisProfile, type Fixture, type HistoricalMatch, type RangeMap } from '../domain';
import { marketById, markets, statisticDefinitions, streakLabel } from '../markets';
import { getBookmakerOdds, getMetric, oddsLabel } from '../metrics';

type AnalysisDialogProps = {
  type: 'filters' | 'sample' | 'odds' | 'track';
  fixture: Fixture | null;
  history: HistoricalMatch[];
  profile: AnalysisProfile;
  marketIds: string[];
  statIds: string[];
  streakIds: string[];
  ranges: RangeMap;
  setRanges: (r: RangeMap) => void;
  bookmaker: string;
  onClose: () => void;
  onSaveTrack: (payload: { fixture: Fixture; marketId: string; bookmaker: string; odds: number; stake: number }) => void;
};

function RangeField({
  label,
  range,
  onChange,
}: {
  label: string;
  range: { min: string; max: string };
  onChange: (field: 'min' | 'max', value: string) => void;
}) {
  return (
    <label className="range-field">
      {label}
      <div>
        <input type="number" placeholder="De" value={range.min} onChange={e => onChange('min', e.target.value)} />
        <input type="number" placeholder="A" value={range.max} onChange={e => onChange('max', e.target.value)} />
      </div>
    </label>
  );
}

export function AnalysisDialog({
  type,
  fixture,
  history,
  profile,
  marketIds,
  statIds,
  streakIds,
  ranges,
  setRanges,
  bookmaker,
  onClose,
  onSaveTrack,
}: AnalysisDialogProps) {
  const availableMarkets = marketIds.length > 0 ? marketIds : ['over05_ht'];
  const [tab, setTab] = useState('Mercados');
  const [modalMarketId, setModalMarketId] = useState(availableMarkets[0]);
  const [modalBookmaker, setModalBookmaker] = useState(bookmaker === 'best' ? 'Bet365' : bookmaker);
  const [modalOdds, setModalOdds] = useState('2.00');
  const [modalStake, setModalStake] = useState('10');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!fixture) return;
    const initialMarket = availableMarkets[0];
    const initialHouse = bookmaker === 'best' ? 'Bet365' : bookmaker;
    setModalMarketId(initialMarket);
    setModalBookmaker(initialHouse);
    const quote = getBookmakerOdds(fixture, initialMarket, initialHouse, profile.favorites.bookmakers);
    setModalOdds((quote.odds ?? 2).toFixed(2));
    setModalStake('10');
    setFormError('');
  }, [fixture, type, bookmaker]);

  if (type !== 'filters' && !fixture) return null;

  const activeMarket = marketById(modalMarketId);
  const metric = fixture ? getMetric(fixture, modalMarketId, profile, bookmaker, history) : null;

  const updateRange = (group: string, key: string, field: 'min' | 'max', value: string) =>
    setRanges({
      ...ranges,
      [group]: { ...ranges[group], [key]: { ...(ranges[group]?.[key] ?? { min: '', max: '' }), [field]: value } },
    });

  const rf = (group: string, key: string, label: string) => (
    <RangeField
      key={`${group}-${key}`}
      label={label}
      range={ranges[group]?.[key] ?? { min: '', max: '' }}
      onChange={(field, value) => updateRange(group, key, field, value)}
    />
  );

  const handleTrackMarketChange = (nextMarketId: string) => {
    setModalMarketId(nextMarketId);
    if (fixture) {
      const quote = getBookmakerOdds(fixture, nextMarketId, modalBookmaker, profile.favorites.bookmakers);
      if (quote.odds) setModalOdds(quote.odds.toFixed(2));
    }
    setFormError('');
  };

  const handleTrackBookmakerChange = (nextHouse: string) => {
    setModalBookmaker(nextHouse);
    if (fixture) {
      const quote = getBookmakerOdds(fixture, modalMarketId, nextHouse, profile.favorites.bookmakers);
      if (quote.odds) setModalOdds(quote.odds.toFixed(2));
    }
    setFormError('');
  };

  const submitTrack = () => {
    if (!fixture) return;
    const parsedOdds = Number(modalOdds);
    const parsedStake = Number(modalStake);
    if (!Number.isFinite(parsedOdds) || parsedOdds <= 1) {
      setFormError('La cuota tomada debe ser mayor que 1.00.');
      return;
    }
    if (!Number.isFinite(parsedStake) || parsedStake <= 0) {
      setFormError('El importe apostado debe ser mayor que 0.');
      return;
    }
    setFormError('');
    onSaveTrack({
      fixture,
      marketId: modalMarketId,
      bookmaker: modalBookmaker,
      odds: parsedOdds,
      stake: parsedStake,
    });
  };

  const marketChoices = markets.filter(m => availableMarkets.includes(m.id));

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section className="modal large-modal" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <span className="eyebrow">{fixture ? `${fixture.league} · ${fixture.country}` : 'FILTROS DE RANGO'}</span>
            <h2>{fixture ? `${fixture.home} vs ${fixture.away}` : 'Configurar rangos de columnas'}</h2>
            <p>{fixture ? new Date(fixture.kickoff).toLocaleString('es-CO') : 'Combina límites mínimos y máximos activos.'}</p>
          </div>
          <button type="button" className="icon" aria-label="Cerrar ventana" onClick={onClose}>
            <X />
          </button>
        </div>

        {type === 'filters' && (
          <>
            <div className="profile-tabs">
              {['Mercados', 'Estadísticas', 'Rachas', 'Varios'].map(t => (
                <button type="button" className={tab === t ? 'chosen' : ''} onClick={() => setTab(t)} key={t}>
                  {t}
                </button>
              ))}
            </div>
            <div className="range-filter-grid">
              {tab === 'Mercados' &&
                (marketIds.length > 0 ? (
                  marketIds
                    .flatMap(id => [
                      { key: `${id}:fair`, label: `${marketById(id)?.label} · Cuota justa` },
                      { key: `${id}:book`, label: `${marketById(id)?.label} · Cuota casa` },
                      { key: `${id}:value`, label: `${marketById(id)?.label} · Valor %` },
                    ])
                    .map(x => rf('odds', x.key, x.label))
                ) : (
                  <p className="muted">No hay mercados seleccionados en columnas.</p>
                ))}

              {tab === 'Estadísticas' &&
                (statIds.length > 0 ? (
                  statIds.flatMap(id => {
                    const name = statisticDefinitions.find(x => x.id === id)?.label ?? id;
                    return [
                      ['home', 'Local'],
                      ['away', 'Visitante'],
                      ['avg', 'Ambos (AVG)'],
                      ['n', 'Muestra (n)'],
                    ].map(([key, label]) => rf('stats', `${id}:${key}`, `${name} · ${label}`));
                  })
                ) : (
                  <p className="muted">No hay estadísticas seleccionadas en columnas.</p>
                ))}

              {tab === 'Rachas' &&
                (streakIds.length > 0 ? (
                  streakIds.flatMap(id => {
                    const name = streakLabel(id);
                    return [
                      ['home', 'Local'],
                      ['away', 'Visitante'],
                    ].map(([key, label]) => rf('streaks', `${id}:${key}`, `${name} · ${label}`));
                  })
                ) : (
                  <p className="muted">No hay rachas seleccionadas en columnas.</p>
                ))}

              {tab === 'Varios' &&
                [
                  ['ppg_home', 'PPG local'],
                  ['ppg_away', 'PPG visitante'],
                  ['sample', 'Tamaño de muestra de cuota justa'],
                ].map(([key, label]) => rf('misc', key, label))}
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="btn secondary"
                onClick={() => setRanges({ odds: {}, stats: {}, streaks: {}, misc: {} })}
              >
                Limpiar rangos
              </button>
              <button type="button" className="btn primary" onClick={onClose}>
                Aplicar filtros
              </button>
            </div>
          </>
        )}

        {type === 'sample' && fixture && metric && (
          <>
            <div className="modal-market-bar">
              <label>
                Mercado analizado
                <select value={modalMarketId} onChange={e => setModalMarketId(e.target.value)}>
                  {marketChoices.map(m => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <h3>Muestra de cuota justa · {activeMarket?.label ?? modalMarketId}</h3>
            <p className="muted">
              {metric.n} partidos únicos · {Math.round(metric.rate)}% de aciertos · cuota justa {oddsLabel(metric.fair)}
            </p>
            <div className="sample-table">
              <table>
                <thead>
                  <tr>
                    <th>FECHA</th>
                    <th>LOCAL</th>
                    <th>FT</th>
                    <th>HT</th>
                    <th>VISITANTE</th>
                    <th>RESULTADO</th>
                  </tr>
                </thead>
                <tbody>
                  {metric.sample.map(m => (
                    <tr key={m.id}>
                      <td>{new Date(m.kickoff).toLocaleDateString('es-CO')}</td>
                      <td>{m.home}</td>
                      <td>
                        {m.homeFt}-{m.awayFt}
                      </td>
                      <td>
                        {m.homeHt}-{m.awayHt}
                      </td>
                      <td>{m.away}</td>
                      <td>{activeMarket?.test(m) ? 'Acierto' : 'Fallo'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {metric.sample.length === 0 && (
                <p className="muted">No hay partidos previos que cumplan los criterios del perfil actual.</p>
              )}
            </div>
          </>
        )}

        {type === 'odds' && fixture && (
          <div className="odds-list">
            <div className="modal-market-bar">
              <label>
                Mercado
                <select value={modalMarketId} onChange={e => setModalMarketId(e.target.value)}>
                  {marketChoices.map(m => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <h3>Cuotas · {activeMarket?.label ?? modalMarketId}</h3>
            {Object.entries(fixture.odds[modalMarketId] ?? {}).map(([house, value]) => (
              <div key={house}>
                <b>{house}</b>
                <strong>{value.toFixed(2)}</strong>
              </div>
            ))}
            {Object.keys(fixture.odds[modalMarketId] ?? {}).length === 0 && (
              <p className="muted">Sin cuotas registradas para este mercado.</p>
            )}
          </div>
        )}

        {type === 'track' && fixture && (
          <div className="track-form">
            <div className="form-grid">
              <label>
                Mercado
                <select value={modalMarketId} onChange={e => handleTrackMarketChange(e.target.value)}>
                  {marketChoices.map(m => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Casa de apuestas
                <select value={modalBookmaker} onChange={e => handleTrackBookmakerChange(e.target.value)}>
                  {BOOKMAKERS.map(x => (
                    <option key={x} value={x}>
                      {x}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Cuota tomada
                <input
                  type="number"
                  min={1.01}
                  step={0.01}
                  value={modalOdds}
                  onChange={e => {
                    setModalOdds(e.target.value);
                    setFormError('');
                  }}
                />
              </label>
              <label>
                Importe apostado
                <input
                  type="number"
                  min={0.01}
                  step={1}
                  value={modalStake}
                  onChange={e => {
                    setModalStake(e.target.value);
                    setFormError('');
                  }}
                />
              </label>
            </div>
            {formError && <p className="form-error">{formError}</p>}
            <div className="modal-actions">
              <button type="button" className="btn secondary" onClick={onClose}>
                Cancelar
              </button>
              <button type="button" className="btn primary" onClick={submitTrack}>
                Guardar en Mis partidos
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
