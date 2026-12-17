import { createContext, memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Info, Loader2, Search, X } from 'lucide-react';
import { MARKETS, MARKET_GROUPS, MARKET_BY_ID } from './engine';

// ---------- formato ----------
export const pct = (v: number | null | undefined, digits = 0) => (v == null ? '—' : `${(v * 100).toFixed(digits)}%`);
export const odd = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '—' : v.toFixed(2));
export const num = (v: number | null | undefined, digits = 2) => (v == null || !Number.isFinite(v) ? '—' : v.toFixed(digits));
export const signed = (v: number | null | undefined, digits = 1, suffix = '') =>
  v == null || !Number.isFinite(v) ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(digits)}${suffix}`;

const TZ = 'America/Bogota';
/** Short Spanish label for non-standard states (postponed, cancelled…), or null. */
export const OTHER_STATUS: Record<string, string> = { PST: 'Aplazado', CANC: 'Cancelado', ABD: 'Suspendido', AWD: 'Adjudicado', WO: 'W.O.', SUSP: 'Interrumpido', INT: 'Interrumpido' };

export function dateKey(d: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
  const get = (t: string) => parts.find(p => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}
export function shiftDate(key: string, days: number): string {
  const d = new Date(`${key}T12:00:00-05:00`);
  d.setUTCDate(d.getUTCDate() + days);
  return dateKey(d);
}
export const hour = (iso: string) => new Intl.DateTimeFormat('es-CO', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
export const dateTime = (iso: string) => new Intl.DateTimeFormat('es-CO', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso)).replace(',', '');
export const shortDate = (iso: string) => new Intl.DateTimeFormat('es-CO', { timeZone: TZ, day: '2-digit', month: '2-digit', year: '2-digit' }).format(new Date(iso));
export const longDay = (key: string) =>
  new Intl.DateTimeFormat('es-CO', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${key}T12:00:00-05:00`));
export const stamp = (iso: string | null | undefined) =>
  iso ? new Intl.DateTimeFormat('es-CO', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)) : '—';

export function tone(prob: number | null | undefined): string {
  if (prob == null) return 'muted';
  if (prob >= 0.75) return 'hi';
  if (prob >= 0.55) return 'mid';
  if (prob >= 0.35) return 'lo';
  return 'vlo';
}

// ---------- rutas (hash) ----------
export type Route = { page: string; parts: string[]; query: URLSearchParams };
function parseHash(): Route {
  const raw = window.location.hash.replace(/^#\/?/, '');
  const [path, q = ''] = raw.split('?');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  return { page: parts[0] || 'prepartido', parts: parts.slice(1), query: new URLSearchParams(q) };
}
export function useRoute(): Route {
  const [route, setRoute] = useState(parseHash);
  useEffect(() => {
    const on = () => setRoute(parseHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
/** La sesión puede abrir AJUSTES y PERFIL (lo decide el backend). Sin respuesta, no. */
export const CanConfigure = createContext(false);
export function go(path: string) {
  window.location.hash = `#/${path}`;
}

// ---------- piezas ----------
export const Logo = memo(function Logo({ src, alt, size = 18 }: { src?: string | null; alt: string; size?: number }) {
  const [bad, setBad] = useState(false);
  if (!src || bad) return <span className="st-logo-ph" style={{ width: size, height: size }}>{alt.slice(0, 1)}</span>;
  return <img className="st-logo" src={src} alt="" width={size} height={size} loading="lazy" onError={() => setBad(true)} />;
});

export function Notice({ kind = 'info', children }: { kind?: 'info' | 'warn' | 'error'; children: ReactNode }) {
  return <div className={`st-notice ${kind}`}><Info size={14} /><div>{children}</div></div>;
}

/** Temporadas que no están guardadas en ningún lado: se piden solo si el usuario lo decide. */
export function MissingSeasons({ hist }: { hist: { missing: number; loadMissing: () => void } }) {
  if (!hist.missing) return null;
  const n = hist.missing;
  return <p className="bp-note" role="status">{n === 1 ? 'Falta 1 temporada' : `Faltan ${n} temporadas`} de históricos.{' '}
    <button type="button" className="bp-a" onClick={hist.loadMissing}>Cargar (hasta {n} {n === 1 ? 'consulta' : 'consultas'})</button></p>;
}

export function Loading({ label = 'Cargando…' }: { label?: string }) {
  return <div className="st-loading"><Loader2 size={16} className="spin" /> {label}</div>;
}

export function Empty({ title, text }: { title: string; text?: string }) {
  return <div className="st-empty"><b>{title}</b>{text && <span>{text}</span>}</div>;
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const on = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [onClose]);
  return (
    <div className="st-modal-bg" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className={`st-modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <header><h3>{title}</h3><button type="button" className="st-icon" onClick={onClose} aria-label="Cerrar"><X size={16} /></button></header>
        <div className="st-modal-body">{children}</div>
      </div>
    </div>
  );
}

export function DateNav({ value, onChange }: { value: string; onChange: (d: string) => void }) {
  const today = dateKey();
  return (
    <div className="st-datenav">
      <button type="button" className="st-icon" aria-label="Día anterior" onClick={() => onChange(shiftDate(value, -1))}><ChevronLeft size={16} /></button>
      <input type="date" value={value} onChange={e => e.target.value && onChange(e.target.value)} aria-label="Fecha" />
      <button type="button" className="st-icon" aria-label="Día siguiente" onClick={() => onChange(shiftDate(value, 1))}><ChevronRight size={16} /></button>
      <div className="st-seg">
        {[['Ayer', shiftDate(today, -1)], ['Hoy', today], ['Mañana', shiftDate(today, 1)]].map(([label, d]) => (
          <button type="button" key={label} className={value === d ? 'on' : ''} onClick={() => onChange(d)}>{label}</button>
        ))}
      </div>
    </div>
  );
}

export function MarketPicker({ selected, onChange, onClose, max = 8 }: { selected: string[]; onChange: (ids: string[]) => void; onClose: () => void; max?: number }) {
  const [group, setGroup] = useState<string>('Mis mercados');
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const base = group === 'Mis mercados' ? selected.map(id => MARKET_BY_ID.get(id)).filter(Boolean) as typeof MARKETS
      : group === 'Todos' ? MARKETS : MARKETS.filter(m => m.group === group);
    return q ? MARKETS.filter(m => m.label.toLowerCase().includes(q.toLowerCase())) : base;
  }, [group, q, selected]);
  const toggle = (id: string) => {
    if (selected.includes(id)) onChange(selected.filter(x => x !== id));
    else if (selected.length < max) onChange([...selected, id]);
  };
  return (
    <div className="st-picker" role="dialog" aria-label="Selector de mercados">
      <nav>
        {['Mis mercados', ...MARKET_GROUPS, 'Todos'].map(g => (
          <button type="button" key={g} className={group === g && !q ? 'on' : ''} onClick={() => { setGroup(g); setQ(''); }}>{g}</button>
        ))}
      </nav>
      <div className="st-picker-main">
        <div className="st-picker-top">
          <label className="st-search"><Search size={13} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar mercado" /></label>
          <button type="button" className="st-btn primary sm" onClick={onClose}>Listo</button>
        </div>
        <small className="st-hint">{selected.length}/{max} columnas seleccionadas</small>
        <ul>
          {list.map(m => (
            <li key={m.id}>
              <label className={selected.includes(m.id) ? 'on' : ''}>
                <input type="checkbox" checked={selected.includes(m.id)} onChange={() => toggle(m.id)} />
                <span>{m.label}</span><em>{m.group}</em>
              </label>
            </li>
          ))}
          {!list.length && <li className="st-hint">Sin mercados en esta categoría.</li>}
        </ul>
      </div>
    </div>
  );
}

/** Popover anclado que se cierra al hacer clic fuera. */
export function Popover({ open, onClose, children, className = '' }: { open: boolean; onClose: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const on = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const t = window.setTimeout(() => document.addEventListener('mousedown', on), 0);
    return () => { window.clearTimeout(t); document.removeEventListener('mousedown', on); };
  }, [open, onClose]);
  if (!open) return null;
  return <div ref={ref} className={`st-popover ${className}`}>{children}</div>;
}

// ---------- gráficos SVG ----------
export function LineChart({ series, height = 140, yMax = 1, format = (v: number) => pct(v) }: {
  series: { name: string; color: string; points: number[] }[]; height?: number; yMax?: number; format?: (v: number) => string;
}) {
  const width = 520;
  const pad = 26;
  const maxLen = Math.max(2, ...series.map(s => s.points.length));
  const allMin = Math.min(0, ...series.flatMap(s => s.points));
  const allMax = Math.max(yMax, ...series.flatMap(s => s.points));
  const x = (i: number) => pad + (i * (width - pad * 2)) / (maxLen - 1);
  const y = (v: number) => height - 18 - ((v - allMin) / (allMax - allMin || 1)) * (height - 30);
  return (
    <svg className="st-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={series.map(s => s.name).join(', ')}>
      {[allMin, (allMin + allMax) / 2, allMax].map(v => (
        <g key={v}><line x1={pad} x2={width - pad} y1={y(v)} y2={y(v)} className="grid" /><text x={2} y={y(v) + 3}>{format(v)}</text></g>
      ))}
      {allMin < 0 && <line x1={pad} x2={width - pad} y1={y(0)} y2={y(0)} className="zero" />}
      {series.map(s => (
        <g key={s.name}>
          <polyline fill="none" stroke={s.color} strokeWidth={2} points={s.points.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
          {s.points.length < 40 && s.points.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r={2.5} fill={s.color} />)}
        </g>
      ))}
    </svg>
  );
}

export function Bars({ data, height = 120 }: { data: { label: string; value: number }[]; height?: number }) {
  const max = Math.max(1, ...data.map(d => d.value));
  return (
    <div className="st-bars" style={{ height }}>
      {data.map(d => (
        <div key={d.label} title={`${d.label}: ${d.value}`}>
          <span style={{ height: `${(d.value / max) * 100}%` }}><em>{d.value}</em></span>
          <small>{d.label}</small>
        </div>
      ))}
    </div>
  );
}

export function FormDots({ results }: { results: ('W' | 'D' | 'L')[] }) {
  const label = { W: 'G', D: 'E', L: 'P' } as const;
  return <span className="st-form">{results.map((r, i) => <i key={i} className={r}>{label[r]}</i>)}</span>;
}
