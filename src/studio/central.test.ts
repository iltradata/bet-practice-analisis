// Navegador ↔ copia central, con un servidor simulado que respeta el contrato real. Sin red y sin API-Football.
import { beforeEach, describe, expect, it, vi } from 'vitest';

let disk = new Map<string, unknown>();
vi.mock('../storage', () => ({
  getValue: async (_s: string, k: string, fallback: unknown) => structuredClone(disk.get(k) ?? fallback),
  setValue: async (_s: string, k: string, v: unknown) => { disk.set(k, structuredClone(v)); return k; },
}));

const H = 3600_000; const DAY = 24 * H;
const NOW = Date.now();
const iso = (ms: number) => new Date(NOW + ms).toISOString();
const sha = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const through = async (b: BlobPart, t: ReadableWritablePair) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(t as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer());
const gzip = async (s: string) => btoa(Array.from(await through(s, new CompressionStream('gzip')), c => String.fromCharCode(c)).join(''));
const gunzip = async (s: string) => new TextDecoder().decode(await through(Uint8Array.from(atob(s), c => c.charCodeAt(0)), new DecompressionStream('gzip')));
const mapped = async <T,>(list: T[], f: (x: T) => Promise<[string, string]>) => Object.fromEntries(await Promise.all(list.map(f)));
type Doc = { text: string; at: number };
let server: Map<string, Doc>; // SQLite del servidor: sobrevive a reinicios y la comparten todos
let provider: string[]; let posts: { path: string; keys: string[] }[];
let damaged = false; let down = false; let owner = true; let limit = 0; let pageSize = 1000;

async function handle(path: string, body: { keys?: string[]; have?: Record<string, number>; items?: { key: string; at: number; checksum: string; gz: string }[] }): Promise<Response> {
  const json = (x: unknown, status = 200, headers = {}) => new Response(JSON.stringify(x), { status, headers });
  posts.push({ path, keys: body.keys ?? body.items?.map(i => i.key) ?? [] });
  if (limit > 0) { limit--; return json({}, 429, { 'Retry-After': '0' }); }
  if (path.endsWith('/read')) {
    const items = []; const missing = []; const same = []; const pending = [];
    for (const key of body.keys!) {
      const d = server.get(key);
      if (!d) missing.push(key);
      else if (body.have![key] && d.at / 1000 < body.have![key] + .002) same.push(key);
      else if (items.length >= pageSize) pending.push(key);
      else items.push({ key, at: d.at / 1000, checksum: damaged ? 'x' : await sha(d.text), gz: await gzip(d.text), fresh: true, final: true });
    }
    return json({ items, missing, pending, same });
  }
  if (path.endsWith('/inventory')) return json({ states: await mapped(body.items!, async i => { const d = server.get(i.key); return [i.key, !d ? 'missing' : await sha(d.text) === i.checksum ? 'same' : d.at / 1000 < i.at - .002 ? 'older_here' : 'present']; }) });
  if (path.endsWith('/import')) {
    if (!owner) return json({}, 403);
    return json({ results: await mapped(body.items!, async i => {
      const text = await gunzip(i.gz);
      if (await sha(text) !== i.checksum) return [i.key, 'rejected:huella_distinta'];
      server.set(i.key, { text, at: i.at * 1000 }); return [i.key, 'stored'];
    }) });
  }
  return json({}, 404);
}
const open = async (browser: Map<string, unknown> = disk) => { disk = browser; vi.resetModules(); return { ...(await import('./data')), ...(await import('./central')) }; };

const scan = (id: number, n = 10) => ({
  fixture_id: id, updated_at: iso(-2 * H), data_status: 'available', descriptive_average: 70, audit: [],
  indicators: Array.from({ length: 7 }, (_, k) => ({ key: `k${k}`, sample_size: n, percentage: 70, used_matches: [] })),
});
const hist = (n: number, at = iso(-2 * H)) => ({ league: { id: 39, season: 2026 }, matches: Array.from({ length: n }, (_, id) => ({ id, date: iso(-5 * DAY), home: {}, away: {} })), count: n, season_closed: false, updated_at: at, expires_at: iso(H), data_status: 'available' });
const match = (id: number) => ({ id, date: iso(5 * H), status: { short: 'NS' }, league_id: 39, league_season: 2026, home_team: { id: 1, name: 'A' }, away_team: { id: 2, name: 'B' } });
const listOf = (...ids: number[]) => ({ items: ids.map(match), updatedAt: iso(-H), expiresAt: NOW + H });
const ids = Array.from({ length: 146 }, (_, i) => i + 1);

beforeEach(() => {
  disk = new Map(); server = new Map(); provider = []; posts = []; damaged = down = false; owner = true; limit = 0; pageSize = 1000;
  vi.stubGlobal('fetch', async (u: URL, init?: RequestInit) => {
    const url = new URL(u);
    if (down) throw new TypeError('sin red');
    if (url.pathname.includes('/central/')) return handle(url.pathname, init?.body ? JSON.parse(String(init.body)) : {});
    provider.push(url.pathname);
    return new Response('{}', { status: 502 });
  });
});

/** Un navegador con una jornada de 146 partidos ya analizada. */
const full = () => new Map<string, unknown>([
  ['real-fixtures-2026-12-15', listOf(...ids)], ['hist:39:2026', hist(30)], ['trace', { day: 'x' }], ['fixtures', [1]],
  ...ids.map(id => [`scan-${id}`, { data: scan(id), at: NOW - H }] as [string, unknown]),
  ...ids.map(id => [`odds-${id}`, { data: { fixture_id: id, bookmakers: [], updated_at: iso(-H), expires_at: iso(H) }, at: NOW - H }] as [string, unknown]),
]);
async function sync(browser: Map<string, unknown>) {
  const app = await open(browser); const keys = [...browser.keys()];
  const plan = await app.planSync(keys);
  return { app, keys, plan, result: await app.runSync(plan.upload, keys) };
}

describe('sincronización navegador → servidor', () => {
  it('sube los 146 análisis con su fecha y verifica cada uno; lo del navegador no cambia y no se consulta al proveedor', async () => {
    const browser = full(); const before = structuredClone([...browser]);
    const { plan, result } = await sync(browser);
    expect(plan.byKind.scan).toEqual({ local: 146, upload: 146, present: 0 });
    expect(result).toEqual({ uploaded: 294, verified: 294, kept: 0, rejected: {}, pending: [] });
    expect(JSON.parse(server.get('scan-7')!.text)).toEqual(scan(7));
    expect(server.get('scan-7')!.at).toBe(Date.parse(scan(7).updated_at));
    expect([...browser]).toEqual(before);
    expect(provider).toEqual([]);
    expect([...server.keys()].some(k => /trace|^fixtures$|fav|preset/.test(k))).toBe(false);
  });
  it('repetirla no sube nada', async () => {
    const browser = full(); await sync(browser);
    expect((await sync(browser)).plan.upload).toEqual([]);
  });
  it('otro navegador, vacío, recupera la jornada completa sin consultar al proveedor', async () => {
    await sync(full());
    const app = await open(new Map());
    const list = await app.centralFixtures('2026-12-15');
    expect(list?.items).toHaveLength(146);
    const got = await app.savedScanners(ids);
    expect(got.size).toBe(146);
    expect(got.get(7)).toMatchObject({ data: scan(7), expired: false });
    expect((await app.restoreOdds(ids)).size).toBe(146);
    const plan = await app.inspectPlan({ fixtures: [], scans: ids, odds: ids, histories: [{ leagueId: 39, season: 2026 }] });
    expect([plan.scans.size, plan.odds.size, plan.histories.size]).toEqual([146, 146, 1]);
    expect(provider).toEqual([]);
    posts = [];
    const again = await open(disk); // reapertura: ya quedó en su IndexedDB
    expect((await again.savedScanners(ids)).size).toBe(146);
    expect(posts).toEqual([]);
  });
  it('registro dañado, sin fecha o con límite momentáneo: no se pierde nada', async () => {
    const browser = full(); browser.set('scan-999', { data: { fixture_id: 999 } });
    limit = 1;
    const { plan, result } = await sync(browser);
    expect([plan.undated, result.verified]).toEqual([1, 294]);
    expect(browser.has('scan-999')).toBe(true);
  });
  it('una sesión que no es de propietario no puede subir', async () => {
    owner = false;
    const app = await open(full());
    await expect(app.runSync(['scan-1'], [...disk.keys()])).rejects.toMatchObject({ kind: 'unauthorized' });
    expect(server.size).toBe(0);
  });
});

describe('lectura', () => {
  it('lo propio primero y la copia central solo si es más nueva y no más pobre', async () => {
    server.set('hist:39:2026', { text: JSON.stringify(hist(40, iso(-H))), at: NOW - H });
    server.set('scan-1', { text: JSON.stringify({ ...scan(1, 4), updated_at: iso(-H) }), at: NOW - H });
    const old = { ...hist(30), expires_at: iso(-H) };
    const app = await open(new Map<string, unknown>([['hist:39:2026', old], ['scan-1', { data: { ...scan(1), updated_at: iso(-30 * H) }, at: NOW - 30 * H }]]));
    const own: number[] = [];
    const got = await app.savedScanners([1], m => own.push(m.size));
    expect(own).toEqual([1]); // se muestra enseguida
    expect(got.get(1)?.data.indicators[0].sample_size).toBe(10); // el central trae menos datos: no reemplaza
    const plan = await app.inspectPlan({ fixtures: [], scans: [], odds: [], histories: [{ leagueId: 39, season: 2026 }] });
    expect([...plan.histories]).toEqual([['39:2026', false]]);
    expect((await app.savedHistory(39, 2026))?.matches).toHaveLength(40);
    expect(provider).toEqual([]);
  });
  it('lo vigente no pregunta; lo ya preguntado tampoco se repite al navegar', async () => {
    const app = await open(full());
    await app.savedScanners([1, 2]);
    expect(posts).toEqual([]);
    await app.savedScanners([500]); await app.savedScanners([500]);
    expect(posts.filter(p => p.keys.includes('scan-500'))).toHaveLength(1);
  });
  it('respuestas grandes: pide el resto hasta completar', async () => {
    await sync(full()); pageSize = 40; posts = [];
    expect((await (await open(new Map())).savedScanners(ids)).size).toBe(146);
    expect(posts).toHaveLength(4);
  });
  it('copia dañada o servidor caído: sin datos inventados y sin romper lo propio', async () => {
    await sync(full()); damaged = true;
    expect((await (await open(new Map())).savedScanners([1])).size).toBe(0);
    damaged = false; down = true;
    const app = await open(full());
    expect((await app.savedScanners([1, 700])).size).toBe(1);
    expect(disk.has('scan-700')).toBe(false);
  });
  it('cuotas vencidas: quedan guardadas como último precio, nunca como actuales', async () => {
    const app = await open(new Map<string, unknown>([['odds-1', { data: { fixture_id: 1, bookmakers: [], updated_at: iso(-9 * H), expires_at: iso(-6 * H) }, at: NOW - 9 * H }]]));
    expect((await app.restoreOdds([1])).size).toBe(0);
    expect((await app.savedOdds([1])).get(1)).toMatchObject({ expired: true, at: Date.parse(iso(-9 * H)) });
  });
});

describe('misma competición', () => {
  const snap = (n: number, at = iso(0)) => ({ fixture_id: 5, methodology: 'ht05-7f-1', league_id: 39, seasons: [2026], calculated_at: at, updated_at: at, average: .5, histories: [], values: Array.from({ length: 7 }, (_, i) => ({ key: `k${i}`, n, hits: 1, size: 20, fixtures: [] })) });
  it('se archiva con su muestra, no retrocede y solo la sube el propietario', async () => {
    const app = await open(new Map());
    await app.archiveCompetition([snap(6)], [match(5)]);
    expect([disk.has('comp-5'), server.has('comp-5')]).toEqual([true, false]);
    app.setCentralWriter(true);
    await app.archiveCompetition([snap(3)], [match(5)]);
    expect((disk.get('comp-5') as { data: { values: { n: number }[] } }).data.values[0].n).toBe(6);
    await app.archiveCompetition([snap(8)], [match(5)]);
    expect(JSON.parse(server.get('comp-5')!.text).values[0].n).toBe(8);
  });
  it('otro navegador adopta la copia central con su fecha original: ni la rehace ni la vuelve a subir', async () => {
    const first = await open(new Map()); first.setCentralWriter(true);
    await first.archiveCompetition([snap(6, iso(-5 * H))], [match(5)]);
    const before = { ...server.get('comp-5')! };
    const second = await open(new Map()); second.setCentralWriter(true);
    await second.archiveCompetition([snap(6)], [match(5)]);
    expect(server.get('comp-5')).toEqual(before);
    expect((disk.get('comp-5') as { data: { calculated_at: string } }).data.calculated_at).toBe(iso(-5 * H));
    await second.archiveCompetition([snap(9)], [match(5)]); // con más muestra sí se actualiza
    expect(JSON.parse(server.get('comp-5')!.text).values[0].n).toBe(9);
  });
  it('si la copia central no responde, no guarda ni sube una fecha nueva', async () => {
    const app = await open(new Map()); app.setCentralWriter(true); down = true;
    await app.archiveCompetition([snap(6)], [match(5)]);
    expect([disk.has('comp-5'), server.has('comp-5')]).toEqual([false, false]);
  });
});
