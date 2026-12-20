// Indicador TENDENCIAS ALINEADAS de la tabla principal: misma cantidad que el motor de TENDENCIAS y nada sin confirmar.
import { describe, expect, it, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { HistMatch } from '../studio/engine';
import type { LeagueHistory, StudioFixture } from '../studio/data';
import type { HistoryReview } from '../studio/completeHistory';
import { AlignedBadge, AlignedTip } from '../studio/AlignedBadge';
import { backToTable, evaluationHash, forgetTable, keepTable, tableFor, type TableView } from '../studio/tableReturn';
import { alignedFixtures, alignmentReader, alignmentRef } from './aligned';
import { leagueRows, rowsFromHistory } from './model';
import { buildTeamIndex } from '../studio/engine';
import { UnsureNote } from './Tendencias';
import { Views, type Alignment, type Team } from './views';
import { readNav, queryOf } from './nav';
import { CARD_COMBOS, buildPool, cardLabel, cardOrder, fixtureCoincidences } from './ranking';

const DAY = 86_400_000, REF = Date.UTC(2026, 11, 17, 5), NOW = REF + 3_600_000;
let next = 1;
const team = (n: number) => ({ id: n, name: `Equipo ${n}`, logo: null });
const m = (ago: number, h: number, a: number, gh: number, ga: number, ht: [number, number] | null = [1, 0], season = 2026): HistMatch => {
  const t = REF - ago * DAY;
  return { id: next++, t, date: new Date(t).toISOString(), round: null, status: 'FT', home: team(h), away: team(a), ft: { home: gh, away: ga }, ht: ht && { home: ht[0], away: ht[1] }, leagueId: 1, season } as HistMatch;
};
const league = (matches: HistMatch[], season = 2026): LeagueHistory => ({ leagueId: 1, season, name: 'Liga', country: 'Spain', logo: null, flag: null, closed: false, savedAt: '', expiresAt: null, fromCache: true, matches });
const fx = { id: 50, date: new Date(REF + 10 * 3_600_000).toISOString(), status: { short: 'NS', long: '', elapsed: null }, competition: 'Liga', country: 'Spain', league_id: 1, league_season: 2026, home_team: team(1), away_team: team(2), goals: { home: null, away: null } } as unknown as StudioFixture;
/** Diez partidos de cada equipo con el mismo marcador, visto como [a favor, en contra]. */
const tens = (a: [number, number], b: [number, number], n = 10) => [...Array.from({ length: n }, (_, i) => m(i + 1, 1, 100 + i, ...a)), ...Array.from({ length: 10 }, (_, i) => m(i + 1.1, 2, 200 + i, ...b))];
const review = (gaps: { id: number; ago: number; team: number }[] = [], uncovered: string | null = null) => new Map<string, HistoryReview>([['1:2026', {
  gaps: gaps.map(g => ({ id: g.id, date: new Date(REF - g.ago * DAY).toISOString(), t: REF - g.ago * DAY, teams: [g.team, 999], reason: 'sin_resultado' })), added: 0, filled: 0, conflicts: [], overFt: [], uncovered: () => uncovered } as HistoryReview]]);
const run = (matches: HistMatch[], r = review(), season = 2026) => alignedFixtures([fx], [league(matches, season)], r, [fx], REF, NOW).get(50);
const tip = (names: string[]) => renderToStaticMarkup(<AlignedTip names={names} href={evaluationHash('2026-12-17', 50)} />);
const badge = (names?: string[]) => renderToStaticMarkup(<AlignedBadge names={names} href={evaluationHash('2026-12-17', 50)} />);

describe('indicador en la columna PARTIDO', () => {
  it('una coincidencia: singular', () => {
    const got = run(tens([1, 1], [1, 0])) ?? [];
    // 1-1 y 1-0: los dos con menos de 2,5 goles y nada más.
    expect(got).toEqual(['Under 2.5 goles totales']);
    expect(badge(got)).toContain('>TENDENCIA ALINEADA</a>');
    expect(tip(got)).toContain('>1 TENDENCIA ALINEADA<');
    expect(tip(got)).toContain('>COINCIDENCIA DETECTADA<');
  });
  it('varias: plural, con la cantidad y los nombres exactos del motor', () => {
    const all = tens([3, 1], [3, 1]), got = run(all) ?? [];
    const engine = cardOrder(fixtureCoincidences(buildPool([league(all)], [fx], REF), 50, CARD_COMBOS)).map(cardLabel);
    expect(got.length).toBeGreaterThan(1);
    expect(got).toEqual(engine);
    expect(badge(got)).toContain('>TENDENCIAS ALINEADAS</a>');
    expect(tip(got)).toContain(`>${got.length} TENDENCIAS ALINEADAS<`);
    expect(tip(got)).toContain('>COINCIDENCIAS DETECTADAS<');
    expect([...tip(got).matchAll(/<\/i>([^<]+)<\/li>/g)].map(x => x[1])).toEqual(got); // todos, en el mismo orden y ninguno más
    for (const n of got) expect(badge(got)).toContain(n); // también en el nombre accesible
  });
  it('sin coincidencias: nada', () => {
    const got = run(tens([4, 0], [0, 0])); // goles opuestos; 4-0 y 0-0 solo comparten «no marcan los dos»
    expect(got).toEqual(['Ambos marcan — NO']);
    const mixed = [...Array.from({ length: 5 }, (_, i) => m(i + 1, 1, 100 + i, 2, 1)), ...Array.from({ length: 5 }, (_, i) => m(i + 6, 1, 110 + i, 0, 0)), ...Array.from({ length: 5 }, (_, i) => m(i + 1.1, 2, 200 + i, 2, 1)), ...Array.from({ length: 5 }, (_, i) => m(i + 6.1, 2, 210 + i, 0, 0))];
    expect(run(mixed)).toBeUndefined();
    expect(badge(undefined)).toBe('');
    expect(badge([])).toBe('');
  });
  it('muestra de 9 partidos: no se confirma', () => expect(run(tens([3, 1], [3, 1], 9))).toBeUndefined());
  it('histórico incompleto: no se muestra aunque el motor encuentre coincidencias', () => {
    const all = tens([3, 1], [3, 1]);
    expect(run(all)).toBeDefined();
    expect(run(all, review([{ id: 900, ago: 0.5, team: 1 }]))).toBeUndefined(); // falta el último del local
    expect(run(all, review([{ id: 901, ago: 0.5, team: 2 }]))).toBeUndefined(); // o del visitante
    expect(run(all, review([], '2026-12-15'))).toBeUndefined(); // días sin ninguna lista guardada
    expect(run(all, review([{ id: 902, ago: 0.5, team: 777 }]))).toBeDefined(); // de otro equipo: no afecta
  });
  it('partido faltante más viejo que el corte de la racha pero dentro de los últimos 10: tampoco; fuera de esos 10, sí', () => {
    const all = tens([3, 1], [3, 1]); all[0].ht = { home: 0, away: 0 }; // la racha HT corta enseguida
    expect(run(all, review([{ id: 903, ago: 6.5, team: 1 }]))).toBeUndefined();
    expect(run(all, review([{ id: 904, ago: 30, team: 1 }]))).toBeDefined();
  });
  it('último partido con HT no verificable: no se muestra', () => { const all = tens([3, 1], [3, 1]); all[0].ht = null; expect(run(all)).toBeUndefined(); });
  it('sin la temporada del partido guardada: no se muestra', () => expect(run(tens([3, 1], [3, 1]), new Map(), 2025)).toBeUndefined());
  it('no modifica los históricos recibidos', () => { const all = tens([3, 1], [3, 1]), copy = JSON.stringify(all); run(all); expect(JSON.stringify(all)).toBe(copy); });
});

describe('navegación', () => {
  beforeEach(forgetTable);
  const view = { date: '2026-12-17', tab: 'pending', applied: true, limit: 120 } as TableView;
  const keep = (hash: string) => keepTable({ fixture: 50, hash, top: 300, left: 0, view });
  it('abre la evaluación completa de ese partido, como Ver detalle', () => {
    const nav = readNav(queryOf(evaluationHash('2026-12-17', 50)), '2026-12-18');
    expect([nav.sec, nav.date, nav.fday, nav.fixture, nav.view, nav.data, nav.cond]).toEqual(['partidos', '2026-12-17', '2026-12-17', 50, 'mercados', 'competition', 'all']);
  });
  it('vuelve a la tabla con lo guardado: con Atrás, con el botón y con la pestaña', () => {
    keep('#/prepartido?date=2026-12-10');
    expect(tableFor('#/prepartido?date=2026-12-10')?.view).toBe(view);
    expect(tableFor('#/prepartido')?.top).toBe(300);
    expect(tableFor('')?.fixture).toBe(50);
    expect(backToTable(50)).toBe('#/prepartido?date=2026-12-10');
  });
  it('un enlace a otra fecha manda, otro partido no ofrece volver y sin salida previa no hay nada', () => {
    expect(tableFor('#/prepartido')).toBeNull();
    keep('#/prepartido');
    expect(tableFor('#/prepartido?date=2026-12-25')).toBeNull();
    expect(backToTable(51)).toBeNull();
    expect(backToTable(null)).toBeNull();
    forgetTable();
    expect(backToTable(50)).toBeNull();
  });
});

describe('recuadro «Oponente alineado»: la misma lista que el indicador', () => {
  const reader = (matches: HistMatch[], r = review()) => alignmentReader([league(matches)], r, [fx], REF, NOW);
  const box = (matches: HistMatch[], r = review(), change: Partial<Alignment> = {}) => {
    const index = buildTeamIndex(matches), a = reader(matches, r);
    const side = (s: 'home' | 'away', id: number): Team => { const rows = rowsFromHistory(index, id, REF); return { side: s, id, name: `Equipo ${id}`, logo: null, every: rows, rows, at: { home: [], away: [] }, venue: 'all' }; };
    const html = renderToStaticMarkup(<Views view="mercados" teams={[side('home', 1), side('away', 2)]} size={10} league={leagueRows([], 0)} ranks={[[], []]} alignment={{ list: a.confirmed(fx), unsure: a.unsure(fx), custom: false, ...change }} />);
    return html.slice(0, html.indexOf('</section>'));
  };
  const names = (html: string) => [...html.matchAll(/<td><b>([^<]+)<\/b><\/td>/g)].map(x => x[1]);
  const cases: [string, [number, number], [number, number]][] = [['over 3.5', [3, 1], [2, 2]], ['over 1.5 y under 2.5', [1, 1], [2, 0]], ['ambos no', [1, 0], [0, 0]], ['over 3.5 sin ambos', [4, 0], [4, 0]], ['complementarias', [3, 0], [0, 3]], ['ninguna', [4, 1], [0, 0]]];
  it.each(cases)('%s: mismos nombres, misma cantidad, mismo orden y sin repetir', (_, a, b) => {
    const all = tens(a, b), got = names(box(all));
    expect(got).toEqual(run(all) ?? []);
    expect(new Set(got).size).toBe(got.length);
    expect(box(all)).toContain(got.length ? `${got.length} coincidencia` : 'Ninguna coincidencia');
    expect(box(all)).not.toContain('No alineado');
  });
  it('los tres mercados que faltaban', () => {
    expect(names(box(tens([2, 0], [1, 1])))).toContain('Over 1.5 goles totales');
    expect(names(box(tens([3, 1], [2, 2])))).toContain('Over 3.5 goles totales');
    expect(names(box(tens([1, 0], [0, 0])))).toContain('Ambos marcan — NO');
  });
  it('cada equipo con su propia muestra en su columna', () => {
    const html = box(tens([2, 0], [0, 2]));
    expect(html).toContain('Gana <b>100%</b> <small>10/10</small>');
    expect(html).toContain('Pierde <b>100%</b> <small>10/10</small>');
  });
  it('histórico incompleto: ninguna tendencia como confirmada, y lo dice', () => {
    const html = box(tens([3, 1], [3, 1]), review([{ id: 900, ago: 0.5, team: 1 }]));
    expect(names(html)).toEqual([]);
    expect(html).toContain('COINCIDENCIAS SIN CONFIRMAR');
    expect(html).toContain('no se puede saber si hay tendencias alineadas');
    expect(html).not.toMatch(/Alineado<|Ninguna coincidencia/);
  });
  it('muestra de 9: lo aclara', () => expect(box(tens([3, 1], [3, 1], 9))).toContain('Muestra incompleta: Equipo 1 tiene 9 partidos'));
  it('con otra condición o equipo avisa que no es la selección del indicador', () => expect(box(tens([3, 1], [3, 1]), review(), { custom: true })).toContain('Con la selección actual'));
  it('el corte es el día del partido en Colombia: no entra lo jugado ese día', () => {
    expect(alignmentRef('2026-12-17', NOW)).toBe(REF);
    expect(alignmentRef('2026-12-30', NOW)).toBe(NOW);
  });
  it('la tarjeta con histórico incompleto lo avisa y no parece una coincidencia', () => {
    const html = renderToStaticMarkup(<UnsureNote onDetail={() => undefined} />);
    expect(html).toContain('HISTÓRICO INCOMPLETO');
    expect(html).toContain('sin confirmar');
    expect(html).not.toMatch(/TENDENCIA|✓/);
  });
  it('faltan datos y no hay coincidencias son casos distintos', () => {
    const none = reader(tens([4, 1], [0, 0])), gap = reader(tens([4, 1], [0, 0]), review([{ id: 900, ago: 0.5, team: 1 }]));
    expect([none.confirmed(fx), none.unsure(fx)]).toEqual([[], false]);
    expect([gap.confirmed(fx), gap.unsure(fx)]).toEqual([[], true]);
  });
  it('sin ningún partido guardado de un equipo: sin confirmar, y dice cuántos hay', () => {
    const all = tens([3, 1], [3, 1]).filter(m => m.home.id !== 2 && m.away.id !== 2);
    expect(reader(all).unsure(fx)).toBe(true);
    expect(box(all)).toContain('COINCIDENCIAS SIN CONFIRMAR');
    expect(box(all)).toContain('Equipo 2 tiene 0 partidos');
  });
});
