'use client';

import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ChartNoAxesCombined, History, Landmark, LineChart, Sparkles, TrendingUp } from 'lucide-react';
import { useLanguage } from '@/hooks/useLanguage';
import { AI_ANALYST_COPY, aiAnalystLocale } from './copy';
import { AiAnalystAssetPicker } from './AiAnalystAssetPicker';
import { EventsPanel, MarketPanel, NewsPanel, ReadingsPanel } from './AiAnalystOverviewPanels';
import overviewStyles from './AiAnalystOverview.module.css';
import styles from './AiAnalystWorkspace.module.css';

// The legacy command center remains an authenticated/guest-only compatibility
// surface while its remaining non-decision tools complete route-by-route parity.
// It is intentionally not linked from the global or grouped AI Analyst navigation.
const LegacyMarketAnalysisWorkspace = dynamic(
  () => import('@/components/market-analysis/LegacyMarketAnalysisWorkspace'),
  { ssr: false },
);

const RecentAnalysesPanel = dynamic(
  () => import('./RecentAnalysesPanel').then(module => module.RecentAnalysesPanel),
  { loading: () => <OverviewPanelPlaceholder /> },
);

const AccuracySummaryPanel = dynamic(
  () => import('./AccuracySummaryPanel').then(module => module.AccuracySummaryPanel),
  { loading: () => <OverviewPanelPlaceholder /> },
);

function OverviewPanelPlaceholder() {
  return (
    <section className={`${styles.card} ${styles.deferredPanelPlaceholder}`} aria-hidden="true">
      <span />
      <span />
      <span />
    </section>
  );
}

function DeferredOverviewPanel({ className = '', children }: { className?: string; children: ReactNode }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [nearViewport, setNearViewport] = useState(false);

  useEffect(() => {
    const target = containerRef.current;
    if (!target || typeof IntersectionObserver === 'undefined') {
      setNearViewport(true);
      return;
    }
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      setNearViewport(true);
      observer.disconnect();
    }, { rootMargin: '240px 0px' });
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={containerRef} className={`${styles.deferredPanelSlot} ${className}`}>
      {nearViewport ? children : <OverviewPanelPlaceholder />}
    </div>
  );
}

function PlaceholderCard({ icon: Icon, title, body, action }: {
  icon: typeof TrendingUp;
  title: string;
  body: string;
  action?: { href: string; label: string };
}) {
  return (
    <section className={`${styles.card} ${styles.placeholderCard}`}>
      <Icon aria-hidden="true" size={20} className={styles.placeholderIcon} />
      <h2 className={styles.panelTitle}>{title}</h2>
      <p>{body}</p>
      {action ? <Link className={styles.linkAction} href={action.href}>{action.label}</Link> : null}
    </section>
  );
}

function OverviewSurface() {
  const { lang } = useLanguage();
  const locale = aiAnalystLocale(lang);
  const copy = AI_ANALYST_COPY[locale];
  return (
    <div className={styles.grid}>
      <section className={`${styles.card} ${styles.spanFull}`} aria-labelledby="ai-analyst-overview-title">
        <header className={styles.cardHeader}>
          <div>
            <p className={styles.sectionEyebrow}>{copy.overview.snapshot}</p>
            <h2 id="ai-analyst-overview-title">{copy.title}</h2>
            <p>{copy.overview.snapshotBody}</p>
          </div>
          <Sparkles aria-hidden="true" className={styles.placeholderIcon} />
        </header>
        <AiAnalystAssetPicker />
      </section>

      <DeferredOverviewPanel className={styles.spanEight}>
        <RecentAnalysesPanel />
      </DeferredOverviewPanel>
      <DeferredOverviewPanel className={styles.spanFour}>
        <AccuracySummaryPanel compact />
      </DeferredOverviewPanel>

      <div className={`${styles.spanFull} ${styles.twoColumn}`}>
        <PlaceholderCard
          icon={Landmark}
          title={copy.navigation.items.marketLeadership}
          body={copy.overview.snapshotBody}
          action={{ href: '/ai-analyst/market-leadership', label: copy.actions.open }}
        />
        <PlaceholderCard icon={TrendingUp} title={copy.overview.trending} body={copy.overview.trendingBody} />
        <PlaceholderCard
          icon={History}
          title={copy.overview.timeline}
          body={copy.overview.timelineBody}
          action={{ href: '/ai-analyst/history?view=timeline', label: copy.overview.openHistory }}
        />
        <PlaceholderCard
          icon={ChartNoAxesCombined}
          title={copy.overview.changes}
          body={copy.overview.changesBody}
          action={{ href: '/ai-analyst/history?view=timeline', label: copy.overview.openHistory }}
        />
      </div>

      <section className={`${styles.card} ${styles.spanFull}`} aria-labelledby="ai-analyst-overview-next-title">
        <header className={styles.cardHeader}>
          <div>
            <p className={styles.sectionEyebrow}>{copy.tabs.future}</p>
            <h2 id="ai-analyst-overview-next-title">{copy.tabs.compare}</h2>
            <p>{copy.compare.body}</p>
          </div>
          <LineChart aria-hidden="true" className={styles.placeholderIcon} />
        </header>
        <Link className={styles.linkAction} href="/ai-analyst/compare">{copy.actions.open}</Link>
      </section>
    </div>
  );
}

function PreviewOverviewSurface() {
  return (
    <div className={overviewStyles.surface}>
      <AiAnalystAssetPicker compact />
      <MarketPanel />
      <ReadingsPanel />
      <div className={overviewStyles.columns}>
        <NewsPanel />
        <EventsPanel />
      </div>
      <div className={overviewStyles.columns}>
        <DeferredOverviewPanel>
          <RecentAnalysesPanel />
        </DeferredOverviewPanel>
        <DeferredOverviewPanel>
          <AccuracySummaryPanel compact />
        </DeferredOverviewPanel>
      </div>
    </div>
  );
}

export function AiAnalystOverview({ preview = false }: { preview?: boolean }) {
  const params = useSearchParams();
  if (params?.get('legacy') === 'market') return <LegacyMarketAnalysisWorkspace />;
  return preview ? <PreviewOverviewSurface /> : <OverviewSurface />;
}
