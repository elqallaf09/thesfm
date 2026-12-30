import { afterEach, describe, expect, it, vi } from 'vitest';
import OverviewPage from '@/app/ai-analyst/overview/page';
import { GET } from '@/app/api/ai-analyst/readings/route';
import { fetchSfmTraderQuotesDetailed } from '@/lib/trader/sfmMarketQuotes';

vi.mock('@/lib/trader/sfmMarketQuotes', () => ({ fetchSfmTraderQuotesDetailed: vi.fn() }));
vi.mock('@/components/ai-analyst/AiAnalystOverview', () => ({ AiAnalystOverview: () => null }));
vi.mock('@/components/ai-analyst/AiAnalystShell', () => ({ AiAnalystShell: () => null }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe('analyst overview release boundary', () => {
  it.each(['production', 'staging', 'development', undefined])('keeps the released page and blocks provider calls on Vercel %s', async environment => {
    vi.stubEnv('VERCEL', '1');
    vi.stubEnv('VERCEL_ENV', environment);
    vi.stubEnv('SFM_ANALYST_LOCAL_PREVIEW', '1');
    const page = OverviewPage();
    expect(page.props.previewOverview).toBe(false);
    expect(page.props.children.props.preview).toBe(false);
    const response = await GET(new Request('https://www.the-sfm.com/api/ai-analyst/readings?preview=1'));
    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(fetchSfmTraderQuotesDetailed).not.toHaveBeenCalled();
  });

  it('enables both preview components on Vercel preview deployments', () => {
    vi.stubEnv('VERCEL_ENV', 'preview');
    const page = OverviewPage();
    expect(page.props.previewOverview).toBe(true);
    expect(page.props.children.props.preview).toBe(true);
  });

  it('requires an explicit opt-in outside Vercel', () => {
    vi.stubEnv('VERCEL', undefined);
    vi.stubEnv('VERCEL_ENV', undefined);
    vi.stubEnv('SFM_ANALYST_LOCAL_PREVIEW', undefined);
    expect(OverviewPage().props.previewOverview).toBe(false);
    vi.stubEnv('SFM_ANALYST_LOCAL_PREVIEW', '1');
    expect(OverviewPage().props.previewOverview).toBe(true);
  });
});
