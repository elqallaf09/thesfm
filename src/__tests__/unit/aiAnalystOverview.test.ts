import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('next/cache', () => ({ unstable_cache: (run: () => unknown) => run }));
vi.mock('@/lib/server/rateLimiter', () => ({ rateLimitRequest: () => null }));
vi.mock('@/lib/trader/sfmMarketQuotes', () => ({ fetchSfmTraderQuotesDetailed: mocks.load }));

import { GET } from '@/app/api/ai-analyst/readings/route';
import { OVERVIEW_COPY, marketSentence, readingSentence } from '@/components/ai-analyst/overviewCopy';
import { parseEvents, parseMarket, parseNews, parseReadings } from '@/components/ai-analyst/overviewFeeds';
import { OVERVIEW_ASSETS, readingTrend, toOverviewReading } from '@/lib/ai-analyst/overviewReadings';
import { normalizeMarketSymbolInput } from '@/lib/market/marketService';
import { krakenPair } from '@/lib/market/providers/krakenHistory';
import { marketProviderName } from '@/lib/market/providerNames';
import { buildResearchEvidence } from '@/lib/trader/researchEvidence';
import type { SfmTraderQuote } from '@/lib/trader/sfmMarketQuotes';

const history = Array.from({ length: 260 }, (_, index) => ({
  date: new Date(Date.UTC(2026, 11, 29) - (259 - index) * 86_400_000).toISOString().slice(0, 10),
  open: 100 + index * 0.1, high: 101 + index * 0.1, low: 99 + index * 0.1, close: 100 + index * 0.1, volume: 1_000_000,
}));
const research = buildResearchEvidence(history, 'twelve_data', 'stock', Date.UTC(2026, 11, 30));
const quote = {
  symbol: 'AAPL', price: null, lastKnownPrice: 125.9, exchange: 'NASDAQ', currency: 'USD', upstreamSource: 'Twelve Data', research,
  priceReference: { changePercent: -0.1, observedAt: '2026-12-29T20:59:00.000Z' }, sfmProvenance: { observedAt: null },
} as unknown as SfmTraderQuote;
const apple = { symbol: 'AAPL', assetType: 'STOCK' } as const;

beforeEach(() => {
  mocks.load.mockReset();
  vi.stubEnv('VERCEL_ENV', 'preview');
});
afterEach(() => { vi.unstubAllEnvs(); });

describe('asset readings', () => {
  it('carries the engine numbers through and leaves evidence grades out of the strategies', () => {
    const reading = toOverviewReading(apple, quote);
    expect(reading).toMatchObject({ price: 125.9, changePercent: -0.1, priceAsOf: '2026-12-29T20:59:00.000Z', readingAsOf: '2026-12-29', trend: 'bullish', samples: 260 });
    expect(reading.rsi).toBe(research.technicalSummary.indicators.rsi14);
    expect(reading.strategies.length).toBeGreaterThan(2);
    expect(reading.strategies.map(item => item.id)).not.toEqual(expect.arrayContaining(['data_quality']));
    expect(reading.strategies.map(item => item.id)).not.toContain('risk');
  });

  it('keeps the last price but claims no reading without history', () => {
    const empty = buildResearchEvidence([], null, 'stock');
    const reading = toOverviewReading({ symbol: 'KFH.KW', assetType: 'STOCK' }, { ...quote, lastKnownPrice: 0.776, research: empty } as SfmTraderQuote);
    expect(reading).toMatchObject({ price: 0.776, tone: 'unavailable', trend: null, rsi: null, risk: null, regime: null, strategies: [], samples: 0 });
  });

  it('needs the price and both averages in order before naming a trend', () => {
    expect(readingTrend(3, 2, 1)).toBe('bullish');
    expect(readingTrend(1, 2, 3)).toBe('bearish');
    expect(readingTrend(2.5, 2, 3)).toBe('neutral');
    expect(readingTrend(3, null, 1)).toBeNull();
  });

  it('returns every asset even when one provider call fails', async () => {
    mocks.load.mockImplementation(async ([symbol]: string[]) => {
      if (symbol === 'NVDA') throw new Error('provider down');
      return { quotes: [quote] };
    });
    const response = await GET(new Request('http://localhost/api/ai-analyst/readings'));
    const readings = parseReadings(await response.json());
    const symbols = OVERVIEW_ASSETS.map(item => item.symbol);
    // The asset without a reading moves to the end; the others keep their order.
    expect(readings?.map(item => item.symbol)).toEqual([...symbols.filter(symbol => symbol !== 'NVDA'), 'NVDA']);
    expect(readings?.find(item => item.symbol === 'NVDA')).toMatchObject({ price: null, tone: 'unavailable' });
    expect(readings?.[0].tone).not.toBe('unavailable');
  });

  it('writes a complete sentence in each language', () => {
    const reading = toOverviewReading(apple, quote);
    for (const locale of ['ar', 'en', 'fr'] as const) {
      expect(readingSentence(locale, reading)).toMatch(/\S.*\.$/);
      expect(Object.keys(OVERVIEW_COPY[locale])).toEqual(Object.keys(OVERVIEW_COPY.ar));
    }
  });
});

describe('history source', () => {
  it('names the provider that supplied the scored history, not the price provider', () => {
    const kraken = buildResearchEvidence(history, 'kraken', 'crypto', Date.UTC(2026, 11, 30));
    expect(toOverviewReading({ symbol: 'BTCUSD', assetType: 'CRYPTO' }, { ...quote, upstreamSource: 'Finnhub', research: kraken } as SfmTraderQuote).source).toBe('Kraken');
    expect(marketProviderName('unknown_feed')).toBeNull();
  });

  it('can load history for every listed crypto asset without a paid key', () => {
    for (const { symbol, assetType } of OVERVIEW_ASSETS.filter(item => item.assetType === 'CRYPTO')) {
      const normalized = normalizeMarketSymbolInput(symbol, assetType.toLowerCase());
      expect(krakenPair(normalized.symbol ?? symbol, { symbol: normalized.symbol ?? symbol, assetType: 'crypto' })).not.toBeNull();
    }
  });
});

describe('overview feeds', () => {
  it('names United States releases in the reader language', () => {
    const at = { country: 'US', dateTimeUtc: '2027-01-08T13:30:00.000Z' };
    const events = parseEvents({ ok: true, items: [{ ...at, id: 'a', title: 'Employment Situation' }, { ...at, id: 'b', title: 'Consumer Price Index' }, { ...at, id: 'c', title: 'Producer Price Index' }, { ...at, id: 'd', title: 'Federal Reserve interest rate decision (FOMC)' }] });
    expect(events?.map(item => item.kind)).toEqual(['jobs', 'cpi', 'ppi', 'fed']);
  });

  it('drops prices that are missing instead of showing zero', () => {
    const market = parseMarket({ lastUpdated: 'x', prices: {
      a: { symbol: '^GSPC', price: 7393.4, changePercent: -0.34, available: true },
      b: { symbol: '^DJI', price: null, changePercent: null, available: false },
    } });
    expect(market?.moves).toEqual([{ symbol: '^GSPC', price: 7393.4, change: -0.34 }]);
    expect(parseMarket({ prices: {} })).toBeNull();
    expect(marketSentence('en', [{ name: 'A', change: 1 }, { name: 'B', change: -2 }])).toBe('Indices up: 1, down: 1. Largest move: B.');
  });

  it('hides routine filings and unsafe links from high-impact news', () => {
    const story = { id: '1', title: 'Rates', sourceName: 'S', url: 'https://example.com', publishedAt: '2026-12-30T08:00:00Z', whyItMatters: 'event:interest_rate_decision' };
    const news = parseNews({ ok: true, items: [story, { ...story, id: '2', whyItMatters: 'materiality_not_established' }, { ...story, id: '3', url: 'javascript:alert(1)' }] });
    expect(news?.map(item => item.id)).toEqual(['1']);
  });

  it('lists each economic release once', () => {
    const event = { country: 'GB', dateTimeUtc: '2027-01-20T07:00:00.000Z' };
    const events = parseEvents({ ok: true, items: [
      { ...event, id: '1', title: 'Consumer price inflation, UK: December 2026' },
      { ...event, id: '2', title: 'Consumer price inflation, UK: December 2026 time series' },
      { ...event, id: '3', title: 'Research and developments in the transformation of UK consumer price statistics: January 2027' },
      { ...event, id: '4', title: 'GDP monthly estimate, UK: November 2026', dateTimeUtc: '2027-01-15T07:00:00.000Z' },
    ] });
    expect(events?.map(item => [item.id, item.kind])).toEqual([['4', 'gdp'], ['1', 'cpi']]);
  });
});
