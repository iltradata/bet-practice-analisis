import { describe, expect, it } from 'vitest';
import { PAGE, Search, blob, extraRange, matching, pageOf, plain, wordsOf, type Source } from './core';

describe('buscador de la pestaña: texto', () => {
  it('no distingue mayúsculas ni tildes, y no cambia los nombres', () => {
    expect(plain('Atlético NACIONAL')).toBe('atletico nacional');
    for (const [name, typed] of [['Malmö FF', 'malmo'], ['Atlético Nacional', 'atletico'], ['Atletico Nacional', 'ATLÉTICO'], ['Brøndby IF', 'brondby'], ['Al-Ahli', 'alahli'], ['Fußball Köln', 'fussball koln']]) expect(matching([blob([name])], typed)).toEqual([0]);
  });
  it('encuentra por una parte del nombre y exige todas las palabras, en cualquier campo', () => {
    const texts = [['Millonarios', 'Santa Fe', 'Liga BetPlay'], ['Junior', 'Santa Fe', 'Copa'], ['Junior', 'Tolima', null, undefined, 12]].map(blob);
    expect(matching(texts, 'santa')).toEqual([0, 1]);
    expect(matching(texts, 'mill betpl')).toEqual([0]);
    expect(matching(texts, 'junior vs tolima')).toEqual([2]);
    expect(matching(texts, '12')).toEqual([2]);
    expect(matching(texts, 'xyz')).toEqual([]);
    for (const empty of ['', '   ', 'vs', '--']) { expect(wordsOf(empty)).toEqual([]); expect(matching(texts, empty)).toEqual([]); }
  });
});

describe('buscador de la pestaña: posición', () => {
  it('el tramo extra aparece solo si el registro está detrás de «Ver más»', () => {
    expect(extraRange(500, 40, 39)).toBeNull();
    expect(extraRange(500, 40, 40)).toEqual({ from: 40, to: 44 });
    expect(extraRange(500, 40, 312)).toEqual({ from: 309, to: 316 });
    expect(extraRange(500, 40, 499)).toEqual({ from: 496, to: 500 });
    expect(extraRange(500, 40, 500)).toBeNull();
    expect(extraRange(500, 40, null)).toBeNull();
    expect([pageOf(0), pageOf(29), pageOf(30), pageOf(-1)]).toEqual([0, 0, 30, 0]);
  });
  const list = (name: string, total: number, asked: number[] = []): Source => ({ go: () => {}, search: async (_, from) => { asked.push(from); return { total, hits: Array.from({ length: Math.min(PAGE, total - from) }, (_, i) => ({ id: `${name}${from + i}`, place: from + i + 1, title: name })) }; } });
  it('reúne varias listas en una sola cuenta y pide cada tramo una vez', async () => {
    const a: number[] = [], b: number[] = [], s = await new Search('x').start([list('a', 2, a), list('b', 95, b), list('c', 0)]);
    expect(s.total).toBe(97);
    expect([s.peek(0), s.peek(1), s.peek(2), s.peek(31)].map(x => x?.hit.id)).toEqual(['a0', 'a1', 'b0', 'b29']);
    expect(s.peek(32)).toBeNull();
    expect(await s.load(0, 30)).toBe(false);
    await Promise.all([s.load(30, 60), s.load(30, 60)]);
    expect(s.peek(32)?.hit.id).toBe('b30');
    await s.load(96, 97);
    expect(s.peek(96)?.hit.id).toBe('b94');
    expect(s.peek(97)).toBeNull();
    expect([a, b]).toEqual([[0], [0, 30, 90]]);
  });
  it('un tramo que falla se puede volver a pedir', async () => {
    let bad = true;
    const s = await new Search('x').start([{ go: () => {}, search: async (_, from) => { if (from && bad) throw new Error('sin conexión'); return { total: 40, hits: Array.from({ length: from ? 10 : 30 }, (_, i) => ({ id: String(from + i), place: 1, title: '' })) }; } }]);
    await expect(s.load(30, 40)).rejects.toThrow('sin conexión');
    bad = false;
    await s.load(30, 40);
    expect(s.peek(39)?.hit.id).toBe('39');
  });
});
