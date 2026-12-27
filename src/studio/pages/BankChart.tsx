// FAVORITOS → HISTORIAL → Apuestas automáticas: evolución del bankroll con las operaciones liquidadas que guardó el servidor.
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { axisLabel, bankPoints, groupPoints, niceTicks, periodLabel, startLabel, type BankPoint, type BankView } from '../bankCurve';
import { usd, type SimSummary } from '../simulated';

const VIEWS: [BankView, string][] = [['all', 'ACUMULADO'], ['day', 'DIARIO'], ['month', 'MENSUAL']];
const tone = (v: number) => (v > 0 ? 'up' : v < 0 ? 'down' : 'flat');
const short = (v: number) => v.toLocaleString('es-CO', { maximumFractionDigits: 0 });

export function BankChart({ data, initialView = 'all' }: { data: SimSummary; initialView?: BankView }) {
  const [view, setView] = useState<BankView>(initialView);
  const all = useMemo(() => bankPoints(data), [data]);
  const points = useMemo(() => groupPoints(all, view), [all, view]);
  const start = Number(data.bank_start);
  const from = data.cycle_started_at ? startLabel(data.cycle_started_at) : null;
  const bank = all.length ? all[all.length - 1].bank : start;
  const net = bank - start;
  return (
    <div className="bp-box bp-bank">
      <div className="bp-bank-top">
        <h4>Evolución del bankroll</h4>
        <span className="bp-bank-now"><b>{usd(bank)}</b>{all.length > 0 && <span className={net >= 0 ? 'ok' : 'ko'}>{usd(net, true)}</span>}</span>
        <div className="bp-bank-views" role="group" aria-label="Vista del gráfico">
          {VIEWS.map(([id, label]) => <button type="button" key={id} className={`bp-pill xs ${view === id ? 'on' : ''}`} aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>)}
        </div>
      </div>
      <Plot key={view} from={from} start={start} points={points} view={view} />
      {!all.length && <p className="bp-note bp-bank-empty">Aún no hay apuestas liquidadas</p>}
    </div>
  );
}

function Plot({ from, start, points, view }: { /** Fecha de inicio del ciclo. */ from: string | null; start: number; points: BankPoint[]; view: BankView }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(900);
  const [active, setActive] = useState<number | null>(null);
  const shade = useId();
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setW(Math.max(260, Math.round(el.clientWidth)));
    read();
    const o = new ResizeObserver(read);
    o.observe(el);
    return () => o.disconnect();
  }, []);

  const h = w < 560 ? 230 : 290;
  const pad = { l: 54, r: 18, t: 14, b: view === 'day' ? 26 : 38 };
  const ticks = niceTicks([start, ...points.map(p => p.bank)]);
  const low = ticks[0]; const high = ticks[ticks.length - 1];
  // Posición 0 = bank inicial; después, un lugar por punto en orden cronológico.
  const x = (i: number) => pad.l + (points.length ? i / points.length : 0) * (w - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - low) / (high - low)) * (h - pad.t - pad.b);
  const curve = [start, ...points.map(p => p.bank)].map((v, i) => [x(i), y(v)] as const);
  const floor = h - pad.b;
  const every = Math.max(1, Math.ceil(points.length / Math.max(1, Math.floor((w - pad.l - pad.r) / (view === 'month' ? 46 : 44)))));
  const r = points.length > 80 ? 2.5 : 4;
  const current = active != null ? points[active] : undefined;

  const near = (e: PointerEvent<SVGSVGElement>) => {
    if (!points.length) return;
    const left = e.currentTarget.getBoundingClientRect().left;
    const i = Math.round(((e.clientX - left - pad.l) / (w - pad.l - pad.r)) * points.length) - 1;
    setActive(Math.min(points.length - 1, Math.max(0, i)));
  };
  const keys = (e: KeyboardEvent) => {
    const last = points.length - 1;
    const to = { ArrowRight: Math.min(last, (active ?? -1) + 1), ArrowLeft: Math.max(0, (active ?? last + 1) - 1), Home: 0, End: last }[e.key];
    if (e.key === 'Escape') setActive(null);
    if (to == null || last < 0) return;
    e.preventDefault();
    setActive(to);
  };
  return (
    <div className="bp-bank-plot" ref={box}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" tabIndex={points.length ? 0 : undefined}
        aria-label={points.length ? `Evolución del bankroll: de ${usd(start)} a ${usd(points[points.length - 1].bank)}. Flechas para recorrer los puntos.` : `Bank inicial ${usd(start)}, sin apuestas liquidadas`}
        onPointerMove={near} onPointerDown={near} onPointerLeave={e => { if (e.pointerType === 'mouse') setActive(null); }}
        onFocus={e => { if (points.length && e.currentTarget.matches(':focus-visible')) setActive(a => a ?? points.length - 1); }} onBlur={() => setActive(null)} onKeyDown={keys}>
        <defs><linearGradient id={shade} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2fcf6e" stopOpacity=".22" /><stop offset="1" stopColor="#2fcf6e" stopOpacity="0" /></linearGradient></defs>
        {ticks.map(t => <g key={t}><line className="grid" x1={pad.l} x2={w - pad.r} y1={y(t)} y2={y(t)} /><text className="tick" x={pad.l - 8} y={y(t) + 3.5} textAnchor="end">{short(t)}</text></g>)}
        {points.length > 0 && <path d={`M${curve.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join('L')}L${x(points.length).toFixed(1)},${floor}L${pad.l},${floor}Z`} fill={`url(#${shade})`} />}
        <line className="ref" x1={pad.l} x2={w - pad.r} y1={y(start)} y2={y(start)} />
        {!points.length && <text className="tick" x={pad.l + 8} y={y(start) - 7}>Bank inicial {usd(start)}</text>}
        {!points.length && <line className="seg flat" x1={pad.l} x2={w - pad.r} y1={y(start)} y2={y(start)} />}
        {!points.length && from && <text className="tick" x={pad.l} y={floor + 16}>{from}</text>}
        {current && <line className="cross" x1={x(active! + 1)} x2={x(active! + 1)} y1={pad.t} y2={floor} />}
        {points.map((p, i) => <line key={p.key} className={`seg ${tone(p.net)}`} x1={curve[i][0]} y1={curve[i][1]} x2={curve[i + 1][0]} y2={curve[i + 1][1]} />)}
        <circle className="dot flat" cx={curve[0][0]} cy={curve[0][1]} r={3}><title>{`${from ? `${from}: ` : ''}Bank inicial ${usd(start)}`}</title></circle>
        {points.map((p, i) => <circle key={p.key} className={`dot ${tone(p.net)}`} cx={curve[i + 1][0]} cy={curve[i + 1][1]} r={i === active ? r + 2 : r} />)}
        {points.map((p, i) => ((points.length - 1 - i) % every === 0) && (
          <text key={p.key} className="tick" textAnchor={i === points.length - 1 ? 'end' : 'middle'} x={i === points.length - 1 ? w - pad.r + 12 : x(i + 1)} y={floor + 16}>
            {axisLabel(p, view).map((line, n) => line && <tspan key={n} x={i === points.length - 1 ? w - pad.r + 12 : x(i + 1)} dy={n ? 12 : 0}>{line}</tspan>)}
          </text>
        ))}
      </svg>
      {current && <Tip p={current} view={view} left={x(active! + 1)} top={y(current.bank)} width={w} height={h} stake={current.op?.stake} />}
    </div>
  );
}

function Tip({ p, view, left, top, width, height, stake }: { p: BankPoint; view: BankView; left: number; top: number; width: number; height: number; stake?: string | null }) {
  // En pantallas angostas no entra al lado del punto: va debajo del gráfico para no taparlo.
  if (width < 560) return <div className="bp-bank-tip below" role="status"><PointDetail p={p} view={view} stake={stake} /></div>;
  const size = 232;
  const beside = left + 14 + size <= width ? left + 14 : left - 14 - size;
  return (
    <div className="bp-bank-tip" role="status" style={{ width: size, left: beside, ...(top < height / 2 ? { top: Math.max(0, top - 20) } : { bottom: Math.max(0, height - top - 20) }) }}>
      <PointDetail p={p} view={view} stake={stake} />
    </div>
  );
}

/** Contenido de la etiqueta de un punto: la operación en ACUMULADO, el resumen del período en DIARIO y MENSUAL. */
export function PointDetail({ p, view, stake }: { p: BankPoint; view: BankView; stake?: string | null }) {
  const o = p.op;
  const netClass = p.net >= 0 ? 'ok' : 'ko';
  return <>
    <div className="bp-muted">{periodLabel(p, view)}</div>
    {o ? <>
      <b className="m">{o.home ?? '—'} vs {o.away ?? '—'}</b>
      <dl>
        <dt>Resultado</dt><dd className={netClass}>{o.state}</dd>
        <dt>Cuota de entrada</dt><dd>{o.entry_odd ?? '—'}</dd>
        <dt>Stake</dt><dd>{usd(stake ?? o.stake)}</dd>
        <dt>Neto</dt><dd className={netClass}>{usd(p.net, true)}</dd>
        <dt>Bank acumulado</dt><dd>{usd(p.bank)}</dd>
      </dl>
    </> : (
      <dl>
        <dt>Operaciones</dt><dd>{p.won + p.lost}</dd>
        <dt>Resultado</dt><dd>{p.won} G · {p.lost} P</dd>
        <dt>Neto</dt><dd className={netClass}>{usd(p.net, true)}</dd>
        <dt>Bank al cierre</dt><dd>{usd(p.bank)}</dd>
      </dl>
    )}
  </>;
}
