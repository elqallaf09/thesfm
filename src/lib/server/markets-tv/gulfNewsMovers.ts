import 'server-only';
import { getMarketMoverConfig } from '@/lib/markets/marketMovers';
import { fetchSpecialQuotes, type SpecialQuote } from '@/lib/market-news/specialQuotes';
import { tvRegionalIdentity } from '@/lib/markets-tv/regionalQuote';
import type { NewsMover } from '@/lib/markets-tv/newsMovers';

const venues = [
  { market: 'kuwait', region: 'BOURSA_KUWAIT' },
  { market: 'saudi', region: 'TADAWUL' },
  { market: 'qatar', region: 'QSE' },
  { market: 'uae-dfm', region: 'DFM' },
] as const;

type Listing = { symbol: string; name: string; region: string; currency: string };

export function verifiedGulfMover(listing: Listing, quote: SpecialQuote | undefined, now: number): NewsMover | null {
  const identity = tvRegionalIdentity(listing);
  const time = Date.parse(quote?.asOf ?? '');
  if (!identity || !quote?.available || quote.symbol !== identity.symbol || quote.exchange !== identity.exchange
    || quote.assetType !== 'EQUITY' || !quote.currency || !identity.sourceCurrencies.includes(quote.currency)
    || !Number.isFinite(time) || time > now + 60_000 || now - time > 4 * 86_400_000
    || quote.price === null || !Number.isFinite(quote.price) || quote.price <= 0) return null;
  return {
    symbol: listing.symbol, name: quote.name || listing.name, exchange: listing.region, currency: identity.currency,
    price: quote.currency === 'KWF' ? quote.price / 1000 : quote.price,
    changePercent: quote.changePercent, volume: quote.volume ?? null,
  };
}

export async function gulfNewsMoverSample(kuwaitOnly: boolean): Promise<NewsMover[]> {
  const listings = venues.filter(v => !kuwaitOnly || v.market === 'kuwait').flatMap(({ market, region }) => {
    const config = getMarketMoverConfig(market);
    if (!config) return [];
    return config.symbols.slice(0, kuwaitOnly ? 8 : 4)
      .map(({ symbol, name }) => ({ symbol, name, region, currency: config.currency }));
  });
  const quotes = await fetchSpecialQuotes(listings.map(listing => listing.symbol));
  const now = Date.now();
  return listings.flatMap(listing => {
    const row = verifiedGulfMover(listing, quotes.get(listing.symbol), now);
    return row ? [row] : [];
  });
}
