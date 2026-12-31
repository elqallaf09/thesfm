'use client';

import { useEffect, useState } from 'react';

export type LiveHolding = { value: number | null; cost: number | null; live: boolean };
export type LivePortfolio = { value: number; cost: number; profit: number; profitPercent: number | null; checkedAt: string; holdings: Record<string, LiveHolding> };

/** The portfolio at today's prices, or null while it loads, fails or is kept in another currency. */
export function useLivePortfolio(enabled: boolean, currency: string): LivePortfolio | null {
  const [answer, setAnswer] = useState<(LivePortfolio & { currency: string }) | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void fetch('/api/investments/value', { cache: 'no-store', credentials: 'same-origin', signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then((body: { ok?: boolean; portfolio?: LivePortfolio & { currency: string } } | null) => { if (body?.ok && body.portfolio) setAnswer(body.portfolio); })
      .catch(() => undefined);
    return () => controller.abort();
  }, [enabled]);
  return enabled && answer?.currency === currency ? answer : null;
}
