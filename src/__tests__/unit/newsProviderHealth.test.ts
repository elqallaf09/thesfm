import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProviderHealthResult } from '@/lib/market-news/types';
import { newsProviderCell, readNewsProviderHealth } from '@/lib/market-state/newsProviderHealth';
import { summarizeProviderStatus } from '@/lib/market-state/capabilityMatrixView';

const db = vi.hoisted(() => ({
  admin: vi.fn(),
  from: vi.fn(),
  select: vi.fn(),
  in: vi.fn(),
  abortSignal: vi.fn(),
  returns: vi.fn(),
}));
vi.mock('@/lib/server/adminAccess', () => ({ createServerSupabaseAdmin: db.admin }));
const now = Date.parse('2026-11-30T03:10:00Z');
const descriptor = { id: 'official-dfm-disclosures', configured: true };
const health: ProviderHealthResult = {
  providerId: descriptor.id, status: 'healthy', enabled: true,
  lastSuccessfulFetch: '2026-11-30T03:05:00Z', lastFailedFetch: null,
  averageLatency: 120, latencyMs: 100, failureCount: 0,
  rateLimitState: null, disabledUntil: null,
};

afterEach(() => { vi.resetAllMocks(); vi.restoreAllMocks(); });

describe('persisted news health evidence', () => {
  it('reports recent successful news ingestion with its own provider identity', () => {
    expect(newsProviderCell(descriptor, health, now)).toMatchObject({
      provider: descriptor.id, capability: 'news', status: 'connected', healthy: true,
      lastSuccessAt: health.lastSuccessfulFetch, latencyMs: 100,
    });
  });

  it('does not turn missing, stale, future, or superseded success into a healthy provider', () => {
    for (const current of [undefined,
      { ...health, lastSuccessfulFetch: '2026-11-29T03:05:00Z', checkedAt: new Date(now).toISOString() },
      { ...health, lastSuccessfulFetch: '2026-12-01T03:05:00Z' },
      { ...health, lastFailedFetch: '2026-11-30T03:06:00Z' },
    ]) expect(newsProviderCell(descriptor, current, now).status).toBe('unknown');
  });

  it('preserves configuration and disabled source status', () => {
    expect(newsProviderCell({ ...descriptor, configured: false }, health, now).status).toBe('misconfigured');
    expect(newsProviderCell(descriptor, { ...health, enabled: false }, now).status).toBe('disabled');
  });

  it('keeps active rate limits without letting one healthy RSS feed hide another failed feed', () => {
    const limited = newsProviderCell({ id: 'rss-limited', configured: true }, {
      ...health, status: 'rate_limited', lastSuccessfulFetch: null,
      lastFailedFetch: '2026-11-29T03:05:00Z', disabledUntil: '2026-11-30T04:00:00Z',
    }, now);
    expect(limited).toMatchObject({ status: 'rate_limited', healthy: false, nextRetryAt: '2026-11-30T04:00:00Z' });
    const good = newsProviderCell({ id: 'rss-good', configured: true }, health, now);
    expect(summarizeProviderStatus([good, limited])).toBe('degraded');
    expect(newsProviderCell(descriptor, { ...health, status: 'rate_limited', lastSuccessfulFetch: null,
      lastFailedFetch: '2026-11-29T03:05:00Z', disabledUntil: '2026-11-30T02:00:00Z' }, now).status).toBe('unknown');
  });

  function connectMock() {
    db.admin.mockReturnValue(db);
    db.from.mockReturnValue(db);
    db.select.mockReturnValue(db);
    db.in.mockReturnValue(db);
    db.abortSignal.mockReturnValue(db);
  }

  it('reads only distinct configured source IDs and preserves disabled sources without health rows', async () => {
    connectMock();
    db.returns.mockResolvedValue({ data: [
      { source_id: descriptor.id, enabled: true, market_news_source_health: {
        health_status: 'healthy', last_successful_fetch: health.lastSuccessfulFetch, last_latency_ms: 100,
      } },
      { source_id: 'rss-disabled', enabled: false, market_news_source_health: null },
    ], error: null });
    const result = await readNewsProviderHealth([descriptor.id, 'rss-disabled', descriptor.id]);
    expect(db.from).toHaveBeenCalledExactlyOnceWith('market_news_sources');
    expect(db.in).toHaveBeenCalledExactlyOnceWith('source_id', [descriptor.id, 'rss-disabled']);
    expect(db.abortSignal).toHaveBeenCalledExactlyOnceWith(expect.any(AbortSignal));
    expect(newsProviderCell(descriptor, result[0], now).status).toBe('connected');
    expect(newsProviderCell({ ...descriptor, id: 'rss-disabled' }, result[1], now).status).toBe('disabled');
  });

  it('does not query the database for an empty registry', async () => {
    expect(await readNewsProviderHealth([])).toEqual([]);
    expect(db.admin).not.toHaveBeenCalled();
  });

  it('falls back without exposing database error details', async () => {
    connectMock();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    db.returns.mockResolvedValueOnce({ data: null, error: { message: 'private details' } });
    expect(await readNewsProviderHealth([descriptor.id])).toEqual([]);
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.any(String), 'database error');
  });

  it('passes the deadline to the database and rejects late evidence', async () => {
    connectMock();
    const controller = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    db.returns.mockImplementationOnce(() => {
      controller.abort();
      return Promise.resolve({ data: [{ source_id: descriptor.id, enabled: true }], error: null });
    });
    expect(await readNewsProviderHealth([descriptor.id])).toEqual([]);
    expect(timeout).toHaveBeenCalledExactlyOnceWith(1500);
    expect(db.abortSignal).toHaveBeenCalledExactlyOnceWith(controller.signal);
  });
});
