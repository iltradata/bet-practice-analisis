// Ciclos del historial de FAVORITOS y rechazo de lo ya liquidado. Datos inventados.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { hitRate, isCopied, otherItems, outcomeOf, parseCycle, settledFixtures, type CycleCounts, type CycleHistory, type CycleItem } from './favCycle';
import { NO_SERVER, mergeWithServer, refused, type FavChanges } from './favSync';
import { ArchivedList, CyclePanel } from './pages/FavCycle';
import { favAnalysis, rowFor } from './pages/FavTable';
import { emptyRow, type FavOrigin } from './favorites';
import type { StudioFixture } from './data';

const fx = (id: number, odd: number | null = null): StudioFixture => ({ id, date: '2026-12-27T15:00:00Z', status: { short: 'NS', long: '', elapsed: null }, competition: 'Liga', country: null, country_code: null, round: null,
  home_team: { id: 1, name: 'Uno', logo: null }, away_team: { id: 2, name: 'Dos', logo: null }, goals: { home: null, away: null }, pick: { marketId: 'ht_over05', odd, bookmaker: null, strategy: 'X', savedAt: '2026-12-26T12:00:00Z' } });
const item = (id: number, x: Partial<CycleItem> = {}): CycleItem => ({ key: `fixture:${id}:ht_over05`, reason: 'liquidado', added_at: '2026-12-26T12:00:00Z', added_basis: 'registrada', ended_at: '2026-12-27T17:00:00Z', settled_at: '2026-12-27T16:00:00Z',
  result: 'GANADA', half: [1, 0], fixture: fx(id, 1.4), match: { home: 'Uno', away: 'Dos', competition: 'Liga', kickoff: '2026-12-27T15:00:00Z' }, ...x });
const counts = (x: Partial<CycleCounts> = {}): CycleCounts => ({ id: 'FAVORITOS_CICLO_2026-12-26', starts_at: '2026-12-26T05:00:00+00:00', added: 0, active: 0, settled: 0, results: 0, with_goal: 0, without_goal: 0, void: 0, removed: 0, ...x });
const text = (e: JSX.Element) => renderToStaticMarkup(e).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('ciclo del historial de favoritos', () => {
  it('empieza en cero, desde el 26/12/2026 de Colombia y sin inventar un 0 %', () => {
    const c = counts();
    const out = text(<CyclePanel counts={c} current={c} view="actual" onView={() => {}} />);
    expect(out).toContain('Ciclo actual, desde el 26/12/2026');
    expect(out).toContain('Sin resultados');
    expect(out).not.toMatch(/0,0 %|NaN/);
    expect(out).toContain('no se reinician');
  });
  it('calcula el acierto solo con los que tienen resultado', () => {
    expect(hitRate(counts({ settled: 4, results: 3, with_goal: 2, without_goal: 1, void: 1 }))).toBe('66,7 %');
  });
  it('resultado con el descanso oficial; sin cuota guardada no suma ni resta', () => {
    expect(outcomeOf(item(1))).toBe('won');
    expect(outcomeOf(item(1, { half: [0, 0], result: 'PERDIDA' }))).toBe('lost');
    expect(outcomeOf(item(1, { fixture: fx(1) }))).toBe('noalert');
    expect(outcomeOf(item(1, { half: null, result: 'ANULADA' }))).toBe('void');
  });
  it('separa lo liquidado con datos de lo quitado o sin detalle', () => {
    const h: CycleHistory = { ...counts(), total: 3, items: [item(1), item(2, { fixture: null, match: null, result: null, half: null, reason: 'quitado' }), item(3, { reason: 'quitado' })] };
    expect(settledFixtures(h).map(x => [x.f.id, x.f.archived])).toEqual([[1, true]]);
    expect(otherItems(h).map(i => i.key.split(':')[1])).toEqual(['2', '3']);
    expect(text(<ArchivedList items={otherItems(h)} />)).toContain('Partido 2, sin datos guardados');
  });
  it('un archivado se dibuja con lo guardado al seleccionarlo, aunque su estado siga sin jugar', () => {
    const f = { ...fx(1), archived: true, origins: [{ strategy: 'X', selectedAt: 'x', snapshot: { ready: true, est: {}, ppgH: 1, ppgA: 1, htf: null, stats: {}, streaks: {}, htN: null, crit: null, scan: null, quote: null } } as unknown as FavOrigin] };
    expect(rowFor(f, { ...emptyRow(f), ready: true }).saved).toBe(true);
    expect(favAnalysis(f, undefined).savedAt).toBeNull();
  });
  it('distingue lo copiado de lo propio', () => {
    const from = (...ids: string[]) => ({ ...fx(1), origins: ids.map(presetId => ({ presetId }) as FavOrigin) });
    expect([fx(1), from('p'), from('compartido:1'), from('p', 'compartido:1')].map(isCopied)).toEqual([false, false, true, true]);
  });
  it('sin ciclo en la respuesta (servidor anterior u otra cuenta) todo sigue como antes', () => {
    expect(parseCycle(undefined)).toBeNull();
    expect(parseCycle({ id: 1 })).toBeNull();
    expect(parseCycle(counts())?.id).toBe('FAVORITOS_CICLO_2026-12-26');
  });
  it('lo liquidado no vuelve desde un navegador atrasado y se avisa si se quiso agregar', () => {
    const server = { ...NO_SERVER, enabled: true, removed: ['fixture:1:ht_over05'] };
    expect(mergeWithServer(server, [fx(1), fx(2)], []).fixtures.map(f => f.id)).toEqual([2]);
    const sent: FavChanges = { upserts: [{ kind: 'fixture', item: fx(1), add: true }, { kind: 'fixture', item: fx(2), add: true }], removes: [] };
    expect(refused(sent, server)).toBe(1);
    expect(refused({ ...sent, removes: ['fixture:1:ht_over05'] }, server)).toBe(0);
  });
});
