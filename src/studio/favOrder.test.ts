// Eliminar, perder la respuesta y reintentar; y varios cambios juntados sin conexión. El servidor de mentira sigue las reglas del real.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StudioFixture } from './data';
import { diffLists, fixtureKey, joinChanges, mergeWithServer, refused, toSend, type FavChange, type FavChanges } from './favSync';

type Detail = { key: string; op: string; seen: number; after?: string; at: number };
type Sent = { upserts: (FavChange & { op?: string })[]; removes: string[]; removals?: Detail[] };
const game = (id: number, extra = {}) => ({ id, pick: { marketId: 'ht_over05' }, origins: [], ...extra }) as unknown as StudioFixture;
const K = fixtureKey(game(7)), NONE: FavChanges = { upserts: [], removes: [] };

function server() {
  const live = new Map<string, { item: unknown; born: number }>(), out = new Set<string>(), ops = new Map<string, number | undefined>(), bodies: Sent[] = [];
  let lose = 0, down = false, revision = 1;
  vi.stubGlobal('fetch', async (_: string, init?: RequestInit) => {
    if (down) throw new TypeError('sin red');
    if (init?.body) {
      const b = JSON.parse(String(init.body)) as Sent, next = revision + 1;
      let changed = false;
      bodies.push(b);
      const drop = (r: Partial<Detail> & { key: string }) => {
        if (r.op) { if (ops.has(r.op)) return; ops.set(r.op, undefined); }
        const now = live.get(r.key);
        if (!now || (r.seen != null && now.born > r.seen && !(r.after && ops.get(r.after) === now.born))) return;
        live.delete(r.key); out.add(r.key); changed = true;
      };
      for (let i = 0; i <= b.upserts.length; i++) {
        (b.removals ?? []).filter(r => r.at === i).forEach(drop);
        const u = b.upserts[i];
        if (!u) continue;
        const k = fixtureKey(u.item as StudioFixture), was = live.get(k);
        if (u.op && ops.has(u.op)) continue;
        if (was || u.add) { live.set(k, { item: u.item, born: was?.born ?? next }); out.delete(k); changed = true; }
        if (u.op) ops.set(u.op, live.get(k)?.born);
      }
      b.removes.filter(k => !b.removals?.some(r => r.key === k)).forEach(key => drop({ key }));
      if (changed) revision = next;
    }
    if (lose) { lose--; throw new TypeError('se cortó'); }
    return new Response(JSON.stringify({ enabled: true, shared: true, revision, fixtures: [...live.values()].map(x => x.item), teams: [], removed: [...out] }));
  });
  return { bodies, loseNext: (n = 1) => { lose = n; }, net: (on: boolean) => { down = !on; }, revision: () => revision, ids: () => [...live.values()].map(x => (x.item as StudioFixture).id) };
}

/** Otro navegador: módulo propio, y la misma fila de pendientes que lleva store.tsx. */
async function device() {
  vi.resetModules();
  const sync = await import('./favSync');
  let list: StudioFixture[] = [], pending: FavChanges = NONE;
  const queue = (after: StudioFixture[]) => { pending = sync.joinChanges(pending, sync.diffLists('fixture', sync.fixtureKey, list, after)); list = after; };
  const self = {
    ids: () => list.map(f => f.id),
    add: (id: number) => queue([...list, game(id)]),
    edit: (id: number, extra: object) => queue(list.map(f => (f.id === id ? game(id, extra) : f))),
    remove: (id: number) => queue(list.filter(f => f.id !== id)),
    restore: (backup: StudioFixture[]) => {
      const c = sync.joinChanges(sync.diffLists('fixture', sync.fixtureKey, list, backup), { upserts: [], removes: [] });
      pending = sync.joinChanges(pending, { upserts: c.upserts, removes: [] }); list = backup;
    },
    async sync() {
      if (!sync.isEmpty(pending)) {
        const batch = pending;
        pending = { upserts: [], removes: [] };
        try { list = (await sync.favoritesApi.send(batch)).fixtures; } catch { pending = sync.joinChanges(batch, pending); return false; }
      }
      const s = await sync.favoritesApi.load(), merged = sync.mergeWithServer(s, list, []);
      list = merged.fixtures;
      pending = sync.joinChanges(pending, merged.upload);
      return true;
    },
  };
  await self.sync();
  return self;
}
afterEach(() => vi.unstubAllGlobals());

describe('orden de los cambios de favoritos', () => {
  it('A: reintentar una baja no quita el favorito que otro dispositivo volvió a agregar', async () => {
    const s = server(), a = await device(), b = await device();
    a.add(7); await a.sync(); await b.sync();
    s.loseNext(); a.remove(7);
    expect(await a.sync()).toBe(false);
    await b.sync(); expect(b.ids()).toEqual([]);
    b.add(7); await b.sync();
    const before = s.revision();
    await a.sync();
    expect([a.ids(), s.ids(), s.revision()]).toEqual([[7], [7], before]);
    a.remove(7); await a.sync(); await b.sync();             // ahora sí lo vio: quitarlo funciona
    expect([a.ids(), b.ids()]).toEqual([[], []]);
  });
  it('B: agregar, quitar y volver a agregar sin conexión queda activo', async () => {
    const s = server(), a = await device();
    s.net(false);
    a.add(7); await a.sync(); a.remove(7); await a.sync(); a.add(7); await a.sync();
    expect(a.ids()).toEqual([7]);
    s.net(true); await a.sync();
    expect([a.ids(), s.ids(), s.bodies.length]).toEqual([[7], [7], 1]);
    a.remove(7); await a.sync();
    expect(s.ids()).toEqual([]);
  });
  it('manda siempre la última acción, con cortes y respuestas perdidas en cualquier punto', async () => {
    for (let mask = 0; mask < 64; mask++) {
      const s = server(), a = await device(), alive = [true, false, true, mask % 2 === 0];
      for (const [i, on] of alive.entries()) {
        if (on !== a.ids().includes(7)) { if (on) a.add(7); else a.remove(7); }
        if (on) a.edit(7, { score: `${i}` });
        a.add(100 + i);
        if (mask & (2 << i)) { if (mask & 32) s.loseNext(); else s.net(false); await a.sync(); s.net(true); }
      }
      await a.sync(); await a.sync();
      expect([s.ids().includes(7), a.ids().sort(), s.ids().length]).toEqual([alive[3], s.ids().sort(), alive[3] ? 5 : 4]);
    }
  });
  it('una baja demorada que nunca llegó tampoco quita una incorporación posterior', async () => {
    const s = server(), a = await device(), b = await device();
    a.add(7); await a.sync(); await b.sync();
    s.net(false); a.remove(7); await a.sync(); s.net(true);
    b.remove(7); await b.sync(); b.add(7); await b.sync();
    await a.sync();
    expect([a.ids(), s.ids()]).toEqual([[7], [7]]);
  });
  it('quitar lo que uno mismo agregó funciona aunque se haya perdido la respuesta', async () => {
    const s = server(), a = await device();
    s.loseNext(); a.add(7); await a.sync();
    a.remove(7); await a.sync();
    expect([a.ids(), s.ids()]).toEqual([[], []]);
  });
  it('restaurar un respaldo lo trae, y sincronizar otra vez no cambia nada', async () => {
    const s = server(), a = await device(), b = await device();
    a.add(7); await a.sync(); await b.sync();
    b.remove(7); await b.sync(); await a.sync();
    a.restore([game(7)]); await a.sync(); await b.sync();
    expect([a.ids(), b.ids()]).toEqual([[7], [7]]);
    const [n, r] = [s.bodies.length, s.revision()];
    for (let i = 0; i < 3; i++) { await a.sync(); await b.sync(); }
    expect([s.bodies.length, s.revision()]).toEqual([n, r]);
  });
  it('juntar cambios conserva el número de cada baja y su lugar', () => {
    const off = diffLists('fixture', fixtureKey, [game(7)], []), one = (toSend(off) as Sent).removals![0];
    const both = toSend(joinChanges(diffLists('fixture', fixtureKey, [], [game(8)]), off, diffLists('fixture', fixtureKey, [], [game(7)]))) as Sent;
    expect([both.removes, both.upserts.length, both.removals]).toEqual([[K], 2, [{ ...one, at: 1 }]]);
    expect(refused(joinChanges(off, diffLists('fixture', fixtureKey, [], [game(7)])), { enabled: true, shared: true, revision: 1, fixtures: [game(7)], teams: [], removed: [] })).toBe(0);
    expect(mergeWithServer({ enabled: true, shared: true, revision: 1, fixtures: [], teams: [], removed: [K] }, [game(7)], []).upload.upserts).toEqual([]);
  });
});
