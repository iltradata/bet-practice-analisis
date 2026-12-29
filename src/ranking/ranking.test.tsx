// RANKING HT: filtros, fechas, textos, tarjeta y aislamiento. Datos inventados que solo viven en esta prueba.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
// @ts-expect-error: el proyecto no incluye los tipos de Node; vitest entrega vacío un CSS importado, así que se lee del disco.
import { readFileSync } from 'node:fs';
import { NO_FILTERS, RANGES, accepts, active, applyFilters, checkQuery, chip, clock, fair, findable, fullDay, metText, percent, ratio, shareText, usableOdds, type Criterion, type Day, type Match, type Rules, type Streak, type Team } from './model';
import { MatchCard } from './MatchCard';
import { MatchList } from './Ranking';
import { findMatches } from '../studio/matchFinder';
import { Points } from './MatchDetail';
import { Cell, Wait } from './parts';

const html = (e: JSX.Element) => renderToStaticMarkup(e), text = (e: JSX.Element) => html(e).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

const rules: Rules = { version: 'ranking-ht-1', maxPoints: 7, oddsSteps: [[1.6, 3], [1.8, 1]], oddsMaxAgeHours: 24, streakWith: 5, probability: .75, prior: 100, minVenue: 6, recordMin: 2, recordHistory: 10, near: 1, seasons: 2 };
const streak = (length = 0, record = 0, state: Streak['state'] = 'lejos', exact = true): Streak => ({ length, record, state, exact });
const team = (id: number, name: string, x: Partial<Team> = {}): Team => ({ id, name, logo: null, kind: '1', length: 3, cut: false, streaks: { with: streak(3, 8), without: streak(0, 2) }, last: '10111', sample: 30, verified: 30, seasons: [2025, 2026], stale: null, at: 1, venue: { kind: '1', length: 2, cut: false, sample: 15 }, episodes: { size: 3, after: '1011', unknown: 0 }, ...x });
const criteria = (x: Partial<Record<Criterion['key'], Partial<Criterion>>> = {}): Criterion[] => ([['cuota', 3], ['racha', 2], ['probabilidad', 1], ['record', 1]] as const).map(([key, top]) => ({ key, top, met: false, points: 0, reason: null, observed: null, needed: key === 'cuota' ? [1.6, 1.8] : key === 'racha' ? 5 : key === 'record' ? 2 : .75, source: null, ...x[key] }));
let next = 1;
const match = (x: Partial<Match> = {}): Match => ({
  id: next++, kickoff: Date.parse('2026-12-15T01:00:00Z') / 1000, state: 'pendiente', status: 'NS', season: 2026, league: { id: 39, name: 'Premier League', country: 'England', flag: null },
  result: { half: null, full: null, goal: null }, points: 0, criteria: criteria(), recommended: false, reasons: [], near: false,
  probability: { value: .7, home: [10, 14], away: [9, 13], base: [70, 100], reason: null }, odds: null, home: team(1, 'Atlético Ñandú'), away: team(2, 'Real'), data: 'APTO', ...x,
});
const odds = (price: number) => ({ price, house: 'Bet365', houses: 3, read: Date.parse('2026-12-14T15:29:00Z') / 1000, published: null });
const six = () => match({
  points: 6, recommended: true, reasons: [{ rule: 'racha', team: 1 }, { rule: 'racha', team: 2 }], odds: odds(1.25), probability: { value: .8, home: [13, 14], away: [12, 13], base: [80, 100], reason: null },
  criteria: criteria({ cuota: { met: true, points: 3 }, racha: { met: true, points: 2 }, probabilidad: { met: true, points: 1 } }),
  home: team(1, 'Uno', { length: 9, streaks: { with: streak(9, 8, 'superando'), without: streak(0, 1) } }), away: team(2, 'Dos', { length: 5, streaks: { with: streak(5, 8), without: streak(0, 1) } }),
});

describe('buscador Ctrl + F', () => {
  const pair = (h: string, a: string) => match({ home: team(1, h), away: team(2, a) });
  const list = [...Array.from({ length: 300 }, (_, i) => pair(`Local ${i}`, `Visita ${i}`)), pair('Liverpool', 'Everton'), pair('Celtic', 'Livingston'), pair('Manchester City', 'Brøndby'), pair('Chelsea', 'Manchester United'), pair('Atlético Ñandú', 'Köln')];
  const find = (q: string) => findMatches(list.map((m, i) => findable(m, i + 1, false)), q).map(x => x.place);
  it('encuentra local y visitante, parcial, sin tildes y en toda la fecha', () => {
    expect(find('liv')).toEqual([301, 302]);
    expect(find('MANCHESTER')).toEqual([303, 304]);
    expect(find('atletico nandu')).toEqual([305]);
    expect(find('brondby')).toEqual([303]);
    expect(find('koln')).toEqual([305]);
    expect(find('zzz')).toEqual([]);
  });
  it('todas las tarjetas de la fecha están en la página, sin «Ver más»', () => {
    const d = { date: '2026-12-26', days: 1, matches: list, rules, status: { scheduled: 305, unconfirmed: 0 }, outOfScope: {}, lastComplete: null } as unknown as Day;
    const out = html(<MatchList d={d} filters={NO_FILTERS} onFilters={() => {}} onDate={() => {}} />);
    expect(out.match(/<article/g)).toHaveLength(305);
    expect(out).toContain('Livingston');
    expect(out).not.toContain('Ver más');
  });
});

describe('filtros', () => {
  const ids = (list: Match[], f: Partial<typeof NO_FILTERS>) => applyFilters(list, { ...NO_FILTERS, ...f }).map(m => m.id);
  it('sin filtros no descarta nada', () => expect(accepts(match(), NO_FILTERS)).toBe(true));
  it('busca sin distinguir tildes ni mayúsculas, por equipo, liga o país', () => {
    const m = match();
    for (const q of ['atletico', 'ÑANDU', ' premier ', 'ENGLAND', 'real']) expect(accepts(m, { ...NO_FILTERS, query: q })).toBe(true);
    expect(accepts(m, { ...NO_FILTERS, query: 'boca' })).toBe(false);
  });
  it('la cuota es estrictamente menor y una cuota que no se puede usar no cumple', () => {
    const at = (p: number, reason: string | null = null) => match({ odds: odds(p), criteria: criteria({ cuota: { reason } }) });
    const list = [at(1.59), at(1.6), at(1.79), at(1.8), match(), at(1.3, 'cuota_vencida')];
    expect(ids(list, { maxOdds: 1.6 })).toEqual([list[0].id]);
    expect(ids(list, { maxOdds: 1.8 }).sort()).toEqual([list[0].id, list[1].id, list[2].id].sort());
    expect(usableOdds(list[5])).toBeNull();
  });
  it('una racha sin confirmar no cumple un mínimo de racha', () => {
    const long = { streaks: { with: streak(7, 9), without: streak(0, 1) } };
    expect(accepts(match({ home: team(1, 'A', long) }), { ...NO_FILTERS, minWith: 5 })).toBe(true);
    expect(accepts(match({ home: team(1, 'A', { ...long, stale: 'copia_atrasada' }) }), { ...NO_FILTERS, minWith: 5 })).toBe(false);
  });
  it('sin probabilidad no cumple un mínimo de probabilidad; el límite está incluido', () => {
    const p = (value: number | null) => match({ probability: { ...match().probability, value } });
    expect(accepts(p(null), { ...NO_FILTERS, minProbability: .6 })).toBe(false);
    expect(accepts(p(.75), { ...NO_FILTERS, minProbability: .75 })).toBe(true);
  });
  it('mínimo de partidos en casa y fuera, sin jugar, cerca y recomendados', () => {
    expect(accepts(match(), { ...NO_FILTERS, minVenue: 14 })).toBe(false);
    expect(accepts(match(), { ...NO_FILTERS, minVenue: 13 })).toBe(true);
    for (const state of ['jugado', 'sin_resultado', 'aplazado'] as const) expect(accepts(match({ state }), { ...NO_FILTERS, open: true })).toBe(false);
    expect(accepts(match(), { ...NO_FILTERS, near: true })).toBe(false);
    expect(accepts(match({ recommended: null }), { ...NO_FILTERS, recommended: true })).toBe(false);
  });
  it('mejores primero: puntos, luego recomendado, probabilidad y hora', () => {
    const a = match({ points: 2 }), b = match({ points: 3 }), c = match({ points: 2, recommended: true }), d = match({ points: 2, probability: { ...match().probability, value: .9 } });
    expect(ids([a, b, c, d], {})).toEqual([b, c, d, a].map(m => m.id));
    const early = match({ kickoff: 10 });
    expect(ids([a, early], { order: 'hora' })).toEqual([early.id, a.id]);
    expect(ids([a, d], { order: 'probabilidad' })).toEqual([d.id, a.id]);
  });
  it('cuenta los filtros activos sin el orden y arma la comprobación con los mismos', () => {
    const f = { ...NO_FILTERS, minWith: 5, maxOdds: 1.6, near: true, order: 'hora' as const };
    expect(active(f)).toBe(3);
    expect(checkQuery(f, 0)).toBe('days=0&min_with=5&max_odds=1.6&near=true');
  });
});

describe('fechas de Colombia', () => {
  it('la 1:00 UTC es la noche anterior en Colombia', () => { const t = Date.parse('2026-12-15T01:00:00Z') / 1000; expect([fullDay(t), clock(t)]).toEqual(['14/12/2026', '20:00']); });
  it('la medianoche se escribe 00:00', () => expect(clock(Date.parse('2026-12-15T05:00:00Z') / 1000)).toBe('00:00'));
  it('ayer, mañana y próximos días cruzan el fin de año', () => expect(RANGES.map(r => r.of('2026-12-31'))).toEqual([{ date: '2026-12-30', days: 1 }, { date: '2026-12-31', days: 1 }, { date: '2027-01-01', days: 1 }, { date: '2027-01-01', days: 7 }]));
});

describe('textos', () => {
  it('sin resultados nunca se escribe 0 %', () => { expect(percent({ hits: 0, n: 0 })).toBe('—'); expect(ratio({ hits: 0, n: 0 })).toBe('Sin resultados'); expect(percent({ hits: 0, n: 4 })).toBe('0 %'); expect(percent({ hits: 2, n: 3 }, 1)).toBe('66,7 %'); });
  it('la cuota justa es 1 / probabilidad, o guion', () => { expect(fair(.8)).toBe('1,25'); expect(fair(null)).toBe('—'); });
  it('los puntos dicen qué los dio', () => { const m = six(); expect(m.criteria.filter(c => c.points).map(c => metText(c, m, rules))).toEqual(['Cuota +2,5 menor a 1,60', 'Los dos con 5 o más con gol', 'Probabilidad de 75 % o más']); });
  it('el aviso de récord calla si la racha no está confirmada o la muestra es corta', () => {
    const s = streak(9, 8, 'superando');
    expect(chip(s, team(1, 'A'), rules)).toBe('NUEVO RÉCORD');
    expect(chip(s, team(1, 'A', { stale: 'copia_atrasada' }), rules)).toBeNull();
    expect(chip(s, team(1, 'A', { verified: 9 }), rules)).toBeNull();
    expect(chip(streak(1, 2, 'cerca'), team(1, 'A'), rules)).toBe('A 1 DEL RÉCORD');
    expect(chip(streak(0, 1, 'cerca'), team(1, 'A'), rules)).toBeNull();
  });
  it('el texto para compartir omite lo que no se sabe', () => {
    const full = shareText(six(), rules);
    for (const x of ['Uno vs Dos', '14/12/2026 20:00 (Colombia)', '6 puntos · Recomendado', '+3 Cuota', 'Uno: 9 con gol 1T seguidos', '80 %', '1,25 (Bet365, 14/12 10:29)']) expect(full).toContain(x);
    const bare = shareText(match({ probability: { ...match().probability, value: null }, home: team(1, 'A', { stale: 'copia_atrasada' }) }), rules);
    expect(bare).toContain('A: racha pendiente de confirmar');
    for (const x of ['Probabilidad', 'Cuota', 'Resultado', 'Recomendado', 'null', 'undefined', 'NaN']) expect(bare).not.toContain(x);
  });
});

describe('tarjeta', () => {
  const card = (m: Match) => <MatchCard m={m} rules={rules} long={false} />;
  it('muestra la suma, el motivo y las rachas', () => {
    const t = text(card(six()));
    for (const x of ['3 + 2 + 1 = 6', 'Uno viene de 9 con gol · Dos viene de 5 con gol', 'NUEVO RÉCORD', '20:00', 'Bet365 · leída el 14/12 10:29', 'Copiar para la comunidad']) expect(t).toContain(x);
    expect(html(card(six()))).toContain('Últimos 5 de Uno, del más viejo al más reciente: con gol, sin gol, con gol, con gol, con gol');
  });
  it('lo que falta se dice, no se completa con ceros', () => {
    const t = text(card(match({ probability: { value: null, home: [2, 3], away: [9, 13], base: [70, 100], reason: 'muestra_equipos' }, criteria: criteria({ cuota: { met: null, reason: 'sin_cuota' } }), home: team(1, 'Nuevo', { sample: 0 }) })));
    for (const x of ['No disponible: muestra insuficiente', 'Cuota de más de 2,5 No disponible', 'Sin evaluar: cuota de más de 2,5 (no hay cuota guardada)', 'Sin partidos guardados de esta competición.', 'No suma puntos.']) expect(t).toContain(x);
    expect(t).not.toMatch(/NaN|undefined|null|\b0 %/);
  });
  it('explica cada punto: observado, necesario y fuente; lo desconocido no es cero', () => {
    const t = text(<Points m={match({ odds: odds(1.7), criteria: criteria({ cuota: { met: true, points: 1, observed: 1.7, source: 'Bet365' }, racha: { met: null, reason: 'copia_atrasada', observed: [6, null] }, probabilidad: { observed: .7449 }, record: { observed: [[1, 3], null] } }) })} />);
    for (const x of ['1,70 Menor a 1,60 o a 1,80 Bet365, 14/12 10:29', 'Local 6 · Visitante sin confirmar 5 o más con gol', '74,5 % 75 % o más', 'Local 1 sin gol, récord 3 · Visitante sin confirmar', 'los datos guardados no llegan']) expect(t).toContain(x);
  });
  it('un partido terminado no parece pendiente y su primer tiempo reciente se marca provisorio', () => {
    const done = text(card(match({ state: 'sin_resultado', status: 'FT', result: { half: null, full: null, goal: null, early: [0, 1] } })));
    expect(done).toContain('Terminado, resultado en espera de 48 h');
    expect(done).toContain('Primer tiempo 0-1, provisorio: todavía no cuenta');
    expect(text(card(match({ state: 'sin_resultado', status: 'NS' })))).toContain('Ya se jugó, resultado sin guardar');
  });
  it('una racha sin confirmar se ve sin confirmar', () => expect(text(card(match({ home: team(1, 'A', { stale: 'copia_atrasada' }) })))).toContain('Racha pendiente de confirmar: los datos guardados no llegan a este partido'));
  it('el resultado distingue con gol, sin gol y sin verificar', () => {
    const with_ = (half: [number, number] | null, goal: boolean | null) => text(card(match({ state: 'jugado', result: { half, full: [2, 1], goal } })));
    expect(with_([1, 0], true)).toContain('Con gol en el 1T (1-0) · final 2-1');
    expect(with_([0, 0], false)).toContain('Sin gol en el 1T (0-0)');
    expect(with_(null, null)).toContain('Primer tiempo sin verificar');
  });
});

describe('estados', () => {
  const none = { data: null, error: null, loading: true, retry: () => {} };
  it('un error se ve como error y se puede reintentar; cargando no es vacío', () => {
    expect(text(<Wait of={{ ...none, error: 'No se pudo conectar.' }} what="los partidos">{() => null}</Wait>)).toMatch(/No se pudo leer los partidos.*No se pudo conectar\..*Reintentar/);
    expect(text(<Wait of={none} what="los partidos">{() => null}</Wait>)).toContain('Cargando los partidos');
  });
  it('una celda sin partidos dice Sin resultados', () => expect(text(<Cell rate={{ hits: 0, n: 0, unknown: 3 }} />).trim()).toBe('Sin resultados'));
});

const sources = import.meta.glob(['./*.ts', './*.tsx', '!./*.test.*'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const others = import.meta.glob(['../**/*.{ts,tsx}', '!./**', '!../**/*.test.*'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
describe('aislamiento', () => {
  const css: string = readFileSync(new URL('./ranking.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  it('todas las reglas de estilo empiezan con .rk y ninguna usa azul', () => {
    const list = css.replace(/@media[^{]+\{/g, '').split('}').map(r => r.split('{')[0].trim()).filter(Boolean);
    expect(list.length).toBeGreaterThan(80);
    expect(list.flatMap(r => r.replace(/\([^)]*\)/g, '').split(',')).filter(x => !/^\.rk(?=[ {]|$)/.test(x.trim()))).toEqual([]);
    for (const [, h] of css.matchAll(/#([0-9a-f]{6})\b/gi)) expect(parseInt(h.slice(4), 16) - parseInt(h.slice(0, 2), 16), h).toBeLessThan(12);
  });
  it('no depende de otros módulos, solo lee y no nombra a un proveedor', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(8);
    for (const [f, s] of Object.entries(sources)) {
      for (const [, from] of s.matchAll(/from '([^']+)'/g)) expect(['react', '../studio/ui', '../realApi', /* el buscador Ctrl + F de la pestaña */ '../finder/Finder', '../finder/core', '../finder/Marked'].includes(from) || from.startsWith('./'), `${f}: ${from}`).toBe(true);
      expect(s, f).not.toMatch(/api-football|api-sports|odds-api|aeg|method:|localStorage|loadFixtures|loadOdds/i);
    }
  });
  it('el resto de la aplicación solo lo conoce por la navegación', () => expect(Object.entries(others).filter(([, s]) => /['/]ranking\/Ranking/.test(s)).map(([f]) => f)).toEqual(['../studio/StudioApp.tsx']));
});
