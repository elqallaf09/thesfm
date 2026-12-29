'use client';

import { useLanguage } from '@/hooks/useLanguage';
import { formatDateTime } from '@/lib/locale';
import { traderProviderDisplayName } from '@/lib/trader/marketMetadata';
import type { OpsFeatureKey, RootCauseIssue } from '@/lib/admin/opsCenter/types';
import { SEVERITY_ICON, SEVERITY_TONE } from '@/lib/admin/opsCenter/severityPresentation';
import { diagnosticCapabilityKey } from './diagnosticLabels';

/** Native <details>/<summary> — no extra accordion dependency, matches the plain-CSS admin convention. */
export function RootCauseAccordion({ issues, limit }: { issues: RootCauseIssue[]; limit?: number }) {
  const { t, lang } = useLanguage();
  const shown = typeof limit === 'number' ? issues.slice(0, limit) : issues;

  function parameterLabel(key: string, value: string | number): string {
    if (typeof value === 'number') return String(value);
    if (key === 'feature') return t(`ops_center_feature_${value}`);
    if (key === 'capability') return t(diagnosticCapabilityKey(value));
    if (key === 'provider') return traderProviderDisplayName(value) ?? value;
    return value.startsWith('ops_center_') ? t(value) : value;
  }

  if (shown.length === 0) return <p className="ops-empty-note">{t('ops_center_root_cause_empty')}</p>;

  return (
    <div className="ops-root-cause-list">
      {shown.map(issue => {
        const tone = SEVERITY_TONE[issue.severity];
        const Icon = SEVERITY_ICON[issue.severity];
        const providerLabel = issue.affectedProvider ? (traderProviderDisplayName(issue.affectedProvider) ?? issue.affectedProvider) : null;
        return (
          <details key={issue.id} className={`ops-root-cause-item tone-${tone}`}>
            <summary>
              <span className="ops-root-cause-icon" aria-hidden="true"><Icon size={15} /></span>
              <span className="ops-root-cause-problem">
                {t(issue.problemKey)}
                {Object.entries(issue.problemParams).map(([key, value]) => (
                  <b key={key}><bdi dir="auto">{parameterLabel(key, value)}</bdi></b>
                ))}
              </span>
              <span className={`market-status-badge ${tone}`}>{t(`ops_center_severity_${issue.severity}`)}</span>
            </summary>
            <dl>
              <div>
                <dt>{t('ops_center_root_cause_col_root_cause')}</dt>
                <dd>{t(issue.rootCauseKey)} {issue.rootCauseParams.reason ? <code dir="auto">{parameterLabel('reason', issue.rootCauseParams.reason)}</code> : null}</dd>
              </div>
              <div>
                <dt>{t('ops_center_root_cause_col_feature')}</dt>
                <dd>{issue.affectedFeature ? t(`ops_center_feature_${issue.affectedFeature as OpsFeatureKey}`) : '—'}</dd>
              </div>
              <div>
                <dt>{t('ops_center_root_cause_col_provider')}</dt>
                <dd dir="ltr">{providerLabel ?? '—'}</dd>
              </div>
              <div>
                <dt>{t('ops_center_root_cause_col_first_occurrence')}</dt>
                <dd>{issue.firstOccurrence ? formatDateTime(issue.firstOccurrence, lang) : t('market_state_catalog_not_measured')}</dd>
              </div>
              <div>
                <dt>{t('ops_center_root_cause_col_last_occurrence')}</dt>
                <dd>{issue.lastOccurrence ? formatDateTime(issue.lastOccurrence, lang) : t('market_state_catalog_not_measured')}</dd>
              </div>
              <div>
                <dt>{t('ops_center_root_cause_col_suggested_fix')}</dt>
                <dd>{t(issue.suggestedFixKey)}</dd>
              </div>
              <div>
                <dt>{t('ops_center_root_cause_col_retry_available')}</dt>
                <dd>{issue.retryAvailable ? t('ops_center_yes') : t('ops_center_no')}</dd>
              </div>
              <div>
                <dt>{t('ops_center_root_cause_col_expected_impact')}</dt>
                <dd>{t(issue.expectedImpactKey)}</dd>
              </div>
            </dl>
          </details>
        );
      })}
      <style jsx global>{`
        .ops-root-cause-list { display: grid; gap: 8px; }
        .ops-root-cause-item { border: 1px solid var(--border); border-radius: var(--radius-card); background: var(--surface); overflow: hidden; }
        .ops-root-cause-item summary { list-style: none; cursor: pointer; display: flex; align-items: center; gap: 10px; padding: 12px 14px; }
        .ops-root-cause-item summary::-webkit-details-marker { display: none; }
        .ops-root-cause-item summary:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: -3px; }
        .ops-root-cause-icon { flex: 0 0 auto; }
        .ops-root-cause-item.tone-danger .ops-root-cause-icon { color: var(--danger); }
        .ops-root-cause-item.tone-warning .ops-root-cause-icon { color: var(--warning); }
        .ops-root-cause-item.tone-info .ops-root-cause-icon { color: var(--info); }
        .ops-root-cause-problem { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; color: var(--foreground); font-size: var(--fs-caption); font-weight: 600; }
        .ops-root-cause-problem b { font-weight: 500; color: var(--foreground-secondary); background: var(--surface-muted); border-radius: var(--radius-sm); padding: 1px 7px; font-size: var(--fs-label);line-height:var(--lh-label); }
        .ops-root-cause-item dl { margin: 0; padding: 0 14px 14px; display: grid; gap: 8px; }
        .ops-root-cause-item dl > div { display: grid; grid-template-columns: minmax(120px, 0.6fr) 1fr; gap: 8px; font-size: var(--fs-small);line-height:var(--lh-small); }
        .ops-root-cause-item dt { color: var(--foreground-muted); font-weight: 500; }
        .ops-root-cause-item dd { margin: 0; color: var(--foreground-secondary); overflow-wrap: anywhere; }
        .ops-root-cause-item code { background: var(--surface-muted); border-radius: var(--radius-xs); padding: 1px 6px; font-size: var(--fs-small);line-height:var(--lh-small); }
        @media (max-width: 560px) {
          .ops-root-cause-item dl > div { grid-template-columns: minmax(0, 1fr); gap: 2px; }
        }
      `}</style>
    </div>
  );
}
