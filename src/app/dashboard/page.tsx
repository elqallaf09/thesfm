'use client';

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  BarChart3,
  ChevronRight,
  CircleDollarSign,
  DatabaseZap,
  LineChart,
  RefreshCw,
  Scale,
  ShieldCheck,
  Target,
} from 'lucide-react';

import { useAuth } from '@/hooks/useAuth';
import { buildFinancialTwinSnapshot, forecastFinancialTwin } from '@/domain/economic-intelligence';
import { useDashboardData } from '@/components/finance/DashboardDataProvider';
import { useLanguage } from '@/hooks/useLanguage';
import { loadSupabaseClient } from '@/integrations/supabase/loadClient';
import { personalExpenseRows, personalIncomeRows } from '@/lib/data/financeData';
import {
  buildLinePoints,
  buildMonthlyCashFlow,
  buildMonthlyHealthSnapshot,
  financialRowDate,
  realizedExpenseRows,
  realizedIncomeRows,
  type CashFlowPoint,
  type FinancialRow,
} from '@/lib/dashboard/financialMetrics';
import {
  activeDebtRows,
  classifyDashboardError,
  currentMonthRows,
  debtBalance,
  debtBreakdown,
  expenseCategoryBreakdown,
  firstNumber,
  groupCurrencyAmounts,
  investmentBreakdown,
  investmentValue,
  isCurrency,
  rowCurrency,
  summarizeGoal,
  type CurrencyAmount,
  type DashboardSourceKey,
  type DashboardSourceStatus,
  type GoalSummary,
} from '@/lib/dashboard/executiveOverview';
import { buildEconomicHomeSummary } from '@/lib/dashboard/economicHomeSummary';
import { formatCurrency, formatDate, formatNumber, formatPercent } from '@/lib/locale';
import { buildAttention, type AttentionKind, type AttentionSignal } from './attention';
import { amountText, currencyUnit } from './money';
import { ProjectionPanel } from './ProjectionPanel';
import { useDashboardSignals } from './useDashboardSignals';
import styles from './dashboard.module.css';

type SourceState = {
  rows: FinancialRow[];
  status: DashboardSourceStatus;
};

type Profile = FinancialRow & {
  default_currency?: string | null;
  preferred_currency?: string | null;
};

const SOURCE_TABLES: Array<{ key: Exclude<DashboardSourceKey, 'profile'>; table: string }> = [
  { key: 'income', table: 'monthly_income_sources' },
  { key: 'expenses', table: 'expense_items' },
  { key: 'savings', table: 'savings_items' },
  { key: 'goals', table: 'financial_goals' },
  { key: 'investments', table: 'investment_items' },
  { key: 'debts', table: 'debts' },
];

const EMPTY_SOURCES = SOURCE_TABLES.reduce((result, source) => {
  result[source.key] = { rows: [], status: 'loading' };
  return result;
}, {} as Record<Exclude<DashboardSourceKey, 'profile'>, SourceState>);

type Translate = ReturnType<typeof useLanguage>['t'];

const HEALTH_LABEL = {
  critical: 'dashboard_ov_needs_action',
  watch: 'dashboard_ov_watch',
  stable: 'dashboard_ov_stable',
  strong: 'dashboard_ov_strong',
} as const;

function loaded(status: DashboardSourceStatus) {
  return status === 'success' || status === 'empty';
}

function sourceStatusText(status: DashboardSourceStatus, t: Translate) {
  if (status === 'permission') return t('dashboard_exec_permission');
  if (status === 'network') return t('dashboard_exec_network');
  if (status === 'unavailable') return t('dashboard_exec_source_unavailable');
  if (status === 'empty') return t('dashboard_exec_no_records');
  return t('dashboard_exec_loading');
}

function logSourceFailure(source: DashboardSourceKey, error: unknown) {
  if (process.env.NODE_ENV === 'development') {
    const value = error && typeof error === 'object' ? error as Record<string, unknown> : {};
    console.warn('[dashboard] source unavailable', {
      source,
      code: typeof value.code === 'string' ? value.code : undefined,
      status: classifyDashboardError(error),
    });
  }
}

export default function ExecutiveDashboardPage() {
  const { user, loading: authLoading } = useAuth();
  const dashboardData = useDashboardData();
  const { lang, dir, t } = useLanguage();
  const signals = useDashboardSignals(user?.id, authLoading);
  const [sources, setSources] = useState(EMPTY_SOURCES);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileStatus, setProfileStatus] = useState<DashboardSourceStatus>('loading');
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const loadDashboard = useCallback(() => {
    if (dashboardData) dashboardData.refresh();
    else setReloadToken(value => value + 1);
  }, [dashboardData]);

  useEffect(() => {
    if (authLoading) return;
    const controller = new AbortController();

    if (!user?.id) {
      setProfile(null);
      setProfileStatus('empty');
      setSources(SOURCE_TABLES.reduce((result, source) => {
        result[source.key] = { rows: [], status: 'empty' };
        return result;
      }, {} as typeof sources));
      setUpdatedAt(new Date());
      return () => controller.abort();
    }

    setProfileStatus('loading');
    setSources(SOURCE_TABLES.reduce((result, source) => {
      result[source.key] = { rows: [], status: 'loading' };
      return result;
    }, {} as typeof sources));

    const profileRequest = (async () => {
      try {
        const supabase = await loadSupabaseClient();
        if (controller.signal.aborted) return;
        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .abortSignal(controller.signal)
          .maybeSingle();
        if (error) throw error;
        if (!controller.signal.aborted) {
          setProfile((data ?? null) as Profile | null);
          setProfileStatus(data ? 'success' : 'empty');
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        logSourceFailure('profile', error);
        setProfile(null);
        setProfileStatus(classifyDashboardError(error));
      }
    })();

    const tableRequests = SOURCE_TABLES.map((source) => (async () => {
      try {
        const { data, error } = await (dashboardData
          ? dashboardData.loadTable(source.table)
          : (await loadSupabaseClient()).from(source.table).select('*').eq('user_id', user.id)
            .limit(1000).abortSignal(controller.signal));
        if (error) throw error;
        if (controller.signal.aborted) return;
        let rows = (data ?? []) as FinancialRow[];
        if (source.key === 'income') rows = personalIncomeRows(rows);
        if (source.key === 'expenses') rows = personalExpenseRows(rows);
        setSources((current) => ({
          ...current,
          [source.key]: { rows, status: rows.length > 0 ? 'success' : 'empty' },
        }));
      } catch (error) {
        if (controller.signal.aborted) return;
        logSourceFailure(source.key, error);
        setSources((current) => ({
          ...current,
          [source.key]: { rows: [], status: classifyDashboardError(error) },
        }));
      }
    })());

    void Promise.allSettled([profileRequest, ...tableRequests]).then(() => {
      if (!controller.signal.aborted) setUpdatedAt(new Date());
    });

    return () => controller.abort();
  }, [authLoading, dashboardData, reloadToken, user?.id]);

  const summary = useMemo(() => {
    const primaryCurrency = rowCurrency(profile ?? {}, ['default_currency', 'preferred_currency', 'currency']);
    const now = updatedAt ?? new Date();
    const compatible = (row: FinancialRow) => Boolean(primaryCurrency && isCurrency(row, primaryCurrency));
    const realizedIncome = realizedIncomeRows(sources.income.rows, now).filter(compatible);
    const realizedExpenses = realizedExpenseRows(sources.expenses.rows, now).filter(compatible);
    const monthExpenseRows = currentMonthRows(realizedExpenses, 'expense', now);
    const monthlyPlan = buildMonthlyHealthSnapshot(sources.income.rows, sources.expenses.rows, now, compatible);
    const savingsRows = sources.savings.rows.filter(compatible);
    const activeDebts = activeDebtRows(sources.debts.rows).filter(compatible);
    const valuedSavingsRows = savingsRows.filter((row) => firstNumber(row, ['current_amount', 'balance', 'amount']) !== null);
    const savingsAmountsComplete = valuedSavingsRows.length === savingsRows.length;
    const debtBalancesComplete = activeDebts.every((row) => debtBalance(row) !== null);
    const debtPaymentsComplete = activeDebts.every((row) => firstNumber(row, ['monthly_payment', 'payment_amount', 'installment_amount']) !== null);
    const investmentValues = sources.investments.rows.map((row) => investmentValue(row, primaryCurrency));
    const investmentsComplete = investmentValues.every((value) => value !== null && value.currency !== null);
    const hasInvestmentValue = sources.investments.rows.some((row) => {
      const breakdown = investmentBreakdown([row], primaryCurrency);
      return breakdown.some((item) => item.currency === primaryCurrency);
    });
    const source = (key: keyof typeof sources) => loaded(sources[key].status) ? sources[key].rows : undefined;
    const snapshot = primaryCurrency ? buildFinancialTwinSnapshot({
      income: source('income'),
      expenses: source('expenses'),
      debts: source('debts'),
      savings: source('savings'),
      investments: source('investments'),
    }, primaryCurrency, now) : null;
    const cashFlow = buildMonthlyCashFlow(sources.income.rows, sources.expenses.rows, now, compatible);
    const observedCashFlow = cashFlow.filter((point) => point.incomeRecords > 0 || point.expenseRecords > 0);
    const goals = sources.goals.rows
      .map((row) => summarizeGoal(row, primaryCurrency, now))
      .filter((goal) => goal.title)
      .sort((a, b) => {
        const priority = { behind: 0, on_track: 1, insufficient: 2, completed: 3 };
        return priority[a.status] - priority[b.status];
      });
    const currentCategories = expenseCategoryBreakdown(monthExpenseRows).slice(0, 4);
    const savingsBreakdown = groupCurrencyAmounts(sources.savings.rows, (row) => firstNumber(row, ['current_amount', 'balance', 'amount']));
    const investmentsBreakdown = investmentBreakdown(sources.investments.rows, primaryCurrency);
    const debtsBreakdown = debtBreakdown(sources.debts.rows);
    const cashFlowStart = new Date(now.getFullYear(), now.getMonth() - 11, 1);
    const cashFlowIncomplete = [...realizedIncome.map((row) => ({ row, kind: 'income' as const })), ...realizedExpenses.map((row) => ({ row, kind: 'expense' as const }))]
      .some(({ row, kind }) => {
        const date = financialRowDate(row, kind);
        return Boolean(date && date >= cashFlowStart && firstNumber(row, ['amount']) === null);
      });
    const categoryAmountsComplete = monthExpenseRows.every((row) => firstNumber(row, ['amount']) !== null);
    const positionReady = Boolean(primaryCurrency) && loaded(sources.savings.status) && loaded(sources.investments.status) && loaded(sources.debts.status)
      && savingsAmountsComplete && investmentsComplete && debtBalancesComplete
      && (valuedSavingsRows.length > 0 || hasInvestmentValue || activeDebts.length > 0);

    const incomeReady = loaded(sources.income.status) && monthlyPlan.hasIncomeData && monthlyPlan.incomeAmountsComplete;
    const expensesReady = loaded(sources.expenses.status) && monthlyPlan.hasExpenseData && monthlyPlan.expenseAmountsComplete;
    const debtsReady = loaded(sources.debts.status) && debtPaymentsComplete;
    const savingsReady = loaded(sources.savings.status) && valuedSavingsRows.length > 0 && savingsAmountsComplete;
    const surplusReady = Boolean(snapshot) && incomeReady && expensesReady && debtsReady;

    return {
      primaryCurrency,
      snapshot,
      now,
      incomeReady: Boolean(snapshot) && incomeReady,
      surplusReady,
      runwayReady: Boolean(snapshot) && expensesReady && debtsReady && savingsReady,
      debtRatioReady: Boolean(snapshot) && incomeReady && debtsReady,
      forecast: snapshot && surplusReady && savingsReady && positionReady ? forecastFinancialTwin(snapshot, 12, undefined, now) : null,
      observedCashFlow,
      currentCategories,
      cashFlowIncomplete,
      categoryAmountsComplete,
      goals,
      positionReady,
      savingsBreakdown,
      investmentsBreakdown,
      debtsBreakdown,
      savingsAmountsComplete,
      investmentsComplete,
      debtBalancesComplete,
      hasForeignCurrency: Boolean(primaryCurrency) && [...savingsBreakdown, ...investmentsBreakdown, ...debtsBreakdown].some((item) => item.currency !== primaryCurrency),
    };
  }, [profile, sources, updatedAt]);

  const sourceFailures = useMemo(() => SOURCE_TABLES.filter((source) => ['permission', 'network', 'unavailable'].includes(sources[source.key].status)), [sources]);
  const outlook = useMemo(
    () => summary.snapshot && summary.surplusReady ? buildEconomicHomeSummary(summary.snapshot, summary.goals, signals.decisions) : null,
    [signals.decisions, summary.goals, summary.snapshot, summary.surplusReady],
  );
  const attention = useMemo(() => buildAttention({
    runwayMonths: summary.runwayReady ? summary.snapshot!.runwayMonths : null,
    debtServiceRatio: summary.debtRatioReady ? summary.snapshot!.debtServiceRatio : null,
    priority: signals.priority,
    decision: signals.decisions.length > 0 && summary.snapshot ? buildEconomicHomeSummary(summary.snapshot, [], signals.decisions).attentionDecision : null,
    goals: summary.goals,
    hasSourceFailure: sourceFailures.length > 0,
  }), [signals.decisions, signals.priority, sourceFailures.length, summary]);

  const isInitialLoading = authLoading || SOURCE_TABLES.every((source) => sources[source.key].status === 'loading');
  if (isInitialLoading) return <DashboardSkeleton dir={dir} label={t('dashboard_exec_loading')} />;

  const { snapshot, primaryCurrency } = summary;
  const cashFlowLoading = sources.income.status === 'loading' || sources.expenses.status === 'loading';
  const cashFlowFailure = [sources.income.status, sources.expenses.status].find((status) => status === 'permission' || status === 'network' || status === 'unavailable');
  const sourcesLoading = SOURCE_TABLES.some((source) => sources[source.key].status === 'loading');
  const commitments = snapshot ? snapshot.monthlyExpenses + snapshot.monthlyDebtPayments : 0;
  const surplusText = !snapshot || !summary.surplusReady
    ? reason('income', 'expenses', 'debts')
    : t(snapshot.monthlySurplus < 0 ? 'dashboard_ov_surplus_negative' : snapshot.monthlySurplus > 0 ? 'dashboard_ov_surplus_positive' : 'dashboard_ov_surplus_zero');
  const mainAction = summary.incomeReady
    ? { href: '/expenses', label: t('dashboard_ov_review_expenses') }
    : { href: '/income', label: t('dashboard_ov_add_income') };

  function reason(...keys: Array<keyof typeof sources>) {
    return primaryCurrency ? sourceReason(keys.map(key => sources[key].status), t) : t('dashboard_exec_not_configured');
  }

  return (
    <main className={styles.page} dir={dir} lang={lang} aria-labelledby="dashboard-title" data-dashboard-executive="true">
      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <div className={styles.titleRow}>
            <h1 id="dashboard-title">{t('dashboard_ov_title')}</h1>
            {outlook ? <span className={styles.statusChip} data-health={outlook.health}>{t(HEALTH_LABEL[outlook.health])}</span> : null}
          </div>
          <div className={styles.contextRow}>
            <span>{formatDate(summary.now, lang, { month: 'long', year: 'numeric' })}</span>
            {updatedAt ? <span>{t('dashboard_exec_updated')}: {formatDate(updatedAt, lang, { hour: '2-digit', minute: '2-digit' })}</span> : null}
            <button type="button" className={styles.refreshButton} onClick={loadDashboard} aria-label={t('dashboard_exec_refresh')} title={t('dashboard_exec_refresh')}>
              <RefreshCw aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className={styles.heroActions}>
          <Link href="/decisions/simulator" className={styles.secondaryAction}>{t('dashboard_ov_try_decision')}</Link>
          <Link href={mainAction.href} className={styles.primaryAction}>{mainAction.label}</Link>
        </div>
      </header>

      <section className={styles.kpis} aria-label={t('dashboard_ov_key_numbers')}>
        <article className={styles.surplus} data-negative={summary.surplusReady && snapshot!.monthlySurplus < 0 ? 'true' : undefined}>
          <Kpi label={t('dashboard_exec_monthly_surplus')} value={summary.surplusReady ? amountText(snapshot!.monthlySurplus, primaryCurrency!, lang) : null} unit={primaryCurrency ? currencyUnit(primaryCurrency, lang) : ''} hint={surplusText} />
          {summary.surplusReady ? (
            <div className={styles.balanceBars}>
              <BalanceBar label={t('dashboard_exec_income')} value={snapshot!.monthlyIncome} other={commitments} currency={primaryCurrency!} lang={lang} tone="income" />
              <BalanceBar label={t('dashboard_ov_commitments')} value={commitments} other={snapshot!.monthlyIncome} currency={primaryCurrency!} lang={lang} tone="spending" />
            </div>
          ) : null}
          <Link href={mainAction.href} className={styles.primaryAction}>{mainAction.label}</Link>
        </article>
        <div className={styles.kpiList}>
          <Kpi label={t('dashboard_ov_runway')} value={summary.runwayReady && snapshot!.runwayMonths !== null ? formatNumber(snapshot!.runwayMonths, lang, { maximumFractionDigits: 1 }) : null} unit={t('dashboard_exec_months')} hint={summary.runwayReady ? t('dashboard_ov_runway_hint') : reason('savings', 'expenses', 'debts')} />
          <Kpi label={t('dashboard_ov_debt_ratio')} value={summary.debtRatioReady && snapshot!.debtServiceRatio !== null ? formatPercent(snapshot!.debtServiceRatio, lang) : null} hint={summary.debtRatioReady ? t('dashboard_ov_debt_ratio_hint') : reason('income', 'debts')} />
          <Kpi label={t('dashboard_ov_net_worth')} value={summary.positionReady ? amountText(snapshot!.netWorth, primaryCurrency!, lang) : null} unit={primaryCurrency ? currencyUnit(primaryCurrency, lang) : ''} hint={summary.positionReady ? t(summary.hasForeignCurrency ? 'dashboard_ov_net_worth_hint_primary' : 'dashboard_ov_net_worth_hint') : reason('savings', 'investments', 'debts')} />
        </div>
      </section>

      <div className={styles.mainGrid}>
        <section className={`${styles.section} ${styles.attentionSection}`} aria-labelledby="attention-title">
          <SectionHeading id="attention-title" title={t('dashboard_ov_attention')} />
          <div className={styles.sectionBody}>
            {attention.length > 0
              ? <ul className={styles.attentionList}>{attention.map((item) => <AttentionRow key={item.id} item={item} lang={lang} t={t} />)}</ul>
              : sourcesLoading || signals.loading
                ? <SectionSkeleton compact />
                : <StateMessage icon={<ShieldCheck />} title={t('dashboard_exec_no_attention')} />}
          </div>
        </section>

        <section className={`${styles.section} ${styles.projectionSection}`} aria-labelledby="projection-title">
          <SectionHeading id="projection-title" title={t('dashboard_ov_projection')} description={t('dashboard_ov_projection_note')} />
          <div className={styles.sectionBody}>
            {summary.forecast
              ? <ProjectionPanel forecast={summary.forecast} startLiquidity={snapshot!.liquidBalance} startNetWorth={snapshot!.netWorth} lang={lang} t={t} />
              : sourcesLoading ? <SectionSkeleton /> : <StateMessage icon={<LineChart />} title={t('dashboard_ov_projection_empty')} />}
          </div>
        </section>

        <section className={`${styles.section} ${styles.goalsSection}`} aria-labelledby="goals-title">
          <SectionHeading id="goals-title" title={t('dashboard_ov_your_goals')} action={<Link href="/goals">{t('dashboard_exec_view_all')}</Link>} />
          <div className={styles.sectionBody}>
            {sources.goals.status === 'loading' ? <SectionSkeleton compact /> : loaded(sources.goals.status) ? (
              summary.goals.length > 0
                ? <div className={styles.goalList}>{summary.goals.slice(0, 3).map((goal) => <GoalItem key={goal.id} goal={goal} lang={lang} t={t} />)}</div>
                : <StateMessage icon={<Target />} title={t('dashboard_exec_no_goals')} action={<Link href="/goals/add">{t('dashboard_exec_add_goal')}</Link>} />
            ) : <InlineSourceState status={sources.goals.status} t={t} onRetry={loadDashboard} />}
          </div>
        </section>
      </div>

      <div className={styles.primaryGrid}>
        <section className={styles.section} aria-labelledby="cash-flow-title">
          <SectionHeading id="cash-flow-title" title={t('dashboard_exec_cashflow_title')} description={t('dashboard_exec_cashflow_desc')} action={<Link href="/reports-center">{t('dashboard_exec_reports')}</Link>} />
          <div className={styles.sectionBody}>{cashFlowLoading
            ? <SectionSkeleton compact />
            : cashFlowFailure
              ? <InlineSourceState status={cashFlowFailure} t={t} onRetry={loadDashboard} />
              : !summary.primaryCurrency
                ? <StateMessage icon={<CircleDollarSign />} title={t('dashboard_exec_not_configured')} />
                : summary.cashFlowIncomplete
                ? <StateMessage icon={<AlertTriangle />} title={t('dashboard_exec_calculation_unavailable')} />
                : <CashFlowChart points={summary.observedCashFlow} currency={summary.primaryCurrency} lang={lang} label={t('dashboard_exec_cashflow_chart_label')} periodLabel={t('dashboard_exec_period')} incomeLabel={t('dashboard_exec_income')} expensesLabel={t('dashboard_exec_expenses')} insufficientLabel={summary.observedCashFlow.length === 0 ? t('dashboard_exec_no_cashflow') : t('dashboard_exec_insufficient_history')} />}</div>
        </section>

        <section className={styles.section} aria-labelledby="expense-categories-title">
          <SectionHeading id="expense-categories-title" title={t('dashboard_exec_categories')} description={t('dashboard_exec_current_month')} />
          <div className={styles.sectionBody}>{sources.expenses.status === 'loading' ? <SectionSkeleton compact /> : !summary.primaryCurrency ? <StateMessage icon={<CircleDollarSign />} title={t('dashboard_exec_not_configured')} /> : !summary.categoryAmountsComplete ? <StateMessage icon={<AlertTriangle />} title={t('dashboard_exec_calculation_unavailable')} /> : summary.currentCategories.length > 0 ? (
            <div className={styles.categoryList}>
              {summary.currentCategories.map((item) => {
                const maximum = summary.currentCategories[0]?.amount || 1;
                return (
                  <div className={styles.categoryItem} key={item.category}>
                    <div><span>{item.category}</span><bdi>{formatCurrency(item.amount, summary.primaryCurrency!, lang)}</bdi></div>
                    <span className={styles.categoryTrack} aria-hidden="true"><i style={{ inlineSize: `${Math.max(4, (item.amount / maximum) * 100)}%` }} /></span>
                  </div>
                );
              })}
            </div>
          ) : <StateMessage icon={<BarChart3 />} title={t('dashboard_exec_no_categories')} />}
          {!loaded(sources.expenses.status) && sources.expenses.status !== 'loading' ? <InlineSourceState status={sources.expenses.status} t={t} onRetry={loadDashboard} /> : null}</div>
        </section>
      </div>

      <section className={styles.section} aria-labelledby="allocation-title">
        <SectionHeading id="allocation-title" title={t('dashboard_exec_allocation_title')} description={t('dashboard_exec_allocation_desc')} />
        <div className={`${styles.sectionBody} ${styles.allocationGrid}`}>
          <AllocationCard title={t('dashboard_exec_savings')} items={summary.savingsBreakdown} empty={t('dashboard_exec_no_assets')} lang={lang} status={sources.savings.status} incomplete={!summary.savingsAmountsComplete} t={t} onRetry={loadDashboard} />
          <AllocationCard title={t('dashboard_exec_investments')} items={summary.investmentsBreakdown} empty={t('dashboard_exec_no_assets')} lang={lang} status={sources.investments.status} incomplete={!summary.investmentsComplete} t={t} onRetry={loadDashboard} />
          <AllocationCard title={t('dashboard_exec_debts')} items={summary.debtsBreakdown} empty={t('dashboard_exec_no_debts')} lang={lang} status={sources.debts.status} incomplete={!summary.debtBalancesComplete} t={t} onRetry={loadDashboard} />
        </div>
        {summary.hasForeignCurrency ? <p className={styles.currencyNote}><CircleDollarSign aria-hidden="true" />{t('dashboard_exec_multi_currency_note')}</p> : null}
      </section>

      <section className={styles.section} aria-labelledby="risk-log-title">
        <SectionHeading id="risk-log-title" title={t('dashboard_ov_risk_log')} action={<Link href="/economic-intelligence">{t('dashboard_ov_details')}</Link>} />
        <div className={styles.sectionBody}>
          {signals.loading ? <SectionSkeleton compact /> : signals.riskLog ? (
            <dl className={styles.riskCounts}>
              <div><dt>{t('dashboard_ov_risk_active')}</dt><dd>{formatNumber(signals.riskLog.activeCount, lang)}</dd></div>
              <div><dt>{t('dashboard_ov_risk_resolved')}</dt><dd>{formatNumber(signals.riskLog.resolvedCount, lang)}</dd></div>
              <div><dt>{t('dashboard_ov_risk_recurring')}</dt><dd>{formatNumber(signals.riskLog.recurringFamilies.length, lang)}</dd></div>
            </dl>
          ) : <p className={styles.quiet}>{t('dashboard_ov_risk_unavailable')}</p>}
        </div>
      </section>

      {profileStatus === 'permission' || profileStatus === 'network' || profileStatus === 'unavailable' ? (
        <div className={styles.profileNotice} role="status">{sourceStatusText(profileStatus, t)}</div>
      ) : null}
    </main>
  );
}

function sourceReason(statuses: DashboardSourceStatus[], t: Translate) {
  const failure = statuses.find((status) => status === 'permission' || status === 'network' || status === 'unavailable');
  if (failure) return sourceStatusText(failure, t);
  if (statuses.some((status) => status === 'loading')) return t('dashboard_exec_loading');
  if (statuses.some((status) => status === 'empty')) return t('dashboard_exec_no_records');
  return t('dashboard_exec_calculation_unavailable');
}

function SectionHeading({ id, title, description, action }: { id: string; title: string; description?: string; action?: ReactNode }) {
  return <header className={styles.sectionHeading}><div><h2 id={id}>{title}</h2>{description ? <p>{description}</p> : null}</div>{action}</header>;
}

function Kpi({ label, value, unit, hint }: { label: string; value: string | null; unit?: string; hint: string }) {
  return (
    <div className={styles.kpi}>
      <p className={styles.kpiLabel}>{label}</p>
      <p className={styles.kpiValue} data-financial-value="true"><bdi dir="ltr">{value ?? '—'}</bdi>{value !== null && unit ? <small>{unit}</small> : null}</p>
      <p className={styles.kpiHint}>{hint}</p>
    </div>
  );
}

function BalanceBar({ label, value, other, currency, lang, tone }: { label: string; value: number; other: number; currency: string; lang: 'ar' | 'en' | 'fr'; tone: 'income' | 'spending' }) {
  const share = Math.max(value, other) > 0 ? (value / Math.max(value, other)) * 100 : 0;
  return (
    <div className={styles.balanceBar} data-tone={tone}>
      <div><span>{label}</span><bdi dir="ltr" data-financial-value="true">{amountText(value, currency, lang)}</bdi></div>
      <span className={styles.progressTrack} aria-hidden="true"><i style={{ inlineSize: `${share}%` }} /></span>
    </div>
  );
}

const ATTENTION_ICON: Record<AttentionKind, typeof AlertTriangle> = { risk: AlertTriangle, decision: Scale, goal: Target, source: DatabaseZap };

function AttentionRow({ item, lang, t }: { item: AttentionSignal; lang: 'ar' | 'en' | 'fr'; t: Translate }) {
  const Icon = ATTENTION_ICON[item.kind];
  const copy = (key: string) => t(key as Parameters<Translate>[0]);
  const title = item.kind === 'source' ? t('dashboard_exec_source_issue_title') : copy(`dashboard_ov_${item.code}`).replace('{value}', item.value ?? '');
  const body = item.kind === 'source'
    ? t('dashboard_exec_source_issue_body')
    : item.kind === 'goal'
      ? typeof item.progress === 'number' ? t('dashboard_ov_late_goal_body').replace('{value}', formatPercent(item.progress, lang)) : t('dashboard_exec_goal_risk_body')
      : copy(`dashboard_ov_${item.code}_body`);
  return (
    <li>
      <Link href={item.href} className={styles.attentionItem} data-tone={item.tone}>
        <span className={styles.attentionIcon} aria-hidden="true"><Icon /></span>
        <span className={styles.attentionCopy}><b>{title}</b><span>{body}</span></span>
        <ChevronRight className={styles.chevron} aria-hidden="true" />
      </Link>
    </li>
  );
}

function CashFlowChart({ points, currency, lang, label, periodLabel, incomeLabel, expensesLabel, insufficientLabel }: { points: CashFlowPoint[]; currency: string; lang: 'ar' | 'en' | 'fr'; label: string; periodLabel: string; incomeLabel: string; expensesLabel: string; insufficientLabel: string }) {
  if (points.length < 2) return <StateMessage icon={<BarChart3 />} title={insufficientLabel} />;
  const maximum = Math.max(...points.flatMap((point) => [point.income, point.expenses]), 0);
  if (maximum <= 0) return <StateMessage icon={<BarChart3 />} title={insufficientLabel} />;
  const incomePoints = buildLinePoints(points.map((point) => point.income), 760, 18, 190, maximum);
  const expensePoints = buildLinePoints(points.map((point) => point.expenses), 760, 18, 190, maximum);
  const x = (index: number) => points.length === 1 ? 0 : (index / (points.length - 1)) * 760;
  const y = (value: number) => 190 - (Math.max(0, value) / maximum) * 172;
  return (
    <figure className={styles.chartFigure}>
      <div className={styles.chartLegend}><span data-series="income">{incomeLabel}</span><span data-series="expenses">{expensesLabel}</span></div>
      <svg viewBox="0 0 760 220" role="img" aria-label={label} preserveAspectRatio="none">
        <title>{label}</title>
        {[18, 61, 104, 147, 190].map((line) => <line key={line} x1="0" y1={line} x2="760" y2={line} className={styles.chartGridLine} />)}
        <polyline points={incomePoints} className={styles.incomeLine} vectorEffect="non-scaling-stroke" />
        <polyline points={expensePoints} className={styles.expenseLine} vectorEffect="non-scaling-stroke" />
        {points.map((point, index) => (
          <g key={point.key}>
            <path d={`M${x(index)} ${y(point.income)}h0.01`} className={styles.incomePoint} vectorEffect="non-scaling-stroke" tabIndex={0}>
              <title>{`${incomeLabel}, ${point.key}: ${formatCurrency(point.income, currency, lang)}`}</title>
            </path>
            <path d={`M${x(index)} ${y(point.expenses)}h0.01`} className={styles.expensePoint} vectorEffect="non-scaling-stroke" tabIndex={0}>
              <title>{`${expensesLabel}, ${point.key}: ${formatCurrency(point.expenses, currency, lang)}`}</title>
            </path>
          </g>
        ))}
      </svg>
      <div className={styles.chartLabels} dir="ltr" style={{ gridTemplateColumns: `repeat(${points.length}, minmax(2.5rem, 1fr))` }}>{points.map((point) => <span key={point.key}>{formatDate(new Date(point.year, point.month, 1), lang, { month: 'short' })}</span>)}</div>
      <table className={styles.srOnly}>
        <caption>{label}</caption><thead><tr><th>{periodLabel}</th><th>{incomeLabel}</th><th>{expensesLabel}</th></tr></thead>
        <tbody>{points.map((point) => <tr key={point.key}><th>{point.key}</th><td>{formatCurrency(point.income, currency, lang)}</td><td>{formatCurrency(point.expenses, currency, lang)}</td></tr>)}</tbody>
      </table>
    </figure>
  );
}

function AllocationCard({ title, items, empty, lang, status, incomplete, t, onRetry }: { title: string; items: CurrencyAmount[]; empty: string; lang: 'ar' | 'en' | 'fr'; status: DashboardSourceStatus; incomplete: boolean; t: Translate; onRetry: () => void }) {
  return (
    <article className={styles.allocationCard}>
      <h3>{title}</h3>
      {status === 'loading'
        ? <SectionSkeleton compact />
        : loaded(status)
          ? incomplete
            ? <p>{t('dashboard_exec_calculation_unavailable')}</p>
            : items.length > 0 ? <dl>{items.map((item) => <div key={item.currency}><dt><bdi>{item.currency}</bdi><small>{formatNumber(item.records, lang)}</small></dt><dd data-financial-value="true"><bdi dir="ltr">{amountText(item.amount, item.currency, lang)}</bdi> {currencyUnit(item.currency, lang)}</dd></div>)}</dl> : <p>{empty}</p>
          : <InlineSourceState status={status} t={t} onRetry={onRetry} />}
    </article>
  );
}

function GoalItem({ goal, lang, t }: { goal: GoalSummary; lang: 'ar' | 'en' | 'fr'; t: Translate }) {
  const status = t(`dashboard_exec_status_${goal.status}`);
  const percent = goal.progressRatio === null ? null : formatPercent(goal.progressRatio, lang);
  return (
    <article className={styles.goalItem} data-status={goal.status}>
      <div className={styles.goalHeading}><h3>{goal.title}</h3><span>{status}{percent ? <> · <bdi>{percent}</bdi></> : null}</span></div>
      {goal.progressRatio !== null
        ? <div className={styles.progressTrack} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(goal.progressRatio * 100)} aria-label={`${goal.title}: ${percent}`}><i style={{ inlineSize: `${goal.progressRatio * 100}%` }} /></div>
        : <p className={styles.quiet}>{t('dashboard_exec_progress_unavailable')}</p>}
    </article>
  );
}

function StateMessage({ icon, title, action }: { icon: ReactNode; title: string; action?: ReactNode }) {
  return <div className={styles.stateMessage}><span aria-hidden="true">{icon}</span><p>{title}</p>{action}</div>;
}

function InlineSourceState({ status, t, onRetry }: { status: DashboardSourceStatus; t: Translate; onRetry: () => void }) {
  return <div className={styles.sourceState} role={status === 'loading' ? 'status' : 'alert'}><p>{sourceStatusText(status, t)}</p>{status !== 'loading' ? <button type="button" onClick={onRetry}>{t('dashboard_exec_retry')}</button> : null}</div>;
}

function SectionSkeleton({ compact = false }: { compact?: boolean }) {
  return <div className={`${styles.sectionSkeleton} ${compact ? styles.sectionSkeletonCompact : ''}`} aria-hidden="true"><i /><i /><i /></div>;
}

function DashboardSkeleton({ dir, label }: { dir: 'rtl' | 'ltr'; label: string }) {
  return (
    <main className={styles.page} dir={dir} aria-busy="true" aria-label={label} data-dashboard-skeleton="true">
      <div className={`${styles.skeleton} ${styles.skeletonHero}`} />
      <div className={`${styles.skeleton} ${styles.skeletonMetric}`} />
      <div className={styles.primaryGrid}><div className={`${styles.skeleton} ${styles.skeletonPanel}`} /><div className={`${styles.skeleton} ${styles.skeletonPanel}`} /></div>
      <span className={styles.srOnly}>{label}</span>
    </main>
  );
}
