import { createServerSupabaseAdmin } from '@/lib/server/adminAccess';
import type { ConfiguredProviderDescriptor } from '@/lib/market-news/registry';
import type { ProviderHealthResult } from '@/lib/market-news/types';
import { normalizeProviderConnectionStatus } from './normalizeStatus';
import type { MarketProviderId, ProviderCapabilityCell } from './types';

// Ingestion runs every few minutes. Metadata writes are not health probes;
// only a recent successful/failed fetch establishes the current connection.
const MAX_FETCH_AGE_MS = 30 * 60 * 1000;
const READ_TIMEOUT_MS = 1_500;

type HealthEvidence = Pick<ProviderHealthResult,
  'providerId' | 'status' | 'enabled' | 'healthStatus' | 'lastSuccessfulFetch' |
  'lastFailedFetch' | 'disabledUntil' | 'lastError' | 'latencyMs'>;

type StoredSource = {
  source_id: string;
  enabled: boolean;
  market_news_source_health: {
    health_status: ProviderHealthResult['status'];
    last_successful_fetch: string | null;
    last_failed_fetch: string | null;
    disabled_until: string | null;
    last_latency_ms: number | null;
  } | null;
};

export async function readNewsProviderHealth(sourceIds: readonly string[]): Promise<HealthEvidence[]> {
  if (!sourceIds.length) return [];
  const deadline = AbortSignal.timeout(READ_TIMEOUT_MS);
  try {
    const admin = createServerSupabaseAdmin();
    if (!admin) {
      console.warn('[market-state] News health read unavailable: missing server configuration');
      return [];
    }
    // This PK/FK is one-to-one. Read only the configured registry's source IDs
    // instead of scanning the entire source catalog and joining in JavaScript.
    const { data, error } = await admin.from('market_news_sources')
      .select('source_id,enabled,market_news_source_health(health_status,last_successful_fetch,last_failed_fetch,disabled_until,last_latency_ms)')
      .in('source_id', [...new Set(sourceIds)])
      .abortSignal(deadline)
      .returns<StoredSource[]>();
    if (error || deadline.aborted) {
      console.warn('[market-state] News health read unavailable:', deadline.aborted ? 'timeout' : 'database error');
      return [];
    }
    return (data ?? []).map(({ source_id, enabled, market_news_source_health: health }) => ({
      providerId: source_id,
      enabled,
      status: health?.health_status,
      lastSuccessfulFetch: health?.last_successful_fetch ?? null,
      lastFailedFetch: health?.last_failed_fetch ?? null,
      disabledUntil: health?.disabled_until ?? null,
      latencyMs: health?.last_latency_ms ?? null,
    }));
  } catch {
    console.warn('[market-state] News health read unavailable:', deadline.aborted ? 'timeout' : 'request error');
    return [];
  }
}

export function newsProviderCell(
  descriptor: Pick<ConfiguredProviderDescriptor, 'id' | 'configured'>,
  health: HealthEvidence | undefined,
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
