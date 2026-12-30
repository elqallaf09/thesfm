'use client';

import { AdminDashboardShell } from '@/components/AdminDashboardShell';
import { useLanguage } from '@/hooks/useLanguage';
import { useUrlTabState } from '@/hooks/useUrlTabState';
import { formatDateTime } from '@/lib/locale';
import { PageTabPanel, PageTabs, type PageTabItem } from '@/components/layout/PageTabs';
import { OperationsCenterStateProvider, useOperationsCenterContext } from './OperationsCenterStateProvider';
import { OverviewTab } from './tabs/OverviewTab';
import { ProvidersTab } from './tabs/ProvidersTab';
import { MarketTab } from './tabs/MarketTab';
import { ErrorsTab } from './tabs/ErrorsTab';
import { BackgroundJobsTab } from './tabs/BackgroundJobsTab';
import { PerformanceTab } from './tabs/PerformanceTab';
import { AiTab } from './tabs/AiTab';
import { ShariahTab } from './tabs/ShariahTab';
import { LogsTab } from './tabs/LogsTab';

const TAB_IDS = ['overview', 'providers', 'market', 'errors', 'background_jobs', 'performance', 'ai', 'shariah', 'logs'] as const;
type TabId = typeof TAB_IDS[number];
const TAB_ID_BASE = 'ops-center';

function OperationsCenterContent() {
  const { t, lang, dir } = useLanguage();
  const { ops, isLoading, error, retry } = useOperationsCenterContext();
  const [activeTab, setActiveTab] = useUrlTabState<TabId>({
    param: 'tab',
    values: TAB_IDS,
    defaultValue: 'overview',
    omitDefault: true,
  });

  const attentionCount = ops ? ops.overview.criticalIssueCount + ops.overview.warningCount : undefined;
  const errorMessageKey = error === 'ops_center_request_access_denied' ? error
    : ops ? 'ops_center_refresh_failed_kept_snapshot' : 'ops_center_load_failed';
  const tabs: PageTabItem[] = [
    { id: 'overview', label: t('ops_center_tab_overview') },
    { id: 'providers', label: t('ops_center_tab_providers') },
    { id: 'market', label: t('ops_center_tab_market') },
    { id: 'errors', label: t('ops_center_tab_errors'), count: attentionCount },
    { id: 'background_jobs', label: t('ops_center_tab_background_jobs') },
    { id: 'performance', label: t('ops_center_tab_performance') },
    { id: 'ai', label: t('ops_center_tab_ai') },
    { id: 'shariah', label: t('ops_center_tab_shariah') },
    { id: 'logs', label: t('ops_center_tab_logs') },
  ];

  return (
    <section className="market-diagnostics-admin ops-center-admin" dir={dir}>
      <header className="market-diagnostics-hero">
        <div>
          <h1>{t('ops_center_title')}</h1>
          <p>{ops?.generatedAt ? `${t('ops_center_snapshot_at')}: ${formatDateTime(ops.generatedAt, lang)}` : ''}</p>
        </div>
      </header>

      {error ? (
        <div className="ops-center-request-error" role="alert">
          <p>{t(errorMessageKey)}</p>
          <button type="button" onClick={retry} disabled={isLoading}>{t('market_state_retry')}</button>
        </div>
      ) : null}

      <PageTabs
        idBase={TAB_ID_BASE}
        tabs={tabs}
        active={activeTab}
        onChange={id => setActiveTab(id as TabId)}
        ariaLabel={t('ops_center_title')}
        sticky
        mobileMode="auto"
      />

      <PageTabPanel idBase={TAB_ID_BASE} value="overview" active={activeTab === 'overview'} className="ops-center-tab-panel" aria-busy={isLoading}>
        {!ops && isLoading ? <p className="ops-center-loading" role="status">{t('ops_center_loading')}</p> : <OverviewTab />}
      </PageTabPanel>
      <PageTabPanel idBase={TAB_ID_BASE} value="providers" active={activeTab === 'providers'} className="ops-center-tab-panel" aria-busy={isLoading}>
        {!ops && isLoading ? <p className="ops-center-loading" role="status">{t('ops_center_loading')}</p> : <ProvidersTab />}
      </PageTabPanel>
      <PageTabPanel idBase={TAB_ID_BASE} value="market" active={activeTab === 'market'} className="ops-center-tab-panel" aria-busy={isLoading}>
        {!ops && isLoading ? <p className="ops-center-loading" role="status">{t('ops_center_loading')}</p> : <MarketTab />}
      </PageTabPanel>
      <PageTabPanel idBase={TAB_ID_BASE} value="errors" active={activeTab === 'errors'} className="ops-center-tab-panel" aria-busy={isLoading}>
        {!ops && isLoading ? <p className="ops-center-loading" role="status">{t('ops_center_loading')}</p> : <ErrorsTab />}
      </PageTabPanel>
      <PageTabPanel idBase={TAB_ID_BASE} value="background_jobs" active={activeTab === 'background_jobs'} className="ops-center-tab-panel" aria-busy={isLoading}>
        {!ops && isLoading ? <p className="ops-center-loading" role="status">{t('ops_center_loading')}</p> : <BackgroundJobsTab />}
      </PageTabPanel>
      <PageTabPanel idBase={TAB_ID_BASE} value="performance" active={activeTab === 'performance'} className="ops-center-tab-panel" aria-busy={isLoading}>
        {!ops && isLoading ? <p className="ops-center-loading" role="status">{t('ops_center_loading')}</p> : <PerformanceTab />}
      </PageTabPanel>
      <PageTabPanel idBase={TAB_ID_BASE} value="ai" active={activeTab === 'ai'} className="ops-center-tab-panel" aria-busy={isLoading}>
        {!ops && isLoading ? <p className="ops-center-loading" role="status">{t('ops_center_loading')}</p> : <AiTab />}
      </PageTabPanel>
      <PageTabPanel idBase={TAB_ID_BASE} value="shariah" active={activeTab === 'shariah'} className="ops-center-tab-panel" aria-busy={isLoading}>
        {!ops && isLoading ? <p className="ops-center-loading" role="status">{t('ops_center_loading')}</p> : <ShariahTab />}
      </PageTabPanel>
      <PageTabPanel idBase={TAB_ID_BASE} value="logs" active={activeTab === 'logs'} className="ops-center-tab-panel" aria-busy={isLoading}>
        {!ops && isLoading ? <p className="ops-center-loading" role="status">{t('ops_center_loading')}</p> : <LogsTab />}
      </PageTabPanel>

      <style jsx global>{`
        .market-diagnostics-admin { width: 100%; max-width: none; margin: 0; padding: 0; display: grid; gap: 18px; color: var(--foreground); }
        .market-diagnostics-hero { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 16px; }
        .market-diagnostics-hero > div { min-width: 0; }
        .market-diagnostics-hero h1 { color: var(--foreground); font-size: var(--fs-page); line-height: var(--lh-page); font-weight: 700; margin: 0; }
        .market-diagnostics-hero p { margin: 6px 0 0; color: var(--foreground-muted); font-size: var(--fs-small);line-height:var(--lh-small); }
        .ops-center-tab-panel { min-width: 0; display: grid; gap: 16px; }
        .ops-center-loading { margin: 0; padding: 20px; text-align: center; color: var(--foreground-muted); font-size: var(--fs-caption); }
        .ops-tab-section { display: grid; gap: 14px; min-width: 0; }
        .ops-section-title { margin: 0; color: var(--foreground); font-size: var(--fs-section);line-height:var(--lh-section); font-weight: 700; }
        .ops-empty-note { margin: 0; padding: 16px; text-align: center; color: var(--foreground-muted); font-size: var(--fs-small);line-height:var(--lh-small); border: 1px dashed var(--border); border-radius: var(--radius-control); }
        .ops-center-request-error { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; border: 1px solid var(--danger); border-radius: var(--radius-card); padding: 12px; background: var(--surface); }
        .ops-center-request-error p { margin: 0; color: var(--foreground-secondary); font-size: var(--fs-small); line-height: var(--lh-small); }
        .ops-center-request-error button { min-height: 40px; padding: 8px 12px; border: 1px solid var(--border); border-radius: var(--radius-control); background: var(--surface-elevated); color: var(--foreground); font: 600 var(--fs-label)/var(--lh-label) var(--font-body); cursor: pointer; }
        .ops-center-request-error button:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 3px; }
        .ops-center-request-error button:disabled { cursor: not-allowed; opacity: .55; }
      `}</style>
    </section>
  );
}

export default function OperationsCenterClient() {
  return (
    <AdminDashboardShell ariaLabel="Operations Center" contentClassName="market-diagnostics-content" contentStyle={{ width: '100%', maxWidth: '100%' }}>
      <OperationsCenterStateProvider>
        <OperationsCenterContent />
      </OperationsCenterStateProvider>
    </AdminDashboardShell>
  );
}
