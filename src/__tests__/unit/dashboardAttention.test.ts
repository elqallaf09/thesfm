import { describe, expect, it } from 'vitest';
import { buildAttention } from '@/app/dashboard/attention';
import { amountText } from '@/app/dashboard/money';
import { buildFinancialTwinSnapshot } from '@/domain/economic-intelligence';
import { TR_DASHBOARD } from '@/lib/translations/dashboard';
import type { GoalSummary } from '@/lib/dashboard/executiveOverview';

const goal: GoalSummary = { id: 'g', title: 'Reserve', currency: 'KWD', currentAmount: 35, targetAmount: 100, progressRatio: 0.35, deadline: null, status: 'behind' };
const calm = { runwayMonths: 8, debtServiceRatio: 0.1, priority: null, decision: null, goals: [], hasSourceFailure: false };

describe('dashboard attention list', () => {
  it('stays empty when nothing needs action', () => {
    expect(buildAttention(calm)).toEqual([]);
    expect(buildAttention({ ...calm, runwayMonths: null, debtServiceRatio: null })).toEqual([]);
    expect(buildAttention({ ...calm, priority: { code: 'no_cross_workspace_conflict_detected', severity: 'info', actionUrl: '/dashboard' } })).toEqual([]);
  });

  it('names one subject once when a conflict and a plain risk are about it', () => {
    const items = buildAttention({ ...calm, runwayMonths: 1.4, priority: { code: 'market_attention_vs_low_liquidity', severity: 'danger', actionUrl: '/dashboard' } });
    expect(items.map(item => item.code)).toEqual(['market_attention_vs_low_liquidity']);
    expect(items[0].href).toBe('/savings');
    expect(buildAttention({ ...calm, runwayMonths: 1.4 }).map(item => item.code)).toEqual(['low_liquidity']);
  });

  it('lists the decision and the late goal with real values, and keeps a source failure visible', () => {
    const items = buildAttention({ runwayMonths: 1, debtServiceRatio: 0.5, priority: { code: 'business_and_market_compete_for_surplus', severity: 'warning', actionUrl: '/' }, decision: { id: 'd', title: 'Car' }, goals: [goal], hasSourceFailure: true });
    expect(items).toHaveLength(5);
    expect(items.at(-1)?.kind).toBe('source');
    expect(buildAttention({ ...calm, goals: [goal] })[0]).toMatchObject({ code: 'late_goal', value: 'Reserve', progress: 0.35, href: '/goals' });
  });

  it('has a title and body in every language for each code', () => {
    const table = TR_DASHBOARD as Record<string, Record<string, string>>;
    for (const code of ['low_liquidity', 'high_debt', 'pending_decision', 'late_goal', 'market_attention_vs_low_liquidity', 'market_attention_vs_debt_pressure', 'business_funding_vs_personal_liquidity', 'business_and_market_compete_for_surplus']) {
      for (const key of [`dashboard_ov_${code}`, `dashboard_ov_${code}_body`]) {
        for (const locale of ['ar', 'en', 'fr']) expect(table[key]?.[locale], `${key}.${locale}`).toBeTruthy();
      }
    }
  });
});

describe('dashboard amounts', () => {
  it('uses a real minus sign, currency decimals and no signed zero', () => {
    expect(amountText(-420, 'KWD', 'ar')).toBe('−420.000');
    expect(amountText(1850, 'KWD', 'en')).toBe('1,850.000');
    expect(amountText(-0.0001, 'KWD', 'en')).toBe('0.000');
  });
});

describe('monthly figures of the financial snapshot', () => {
  it('counts a dated record only in its own month and a recurring plan once', () => {
    const snapshot = buildFinancialTwinSnapshot({
      income: [{ id: 's', amount: 1000, currency: 'KWD', is_recurring: true, frequency: 'monthly', start_date: '2026-01-01' }],
      expenses: ['2026-09-05', '2026-10-05', '2026-11-05', '2026-12-05'].map((date, index) => ({ id: `e${index}`, amount: 300, currency: 'KWD', date })),
      debts: [{ id: 'd', monthly_payment: 200, remaining_amount: 900, currency: 'KWD', status: 'active' }],
      savings: [{ amount: 1000, currency: 'KWD' }],
      investments: [],
    }, 'KWD', new Date(2026, 11, 30));
    expect(snapshot).toMatchObject({ monthlyIncome: 1000, monthlyExpenses: 300, monthlySurplus: 500, runwayMonths: 2, debtServiceRatio: 0.2 });
  });
});
