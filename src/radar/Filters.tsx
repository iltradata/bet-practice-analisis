// RADAR DE CUOTAS: filtros. Las opciones salen de los datos recibidos; sin datos quedan deshabilitadas.
import { MARKETS, NO_FILTERS, activeFilters, filterOptions, type Filters, type Opportunity, type Option } from './model';

function Pick({ label, all, value, list, onChange }: { label: string; all: string; value: string; list: readonly Option[]; onChange: (v: string) => void }) {
  return <label><span>{label}</span><select value={value} disabled={!list.length} onChange={e => onChange(e.target.value)}><option value="">{list.length ? all : 'Sin datos'}</option>{list.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}</select></label>;
}

export function RadarFilters({ all, value, onChange }: { all: Opportunity[]; value: Filters; onChange: (f: Filters) => void }) {
  const o = filterOptions(all, value.competition), set = (change: Partial<Filters>) => onChange({ ...value, ...change }), n = activeFilters(value);
  return (
    <div className="rq-filters" role="group" aria-label="Filtros">
      <Pick label="Competición" all="Todas" value={value.competition} list={o.competitions} onChange={competition => set({ competition, event: '' })} />
      <Pick label="Partido" all="Todos" value={value.event} list={o.events} onChange={event => set({ event })} />
      <label><span>Jugador</span><input type="search" value={value.player} disabled={!all.length} placeholder={all.length ? 'Buscar jugador' : 'Sin datos'} onChange={e => set({ player: e.target.value })} /></label>
      <Pick label="Mercado" all="Todos" value={value.market} list={all.length ? MARKETS.map(([id, label]) => ({ id, label })) : []} onChange={v => set({ market: v as Filters['market'] })} />
      <Pick label="Casa colombiana" all="Todas" value={value.colombian} list={o.colombian} onChange={colombian => set({ colombian })} />
      <Pick label="Casa internacional" all="Todas" value={value.international} list={o.international} onChange={international => set({ international })} />
      {n > 0 && <button type="button" className="rq-clear" onClick={() => onChange(NO_FILTERS)}>Limpiar ({n})</button>}
    </div>
  );
}
