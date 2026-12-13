import { Play, RotateCcw } from 'lucide-react';

type LiveControlsProps = {
  min: number;
  max: number;
  setMin: (v: number) => void;
  setMax: (v: number) => void;
  xg: string;
  setXg: (v: string) => void;
  sot: string;
  setSot: (v: string) => void;
  box: string;
  setBox: (v: string) => void;
  corners: string;
  setCorners: (v: string) => void;
  onlyZeroZero: boolean;
  setOnlyZeroZero: (v: boolean) => void;
  mode: 'any' | 'all';
  setMode: (v: 'any' | 'all') => void;
  auto: boolean;
  setAuto: (v: boolean) => void;
  interval: number;
  setInterval: (v: number) => void;
  duration: number;
  setDuration: (v: number) => void;
  onSimulateTick: () => void;
  onResetLive: () => void;
};

export function LiveControls(props: LiveControlsProps) {
  const {
    min,
    max,
    setMin,
    setMax,
    xg,
    setXg,
    sot,
    setSot,
    box,
    setBox,
    corners,
    setCorners,
    onlyZeroZero,
    setOnlyZeroZero,
    mode,
    setMode,
    auto,
    setAuto,
    interval,
    setInterval,
    duration,
    setDuration,
    onSimulateTick,
    onResetLive,
  } = props;

  return (
    <section className="panel live-controls">
      <div>
        <span className="eyebrow">VENTANA DE MINUTOS (0–90) · DEMO SIMULADA</span>
        <div className="range-row">
          <label>
            Desde{' '}
            <input
              type="number"
              min={0}
              max={90}
              value={min}
              onChange={e => setMin(Math.max(0, Math.min(90, Number(e.target.value) || 0)))}
            />{' '}
            min
          </label>
          <label>
            Hasta{' '}
            <input
              type="number"
              min={1}
              max={90}
              value={max}
              onChange={e => setMax(Math.max(1, Math.min(90, Number(e.target.value) || 90)))}
            />{' '}
            min
          </label>
        </div>
        <label className="check-label live-zero-check">
          <input type="checkbox" checked={onlyZeroZero} onChange={e => setOnlyZeroZero(e.target.checked)} />
          Solo partidos 0–0
        </label>
      </div>

      <div>
        <span className="eyebrow">UMBRAL DE SEÑALES · EVENTOS SIMULADOS (NO EN DIRECTO REAL)</span>
        <div className="live-thresholds">
          {[
            ['xG total', xg, setXg],
            ['Tiros al arco', sot, setSot],
            ['Tiros en el área', box, setBox],
            ['Córners', corners, setCorners],
          ].map(([label, value, setValue]) => (
            <label key={label as string}>
              {label as string}
              <input
                type="number"
                min={0}
                step={0.1}
                value={value as string}
                placeholder="—"
                onChange={e => (setValue as (v: string) => void)(e.target.value)}
              />
            </label>
          ))}
        </div>
      </div>

      <div className="live-footer">
        <select aria-label="Condición de señales" value={mode} onChange={e => setMode(e.target.value as 'any' | 'all')}>
          <option value="any">Cumplir cualquiera</option>
          <option value="all">Cumplir todas</option>
        </select>

        <label className="check-label">
          <input type="checkbox" checked={auto} onChange={e => setAuto(e.target.checked)} />
          Simular avance automático
        </label>

        <select aria-label="Intervalo de simulación" value={interval} onChange={e => setInterval(+e.target.value)}>
          <option value={15}>Cada 15 s</option>
          <option value={30}>Cada 30 s</option>
          <option value={60}>Cada 1 min</option>
          <option value={120}>Cada 2 min</option>
        </select>

        <label className="auto-duration">
          Detener en
          <select value={duration} onChange={e => setDuration(+e.target.value)}>
            <option value={5}>5 min</option>
            <option value={15}>15 min</option>
            <option value={30}>30 min</option>
            <option value={60}>60 min</option>
          </select>
        </label>

        <button className="btn secondary" type="button" onClick={onSimulateTick}>
          <Play size={13} /> Avanzar simulación
        </button>
        <button className="btn secondary" type="button" onClick={onResetLive}>
          <RotateCcw size={13} /> Reiniciar demo
        </button>

        <small>Simulación local determinista; no consulta partidos reales en vivo.</small>
      </div>
    </section>
  );
}
