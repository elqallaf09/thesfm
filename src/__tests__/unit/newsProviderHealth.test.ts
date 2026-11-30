import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProviderHealthResult } from '@/lib/market-news/types';
import { newsProviderCell, readNewsProviderHealth } from '@/lib/market-state/newsProviderHealth';
import { summarizeProviderStatus } from '@/lib/market-state/capabilityMatrixView';

const stored = vi.hoisted(() => vi.fn());
vi.mock('@/lib/market-news/persistence', () => ({ getStoredProviderHealth: stored }));
const now = Date.parse('2026-11-30T03:10:00Z');
const descriptor = { id: 'official-dfm-disclosures', configured: true };
const health: ProviderHealthResult = {
  providerId: descriptor.id, status: 'healthy', enabled: true,
  lastSuccessfulFetch: '2026-11-30T03:05:00Z', lastFailedFetch: null,
  averageLatency: 120, latencyMs: 100, failureCount: 0,
  rateLimitState: null, disabledUntil: null,
};

afterEach(() => { vi.useRealTimers(); stored.mockReset(); });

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

  it('falls back safely on missing database access or a slow health read', async () => {
    stored.mockRejectedValueOnce(new Error('unavailable'));
    expect(await readNewsProviderHealth()).toEqual([]);
    vi.useFakeTimers();
    stored.mockImplementationOnce(() => new Promise(() => {}));
    const pending = readNewsProviderHealth();
    await vi.advanceTimersByTimeAsync(1000);
    expect(await pending).toEqual([]);
  });
});
