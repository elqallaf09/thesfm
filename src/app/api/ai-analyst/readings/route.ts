import { unstable_cache } from 'next/cache';
import { NextResponse } from 'next/server';
import { OVERVIEW_ASSETS, isScored, toOverviewReading, type OverviewReading, type OverviewReadingsResponse } from '@/lib/ai-analyst/overviewReadings';
import { rateLimitRequest } from '@/lib/server/rateLimiter';
import { fetchSfmTraderQuotesDetailed, type SfmTraderQuote } from '@/lib/trader/sfmMarketQuotes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Asset = (typeof OVERVIEW_ASSETS)[number];

class IncompleteReading extends Error {
  constructor(readonly reading: OverviewReading) { super('INCOMPLETE_READING'); }
}

async function load(asset: Asset) {
  const result = await fetchSfmTraderQuotesDetailed([asset.symbol]);
  return toOverviewReading(asset, result.quotes[0] as SfmTraderQuote | undefined);
}

/** Full readings are shared for an hour. Incomplete ones are retried after 15 minutes. */
function cachedReading(asset: Asset): Promise<OverviewReading> {
  const complete = unstable_cache(async () => {
    const reading = await load(asset);
    if (reading.tone === 'unavailable') throw new IncompleteReading(reading);
    return reading;
  }, ['ai-analyst-reading-v2', asset.symbol], { revalidate: 3_600 });
  return unstable_cache(async () => {
    try {
      return await complete();
    } catch (error) {
      return error instanceof IncompleteReading ? error.reading : toOverviewReading(asset, undefined);
    }
  }, ['ai-analyst-reading-any-v2', asset.symbol], { revalidate: 900 })();
}

export async function GET(request: Request) {
  const limited = rateLimitRequest(request, { max: 30, prefix: 'ai-analyst-readings' });
  if (limited) return limited;
  // Only assets with a reading are listed. One without enough price history
  // comes back by itself when a history provider answers for it again.
  const readings = (await Promise.all(OVERVIEW_ASSETS.map(cachedReading))).filter(isScored);
  return NextResponse.json({ ok: true, generatedAt: new Date().toISOString(), readings } satisfies OverviewReadingsResponse, {
    headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=900' },
  });
}
