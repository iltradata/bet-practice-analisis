// Reenvío de un «agregar» cuya respuesta se perdió, con un servidor de mentira que sigue las mismas reglas que el real.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StudioFixture } from './data';
import { diffLists, favoritesApi, fixtureKey, joinChanges, mergeWithServer, refused, toSend, type FavChange, type FavChanges } from './favSync';

const game = { id: 7, pick: { marketId: 'ht_over05' }, origins: [{ strategy: 'SNIPER', selectedAt: '2026-12-28T20:00:00Z' }] } as unknown as StudioFixture;
const K = fixtureKey(game), NONE: FavChanges = { upserts: [], removes: [] };
type Sent = { upserts: (FavChange & { op?: string })[]; removes: string[] };

function server() {
  const live = new Map<string, unknown>(), out = new Set<string>(), seen = new Set<string>(), bodies: Sent[] = [];
  let lose = false;
  vi.stubGlobal('fetch', async (_: string, init?: RequestInit) => {
    const resent: string[] = [];
    if (init?.body) {
      const b = JSON.parse(String(init.body)) as Sent;
      bodies.push(b);
      for (const u of b.upserts) {
        const k = fixtureKey(u.item as StudioFixture);
        if (u.add && u.op && seen.has(u.op)) { if (out.has(k)) resent.push(k); continue; }
        if (u.op) seen.add(u.op);
        if (u.add || live.has(k)) { live.set(k, u.item); out.delete(k); }
      }
      for (const k of b.removes) { live.delete(k); out.add(k); }
    }
    if (lose) { lose = false; throw new TypeError('se cortó'); }
    return new Response(JSON.stringify({ enabled: true, shared: true, revision: 1, fixtures: [...live.values()], teams: [], removed: [...out], ...(init?.body ? { resent } : {}) }));
  });
  return { bodies, loseNext: () => { lose = true; } };
}
afterEach(() => vi.unstubAllGlobals());

describe('agregar, perder la respuesta y reintentar', () => {
  it('el reintento repite el número y el favorito sigue borrado; restaurar un respaldo sí lo trae', async () => {
    const s = server(), batch = joinChanges(NONE, diffLists('fixture', fixtureKey, [], [game]));
    s.loseNext();
    await expect(favoritesApi.send(batch)).rejects.toThrow();                       // A
    await favoritesApi.send({ upserts: [], removes: [K] });                         // B, desde otro dispositivo
    const again = joinChanges(batch, NONE), answer = await favoritesApi.send(again); // C, como lo arma la lista pendiente
    expect(answer.fixtures).toEqual([]);
    expect(s.bodies[2].upserts[0].op).toBe(s.bodies[0].upserts[0].op);
    expect(refused(again, answer)).toBe(0);                                         // no avisa «ya está liquidado», porque no lo está
    const restored = await favoritesApi.send(joinChanges(NONE, diffLists('fixture', fixtureKey, answer.fixtures, [game]))); // D, idéntico al borrado
    expect(restored.fixtures).toEqual([game]);
    expect(s.bodies[3].upserts[0].op).not.toBe(s.bodies[0].upserts[0].op);
  });
  it('si el pedido nunca llegó, el reintento agrega', async () => {
    const batch = diffLists('fixture', fixtureKey, [], [game]);
    vi.stubGlobal('fetch', async () => { throw new TypeError('sin red'); });
    await expect(favoritesApi.send(batch)).rejects.toThrow();
    server();
    expect((await favoritesApi.send(joinChanges(batch, NONE))).fixtures).toEqual([game]);
  });
  it('un reintento junto con cambios nuevos conserva el número de cada uno', () => {
    const first = diffLists('fixture', fixtureKey, [], [game]), one = toSend(first).upserts[0] as { op?: string };
    const both = toSend(joinChanges(first, diffLists('fixture', fixtureKey, [], [{ ...game, id: 8 }]))).upserts as { op?: string }[];
    expect(both[0].op).toBe(one.op); expect(both[1].op).toMatch(/^[A-Za-z0-9-]{8,64}$/); expect(both[1].op).not.toBe(one.op);
  });
  it('lo que no es «agregar» no lleva número, y la primera subida de este navegador sí', () => {
    const update = diffLists('fixture', fixtureKey, [game], [{ ...game, date: 'x' }]);
    expect(toSend(update)).toEqual(update);
    const { upload } = mergeWithServer({ enabled: true, shared: true, revision: 1, fixtures: [], teams: [], removed: [] }, [game], []);
    expect((toSend(upload).upserts[0] as { op?: string }).op).toBeTruthy();
  });
  it('avisa como antes cuando el partido sí está liquidado', () => {
    const batch = diffLists('fixture', fixtureKey, [], [game]), base = { enabled: true, shared: true, revision: 1, fixtures: [], teams: [], removed: [K] };
    expect(refused(batch, base)).toBe(1); expect(refused(batch, { ...base, resent: [] })).toBe(1); expect(refused(batch, { ...base, resent: [K] })).toBe(0);
  });
});
