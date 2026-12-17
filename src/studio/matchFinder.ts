// Buscador de partidos (Ctrl + F): cálculo puro sobre la lista ya cargada. No consulta nada ni cambia el orden ni los filtros.

/** Letras que la descomposición Unicode no separa de su base (Brøndby, Łódź, Fußball…). */
const LETTERS: Record<string, string> = { ø: 'o', ł: 'l', đ: 'd', ð: 'd', ß: 'ss', æ: 'ae', œ: 'oe', ı: 'i', þ: 'th' };
export const plain = (s: string): string => s.toLowerCase().replace(/[øłđðßæœıþ]/g, c => LETTERS[c])
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export interface Findable { id: number; home: string; away: string }

/** Partidos cuyos equipos contienen todas las palabras escritas (completas o parciales), en el mismo orden recibido. */
export function findMatches<T extends Findable>(items: T[], query: string): T[] {
  const words = plain(query).split(' ').filter(w => w && w !== 'vs');
  if (!words.length) return [];
  return items.filter(m => {
    const sides = [plain(m.home), plain(m.away)];
    // También sin espacios: «alahli» encuentra «Al-Ahli».
    const texts = [...sides, ...sides.map(s => s.replace(/ /g, ''))];
    return words.every(w => texts.some(t => t.includes(w)));
  });
}

/** Filas que acompañan al partido buscado cuando está detrás de «Mostrar más». */
export const AROUND = 3;

/**
 * Tramo extra de la tabla para mostrar el puesto `index` sin cargar las filas intermedias.
 * null si no hace falta: no está en la lista o ya está entre las primeras `limit`.
 */
export function extraRange(length: number, limit: number, index: number): { from: number; to: number } | null {
  if (index < limit || index >= length) return null;
  return { from: Math.max(limit, index - AROUND), to: Math.min(length, index + AROUND + 1) };
}

/** Resultados que se dibujan a la vez; el resto se alcanza con las flechas. */
export const PAGE = 30;
export const pageOf = (active: number): number => Math.floor(Math.max(0, active) / PAGE) * PAGE;
