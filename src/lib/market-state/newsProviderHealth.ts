import { getStoredProviderHealth } from '@/lib/market-news/persistence';
import type { ConfiguredProviderDescriptor } from '@/lib/market-news/registry';
import type { ProviderHealthResult } from '@/lib/market-news/types';
import { normalizeProviderConnectionStatus } from './normalizeStatus';
import type { MarketProviderId, ProviderCapabilityCell } from './types';

// Ingestion runs every few minutes. Metadata writes are not health probes;
// only a recent successful/failed fetch establishes the current connection.
const MAX_FETCH_AGE_MS = 30 * 60 * 1000;
const READ_TIMEOUT_MS = 1_000;

export async function readNewsProviderHealth(): Promise<ProviderHealthResult[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      getStoredProviderHealth(),
      new Promise<ProviderHealthResult[]>(resolve => {
        timer = setTimeout(() => resolve([]), READ_TIMEOUT_MS);
        timer.unref?.();
      }),
    ]);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export function newsProviderCell(
  descriptor: Pick<ConfiguredProviderDescriptor, 'id' | 'configured'>,
  health: ProviderHealthResult | undefined,
  now = Date.now(),
): ProviderCapabilityCell {
  const provider: MarketProviderId = ['finnhub', 'newsapi', 'official-dfm-disclosures'].includes(descriptor.id)
    ? descriptor.id as MarketProviderId : 'rss';
  const success = Date.parse(health?.lastSuccessfulFetch ?? '');
  const failure = Date.parse(health?.lastFailedFetch ?? '');
  const lastFetch = Math.max(Number.isFinite(success) ? success : 0, Number.isFinite(failure) ? failure : 0);
  const fresh = lastFetch > 0 && lastFetch <= now && now - lastFetch <= MAX_FETCH_AGE_MS;
  const cooldown = Date.parse(health?.disabledUntil ?? '') > now ? health?.disabledUntil ?? null : null;
  let measuredStatus = health?.status ?? health?.healthStatus ?? 'unknown';
  if (measuredStatus === 'healthy' && (!Number.isFinite(success) || success < (failure || 0))) measuredStatus = 'unknown';
  const status = normalizeProviderConnectionStatus({
    configured: descriptor.configured,
    status: health?.enabled === false ? 'disabled' : fresh || (cooldown && measuredStatus === 'rate_limited') ? measuredStatus : 'unknown',
    rateLimited: Boolean(cooldown && measuredStatus === 'rate_limited'),
  });
  return {
    provider, capability: 'news', status, configured: descriptor.configured,
    healthy: status === 'connected',
    lastSuccessAt: health?.lastSuccessfulFetch ?? null,
    lastErrorAt: health?.lastFailedFetch ?? null,
    lastErrorReason: status === 'connected' ? null : health?.lastError ?? null,
    rateLimitedUntil: status === 'rate_limited' ? cooldown : null,
    nextRetryAt: cooldown,
    latencyMs: fresh ? health?.latencyMs ?? null : null,
  };
}
