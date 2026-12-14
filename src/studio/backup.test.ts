import { describe, expect, it } from 'vitest';
import { STUDIO_FORMAT, validateStudioBackup } from './backup';
import { DEFAULT_PROFILE, EMPTY_FILTERS } from './engine';

const bet = { fixtureId: 1, marketId: 'over25', bookmaker: 'Casa', odds: 1.9, stake: 1, createdAt: '2026-12-01T10:00:00Z', status: 'pending' };
const system = { id: 's1', name: 'Sistema', comments: '', leagues: [{ id: 39, name: 'PL', country: 'England' }], seasons: [2025], marketId: 'over25', profile: DEFAULT_PROFILE, filters: EMPTY_FILTERS, stake: 1, fixedOdd: 1.9, createdAt: 'x', updatedAt: 'x' };

describe('validateStudioBackup', () => {
  it('acepta un respaldo completo y válido', () => {
    const r = validateStudioBackup({ format: STUDIO_FORMAT, data: { profiles: [DEFAULT_PROFILE], systems: [system], bets: [bet], favTeams: [{ id: 5, name: 'Equipo' }] } });
    expect(r.ok).toBe(true);
  });
  it('rechaza cabecera desconocida', () => {
    expect(validateStudioBackup({ format: 'otro', data: {} }).ok).toBe(false);
  });
  it('rechaza cuotas imposibles o mercados inexistentes', () => {
    expect(validateStudioBackup({ format: STUDIO_FORMAT, data: { bets: [{ ...bet, odds: 0.5 }] } }).ok).toBe(false);
    expect(validateStudioBackup({ format: STUDIO_FORMAT, data: { systems: [{ ...system, marketId: 'inventado' }] } }).ok).toBe(false);
  });
  it('rechaza perfiles con muestra inválida y listas vacías de perfiles', () => {
    expect(validateStudioBackup({ format: STUDIO_FORMAT, data: { profiles: [{ ...DEFAULT_PROFILE, sample: 'todo' }] } }).ok).toBe(false);
    expect(validateStudioBackup({ format: STUDIO_FORMAT, data: { profiles: [] } }).ok).toBe(false);
  });
});
