import { Pencil, SlidersHorizontal, Trash2 } from 'lucide-react';
import type { Preset } from '../domain';

type PresetPageProps = {
  presets: Preset[];
  presetName: string;
  setPresetName: (s: string) => void;
  editingPreset: string | null;
  onCancelEdit: () => void;
  onSave: () => void;
  onApply: (p: Preset) => void;
  onEdit: (p: Preset) => void;
  onDelete: (name: string) => void;
};

export function PresetPage(props: PresetPageProps) {
  const { presets, presetName, setPresetName, editingPreset, onCancelEdit, onSave, onApply, onEdit, onDelete } = props;

  return (
    <section className="panel">
      <div className="panel-title">
        <div>
          <h2>Presets de análisis</h2>
          <p>Guarda mercados, columnas, país, liga, valor mínimo, rangos y orden.</p>
        </div>
      </div>

      <div className="preset-create">
        <input
          placeholder="Nombre del preset"
          value={presetName}
          onChange={e => setPresetName(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') onSave();
          }}
        />
        <button type="button" className="btn primary" onClick={onSave}>
          {editingPreset ? 'Actualizar preset' : 'Guardar vista actual'}
        </button>
        {editingPreset && (
          <button type="button" className="btn secondary" onClick={onCancelEdit}>
            Cancelar edición
          </button>
        )}
      </div>

      {presets.length === 0 ? (
        <div className="empty">
          <SlidersHorizontal />
          <b>Todavía no tienes presets</b>
          <span>Configura Pre partido y guarda esa vista para aplicarla después.</span>
        </div>
      ) : (
        <div className="preset-list">
          {presets.map((p, i) => (
            <div className="preset" key={`${p.name}-${i}`}>
              <div>
                <b>{p.name}</b>
                <small>
                  {p.country} · {p.league} · {p.markets.length} mercados · valor ≥ {p.minValue}% ·{' '}
                  {p.bookmaker === 'best' ? 'Mejor cuota' : p.bookmaker}
                </small>
              </div>
              <div className="preset-actions">
                <button type="button" className="btn secondary" onClick={() => onApply(p)}>
                  Aplicar
                </button>
                <button type="button" className="icon" title={`Editar ${p.name}`} onClick={() => onEdit(p)}>
                  <Pencil size={14} />
                </button>
                <button type="button" className="icon" title={`Eliminar ${p.name}`} onClick={() => onDelete(p.name)}>
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
