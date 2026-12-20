/** Execution status is separate from a stock's Shariah classification. */
export type ShariahRefreshOutcome = 'completed' | 'partial' | 'failed';
export type ShariahRefreshSummary = {
  ok: boolean;
  scanned: number;
  updated: number;
  hasMore: boolean;
  failed: Array<{ symbol: string; reason: string }>;
  fatal?: boolean;
};

/** Transport-class failures can clear on a retry; a document whose layout we
 * cannot parse never will. Only the former means "the refresh could not run". */
const RETRYABLE_FAILURE = /timed_out|rate_limited|dns_failed|fetch_failed|persistence_failed|database_or_claim_failed|run_log_write_failed/;

export function shariahRefreshOutcome(result: ShariahRefreshSummary): ShariahRefreshOutcome {
  if (result.fatal) return 'failed';
  // A batch can legitimately contain a single symbol whose official statement
  // layout is unsupported (KFH is a standing real example). That symbol is still
  // saved as needs_review with its evidence error, so the run did its job and
  // must not be reported as a failed execution -- doing so fired the
  // `repeated_shariah_failed_runs` alert on every such claim.
  if (!result.updated && result.failed.some(failure => RETRYABLE_FAILURE.test(failure.reason))) return 'failed';
  return result.failed.length || result.hasMore ? 'partial' : 'completed';
}

export function shariahRefreshHttpStatus(result: ShariahRefreshSummary) {
  // Partial source failures are explicit in the body, not an opaque page-wide 500.
  // Database/run-ledger failures remain non-2xx, even if earlier rows were saved.
  // Derived from the outcome so the status code and the stored run status can
  // never disagree: a run recorded as partial must not answer the cron with 500.
  if (result.ok) return 200;
  return shariahRefreshOutcome(result) === 'failed' ? 500 : 200;
}
