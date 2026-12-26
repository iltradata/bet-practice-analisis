// Piezas chicas de RANKING HT.
import type { ReactNode } from 'react';
import { percent, ratio, type Rate } from './model';
import type { Loaded } from './source';

const MARK: Record<string, [string, string]> = { '1': ['yes', 'con gol'], '0': ['no', 'sin gol'], x: ['na', 'sin dato'] };
/** Resultados en orden, con su lectura en texto: el color no es la única señal. */
export function Marks({ list, label, square = false }: { list: string; label: string; square?: boolean }) {
  return <span className={`rk-marks${square ? ' sq' : ''}`} role="img" aria-label={`${label}: ${[...list].map(c => MARK[c]?.[1]).join(', ') || 'sin partidos'}`}>{[...list].map((c, i) => <i key={i} className={MARK[c]?.[0]} title={MARK[c]?.[1]} />)}</span>;
}
export function Bar({ rate, tone = 'o' }: { rate: { hits: number; n: number }; tone?: 'o' | 'n' }) {
  return <span className={`rk-bar ${tone}`} aria-hidden="true"><i style={{ width: rate.n ? `${(100 * rate.hits) / rate.n}%` : 0 }} /></span>;
}
export const Cell = ({ rate }: { rate: Rate }) => <>{rate.n ? <><b>{percent(rate)}</b> <small>{ratio(rate)}</small></> : <small>Sin resultados</small>}</>;
export function Wait<T>({ of, what, children }: { of: Loaded<T>; what: string; children: (data: T) => ReactNode }) {
  if (of.error) return <div className="rk-empty" role="alert"><b>No se pudo leer {what}</b><span>{of.error}</span><button type="button" className="rk-btn" onClick={of.retry}>Reintentar</button></div>;
  return of.data ? <>{children(of.data)}</> : <p className="rk-empty" role="status">Cargando {what}…</p>;
}
export function Select({ label, value, options, onChange, disabled }: { label: string; value: string | number; options: readonly (readonly [string | number, string])[]; onChange: (v: string) => void; disabled?: boolean }) {
  return <label><span>{label}</span><select value={value} disabled={disabled} onChange={e => onChange(e.target.value)}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>;
}
