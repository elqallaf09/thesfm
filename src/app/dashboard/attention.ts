import type { EconomicHomeDecision } from '@/lib/dashboard/economicHomeSummary';
import type { GoalSummary } from '@/lib/dashboard/executiveOverview';
import type { BriefPriority } from './useDashboardSignals';

export type AttentionKind = 'risk' | 'decision' | 'goal' | 'source';
export type AttentionSignal = {
  id: string;
  kind: AttentionKind;
  tone: 'danger' | 'warning' | 'info' | 'primary';
  /** Translation suffix; the body uses the same one with `_body`. */
  code: string;
  value?: string;
  progress?: number | null;
  href: string;
};

const CONFLICT_LINKS: Record<string, string> = {
  market_attention_vs_low_liquidity: '/savings',
  market_attention_vs_debt_pressure: '/debts',
  business_funding_vs_personal_liquidity: '/business-hub',
  business_and_market_compete_for_surplus: '/decisions/simulator',
};

type AttentionInput = {
  runwayMonths: number | null;
  debtServiceRatio: number | null;
  priority: BriefPriority | null;
  decision: EconomicHomeDecision | null;
  goals: GoalSummary[];
  hasSourceFailure: boolean;
};

/** One entry per subject: a cross-workspace conflict replaces the plain risk it is about. */
export function buildAttention({ runwayMonths, debtServiceRatio, priority, decision, goals, hasSourceFailure }: AttentionInput) {
  const items: AttentionSignal[] = [];
  const conflict = priority && Object.hasOwn(CONFLICT_LINKS, priority.code) ? priority.code : null;
  if (conflict) items.push({ id: conflict, kind: 'risk', tone: 'danger', code: conflict, href: CONFLICT_LINKS[conflict] });
  if (runwayMonths !== null && runwayMonths < 3 && !conflict?.includes('liquidity')) {
    items.push({ id: 'low_liquidity', kind: 'risk', tone: 'danger', code: 'low_liquidity', href: '/savings' });
  }
  if (debtServiceRatio !== null && debtServiceRatio > 0.35 && !conflict?.includes('debt')) {
    items.push({ id: 'high_debt', kind: 'risk', tone: 'danger', code: 'high_debt', href: '/debts' });
  }
  if (decision?.title) {
    items.push({ id: `decision-${decision.id ?? decision.title}`, kind: 'decision', tone: 'primary', code: 'pending_decision', value: decision.title, href: '/decisions' });
  }
  const lateGoal = goals.find(goal => goal.status === 'behind');
  if (lateGoal) {
    items.push({ id: `goal-${lateGoal.id}`, kind: 'goal', tone: 'warning', code: 'late_goal', value: lateGoal.title, progress: lateGoal.progressRatio, href: '/goals' });
  }
  const shown = items.slice(0, 4);
  if (hasSourceFailure) shown.push({ id: 'source', kind: 'source', tone: 'info', code: 'source', href: '/profile' });
  return shown;
}
