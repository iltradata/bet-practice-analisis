// Buscador Ctrl + F: nombres completos o parciales, orden de la tabla y tramo extra sin cargar las filas intermedias.
import { describe, expect, it } from 'vitest';
import { AROUND, PAGE, extraRange, findMatches, pageOf, plain } from './matchFinder';

const m = (id: number, home: string, away: string) => ({ id, home, away });
const day = [m(1, 'Genoa U20', 'Cagliari U20'), m(2, 'Al-Ahli Jeddah', 'Al-Ettifaq'), m(3, 'Brøndby', 'Łódź'), m(4, 'América de Cali', 'Once Caldas'), m(5, 'Cagliari', 'Venezia'), m(6, 'Σπάρτη', 'Зенит')];
const ids = (q: string) => findMatches(day, q).map(x => x.id);

describe('búsqueda por equipo', () => {
  it('nombre completo, parcial, local o visitante', () => {
    expect(ids('Once Caldas')).toEqual([4]);
    expect(ids('cagli')).toEqual([1, 5]);
    expect(ids('VENEZIA')).toEqual([5]);
  });
  it('sin distinguir acentos, letras especiales, guiones ni espacios', () => {
    expect(ids('america')).toEqual([4]);
    expect(ids('brondby')).toEqual([3]);
    expect(ids('lodz')).toEqual([3]);
    expect(ids('al ahli')).toEqual([2]);
    expect(ids('alahli')).toEqual([2]);
    expect(ids('зенит')).toEqual([6]);
    expect(plain('  Sant’Andreu  FC ')).toBe('sant andreu fc');
  });
  it('los dos equipos a la vez, con o sin «vs»; deben estar todas las palabras', () => {
    expect(ids('genoa vs cagliari')).toEqual([1]);
    expect(ids('cagliari genoa')).toEqual([1]);
    expect(ids('genoa venezia')).toEqual([]);
  });
  it('vacío o solo signos: ningún resultado', () => {
    for (const q of ['', '   ', '--', 'vs']) expect(ids(q)).toEqual([]);
  });
  it('conserva el orden recibido y no altera la lista', () => {
    const back = [...day].reverse();
    expect(findMatches(back, 'cagliari').map(x => x.id)).toEqual([5, 1]);
    expect(back.map(x => x.id)).toEqual([6, 5, 4, 3, 2, 1]);
  });
});

describe('tramo extra de la tabla', () => {
  it('no hace falta si el partido ya está a la vista o no está en la lista', () => {
    expect(extraRange(146, 40, 0)).toBeNull();
    expect(extraRange(146, 40, 39)).toBeNull();
    expect(extraRange(146, 40, -1)).toBeNull();
    expect(extraRange(146, 40, 146)).toBeNull();
  });
  it('contiene el partido, no repite filas ya visibles y nunca supera unas pocas', () => {
    for (const [length, limit] of [[146, 40], [858, 40], [858, 120], [41, 40]]) for (let i = limit; i < length; i++) {
      const r = extraRange(length, limit, i)!;
      expect(r.from).toBeGreaterThanOrEqual(limit);
      expect(r.to).toBeLessThanOrEqual(length);
      expect(i >= r.from && i < r.to).toBe(true);
      expect(r.to - r.from).toBeLessThanOrEqual(2 * AROUND + 1);
    }
  });
  it('los resultados se dibujan por páginas y todas son alcanzables', () => {
    expect([0, PAGE - 1, PAGE, 857].map(pageOf)).toEqual([0, 0, PAGE, Math.floor(857 / PAGE) * PAGE]);
  });
});
