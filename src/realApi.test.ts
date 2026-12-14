import { afterEach, describe, expect, it, vi } from 'vitest';
import { bestOdd, htSampleFromAnalysis, marketNames, RealApiError, realApi, statusKind, valuePercent, type RealAnalysis, type RealOdds } from './realApi';

const match = (id: number, goal: boolean) => ({
  fixture_id: id, date: '2026-01-01T00:00:00Z', home_team: 'A', away_team: 'B',
  halftime_home: goal ? 1 : 0, halftime_away: 0, had_goal: goal,
});

const analysis = (indicators: RealAnalysis['indicators']): RealAnalysis => ({
  fixture_id: 1, market: 'Más de 0,5 goles al descanso', descriptive_average: 50, indicators_with_data: 7, indicator_count: 7,
  data_status: 'available', historical_warning: null, indicators, updated_at: '2026-01-01T00:00:00Z',
});

const ind = (key: string, matches: ReturnType<typeof match>[]) => ({
  key, label: key, hits: matches.filter(m => m.had_goal).length, sample_size: matches.length, requested_size: 10,
  percentage: null, used_matches: matches,
});

describe('htSampleFromAnalysis', () => {
  it('deduplicates matches shared between indicators', () => {
    const result = htSampleFromAnalysis(analysis([
      ind('home_last_20', [match(1, true), match(2, false), match(3, true)]),
      ind('head_to_head', [match(1, true), match(4, true)]),
    ]));
    expect(result.n).toBe(4);
    expect(result.hits).toBe(3);
    expect(result.fair).toBe(1.33);
  });

  it('never invents a sample when there is no data', () => {
    expect(htSampleFromAnalysis(analysis([ind('home_last_20', [])]))).toEqual({ n: 0, hits: 0, rate: null, fair: null });
  });

  it('has no fair odds when there are no hits', () => {
    expect(htSampleFromAnalysis(analysis([ind('x', [match(1, false)])])).fair).toBeNull();
  });
});

const odds: RealOdds = {
  fixture_id: 1, provider_updated_at: null, updated_at: '', data_status: 'available',
  bookmakers: [
    { id: 1, name: 'Bet365', markets: [{ id: 6, name: 'Goals Over/Under First Half', values: [{ label: 'Over 0.5', odd: 1.3 }] }] },
    { id: 2, name: 'Pinnacle', markets: [{ id: 6, name: 'Goals Over/Under First Half', values: [{ label: 'Over 0.5', odd: 1.36 }] },
      { id: 1, name: 'Match Winner', values: [{ label: 'Home', odd: 2 }] }] },
  ],
};

describe('odds helpers', () => {
  it('picks the best provider odd for a market', () => {
    expect(bestOdd(odds, 'Goals Over/Under First Half', 'Over 0.5')).toEqual({ bookmaker: 'Pinnacle', odd: 1.36 });
    expect(bestOdd(odds, 'Unknown', 'Over 0.5')).toBeNull();
    expect(bestOdd(null, 'x', 'y')).toBeNull();
  });
  it('lists market names and computes value only with both odds', () => {
    expect(marketNames(odds)).toEqual(['Goals Over/Under First Half', 'Match Winner']);
    expect(valuePercent(1.5, 1.25)).toBe(20);
    expect(valuePercent(null, 1.25)).toBeNull();
    expect(valuePercent(1.5, null)).toBeNull();
  });
  it('classifies fixture status', () => {
    expect(statusKind('2H')).toBe('live');
    expect(statusKind('FT')).toBe('finished');
    expect(statusKind('NS')).toBe('scheduled');
    expect(statusKind('PST')).toBe('other');
  });
});

describe('realApi client', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reports connection failures without fabricated data', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    await expect(realApi.fixtures('2026-01-01')).rejects.toMatchObject({ kind: 'connection' });
  });

  it('maps backend rate limits with Retry-After', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: { code: 'x', message: 'Límite' } }), {
      status: 429, headers: { 'Retry-After': '30' },
    })));
    const error = (await realApi.odds(5).catch(e => e)) as RealApiError;
    expect(error).toBeInstanceOf(RealApiError);
    expect(error.kind).toBe('rate_limit');
    expect(error.retryAfter).toBe(30);
    expect(error.message).toBe('Límite');
  });

  it('calls only the scanner backend, never the provider directly', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ items: [] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await realApi.analysis(77);
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain('/api/v1/betpractice/analysis');
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'include' });
    expect(url).toContain('fixture_id=77');
    expect(url).not.toContain('api-sports');
  });
});
