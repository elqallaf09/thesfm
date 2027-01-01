import { resolveAssetLogoUrl } from '@/lib/assetVisuals';
import { tvCompanyLogoFile, tvListingMark } from '@/lib/markets-tv/assetMarks';

const COINS = new Set(['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE', 'ADA', 'TRX', 'LINK', 'AVAX', 'DOT', 'LTC', 'BCH', 'XLM', 'ATOM', 'UNI', 'ETC']);
const byListing = (symbol: string) => `https://financialmodelingprep.com/image-stock/${encodeURIComponent(symbol)}.png`;

/** Where to look, best first. One source can refuse a server while another answers. */
export function logoSources(symbol: string): string[] {
  const coin = symbol.replace(/-USD$/, '');
  if (symbol !== coin && COINS.has(coin)) return [`/markets-tv/assets/crypto/${coin.toLowerCase()}.webp`];
  const listing = symbol.endsWith('.KW') ? tvListingMark(symbol, 'XKUW') : /\.(DU|AE)$/.test(symbol) ? tvListingMark(symbol.slice(0, -3), 'DFM') : null;
  const file = tvCompanyLogoFile(symbol, 'US'), known = resolveAssetLogoUrl({ symbol, providerSymbol: symbol });
  // Only a ticker that names its own exchange is looked up directly. A bare number could be another company.
  const direct = /^\d{4}\.SR$/.test(symbol) || (/^[A-Z]{1,5}$/.test(symbol) && known) ? byListing(symbol) : null;
  return [...new Set([listing?.urls[0], file && `/markets-tv/assets/${file}`, known, direct].filter((item): item is string => Boolean(item)))];
}
