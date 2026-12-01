import { afterEach, describe, expect, it, vi } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import type { ProviderHealthResult } from '@/lib/market-news/types';
import { newsProviderCell, readNewsProviderHealth } from '@/lib/market-state/newsProviderHealth';
import { buildCapabilityMatrixView, summarizeProviderStatus } from '@/lib/market-state/capabilityMatrixView';

const db = vi.hoisted(() => ({
  admin: vi.fn(),
  from: vi.fn(),
  select: vi.fn(),
  in: vi.fn(),
  abortSignal: vi.fn(),
  retry: vi.fn(),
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

  it('does not turn missing, stale, future, or ambiguous success into a healthy provider', () => {
    for (const current of [undefined,
      { ...health, lastSuccessfulFetch: '2026-11-29T03:05:00Z', checkedAt: new Date(now).toISOString() },
      { ...health, lastSuccessfulFetch: '2026-12-01T03:05:00Z' },
      { ...health, lastFailedFetch: health.lastSuccessfulFetch },
    ]) expect(newsProviderCell(descriptor, current, now).status).toBe('unknown');
  });

  it('uses the latest fetch outcome, including a failure newer than the stored healthy label', () => {
    for (const status of ['healthy', 'unhealthy'] as const) {
      const result = newsProviderCell(descriptor, {
        ...health, status, lastFailedFetch: '2026-11-30T03:06:00Z',
      }, now);
      expect(result).toMatchObject({ status: 'disconnected', healthy: false });
    }
    expect(newsProviderCell(descriptor, { ...health, lastFailedFetch: '2026-11-30T03:04:00Z' }, now).status).toBe('connected');
  });

  it('expires success and failure immediately after the 30-minute evidence window', () => {
    const success = { ...health, lastSuccessfulFetch: '2026-11-30T02:40:00Z' };
    const failure = { ...health, status: 'unhealthy' as const, lastSuccessfulFetch: null, lastFailedFetch: success.lastSuccessfulFetch };
    for (const [evidence, status] of [[success, 'connected'], [failure, 'disconnected']] as const) {
      expect(newsProviderCell(descriptor, evidence, now).status).toBe(status);
      expect(newsProviderCell(descriptor, evidence, now + 1)).toMatchObject({ status: 'unknown', latencyMs: null });
    }
  });

  it('keeps a disabled source disabled during a stored rate limit', () => {
    expect(newsProviderCell(descriptor, { ...health, enabled: false, status: 'rate_limited',
      disabledUntil: '2026-11-30T04:00:00Z' }, now).status).toBe('disabled');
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

  it('shows mixed RSS results in the drawer regardless of the order of the feeds', () => {
    const good = newsProviderCell({ id: 'rss-good', configured: true }, health, now);
    const bad = newsProviderCell({ id: 'rss-bad', configured: true },
      { ...health, status: 'unhealthy', lastFailedFetch: '2026-11-30T03:06:00Z' }, now);
    const missing = newsProviderCell({ id: 'rss-unknown', configured: true }, undefined, now);
    for (const cells of [[good, bad], [bad, good], [good, missing], [missing, good]]) {
      expect(buildCapabilityMatrixView(cells, ['rss'], ['news'])[0][0].status).toBe('degraded');
      expect(summarizeProviderStatus(cells)).toBe('degraded');
    }
  });

  function connectMock() {
    db.admin.mockReturnValue(db);
    db.from.mockReturnValue(db);
    db.select.mockReturnValue(db);
    db.in.mockReturnValue(db);
    db.abortSignal.mockReturnValue(db);
    db.retry.mockReturnValue(db);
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

  function useTransport(fetch: typeof globalThis.fetch) {
    db.admin.mockReturnValue(createClient('https://example.test', 'test-key', {
      global: { fetch }, auth: { persistSession: false, autoRefreshToken: false },
    }));
  }

  it('makes one HTTP request on a retryable database outage', async () => {
    const transport = vi.fn(async () => new Response('', { status: 503, headers: { 'retry-after': '0' } }));
    useTransport(transport);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await readNewsProviderHealth([descriptor.id])).toEqual([]);
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it('cancels a pending Supabase request at its deadline without retrying', async () => {
    const transport = vi.fn<typeof fetch>((_url, init) => new Promise((_resolve, reject) => {
      const signal = init!.signal!;
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    }));
    useTransport(transport);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const started = performance.now();
    expect(await readNewsProviderHealth([descriptor.id])).toEqual([]);
    expect(performance.now() - started).toBeGreaterThanOrEqual(1400);
    expect(transport).toHaveBeenCalledTimes(1);
    expect(transport.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(warn).toHaveBeenCalledWith(expect.any(String), 'timeout');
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
