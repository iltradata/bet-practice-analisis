// Caché del navegador: vencimientos, reapertura sin consultas, pedidos simultáneos y trazabilidad (sin red real).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const disk = new Map<string, unknown>(); // IndexedDB simulada: sobrevive a cerrar y abrir la aplicación
vi.mock('../storage', () => ({
  getValue: async (_s: string, k: string, fallback: unknown) => structuredClone(disk.get(k) ?? fallback),
  setValue: async (_s: string, k: string, v: unknown) => { disk.set(k, structuredClone(v)); return k; },
}));

const H = 3600_000; const D = 24 * H;
const NOW = Date.parse('2026-12-15T15:00:00Z');
const iso = (ms: number) => new Date(NOW + ms).toISOString();
let calls: URL[] = []; // pedidos que pueden llegar a API-Football; la copia central no cuenta (no lo consulta)
let reply: (url: URL) => unknown;
let fail = false;

/** Aplicación recién abierta: memoria vacía, mismo disco. */
const open = async () => { vi.resetModules(); return { ...(await import('./data')), ...(await import('./trace')) }; };
const day = (expires_at?: string) => ({ items: [{ id: 7, date: iso(5 * H), status: { short: 'NS' } }], count: 1, updated_at: iso(0), expires_at });
const history = (closed: boolean, expires_at?: string) => ({ league: { id: 39, season: 2025 }, matches: [], count: 0, season_closed: closed, updated_at: iso(0), expires_at, data_status: 'available' });

beforeEach(() => {
  disk.clear(); calls = []; fail = false;
  // setTimeout también simulado: la escritura diferida de la trazabilidad (500 ms) no debe caer en el disco de la prueba siguiente.
  vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.stubGlobal('fetch', async (u: URL) => { if (new URL(u).pathname.includes('/central/')) return new Response('{}', { status: 404 }); calls.push(new URL(u)); if (fail) throw new TypeError('sin red'); return new Response(JSON.stringify(reply(new URL(u))), { status: 200 }); });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('reapertura sin consultas innecesarias', () => {
  it('jornada: se lee del disco hasta el vencimiento informado y después se renueva', async () => {
    reply = () => day(iso(30 * 60_000));
    await (await open()).loadFixtures('2026-12-17');
    const again = await open();
    expect((await again.loadFixtures('2026-12-17')).items).toHaveLength(1);
    expect(calls).toHaveLength(1);
    vi.setSystemTime(NOW + 31 * 60_000);
    await (await open()).loadFixtures('2026-12-17');
    expect(calls).toHaveLength(2);
  });
  it('actualizar manualmente sí consulta y avisa al backend', async () => {
    reply = () => day(iso(D));
    const app = await open();
    await app.loadFixtures('2026-12-17');
    await app.loadFixtures('2026-12-17', true);
    expect(calls.map(u => u.searchParams.get('refresh'))).toEqual([null, 'true']);
  });
  it('temporada cerrada: sigue guardada a los 80 días; vence según el backend', async () => {
    reply = () => history(true, iso(90 * D));
    await (await open()).loadHistory(39, 2025);
    vi.setSystemTime(NOW + 80 * D);
    expect((await (await open()).loadHistory(39, 2025)).fromCache).toBe(true);
    expect(calls).toHaveLength(1);
    vi.setSystemTime(NOW + 91 * D);
    await (await open()).loadHistory(39, 2025);
    expect(calls).toHaveLength(2);
  });
  it('con un backend anterior (sin vencimiento) vale la vigencia de siempre: 6 h en curso, 7 días cerrada', async () => {
    reply = () => history(false);
    await (await open()).loadHistory(39, 2025);
    vi.setSystemTime(NOW + 5 * H); await (await open()).loadHistory(39, 2025);
    expect(calls).toHaveLength(1);
    vi.setSystemTime(NOW + 7 * H); await (await open()).loadHistory(39, 2025);
    expect(calls).toHaveLength(2);
  });
  it('cuotas: nunca duran 24 h', async () => {
    reply = () => ({ fixture_id: 7, bookmakers: [], provider_updated_at: null, updated_at: iso(0), data_status: 'empty' });
    await (await open()).loadOdds(7);
    vi.setSystemTime(NOW + 2.9 * H); await (await open()).loadOdds(7);
    expect(calls).toHaveLength(1);
    vi.setSystemTime(NOW + 3.1 * H);
    const app = await open();
    expect((await app.restoreOdds([7])).size).toBe(0); // un precio vencido no se muestra como actual
    await app.loadOdds(7);
    expect(calls).toHaveLength(2);
  });
  it('análisis del Escáner: no vence por reloj, sino cuando termina un partido que entra en su muestra', async () => {
    const { scannerExpiry } = await open();
    const made = (...audit: object[]) => ({ fixture_id: 7, updated_at: iso(0), audit }) as never;
    const row = (ms: number, status = 'NS', extra = {}) => ({ fixture_id: 3, date: iso(ms), status, league_type: 'League', league_name: 'Liga', ...extra });
    expect(scannerExpiry(made(), NOW, undefined)).toBe(NOW + D); // no se sabe cuándo empieza
    expect(scannerExpiry(made(), NOW, NOW - H)).toBe(Infinity); // ya había empezado
    expect(scannerExpiry(made(row(-5 * D, 'FT'), row(9 * H)), NOW, NOW + 6 * H)).toBe(Infinity); // lo pendiente es posterior
    expect(scannerExpiry(made(row(H)), NOW, NOW + 6 * H)).toBe(NOW + 4 * H); // termina uno previo
    expect(scannerExpiry(made(row(H, 'NS', { league_type: 'Friendly' })), NOW, NOW + 6 * H)).toBe(Infinity);
    expect(scannerExpiry(made(row(-5 * H)), NOW, NOW + 6 * H)).toBe(NOW + D); // atrasado en el proveedor
    expect(scannerExpiry(made(), NOW, NOW + 9 * D)).toBe(NOW + 3 * D); // calculado con mucha anticipación
    const slim = Object.assign({}, made(row(H)), { audit: undefined });
    const old = Object.assign({}, slim, { updated_at: new Date(NOW - 10 * D).toISOString() });
    expect(scannerExpiry(slim, NOW, NOW + 6 * H)).toBe(NOW + D); // sin detalle técnico, todavía por jugarse
    expect(scannerExpiry(old, NOW - 10 * D, NOW - 8 * D)).toBe(Infinity); // detalle retirado a los 7 días: no se ofrece recalcular
    expect(scannerExpiry(old, NOW - 10 * D, NOW - 6 * D)).toBe(NOW - 9 * D);
  });
});

describe('lo guardado se muestra aunque haya vencido, sin consultar ni escribir', () => {
  const analysis = { fixture_id: 7, updated_at: iso(-26 * H), data_status: 'available', descriptive_average: 81 };
  it('análisis de más de 24 h: se recupera con su fecha, marcado como vencido y sin tocar el registro', async () => {
    disk.set('scan-7', { data: analysis, at: NOW - 26 * H });
    disk.set('scan-8', { data: { ...analysis, fixture_id: 8, updated_at: iso(-H) }, at: NOW - H });
    const before = structuredClone([...disk]);
    const app = await open();
    expect((await app.restoreScanners([7, 8])).size).toBe(1); // regla anterior: el vencido quedaba oculto
    const m = await app.savedScanners([7, 8, 9]);
    expect(m.get(7)).toEqual({ data: analysis, at: NOW - 26 * H, expired: true });
    expect(m.get(8)?.expired).toBe(false);
    expect(m.has(9)).toBe(false); // sin registro no se inventa nada
    expect(app.cachedScanner(7)).toBeNull(); // ANALIZAR lo sigue considerando vencido
    expect(calls).toHaveLength(0);
    expect([...disk]).toEqual(before);
  });
  it('históricos, jornada y catálogo vencidos: copia guardada, cero consultas; lo que no existe queda en null', async () => {
    disk.set('hist:39:2025', history(false, iso(-H)));
    disk.set('real-fixtures-2026-12-15', { ...day(), updatedAt: iso(-3 * H), expiresAt: NOW - 2 * H });
    disk.set('leagues', { items: [{ id: 39, type: 'Cup' }], updated_at: iso(-3 * D) });
    const before = structuredClone([...disk]);
    const app = await open();
    expect((await app.savedHistory(39, 2025))?.savedAt).toBe(iso(0));
    expect(await app.savedHistory(39, 2024)).toBeNull();
    expect(await app.savedFixtures('2026-12-15')).toMatchObject({ old: true, updatedAt: iso(-3 * H) });
    expect(await app.savedFixtures('2026-12-20')).toBeNull();
    expect(await app.loadLeagues(true)).toHaveLength(1);
    expect(await app.loadLeagues('only')).toHaveLength(1);
    expect(calls).toHaveLength(0);
    expect([...disk]).toEqual(before);
  });
});

describe('recalcular no pierde lo guardado', () => {
  const ind = (sample_size: number, percentage: number | null = 80) => ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(key => ({ key, label: key, hits: 1, sample_size, requested_size: 20, percentage, used_matches: [] }));
  const old = { fixture_id: 7, updated_at: iso(-26 * H), data_status: 'available', indicators: ind(10) };
  const stored = { data: old, at: NOW - 26 * H };
  beforeEach(() => { disk.set('scan-7', structuredClone(stored)); });
  const bad: [string, unknown][] = [
    ['sin datos', { ...old, data_status: 'unavailable' }],
    ['de otro partido', { ...old, fixture_id: 8 }],
    ['con menos de siete indicadores', { ...old, indicators: ind(10).slice(0, 6) }],
    ['con muestras más chicas', { ...old, indicators: ind(4) }],
    ['con un indicador sin porcentaje', { ...old, indicators: ind(10, null) }],
    ['sin indicadores', { fixture_id: 7 }],
  ];
  it.each(bad)('respuesta %s: error y el análisis anterior queda igual', async (_n, body) => {
    reply = () => body;
    const app = await open();
    await expect(app.loadScanner(7)).rejects.toThrow('se conserva el análisis guardado');
    expect(disk.get('scan-7')).toEqual(stored);
    expect((await app.savedScanners([7])).get(7)?.data).toEqual(old);
  });
  it('sin conexión: el anterior queda igual; completo: recién ahí se reemplaza', async () => {
    fail = true;
    const app = await open();
    await expect(app.loadScanner(7)).rejects.toThrow();
    expect(disk.get('scan-7')).toEqual(stored);
    fail = false;
    const next = { ...old, updated_at: iso(0), indicators: ind(12) };
    let during: unknown;
    reply = () => { during = structuredClone(disk.get('scan-7')); return next; };
    const run = app.loadScanner(7);
    await vi.advanceTimersByTimeAsync(10_000); // turno de la cola
    await run;
    expect(during).toEqual(stored); // mientras se calcula, sigue el anterior
    expect(disk.get('scan-7')).toEqual({ data: next, at: expect.any(Number) });
  });
  it('históricos y jornada: una respuesta vacía no reemplaza la copia guardada', async () => {
    const h = { ...history(false, iso(-H)), matches: [{ id: 1, date: iso(-5 * D), home: {}, away: {} }] };
    const d = { ...day(), updatedAt: iso(-3 * H), expiresAt: NOW - H };
    disk.set('hist:39:2025', h); disk.set('real-fixtures-2026-12-15', d);
    reply = u => (u.pathname.endsWith('fixtures') ? { ...day(), items: [] } : history(false, iso(H)));
    const app = await open();
    expect((await app.loadHistory(39, 2025)).matches).toHaveLength(1);
    const again = app.renewHistory(39, 2025).catch(e => (e as Error).message);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await again).toContain('se conserva la copia guardada');
    const list = app.loadFixtures('2026-12-15', true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await list).toMatchObject({ stale: true, items: d.items });
    expect(disk.get('hist:39:2025')).toEqual(h);
    expect(disk.get('real-fixtures-2026-12-15')).toEqual(d);
  });
  it('renovar cuotas no toca análisis ni históricos', async () => {
    disk.set('odds-7', { data: { fixture_id: 7, bookmakers: [] }, at: NOW - D });
    reply = () => ({ fixture_id: 7, bookmakers: [], updated_at: iso(0), data_status: 'empty' });
    await (await open()).loadOdds(7);
    expect(calls.every(u => u.pathname.endsWith('/odds'))).toBe(true);
    expect(disk.get('scan-7')).toEqual(stored);
  });
  it('catálogo de ligas en Favoritos: sin copia guardada no consulta', async () => {
    expect(await (await open()).loadLeagues('only')).toEqual([]);
    expect(calls).toHaveLength(0);
  });
  it('inspectPlan distingue vigente, vencido y faltante sin consultar', async () => {
    disk.set('hist:39:2025', history(false, iso(-H)));
    const app = await open();
    const s = await app.inspectPlan({ fixtures: [], scans: [7, 8], odds: [7], histories: [{ leagueId: 39, season: 2025 }, { leagueId: 39, season: 2026 }] });
    expect([...s.scans]).toEqual([[7, true]]);
    expect([...s.histories]).toEqual([['39:2025', true]]);
    expect(s.odds.size).toBe(0);
    expect(calls).toHaveLength(0);
  });
});

describe('pedidos simultáneos y trazabilidad', () => {
  it('cinco lecturas a la vez hacen un solo pedido', async () => {
    reply = () => history(true, iso(D));
    const app = await open();
    await Promise.all(Array.from({ length: 5 }, () => app.loadHistory(39, 2025)));
    expect(calls).toHaveLength(1);
  });
  it('distingue faltante, caché, vencida, manual y copia por error', async () => {
    reply = () => day(new Date(Date.now() + H).toISOString());
    const app = await open();
    await app.loadFixtures('2026-12-17'); await app.loadFixtures('2026-12-17');
    vi.setSystemTime(NOW + 2 * H); await app.loadFixtures('2026-12-17');
    await app.loadFixtures('2026-12-17', true);
    vi.setSystemTime(NOW + 4 * H); fail = true;
    expect((await app.loadFixtures('2026-12-17')).stale).toBe(true);
    expect((await app.readTrace()).counts.fixtures).toEqual({ missing: 1, cache: 1, expired: 2, manual: 1, stale: 1 });
  });
});
