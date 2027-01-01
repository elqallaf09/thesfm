import { marketProviderName } from '@/lib/market/providerNames';
import type { SfmTraderQuote } from '@/lib/trader/sfmMarketQuotes';

export type ReadingTone = 'positive' | 'watch' | 'negative' | 'unavailable';
export type ReadingTrend = 'bullish' | 'bearish' | 'neutral';
export type OverviewReading = {
  symbol: string;
  assetType: 'STOCK' | 'ETF' | 'CRYPTO';
  exchange: string | null;
  currency: string | null;
  price: number | null;
  changePercent: number | null;
  /** When the price was observed. */
  priceAsOf: string | null;
  /** Last trading day used by the indicators. */
  readingAsOf: string | null;
  /** Where the scored history came from, or the price when there is no reading. */
  source: string | null;
  tone: ReadingTone;
  trend: ReadingTrend | null;
  rsi: number | null;
  risk: 'low' | 'medium' | 'high' | null;
  support: number | null;
  resistance: number | null;
  volumeRatio: number | null;
  regime: string | null;
  agreementPercent: number | null;
  volatilityPercent: number | null;
  drawdownPercent: number | null;
  samples: number;
  strategies: Array<{ id: string; score: number }>;
};
/** What the page and the apps receive: only assets that could be scored. */
export type ScoredReading = OverviewReading & { tone: Exclude<ReadingTone, 'unavailable'> };
export const isScored = (reading: OverviewReading): reading is ScoredReading => reading.tone !== 'unavailable';
export type OverviewReadingsResponse = { ok: true; generatedAt: string; readings: ScoredReading[] };

/** A short fixed list: every reading spends shared provider credits. */
export const OVERVIEW_ASSETS = [
  { symbol: 'AAPL', assetType: 'STOCK' },
  { symbol: 'MSFT', assetType: 'STOCK' },
  { symbol: 'NVDA', assetType: 'STOCK' },
  { symbol: 'SPY', assetType: 'ETF' },
  { symbol: 'GLD', assetType: 'ETF' },
  { symbol: 'KFH.KW', assetType: 'STOCK' },
  { symbol: 'BTCUSD', assetType: 'CRYPTO' },
  { symbol: 'ETHUSD', assetType: 'CRYPTO' },
] as const satisfies ReadonlyArray<Pick<OverviewReading, 'symbol' | 'assetType'>>;

// Data quality and risk grade the evidence, not the asset, so they are not strategies here.
const STRATEGY_IDS = new Set(['trend', 'momentum', 'support_resistance', 'breakout', 'mean_reversion', 'volume_confirmation']);

const TONES: Record<string, ReadingTone> = {
  'Strong Buy': 'positive', Buy: 'positive', 'Weak Buy': 'positive', Watch: 'watch', 'Weak Sell': 'negative', Sell: 'negative',
};

export function readingTrend(price: number | null, ema20: number | null, ema50: number | null): ReadingTrend | null {
  if (price === null || ema20 === null || ema50 === null) return null;
  if (price > ema20 && ema20 > ema50) return 'bullish';
  return price < ema20 && ema20 < ema50 ? 'bearish' : 'neutral';
}

export function toOverviewReading(asset: Pick<OverviewReading, 'symbol' | 'assetType'>, quote: SfmTraderQuote | undefined): OverviewReading {
  const research = quote?.research;
  const evidence = research?.available ? research : null;
  const indicators = evidence?.technicalSummary.indicators;
  const reference = quote?.priceReference ?? null;
  return {
    ...asset,
    exchange: quote?.exchange ?? null,
    currency: quote?.currency ?? null,
    price: quote?.price ?? quote?.lastKnownPrice ?? null,
    changePercent: (quote?.price != null ? quote.changePercent : reference?.changePercent) ?? null,
    priceAsOf: quote?.sfmProvenance.observedAt ?? reference?.observedAt ?? null,
    readingAsOf: evidence?.asOf ?? null,
    source: marketProviderName(evidence?.provider) ?? quote?.upstreamSource ?? null,
    tone: evidence ? TONES[evidence.assessment] ?? 'unavailable' : 'unavailable',
    trend: readingTrend(evidence?.referenceClose ?? null, indicators?.ema20 ?? null, indicators?.ema50 ?? null),
    rsi: indicators?.rsi14 ?? null,
    risk: evidence?.risk.level ?? null,
    support: indicators?.support ?? null,
    resistance: indicators?.resistance ?? null,
    volumeRatio: indicators?.volumeRatio ?? null,
    regime: evidence?.marketRegime.regime ?? null,
    agreementPercent: evidence?.strategyAgreement.agreementPct ?? null,
    volatilityPercent: evidence?.risk.annualizedVolatilityPercent ?? null,
    drawdownPercent: evidence?.risk.maximumDrawdownPercent ?? null,
    samples: evidence?.samples ?? 0,
    strategies: (evidence?.strategies ?? [])
      .filter(item => item.available && STRATEGY_IDS.has(item.id))
      .map(({ id, score }) => ({ id, score }))
      .sort((a, b) => b.score - a.score),
  };
}
