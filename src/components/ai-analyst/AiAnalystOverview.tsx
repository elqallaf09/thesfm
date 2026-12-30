'use client';

import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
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

function DeferredOverviewPanel({ children }: { children: ReactNode }) {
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
    <div ref={containerRef} className={styles.deferredPanelSlot}>
      {nearViewport ? children : <OverviewPanelPlaceholder />}
    </div>
  );
}

function OverviewSurface() {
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

export function AiAnalystOverview() {
  const params = useSearchParams();
  if (params?.get('legacy') === 'market') return <LegacyMarketAnalysisWorkspace />;
  return <OverviewSurface />;
}
