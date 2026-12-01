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
      .retry(false)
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
  const status = normalizeProviderConnectionStatus({
    configured: descriptor.configured,
    status: health?.enabled === false ? 'disabled' : health?.status ?? health?.healthStatus,
  });
  return currentNewsEvidence({
    provider, capability: 'news', status, configured: descriptor.configured,
    healthy: status === 'connected',
    lastSuccessAt: health?.lastSuccessfulFetch ?? null,
    lastErrorAt: health?.lastFailedFetch ?? null,
    lastErrorReason: health?.lastError ?? null,
    rateLimitedUntil: status === 'rate_limited' ? health?.disabledUntil ?? null : null,
    nextRetryAt: health?.disabledUntil ?? null,
    latencyMs: health?.latencyMs ?? null,
  }, now);
}

// Reuse the same evidence rules at delivery, including snapshots from older releases.
export function currentNewsEvidence(cell: ProviderCapabilityCell, now: number): ProviderCapabilityCell {
  const success = Date.parse(cell.lastSuccessAt ?? '') || 0;
  const failure = Date.parse(cell.lastErrorAt ?? '') || 0;
  const latest = Math.max(success, failure);
  const fresh = latest > 0 && latest <= now && now - latest <= MAX_FETCH_AGE_MS;
  const rateLimitedUntil = Date.parse(cell.rateLimitedUntil ?? '') > now ? cell.rateLimitedUntil : null;
  const nextRetryAt = Date.parse(cell.nextRetryAt ?? '') > now ? cell.nextRetryAt : null;

  let status = cell.status;
  if (status !== 'disabled' && status !== 'misconfigured' && status !== 'unsupported') {
    if (!fresh && !(status === 'rate_limited' && rateLimitedUntil)) status = 'unknown';
    else if (status === 'connected') {
      if (failure > success) status = 'disconnected';
      else if (!success || success === failure || (cell.lastErrorAt && !failure)) status = 'unknown';
    } else if ((status === 'disconnected' || (status === 'rate_limited' && !rateLimitedUntil))
      && (!failure || failure < success)) status = 'unknown';
  }
  const healthy = status === 'connected';
  const latencyMs = fresh ? cell.latencyMs : null;
  const lastErrorReason = healthy ? null : cell.lastErrorReason;
  if (status === cell.status && healthy === cell.healthy && latencyMs === cell.latencyMs
    && lastErrorReason === cell.lastErrorReason && rateLimitedUntil === cell.rateLimitedUntil
    && nextRetryAt === cell.nextRetryAt) return cell;
  return { ...cell, status, healthy, latencyMs, lastErrorReason, rateLimitedUntil, nextRetryAt };
}
