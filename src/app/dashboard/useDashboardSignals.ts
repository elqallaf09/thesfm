'use client';

import { useEffect, useState } from 'react';
import { loadSupabaseClient } from '@/integrations/supabase/loadClient';
import type { EconomicHomeDecision } from '@/lib/dashboard/economicHomeSummary';
import { summarizeResolutionHistory, type ResolutionEventRow, type ResolutionHistorySummary } from '@/lib/dashboard/resolutionIntelligence';

export type BriefPriority = { code: string; severity: 'info' | 'warning' | 'danger'; actionUrl: string };

type DashboardSignals = {
  loading: boolean;
  decisions: EconomicHomeDecision[];
  /** null means the log could not be read, which is not the same as an empty log. */
  riskLog: ResolutionHistorySummary | null;
  priority: BriefPriority | null;
};

const EMPTY_LOG = summarizeResolutionHistory([]);
const INITIAL: DashboardSignals = { loading: true, decisions: [], riskLog: EMPTY_LOG, priority: null };

async function loadDecisions(userId: string, signal: AbortSignal): Promise<EconomicHomeDecision[]> {
  const supabase = await loadSupabaseClient();
  const { data, error } = await supabase
    .from('user_decisions')
    .select('id,decision_title,status,risk_score,updated_at')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .limit(12)
    .abortSignal(signal);
  if (error) throw error;
  return ((data ?? []) as Array<Record<string, unknown>>).map(row => ({
    id: String(row.id ?? ''),
    title: String(row.decision_title ?? ''),
    status: typeof row.status === 'string' ? row.status : null,
    riskScore: Number(row.risk_score ?? 0),
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : null,
  }));
}

async function loadRiskLog(userId: string, signal: AbortSignal) {
  const supabase = await loadSupabaseClient();
  const { data, error } = await supabase
    .from('notifications')
    .select('id,event_key,status,created_at,resolved_at,resolution_code')
    .eq('user_id', userId)
    .eq('source_module', 'economic_intelligence')
    .order('created_at', { ascending: false })
    .limit(100)
    .abortSignal(signal);
  if (error) throw error;
  return summarizeResolutionHistory((data ?? []) as unknown as ResolutionEventRow[]);
}

async function loadPriority(signal: AbortSignal): Promise<BriefPriority | null> {
  const response = await fetch('/api/economic-intelligence/daily-brief', {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!response.ok) return null;
  const payload = await response.json() as { highestPriority?: BriefPriority | null };
  return payload.highestPriority ?? null;
}

/** Saved decisions, the risk log and the cross-workspace priority. Each one may fail alone. */
export function useDashboardSignals(userId: string | undefined, authLoading: boolean): DashboardSignals {
  const [state, setState] = useState(INITIAL);

  useEffect(() => {
    if (authLoading) return;
    if (!userId) {
      setState({ ...INITIAL, loading: false });
      return;
    }
    const controller = new AbortController();
    setState(INITIAL);
    void Promise.allSettled([
      loadDecisions(userId, controller.signal),
      loadRiskLog(userId, controller.signal),
      loadPriority(controller.signal),
    ]).then(([decisions, riskLog, priority]) => {
      if (controller.signal.aborted) return;
      setState({
        loading: false,
        decisions: decisions.status === 'fulfilled' ? decisions.value : [],
        riskLog: riskLog.status === 'fulfilled' ? riskLog.value : null,
        priority: priority.status === 'fulfilled' ? priority.value : null,
      });
    });
    return () => controller.abort();
  }, [authLoading, userId]);

  return state;
}
