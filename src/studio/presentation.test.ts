// Presentación: nombres cortos de competición (catálogo, sin recortes) y coherencia cuota justa / prob. estimada.
import { describe, expect, it } from 'vitest';
import { competitionShort } from './competitions';

describe('MISMA COMP. · nombre corto', () => {
  it('sale del catálogo por id oficial o nombre exacto del proveedor', () => {
    expect(competitionShort(39, 'Premier League')).toBe('PREMIER');
    expect(competitionShort(140, 'La Liga')).toBe('LALIGA');
    expect(competitionShort(78, 'Bundesliga')).toBe('BUNDESLIGA');
    expect(competitionShort(143, 'Copa del Rey')).toBe('COPA REY');
    expect(competitionShort(45, 'FA Cup')).toBe('FA CUP');
    expect(competitionShort(9999, 'Regionalliga - West')).toBe('REGIONALL. WEST');
  });
  it('un id que no coincide con el catálogo no renombra otra competición; sin entrada, nombre completo (no se corta)', () => {
    expect(competitionShort(39, 'Premier League Kazakhstan')).toBe('PREMIER LEAGUE KAZAKHSTAN');
    expect(competitionShort(null, 'Oberliga - Nordost-Süd')).toBe('OBERLIGA - NORDOST-SÜD');
  });
});

import { FILTER_GROUPS } from './filters';
describe('etiquetas de los filtros', () => {
  it('las etiquetas visibles no muestran la letra n en las muestras', () => {
    const labels = FILTER_GROUPS.flatMap(g => g.items.map(i => i.label));
    expect(labels).toContain('Muestra de la cuota justa');
    expect(labels.some(l => /\(n\)|\bn\b/.test(l))).toBe(false);
  });
});
