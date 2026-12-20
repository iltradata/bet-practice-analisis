// Indicador TENDENCIAS ALINEADAS en FAVORITOS: la misma lista que 1 GOL PRIMER TIEMPO, la misma navegación y regreso a la sección.
import { beforeEach, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { HistMatch } from './engine';
import type { LeagueHistory, StudioFixture } from './data';
import type { HistoryReview } from './completeHistory';
import { alignedFixtures, asListed, unverified } from '../tendencias/aligned';
import { readNav, queryOf } from '../tendencias/nav';
import { AlignedBadge, AlignedTip, placeTip } from './AlignedBadge';
import { nextAligned } from './pages/FavTable';
import { backToFavorites, backToTable, evaluationHash, favoritesFor, forgetFavorites, forgetTable, keepFavorites, keepTable, tableFor, type FavReturn, type TableView } from './tableReturn';

const DAY = 86_400_000, REF = Date.UTC(2026, 11, 17, 5), NOW = REF + 3_600_000;
const team = (n: number) => ({ id: n, name: `Equipo ${n}`, logo: null });
let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const goals = (k: number) => Math.floor(rnd() * (k + 1));
const fixture = (id: number, league: number, h: number, a: number, date = new Date(REF + 10 * 3_600_000).toISOString(), short = 'NS') => ({ id, date, status: { short, long: '', elapsed: null }, competition: 'Liga', country: 'Spain',
  league_id: league, league_season: 2026, home_team: team(h), away_team: team(a), goals: { home: null, away: null } }) as unknown as StudioFixture;

/** 60 competiciones, 600 partidos del día: muchas y pocas goleadas, muestras cortas e históricos incompletos. */
function world() {
  let id = 1; const histories: LeagueHistory[] = [], items: StudioFixture[] = [], reviews = new Map<string, HistoryReview>();
  for (let l = 1; l <= 60; l++) {
    const matches: HistMatch[] = [], rounds = l % 10 === 0 ? 8 : 14;
    for (let r = 1; r <= rounds; r++) for (let p = 0; p < 10; p++) {
      const h = l * 100 + p, a = l * 100 + 10 + ((p + r) % 10), t = REF - r * 3 * DAY, k = l % 5;
      const gh = goals(k), ga = goals(k === 4 ? 1 : k);
      matches.push({ id: id++, t, date: new Date(t).toISOString(), round: null, status: 'FT', home: team(h), away: team(a), ft: { home: gh, away: ga }, ht: { home: Math.min(1, gh), away: 0 }, leagueId: l, season: 2026 } as HistMatch);
    }
    histories.push({ leagueId: l, season: 2026, name: 'Liga', country: 'Spain', logo: null, flag: null, closed: false, savedAt: '', expiresAt: null, fromCache: true, matches });
    const gaps = l % 7 === 0 ? [{ id: 900_000 + l, date: new Date(REF - DAY).toISOString(), t: REF - DAY, teams: [l * 100, l * 100 + 11], reason: 'sin_resultado' }] : [];
    reviews.set(`${l}:2026`, { gaps, added: 0, filled: 0, conflicts: [], overFt: [], uncovered: () => null } as unknown as HistoryReview);
    for (let p = 0; p < 10; p++) items.push(fixture(500_000 + l * 100 + p, l, l * 100 + p, l * 100 + 10 + p));
  }
  return { histories, items, reviews };
}

describe('mismas tendencias que 1 GOL PRIMER TIEMPO', () => {
  it('600 favoritos contra los mismos partidos de 1 GOL: cero diferencias en cantidad y nombres', () => {
    const { histories, items, reviews } = world();
    const table = alignedFixtures(items, histories, reviews, items, REF, NOW);
    let differences = 0, one = 0, several = 0, none = 0, unsure = 0;
    for (let i = 0; i < items.length; i += 7) { // tandas mezcladas: FAVORITOS lee solo las competiciones de sus partidos
      const favs = items.slice(i, i + 7).map(f => ({ ...f, league_season: undefined }) as unknown as StudioFixture); // favoritos viejos, sin temporada
      const leagues = new Set(favs.map(f => f.league_id)), own = histories.filter(h => leagues.has(h.leagueId)), list = asListed(favs, items);
      const got = alignedFixtures(list, own, reviews, items, REF, NOW), doubt = unverified(list, own, reviews, items, REF, NOW);
      for (const f of favs) {
        const a = table.get(f.id), b = got.get(f.id);
        if (JSON.stringify(a) !== JSON.stringify(b)) differences++;
        if (doubt.has(f.id)) { unsure++; expect(b).toBeUndefined(); } else if (!b) none++; else if (b.length === 1) one++; else several++;
      }
    }
    expect(differences).toBe(0);
    for (const n of [one, several, none, unsure]) expect(n).toBeGreaterThan(5); // los cuatro casos están representados
    expect(one + several + none + unsure).toBe(600);
  });
  it('sin la lista de su día guardada: no verificable, no «sin tendencias»', () => {
    const { histories, items, reviews } = world(), f = items.find(x => alignedFixtures([x], histories, reviews, items, REF, NOW).size)!;
    expect(alignedFixtures([f], histories, reviews, [], REF, NOW).size).toBe(0);
    expect(unverified([f], histories, reviews, [], REF, NOW).has(f.id)).toBe(true);
  });
  it('lee por fecha, nunca de a un favorito ni lo ya leído', () => {
    const d = (n: number) => `2026-12-${n}T18:00:00Z`;
    const shown = [fixture(1, 1, 1, 2, d(20)), fixture(2, 1, 3, 4, d(21)), fixture(3, 2, 5, 6, d(20)), fixture(4, 2, 7, 8, '2026-12-21T03:00:00Z', 'FT')];
    expect(nextAligned(shown, new Map())).toMatchObject({ date: '2026-12-20', items: [{ id: 1 }, { id: 3 }, { id: 4 }] }); // 03:00 UTC = día 20 en Colombia
    expect(nextAligned(shown, new Map<number, string[] | null>([[1, ['x']], [3, null], [4, []]]))).toMatchObject({ date: '2026-12-21', items: [{ id: 2 }] });
    expect(nextAligned(shown, new Map(shown.map(f => [f.id, []])))).toBeNull();
  });
  it('la ventana: mercados recibidos, en su orden, y el mismo destino que el indicador; sin la ventana blanca del navegador', () => {
    const names = ['Over 1.5 goles totales', 'Ambos marcan — SÍ'], href = evaluationHash('2026-12-20', 5);
    const badge = renderToStaticMarkup(<AlignedBadge names={names} href={href} />), tip = renderToStaticMarkup(<AlignedTip names={names} href={href} />), link = `href="${href.replace(/&/g, '&amp;')}"`;
    expect([...tip.matchAll(/<\/i>([^<]+)<\/li>/g)].map(x => x[1])).toEqual(names);
    expect(tip).toContain('ABRIR EVALUACIÓN COMPLETA');
    expect(tip).toContain(link); expect(badge).toContain(link);
    expect(badge).toContain('title=""');
  });
  it('1 GOL y FAVORITOS usan el mismo componente y no hay otro', () => {
    const code = import.meta.glob('/src/**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    const using = (re: RegExp) => Object.entries(code).filter(([f, s]) => !/test/.test(f) && re.test(s)).map(([f]) => f);
    expect(using(/<AlignedBadge/)).toEqual(['/src/studio/pages/PrePartido.tsx']); // la fila MatchRow
    expect(using(/ alignedHref=\{/).sort()).toEqual(['/src/studio/pages/FavTable.tsx', '/src/studio/pages/PrePartido.tsx']);
    expect(using(/<AlignedTip/)).toEqual(['/src/studio/AlignedBadge.tsx']);
  });
  it('lugar de la ventana: nunca sale de la pantalla y, si entra, no tapa la fila', () => {
    let free = 0;
    for (const [w, h] of [[1568, 744], [1366, 650], [820, 1100], [390, 780], [390, 360]]) for (let y = 60; y < h - 10; y += 13) for (const x of [4, 90, w / 2, w - 60]) for (const size of [{ width: 230, height: 130 }, { width: 300, height: 250 }]) {
      const row = { top: y - 70, bottom: y + 20 }, p = placeTip({ left: x, top: y, bottom: y + 17 }, row, size, { width: w, height: h, top: 40 });
      expect(p.left).toBeGreaterThanOrEqual(8); expect(p.left + size.width).toBeLessThanOrEqual(w - 8);
      expect(p.top).toBeGreaterThanOrEqual(8); expect(p.top + size.height).toBeLessThanOrEqual(h - 8);
      if (p.top >= row.bottom || p.top + size.height <= row.top) free++; else expect(row.bottom + 4 + size.height > h - 8 && row.top - 4 - size.height < 44).toBe(true);
    }
    expect(free).toBeGreaterThan(400);
  });
});

describe('navegación y regreso a FAVORITOS', () => {
  beforeEach(() => { forgetTable(); forgetFavorites(); });
  const left: FavReturn = { fixture: 50, top: 320, left: 12, limit: 60, aligned: new Map(), hash: '#/favoritos', view: { tab: 'hist', histView: 'fav', owner: true, range: 'all', strategy: 'SNIPER', filter: 'won', bank: 5000, unit: 50 } };
  it('abre la evaluación de ese partido por su ID', () => {
    const nav = readNav(queryOf(evaluationHash('2026-12-20', 50)), '2026-12-25');
    expect([nav.sec, nav.date, nav.fixture, nav.view]).toEqual(['partidos', '2026-12-20', 50, 'mercados']);
  });
  it('vuelve con pestaña, filtros, filas y posición; solo desde ese partido y a esa sección', () => {
    keepFavorites(left);
    expect(favoritesFor('#/favoritos')).toBe(left);
    expect(favoritesFor('#/favoritos-vip')).toBeNull();
    expect(backToFavorites(50)).toBe('#/favoritos');
    expect(backToFavorites(51)).toBeNull();
    forgetFavorites();
    expect(favoritesFor('#/favoritos')).toBeNull();
  });
  it('un solo regreso por vez: no se mezcla con el de 1 GOL', () => {
    keepTable({ fixture: 50, hash: '#/prepartido', top: 1, left: 0, view: {} as TableView });
    keepFavorites(left);
    expect([backToTable(50), tableFor('#/prepartido'), backToFavorites(50)]).toEqual([null, null, '#/favoritos']);
    keepTable({ fixture: 50, hash: '#/prepartido', top: 1, left: 0, view: {} as TableView });
    expect([backToTable(50), backToFavorites(50)]).toEqual(['#/prepartido', null]);
  });
});
