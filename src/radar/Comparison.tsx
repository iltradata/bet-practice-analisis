// RADAR DE CUOTAS: comparación visual entre casas. Naranja = casa señalada, gris = referencias, línea blanca = consenso o cuota justa.
import type { Opportunity, Quote } from './model';
import { NONE, gap, line, odds, when } from './format';

type Row = { house: Quote['house']; value: number | null; cells: string[]; flagged: boolean };

function Track({ rows, mark, markLabel, valueLabel, cellLabels }: { rows: Row[]; mark: number | null; markLabel: string; valueLabel: string; cellLabels: string[] }) {
  const values = [...rows.map(r => r.value), mark].filter((v): v is number => v != null);
  const min = Math.min(...values), max = Math.max(...values), pad = (max - min) * 0.12 || 0.5;
  const at = (v: number) => `${((v - min + pad) / (max - min + pad * 2)) * 100}%`;
  return (
    <div className="rq-scroll"><table className="rq-track">
      <thead><tr><th scope="col">Casa</th><th scope="col" className="plot">{valueLabel}{mark != null && <small><i aria-hidden="true" /> {markLabel}</small>}</th>{cellLabels.map(c => <th scope="col" key={c}>{c}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => (
        <tr key={`${r.house.id}-${i}`} className={r.flagged ? 'flag' : undefined}>
          <th scope="row">{r.house.name}{r.house.colombian && <span className="rq-co" title="Casa colombiana">CO</span>}</th>
          <td className="plot"><span className="rail">{mark != null && <i style={{ left: at(mark) }} />}{r.value != null && <b style={{ left: at(r.value) }} />}</span></td>
          {r.cells.map((c, j) => <td key={cellLabels[j]}>{c}</td>)}
        </tr>
      ))}</tbody>
    </table></div>
  );
}

const byHouse = (o: Opportunity) => {
  const map = new Map<string, Quote[]>();
  for (const q of [o.offered, ...o.quotes]) { const l = map.get(q.house.id) ?? []; if (!l.includes(q)) l.push(q); map.set(q.house.id, l); }
  return [...map.values()];
};

export function LineComparison({ o, mark }: { o: Opportunity; mark: number | null }) {
  // Una fila por casa y línea: OVER y UNDER de líneas distintas nunca van juntos.
  const rows = byHouse(o).flatMap(list => [...new Set(list.map(q => q.line))].map(value => {
    const side = (s: Quote['side']) => odds(list.find(q => q.line === value && q.side === s)?.odds);
    return { house: list[0].house, value, cells: [line(value), side('over'), side('under'), gap(value, mark)], flagged: list[0].house.id === o.offered.house.id && value === o.offered.line };
  }));
  return <Track rows={rows} mark={mark} markLabel="Consenso" valueLabel="Línea" cellLabels={['Línea', 'OVER', 'UNDER', 'Dif.']} />;
}

export function PriceComparison({ o, mark, markLabel }: { o: Opportunity; mark: number | null; markLabel: string }) {
  // Solo la misma línea y el mismo lado: cualquier otra cuota no es la misma apuesta.
  const rows = byHouse(o).flatMap(list => list.filter(q => q.line === o.offered.line && q.side === o.offered.side))
    .map(q => ({ house: q.house, value: q.odds, cells: [odds(q.odds), gap(q.odds, mark, 2), when(q.capturedAt)], flagged: q.house.id === o.offered.house.id }));
  return <Track rows={rows} mark={mark} markLabel={markLabel} valueLabel="Cuota" cellLabels={['Cuota', 'Dif.', 'Leída']} />;
}

/** Antes, ahora y consenso, en una sola línea de lectura. */
export function Movement({ label, before, now, market, format }: { label: string; before: number | null; now: number | null; market: number | null; format: (v: number | null) => string }) {
  return (
    <div className="rq-move">
      <span>{label}</span>
      <div><small>Anterior</small><b>{format(before)}</b></div>
      <i aria-hidden="true">→</i>
      <div><small>Actual</small><b className="now">{format(now)}</b></div>
      <div className="mkt"><small>Consenso</small><b>{format(market)}</b></div>
      <div><small>Diferencia</small><b>{now != null && market != null ? gap(now, market, label === 'Cuota' ? 2 : 1) : NONE}</b></div>
    </div>
  );
}
