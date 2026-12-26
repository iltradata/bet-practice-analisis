import { useState } from 'react';
import { NO_FILTERS, active, type Filters, type Order } from './model';
import { Select } from './parts';

const steps = (list: number[], all: string, text = (n: number) => `${n} o más`) => [[0, all], ...list.map(n => [n, text(n)] as const)] as const;
export type Option = { id: number; name: string; country: string | null };

/** `day`: agrega lo que solo tiene sentido en una jornada (estado, búsqueda y orden). */
export function FilterBar({ value, leagues, onChange, day = false }: { value: Filters; leagues: Option[]; onChange: (f: Filters) => void; day?: boolean }) {
  const [shown, setShown] = useState(() => typeof window === 'undefined' || !window.matchMedia?.('(max-width: 760px)').matches);
  const set = (part: Partial<Filters>) => onChange({ ...value, ...part });
  const count = active(value);
  return (
    <section className="rk-filters" aria-label="Filtros">
      <div className="rk-filterhead">
        {day && <input type="search" aria-label="Buscar equipo o liga" placeholder="Buscar equipo o liga" value={value.query} onChange={e => set({ query: e.target.value })} />}
        <button type="button" className="rk-btn" aria-expanded={shown} onClick={() => setShown(!shown)}>{shown ? 'Ocultar filtros' : 'Mostrar filtros'}{!shown && count > 0 ? ` (${count})` : ''}</button>
        {count > 0 && <button type="button" className="rk-btn" onClick={() => onChange({ ...NO_FILTERS, order: value.order })}>Quitar filtros</button>}
      </div>
      {shown && <div className="rk-grid">
        {day && <Select label="Partidos" value={value.open ? 'open' : 'all'} options={[['all', 'Todos'], ['open', 'Sin jugar aún']]} onChange={v => set({ open: v === 'open' })} />}
        <Select label="Liga" value={value.league ?? 0} options={[[0, 'Todas las ligas'], ...leagues.map(l => [l.id, [l.country, l.name].filter(Boolean).join(' · ')] as const)]} onChange={v => set({ league: Number(v) || null })} />
        <Select label="Racha sin gol 1T" value={value.minWithout} options={steps([2, 3, 4, 5], 'Todas')} onChange={v => set({ minWithout: Number(v) })} />
        <Select label="Racha con gol 1T" value={value.minWith} options={steps([3, 4, 5, 6, 8, 10], 'Todas')} onChange={v => set({ minWith: Number(v) })} />
        <Select label="Probabilidad gol 1T" value={value.minProbability} options={steps([.65, .7, .75, .8], 'Todas', n => `${Math.round(n * 100)} % o más`)} onChange={v => set({ minProbability: Number(v) })} />
        <Select label="Mín. partidos en casa / fuera" value={value.minVenue} options={steps([6, 10, 15, 20], 'Sin mínimo')} onChange={v => set({ minVenue: Number(v) })} />
        <Select label="Cuota de más de 2,5" value={value.maxOdds ?? 0} options={[[0, 'Todas'], [1.6, 'Menor a 1,60'], [1.8, 'Menor a 1,80']]} onChange={v => set({ maxOdds: Number(v) || null })} />
        {day && <Select label="Ordenar por" value={value.order} options={[['mejores', 'Mejores primero'], ['hora', 'Hora'], ['probabilidad', 'Probabilidad']]} onChange={v => set({ order: v as Order })} />}
        <label className="rk-check"><input type="checkbox" checked={value.near} onChange={e => set({ near: e.target.checked })} /><span>Cerca o igualando récord sin gol</span></label>
        <label className="rk-check"><input type="checkbox" checked={value.recommended} onChange={e => set({ recommended: e.target.checked })} /><span>Solo recomendados</span></label>
      </div>}
    </section>
  );
}
