import { randomUUID } from 'crypto';
import { createServerSupabaseAdmin } from '@/lib/server/adminAccess';
import { getConfiguredProviderDescriptors } from '@/lib/market-news/registry';
import { getProviderHealth } from '@/lib/market/marketDataProviders';
import { cleanEnv } from '@/lib/market/providerConfig';
import { getTraderMarketCatalog, type TraderMarketCatalog } from '@/lib/trader/marketCatalog';
import { getPersistentCache, setPersistentCache } from '@/lib/trader/persistentCache';
import { getFmpRuntimeStatus } from '@/lib/trader/providers/fmpRuntime';
import { synchronizeFmpSharedCooldown } from '@/lib/trader/providers/fmpRuntime.server';
import { acquireScanLock, releaseScanLock } from '@/lib/trader/scannerLock';
import { buildProviderProfiles, groupCapabilityPairs, summarizeProviderStatus } from './capabilityMatrixView';
import { classifyCatalogCompleteness } from './completeness';
import { normalizeProviderConnectionStatus } from './normalizeStatus';
import { currentNewsEvidence, newsProviderCell, readNewsProviderHealth } from './newsProviderHealth';
import { getProviderCapabilityStatus, normalizeMarketDataProviderName, priorityListFor, type ProviderHealthLike } from './providerResolver';
import { getProviderConfigurationStatus } from './providerConfigStatus';
import {
  MARKET_CAPABILITY_KEYS,
  type CapabilityMatrix,
  type MarketCapabilityKey,
  type MarketProviderId,
  type MarketSystemState,
  type ProviderConnectionStatus,
  type ProviderCapabilityCell,
  type ProviderPriorityContext,
} from './types';

const SNAPSHOT_CACHE_KEY = 'market_system_state_snapshot';
const SNAPSHOT_TTL_MS = 10 * 60 * 1000;
const AGGREGATE_CACHE_MS = 30_000;
// A persisted snapshot is retained for ten minutes as an outage fallback, but is
// only fresh enough to suppress a live probe for the same short window as the
// in-process cache. This prevents cold serverless instances from amplifying
// provider traffic without presenting a ten-minute-old health result as live.
const PERSISTENT_SNAPSHOT_FRESH_MS = AGGREGATE_CACHE_MS;
const SNAPSHOT_REFRESH_LOCK_KEY = 'market_system_state_refresh_lock';
// A live health probe is capped at four seconds. The lease leaves enough room
// for catalog aggregation and persistence while ensuring a crashed instance
// cannot suppress refreshes for long.
const SNAPSHOT_REFRESH_LOCK_TTL_MS = 20_000;
/** Bounds the live getProviderHealth() probe (real network calls) so one slow provider can't
 *  stall every page that now reads this aggregation. */
const HEALTH_PROBE_TIMEOUT_MS = 4_000;

let memoryCache: { value: MarketSystemState; expiresAt: number } | null = null;
let pendingCompute: Promise<MarketSystemState> | null = null;

async function getBoundedProviderHealth(): Promise<ProviderHealthLike[]> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      getProviderHealth(),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('provider_health_probe_timeout')), HEALTH_PROBE_TIMEOUT_MS);
        timer.unref?.();
      }),
    ]);
  } catch {
    return []; // falls back to the cheap configured-key check per provider — never blocks aggregation
  } finally {
    if (timer) clearTimeout(timer);
  }
}

type ProviderCapabilityLike = {
  configured: boolean;
  healthy: boolean;
  status: string;
  rateLimited: boolean;
  lastSuccessfulFetch: string | null;
  lastError: string | null;
  nextRetryAt: string | null;
  supportsQuotes: boolean;
  supportsTechnicalAnalysis: boolean;
  supportsEarnings: boolean;
  supportsDividends: boolean;
  supportsIpos: boolean;
  supportsEconomicCalendar: boolean;
};

const SUPPORT_FLAG_TO_CAPABILITY: Array<[keyof ProviderCapabilityLike, MarketCapabilityKey]> = [
  ['supportsQuotes', 'quotes'],
  ['supportsTechnicalAnalysis', 'technical_data'],
  ['supportsEarnings', 'earnings'],
  ['supportsDividends', 'dividends'],
  ['supportsIpos', 'ipos'],
  ['supportsEconomicCalendar', 'economic_calendar'],
];

function cellFromProviderCapability(provider: MarketProviderId, capability: MarketCapabilityKey, cap: ProviderCapabilityLike): ProviderCapabilityCell {
  return {
    provider,
    capability,
    status: normalizeProviderConnectionStatus({ configured: cap.configured, healthy: cap.healthy, rateLimited: cap.rateLimited, status: cap.status }),
    configured: cap.configured,
    healthy: cap.healthy,
    lastSuccessAt: cap.lastSuccessfulFetch,
    lastErrorAt: null,
    lastErrorReason: cap.lastError,
    rateLimitedUntil: cap.rateLimited ? cap.nextRetryAt : null,
    nextRetryAt: cap.nextRetryAt,
    latencyMs: null,
  };
}

function emptyCell(provider: MarketProviderId, capability: MarketCapabilityKey, status: ProviderConnectionStatus): ProviderCapabilityCell {
  return {
    provider,
    capability,
    status,
    configured: status !== 'misconfigured',
    healthy: status === 'connected',
    lastSuccessAt: null,
    lastErrorAt: null,
    lastErrorReason: null,
    rateLimitedUntil: null,
    nextRetryAt: null,
    latencyMs: null,
  };
}

const DERIVED_CAPABILITIES: Array<[MarketCapabilityKey, ProviderPriorityContext]> = [
  ['historical_prices', 'general'],
  ['profiles', 'general'],
  ['logos', 'general'],
  ['recommendations', 'trader_terminal'],
  ['technical_data', 'trader_terminal'],
  ['forex', 'general'],
  ['crypto', 'general'],
  ['commodities', 'general'],
  ['gcc_markets', 'general'],
];

async function computeMarketSystemState(forceFresh: boolean, prefetchedCatalog?: TraderMarketCatalog): Promise<MarketSystemState> {
  const generatedAt = new Date().toISOString();
  const catalog = forceFresh && prefetchedCatalog ? prefetchedCatalog : await getTraderMarketCatalog({ forceFresh });
  const cells: ProviderCapabilityCell[] = [];

  for (const [rawProvider, cap] of Object.entries(catalog.capabilityMatrix) as Array<[string, ProviderCapabilityLike]>) {
    const provider = normalizeMarketDataProviderName(rawProvider);
    if (!provider) continue;
    for (const [flag, capabilityKey] of SUPPORT_FLAG_TO_CAPABILITY) {
      if (cap[flag]) cells.push(cellFromProviderCapability(provider, capabilityKey, cap));
    }
  }

  const newsSources = getConfiguredProviderDescriptors().filter(descriptor => descriptor.enabled);
  const newsHealth = new Map((await readNewsProviderHealth(newsSources.map(source => source.id))).map(health => [health.providerId, health]));
  for (const descriptor of newsSources) {
    cells.push(newsProviderCell(descriptor, newsHealth.get(descriptor.id)));
  }

  cells.push(emptyCell('fmp', 'shariah_financials', getProviderCapabilityStatus('fmp')));

  const symbolsStatus = normalizeProviderConnectionStatus({ status: catalog.diagnostics.summary.fmpStatus });
  cells.push({
    ...emptyCell('fmp', 'symbols', symbolsStatus),
    lastSuccessAt: catalog.diagnostics.generatedAt,
    latencyMs: catalog.diagnostics.providerLatencyMs.fmp ?? null,
  });

  // Real live health probes (issued once per aggregation, bounded by HEALTH_PROBE_TIMEOUT_MS) for
  // Twelve Data/EODHD/Finnhub/Marketstack/Yahoo — previously these 5 providers were represented by
  // a bare "is the API key set" check here, never their actual reachability. FMP/Trading Economics
  // keep their existing lightweight in-memory trackers (no extra network call needed for those).
  const healthResults = await getBoundedProviderHealth();

  // Promote/demote only providers that were actually probed. Catalog configuration alone is not
  // proof of reachability, while a quote probe must not rewrite unrelated providers globally.
  for (const health of healthResults) {
    const provider = normalizeMarketDataProviderName(health.provider);
    if (!provider) continue;
    const status = normalizeProviderConnectionStatus({ configured: health.configured, status: health.status });
    for (const cell of cells.filter(item => item.provider === provider && item.capability === 'quotes')) {
      cell.status = status;
      cell.configured = health.configured;
      cell.healthy = status === 'connected';
      cell.latencyMs = health.latencyMs ?? cell.latencyMs;
      if (status === 'connected') {
        cell.lastSuccessAt = health.lastCheckedAt ?? cell.lastSuccessAt;
        cell.lastErrorReason = null;
      }
    }
  }

  for (const [capabilityKey, context] of DERIVED_CAPABILITIES) {
    for (const provider of priorityListFor(capabilityKey, context)) {
      if (cells.some(cell => cell.capability === capabilityKey && cell.provider === provider)) continue;
      // A quote probe is evidence about quotes only. Do not turn it (or a key)
      // into a degraded/successful result for unrelated capabilities. It can
      // still safely establish whether a key was configured on this process.
      const quoteProbe = healthResults.find(result => normalizeMarketDataProviderName(result.provider) === provider);
      const status = quoteProbe
        ? normalizeProviderConnectionStatus({
            configured: quoteProbe.configured,
            status: quoteProbe.configured ? 'unknown' : 'not_configured',
          })
        : getProviderCapabilityStatus(provider);
      cells.push(emptyCell(provider, capabilityKey, status));
    }
  }

  const providers = buildProviderSummary(cells);
  const providerProfiles = buildProviderProfiles(cells);
  const { succeeded, degraded, failed } = bucketFeatures(cells);
  const catalogBreakdown = classifyCatalogCompleteness(catalog.diagnostics);
  const overall = computeOverallStatus(failed, degraded);

  return {
    generatedAt,
    overall,
    providers,
    capabilityMatrix: cells,
    providerProfiles,
    configuration: getProviderConfigurationStatus(),
    featuresSucceeded: succeeded,
    featuresDegraded: degraded,
    featuresFailed: failed,
    catalog: catalogBreakdown,
    lastSynchronizedAt: catalog.diagnostics.generatedAt ?? generatedAt,
    delivery: { source: 'live', cached: false, delayed: false, reason: null },
  };
}

function buildProviderSummary(cells: ProviderCapabilityCell[]): MarketSystemState['providers'] {
  const byProvider = new Map<MarketProviderId, ProviderCapabilityCell[]>();
  for (const cell of cells) {
    const list = byProvider.get(cell.provider) ?? [];
    list.push(cell);
    byProvider.set(cell.provider, list);
  }

  const providers: MarketSystemState['providers'] = {};
  for (const [provider, providerCells] of byProvider) {
    const status = summarizeProviderStatus(providerCells);
    providers[provider] = {
      status,
      configured: providerCells.some(cell => cell.configured),
      healthy: status === 'connected',
      latencyMs: providerCells.find(cell => cell.latencyMs !== null)?.latencyMs ?? null,
    };
  }
  return providers;
}

function bucketFeatures(cells: ProviderCapabilityCell[]) {
  const succeeded: MarketCapabilityKey[] = [];
  const degraded: MarketCapabilityKey[] = [];
  const failed: MarketCapabilityKey[] = [];

  for (const capability of MARKET_CAPABILITY_KEYS) {
    const capabilityCells = cells.filter(cell => cell.capability === capability);
    if (capabilityCells.length === 0) continue;
    if (capabilityCells.some(cell => cell.status === 'connected')) {
      succeeded.push(capability);
      continue;
    }
    if (capabilityCells.some(cell => cell.status === 'degraded' || cell.status === 'rate_limited')) {
      degraded.push(capability);
      continue;
    }
    // "unknown" means unprobed — keyless providers (Yahoo/RSS) are only
    // promoted to connected after a real measurement, so an unknown cell is
    // a provider that may well serve the capability. Absence of evidence
    // must never read as failed: the capability is failed only on an actual
    // failure signal, or when no possibly-serving provider remains (every
    // configured option is missing its key and nothing keyless exists).
    const possiblyServing = capabilityCells.some(cell => cell.status === 'unknown');
    const hasFailureSignal = capabilityCells.some(cell =>
      cell.status === 'disconnected' || cell.status === 'disabled');
    if (hasFailureSignal || !possiblyServing) failed.push(capability);
  }
  return { succeeded, degraded, failed };
}

const CORE_CAPABILITIES: MarketCapabilityKey[] = ['symbols', 'quotes'];

/**
 * Operates per CAPABILITY (using the already-computed featuresFailed/featuresDegraded buckets),
 * not per individual provider cell — an unconfigured, redundant provider for a capability that
 * another provider already serves must never drag the overall status down. Only "disconnected"
 * when BOTH core capabilities (symbol catalog + quotes) have no usable provider at all. One
 * failed/degraded non-core capability among otherwise-healthy ones always reads as "degraded",
 * never "disconnected" — this is the literal fix for the reported bug where one failed capability
 * made the whole system appear disconnected.
 */
function computeOverallStatus(failed: MarketCapabilityKey[], degraded: MarketCapabilityKey[]): ProviderConnectionStatus {
  const coreAllFailed = CORE_CAPABILITIES.every(capability => failed.includes(capability));
  if (coreAllFailed) return 'disconnected';
  if (failed.length === 0 && degraded.length === 0) return 'connected';
  return 'degraded';
}

function emptySystemState(now: number): MarketSystemState {
  return {
    generatedAt: new Date(now).toISOString(),
    overall: 'unknown',
    providers: {},
    capabilityMatrix: [],
    providerProfiles: [],
    configuration: getProviderConfigurationStatus(),
    featuresSucceeded: [],
    featuresDegraded: [],
    featuresFailed: [...MARKET_CAPABILITY_KEYS],
    catalog: {
      discovered: 0,
      metadataAvailable: 0,
      liveQuoteAvailable: null,
      delayedQuoteAvailable: null,
      staleRecords: 0,
      duplicates: 0,
      malformed: 0,
      failed: 0,
      lastSyncAt: null,
    },
    lastSynchronizedAt: null,
    delivery: { source: 'unavailable', cached: false, delayed: false, reason: 'market_state_unavailable' },
  };
}

async function readStoredSnapshot() {
  const snapshot = await getPersistentCache<MarketSystemState>(SNAPSHOT_CACHE_KEY);
  return Array.isArray(snapshot?.capabilityMatrix) ? snapshot : null;
}

function isFreshPersistentSnapshot(snapshot: MarketSystemState, now: number): boolean {
  const generatedAt = Date.parse(snapshot.generatedAt);
  return Number.isFinite(generatedAt)
    && generatedAt <= now
    && now - generatedAt <= PERSISTENT_SNAPSHOT_FRESH_MS;
}

// Recheck time-sensitive evidence before serving live and cached snapshots.
function applyCurrentEvidence(state: MarketSystemState): MarketSystemState {
  const runtime = getFmpRuntimeStatus(Boolean(cleanEnv(process.env.FMP_API_KEY)));
  const now = Date.now();
  const capabilityMatrix = state.capabilityMatrix.map(cell => {
    if (cell.capability === 'news') return currentNewsEvidence(cell, now);
    if (cell.provider !== 'fmp' || !runtime.rateLimited) return cell;
    const status = normalizeProviderConnectionStatus({
      configured: runtime.configured, healthy: runtime.healthy,
      rateLimited: runtime.rateLimited, status: runtime.status,
    });
    return {
      ...cell,
      status,
      configured: runtime.configured,
      healthy: status === 'connected',
      lastSuccessAt: runtime.lastSuccessfulFetch ?? cell.lastSuccessAt,
      lastErrorAt: runtime.lastErrorAt ?? cell.lastErrorAt,
      lastErrorReason: runtime.lastError ?? 'provider_rate_limited',
      rateLimitedUntil: runtime.rateLimitedUntil,
      nextRetryAt: runtime.nextRetryAt,
    };
  });
  if (capabilityMatrix.every((cell, index) => cell === state.capabilityMatrix[index])) {
    // Older snapshots summarized a mixture of connected and unknown RSS feeds as connected.
    if (!state.delivery?.cached) return state;
    const feeds = capabilityMatrix.filter(cell => cell.provider === 'rss' && cell.capability === 'news');
    if (feeds.length < 2 || state.providers.rss?.status === summarizeProviderStatus(feeds)) return state;
  }
  const providers = buildProviderSummary(capabilityMatrix);
  const providerProfiles = buildProviderProfiles(capabilityMatrix);
  const { succeeded, degraded, failed } = bucketFeatures(capabilityMatrix);

  return {
    ...state,
    overall: computeOverallStatus(failed, degraded),
    providers,
    capabilityMatrix,
    providerProfiles,
    featuresSucceeded: succeeded,
    featuresDegraded: degraded,
    featuresFailed: failed,
  };
}

async function writeCapabilityRows(matrix: CapabilityMatrix) {
  try {
    const admin = createServerSupabaseAdmin();
    if (!admin) return;
    const rows = Array.from(groupCapabilityPairs(matrix).values(), cell => ({
      id: `${cell.provider}:${cell.capability}`,
      provider: cell.provider,
      capability: cell.capability,
      status: cell.status,
      configured: cell.configured,
      healthy: cell.healthy,
      last_success_at: cell.lastSuccessAt,
      last_error_at: cell.lastErrorAt,
      last_error_reason: cell.lastErrorReason,
      rate_limited_until: cell.rateLimitedUntil,
      next_retry_at: cell.nextRetryAt,
      latency_ms: cell.latencyMs,
      updated_at: new Date().toISOString(),
    }));
    if (rows.length === 0) return;
    const { error } = await admin.from('market_provider_state').upsert(rows);
    if (error) console.warn('[market-state] Capability rows could not be persisted: database error');
  } catch {
    console.warn('[market-state] Capability rows could not be persisted: request error');
  }
}

async function persistSnapshot(state: MarketSystemState) {
  await setPersistentCache(SNAPSHOT_CACHE_KEY, state, SNAPSHOT_TTL_MS);
  await writeCapabilityRows(state.capabilityMatrix);
}

function persistSnapshotThenReleaseLock(state: MarketSystemState, runId: string | null) {
  void (async () => {
    try {
      await persistSnapshot(state);
    } catch {
      // Persistence is already best-effort, and failure must not turn a
      // successful market-state response into an unhandled rejection.
    } finally {
      if (!runId) return;
      try {
        await releaseScanLock(SNAPSHOT_REFRESH_LOCK_KEY, runId);
      } catch {
        // The short lease expires automatically if the release call fails.
      }
    }
  })();
}

/**
 * The single system-wide aggregator. Composes EXISTING health-check/status functions (never
 * changes how any of them fetch data) into one canonical MarketSystemState. Cached in-memory for
 * AGGREGATE_CACHE_MS to bound both upstream calls and Supabase writes. A recent persisted snapshot
 * also covers cold serverless instances for that same short window. When a snapshot is older, a
 * short distributed lease lets only one instance perform the refresh; other instances return the
 * last snapshot explicitly marked delayed rather than multiplying provider probes. Persistence
 * writes are fire-and-forget and never block the response.
 */
export async function getMarketSystemState(options: { forceFresh?: boolean; prefetchedCatalog?: TraderMarketCatalog } = {}): Promise<MarketSystemState> {
  const now = Date.now();
  // Do this before every cache branch. The lookup is bounded and cached by the
  // FMP runtime, while a shared pause is safety-critical state that must not be
  // hidden behind an otherwise fresh aggregate snapshot.
  await synchronizeFmpSharedCooldown();
  if (!options.forceFresh && memoryCache && memoryCache.expiresAt > now) {
    return applyCurrentEvidence({
      ...memoryCache.value,
      delivery: {
        source: 'memory_cache',
        cached: true,
        delayed: memoryCache.value.delivery?.delayed ?? false,
        reason: 'aggregate_cache_hit',
      },
    });
  }
  // Dedup concurrent callers onto one in-flight compute — without this, N requests racing a
  // cache-expiry window would each trigger their own full aggregation (including the live
  // getProviderHealth() probes below), not just the post-hoc 30s memoryCache above.
  //
  // A forced verification is the recovery path after a bounded wait for another instance's
  // refresh. It must not inherit an empty passive result from a concurrent cache/lease lookup;
  // doing so reports activeProbe=true while returning the same zero-provider snapshot. Wait for
  // the shared work first, reuse it when it contains evidence, otherwise run the requested probe.
  if (pendingCompute) {
    const sharedState = await pendingCompute;
    const hasProviderEvidence = sharedState.capabilityMatrix.length > 0
      || Object.keys(sharedState.providers).length > 0;
    if (!options.forceFresh || hasProviderEvidence) return sharedState;
  }

  const computePromise: Promise<MarketSystemState> = (async (): Promise<MarketSystemState> => {
    let persisted: MarketSystemState | null = null;
    let refreshLockRunId: string | null = null;
    if (!options.forceFresh) {
      persisted = await readStoredSnapshot();
      if (persisted && isFreshPersistentSnapshot(persisted, now)) {
        const generatedAt = Date.parse(persisted.generatedAt);
        memoryCache = { value: persisted, expiresAt: generatedAt + PERSISTENT_SNAPSHOT_FRESH_MS };
        return applyCurrentEvidence({
          ...persisted,
          delivery: {
            source: 'persistent_cache',
            cached: true,
            delayed: false,
            reason: 'aggregate_persistent_cache_hit',
          },
        });
      }

      const runId = randomUUID();
      let lock: Awaited<ReturnType<typeof acquireScanLock>>;
      try {
        lock = await acquireScanLock(SNAPSHOT_REFRESH_LOCK_KEY, runId, SNAPSHOT_REFRESH_LOCK_TTL_MS);
      } catch {
        // The distributed lease prevents duplicate work, but must never turn
        // an otherwise healthy provider probe into an unavailable response.
        lock = { acquired: false, unavailable: true } as const;
      }
      if (!lock.acquired && !('unavailable' in lock)) {
        if (persisted) {
          return applyCurrentEvidence({
            ...persisted,
            delivery: {
              source: 'persistent_cache',
              cached: true,
              delayed: true,
              reason: 'aggregate_refresh_in_progress',
            },
          });
        }
        return {
          ...emptySystemState(now),
          delivery: {
            source: 'unavailable',
            cached: false,
            delayed: true,
            reason: 'aggregate_refresh_in_progress',
          },
        };
      }
      if (lock.acquired) refreshLockRunId = runId;
    }
    try {
      const state = applyCurrentEvidence(await computeMarketSystemState(Boolean(options.forceFresh), options.prefetchedCatalog));
      memoryCache = { value: state, expiresAt: Date.now() + AGGREGATE_CACHE_MS };
      persistSnapshotThenReleaseLock(state, refreshLockRunId);
      refreshLockRunId = null;
      return state;
    } catch {
      if (refreshLockRunId) {
        void releaseScanLock(SNAPSHOT_REFRESH_LOCK_KEY, refreshLockRunId).catch(() => undefined);
        refreshLockRunId = null;
      }
      const fallback = await readStoredSnapshot();
      if (fallback) {
        const synchronizedAt = fallback.lastSynchronizedAt ? Date.parse(fallback.lastSynchronizedAt) : Number.NaN;
        return applyCurrentEvidence({
          ...fallback,
          delivery: {
            source: 'persistent_cache',
            cached: true,
            delayed: !Number.isFinite(synchronizedAt) || Date.now() - synchronizedAt > SNAPSHOT_TTL_MS,
            reason: 'live_aggregation_failed',
          },
        });
      }
      return emptySystemState(now);
    }
  })();

  // Clear the shared promise for every return path, including fresh persisted
  // snapshots and refresh-lease misses that return before live aggregation.
  // Keeping a resolved empty promise here pins a warm serverless instance to a
  // zero-provider snapshot and prevents the recovery probe from ever running.
  const trackedPromise = computePromise.finally(() => {
    if (pendingCompute === trackedPromise) pendingCompute = null;
  });
  pendingCompute = trackedPromise;
  return trackedPromise;
}
