import { describe, expect, it } from 'vitest';
import { diffLists, fixtureKey, mergeWithServer, NO_SERVER, teamKey, type ServerFavorites } from './favSync';
import type { StudioFixture } from './data';
import type { FavOrigin } from './favorites';
import type { FavTeam } from './store';

const origin = (strategy: string, presetId: string | null = strategy, selectedAt = '2026-12-01T10:00:00Z') =>
  ({ strategy, presetId, selectedAt, presetName: null, preset: null, filters: null, applied: false, profile: null, fixtureId: 1, match: 'A vs B', competition: 'Liga', leagueId: 1, marketId: 'ht_over05', snapshot: null }) as FavOrigin;
const fx = (id: number, extra: Partial<StudioFixture> = {}) =>
  ({ id, date: '2026-12-20T15:00:00Z', competition: 'Liga', league_id: 1, home_team: { id: 1, name: `L${id}` }, away_team: { id: 2, name: `V${id}` }, status: { short: 'NS', long: '', elapsed: null }, ...extra }) as unknown as StudioFixture;
const team = (id: number): FavTeam => ({ id, name: `E${id}`, logo: null, leagueId: null, season: null, league: null });
const server = (x: Partial<ServerFavorites>): ServerFavorites => ({ ...NO_SERVER, enabled: true, ...x });
const ids = (l: { id: number }[]) => l.map(f => f.id);

describe('favoritos en el servidor', () => {
  it('identifica cada favorito por partido del proveedor y mercado', () => {
    expect(fixtureKey(fx(5))).toBe('fixture:5:ht_over05');
    expect(fixtureKey(fx(5, { pick: { marketId: 'btts' } } as Partial<StudioFixture>))).toBe('fixture:5:btts');
    expect(teamKey(team(9))).toBe('team:9');
  });

  it('primera importación: sube lo local sin borrar nada del servidor', () => {
    const m = mergeWithServer(server({ fixtures: [fx(1)] }), [fx(2), fx(3)], [team(7)]);
    expect(ids(m.fixtures)).toEqual([1, 2, 3]);
    expect(m.upload.removes).toEqual([]);
    expect(m.upload.upserts.map(u => [u.kind, u.item.id, u.add])).toEqual([['fixture', 2, true], ['fixture', 3, true], ['team', 7, true]]);
  });

  it('un dispositivo vacío no cambia el servidor', () => {
    const m = mergeWithServer(server({ fixtures: [fx(1), fx(2)], teams: [team(7)] }), [], []);
    expect([ids(m.fixtures), ids(m.teams), m.upload]).toEqual([[1, 2], [7], { upserts: [], removes: [] }]);
  });

  it('un borrado hecho en otra sesión gana sobre la copia vieja de este navegador', () => {
    const m = mergeWithServer(server({ fixtures: [fx(2)], removed: ['fixture:1:ht_over05', 'team:7'] }), [fx(1), fx(2)], [team(7)]);
    expect([ids(m.fixtures), ids(m.teams), m.upload.upserts]).toEqual([[2], [], []]);
  });

  it('sin duplicados: el mismo partido se une con todas sus estrategias', () => {
    const s = fx(1, { origins: [origin('SNIPER')] } as Partial<StudioFixture>);
    const local = [fx(1, { origins: [origin('7 CRITERIOS')] } as Partial<StudioFixture>), fx(1, { origins: [origin('SNIPER')] } as Partial<StudioFixture>)];
    const m = mergeWithServer(server({ fixtures: [s] }), local, []);
    expect(m.fixtures).toHaveLength(1);
    expect(m.fixtures[0].origins?.map(o => o.strategy)).toEqual(['SNIPER', '7 CRITERIOS']);
    expect(m.upload.upserts.map(u => [u.item.id, u.add])).toEqual([[1, undefined]]); // actualización, no alta
    expect(mergeWithServer(server({ fixtures: [s] }), [s], []).upload.upserts).toEqual([]); // igual en ambos: nada que subir
  });

  it('los cambios se envían explícitos: alta, actualización y borrado', () => {
    const before = [fx(1), fx(2)];
    const after = [fx(2, { status: { short: 'FT', long: '', elapsed: 90 } } as Partial<StudioFixture>), fx(3)];
    const c = diffLists('fixture', fixtureKey, before, after);
    expect(c.upserts.map(u => [u.item.id, u.add])).toEqual([[2, undefined], [3, true]]);
    expect(c.removes).toEqual(['fixture:1:ht_over05']);
    expect(diffLists('fixture', fixtureKey, before, before)).toEqual({ upserts: [], removes: [] });
  });

  it('sin lista en el servidor (sesión sin correo o backend anterior) no se sube nada', () => {
    expect(NO_SERVER.enabled).toBe(false);
  });
});
