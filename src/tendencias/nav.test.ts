// Navegación de TENDENCIAS: la dirección guarda el estado y el historial solo crece con pasos reales.
import { describe, expect, it } from 'vitest';
import { RANK_DEFAULT } from './Rankings';
import { isStep, maxRankDate, queryOf, readNav, writeNav, type Nav } from './nav';

const today = '2026-12-17';
const base = readNav(new URLSearchParams(), today);
const round = (n: Nav) => readNav(new URLSearchParams(writeNav(n, today)), today);

describe('dirección', () => {
  it('sin parámetros abre Partidos de hoy, sin partido', () => {
    expect(base).toMatchObject({ sec: 'partidos', date: today, rdate: today, q: '', combo: '', fixture: null, fday: null, view: null, size: 20, cond: 'all', data: 'competition', rank: RANK_DEFAULT });
    expect(writeNav(base, today)).toBe('date=2026-12-17');
  });
  it('conserva todo al recargar: sección, fechas, búsqueda, filtros, partido, vista y ranking', () => {
    const full: Nav = { sec: 'rankings', date: '2026-12-12', rdate: '2026-12-15', q: 'crewe', combo: 'any', fixture: 1563913, fday: '2026-12-19', view: 'condicion', size: 5, cond: 'home', data: 'all',
      rank: { sub: 'general', only: true, family: 'btts', line: 1.5, dir: 'under', size: 5, league: 42, min: 80, full: false, aligned: true, q: 'salford', per: 50, page: 2 } };
    expect(round(full)).toEqual(full);
  });
  it('acepta los enlaces anteriores (date, fixture, ver=rankings)', () => {
    expect(readNav(queryOf('#/tendencias?date=2026-12-12&fixture=99&ver=rankings'), today)).toMatchObject({ sec: 'rankings', date: '2026-12-12', fixture: 99, fday: '2026-12-12' });
  });
  it('ignora valores inválidos en vez de romper la pantalla', () => {
    const n = readNav(queryOf('#/tendencias?date=ayer&rdate=2099-01-01&fixture=x&vista=otra&n=7&cond=z&rm=nada&rl=9&rmin=33&rpor=7&rpag=-1'), today);
    expect(n).toMatchObject({ date: today, rdate: today, fixture: null, view: null, size: 20, cond: 'all', rank: RANK_DEFAULT });
  });
  it('sin partido abierto no escribe vista ni ventana', () => {
    expect(writeNav({ ...base, view: 'mercados', size: 5 }, today)).toBe('date=2026-12-17');
  });
  it('la fecha del ranking general no puede pasar de hoy', () => {
    expect(readNav(queryOf('#/tendencias?ver=rankings&rver=general&rdate=2026-12-18'), today).rdate).toBe(today);
  });
  it('Partidos del día es el apartado predeterminado y admite fechas futuras de hasta dos semanas', () => {
    expect(readNav(queryOf('#/tendencias?ver=rankings'), today).rank).toMatchObject({ sub: 'dia', only: false });
    expect(readNav(queryOf('#/tendencias?ver=rankings&rdate=2026-12-18'), today).rdate).toBe('2026-12-18');
    expect(readNav(queryOf('#/tendencias?ver=rankings&rdate=2026-12-31'), today).rdate).toBe('2026-12-31');
    expect(readNav(queryOf('#/tendencias?ver=rankings&rdate=2027-01-01'), today).rdate).toBe(today);
    expect(maxRankDate('dia', today)).toBe('2026-12-31');
    expect(maxRankDate('general', today)).toBe(today);
  });
  it('el apartado y «solo alineados» viajan en la dirección', () => {
    const n = readNav(queryOf('#/tendencias?ver=rankings&rver=general&rsolo=1'), today);
    expect(n.rank).toMatchObject({ sub: 'general', only: true });
    expect(writeNav(n, today)).toContain('rver=general');
    expect(writeNav({ ...n, rank: RANK_DEFAULT }, today)).not.toMatch(/rver|rsolo/);
  });
});

describe('historial', () => {
  const open = { ...base, fixture: 5, fday: today };
  it('abrir, cerrar, cambiar de sección o de vista agrega un paso', () => {
    expect(isStep(base, open)).toBe(true);
    expect(isStep(open, base)).toBe(true);
    expect(isStep(base, { ...base, sec: 'rankings' })).toBe(true);
    expect(isStep(open, { ...open, view: 'tiempos' })).toBe(true);
  });
  it('escribir, filtrar o mover la fecha solo reemplaza el paso actual', () => {
    expect(isStep(base, { ...base, q: 'river' })).toBe(false);
    expect(isStep(base, { ...base, combo: 'any' })).toBe(false);
    expect(isStep(base, { ...base, date: '2026-12-16' })).toBe(false);
    expect(isStep(base, { ...base, rank: { ...RANK_DEFAULT, min: 90 } })).toBe(false);
    expect(isStep(open, { ...open, size: 5, cond: 'home' })).toBe(false);
  });
});
