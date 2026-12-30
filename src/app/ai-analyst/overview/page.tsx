import { AiAnalystOverview } from '@/components/ai-analyst/AiAnalystOverview';
import { AiAnalystShell } from '@/components/ai-analyst/AiAnalystShell';
import { analystOverviewPreviewEnabled } from '@/lib/server/analystOverviewPreview';

// Decide at request time, including when a preview build is promoted.
export const dynamic = 'force-dynamic';

export default function AiAnalystOverviewPage() {
  const preview = analystOverviewPreviewEnabled();
  return (
    <AiAnalystShell activeTab="overview" previewOverview={preview}>
      <AiAnalystOverview preview={preview} />
    </AiAnalystShell>
  );
}
