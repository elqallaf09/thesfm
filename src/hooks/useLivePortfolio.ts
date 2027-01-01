'use client';

import { useCallback, useEffect, useState } from 'react';

export type LiveHolding = { value: number | null; cost: number | null; live: boolean; doubtful: boolean };
export type PortfolioNoteText = { kind: 'old-value' | 'split' | 'doubtful'; title: string; detail: string; action: string };
export type LivePortfolio = {
  value: number; cost: number; profit: number; profitPercent: number | null; checkedAt: string; holdings: Record<string, LiveHolding>;
  warning: { title: string; body: string } | null; notes: PortfolioNoteText[]; alert: { on: boolean; possible: boolean; title: string; detail: string };
};
export type MarketComparison = { days: string[]; mine: number[]; market: number[]; words: { title: string; mine: string; market: string; note: string } };

const ADDRESS = '/api/investments/value';
const read = (address: string, signal: AbortSignal) => fetch(address, { cache: 'no-store', credentials: 'same-origin', signal }).then(response => response.ok ? response.json() : null).catch(() => null);

/** The portfolio at today's prices, or null while it loads, fails or is kept in another currency. The comparison with the market arrives after it. */
export function useLivePortfolio(enabled: boolean, currency: string, lang: string) {
  const [answer, setAnswer] = useState<(LivePortfolio & { currency: string }) | null>(null);
  const [comparison, setComparison] = useState<MarketComparison | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void (async () => {
      const body = await read(`${ADDRESS}?lang=${lang}`, controller.signal) as { ok?: boolean; portfolio?: LivePortfolio & { currency: string } } | null;
      if (controller.signal.aborted || !body?.ok || !body.portfolio) return;
      setAnswer(body.portfolio);
      const market = await read(`${ADDRESS}?view=market&lang=${lang}`, controller.signal) as { ok?: boolean; comparison?: MarketComparison | null } | null;
      if (!controller.signal.aborted && market?.ok) setComparison(market.comparison ?? null);
    })();
    return () => controller.abort();
  }, [enabled, lang]);
  const setAlert = useCallback(async (on: boolean) => {
    setSaving(true); setFailed(false);
    const response = await fetch(`${ADDRESS}?lang=${lang}`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ alert: on }) }).catch(() => null);
    if (response?.ok) setAnswer(current => current && { ...current, alert: { ...current.alert, on } }); else setFailed(true);
    setSaving(false);
  }, [lang]);
  const live = enabled && answer?.currency === currency ? answer : null;
  return { live, comparison: live ? comparison : null, setAlert, saving, failed };
}
