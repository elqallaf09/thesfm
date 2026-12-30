import type { MarketDataProvider, NormalizedMarketCandle, MarketDataProviderContext, ProviderHealthResult } from '@/lib/market/marketDataProviders';
import { resolveCanonicalCryptoSymbol } from '@/lib/market/canonicalSymbols';

const BASE = 'https://api.kraken.com/0/public/OHLC';
// Kraken's own codes for two assets; every other base keeps its usual ticker.
const KRAKEN_CODES: Record<string, string> = { BTC: 'XBT', DOGE: 'XDG' };
const DAILY = /^(1d|1day|d|day|daily)$/i;

export function krakenPair(symbol: string, context: MarketDataProviderContext = {}) {
  if (context.assetType && context.assetType !== 'crypto') return null;
  const allowInferred = context.assetType === 'crypto';
  // A bare ticker such as SOL is also a listed company; only a USD pair is unambiguous on its own.
  if (!allowInferred && !/USD$/i.test(symbol)) return null;
  const crypto = resolveCanonicalCryptoSymbol(context.symbol ?? symbol, { assetClass: context.assetType, allowInferred })
    ?? resolveCanonicalCryptoSymbol(symbol, { assetClass: context.assetType, allowInferred });
  const match = /^([A-Z0-9]{2,10})[-/]?USD$/.exec(crypto?.canonicalSymbol.toUpperCase() ?? '');
  return match ? `${KRAKEN_CODES[match[1]] ?? match[1]}USD` : null;
}

/** Rows are [time, open, high, low, close, vwap, volume, count]; the last one is today's open candle. */
export function parseKrakenDaily(payload: unknown): NormalizedMarketCandle[] {
  const body = payload as { error?: unknown; result?: Record<string, unknown> } | null;
  if (!body?.result || (Array.isArray(body.error) && body.error.length)) return [];
  const rows = Object.entries(body.result).find(([key, value]) => key !== 'last' && Array.isArray(value))?.[1] as unknown[] | undefined;
  return (rows ?? []).flatMap(row => {
    if (!Array.isArray(row)) return [];
    const [time, open, high, low, close] = row.slice(0, 5).map(Number);
    const volume = Number(row[6]);
    if (![time, open, high, low, close].every(value => Number.isFinite(value) && value > 0) || high < low) return [];
    const date = new Date(time * 1000).toISOString();
    return [{ date, timestamp: date, open, high, low, close, volume: Number.isFinite(volume) ? volume : undefined, provider: 'kraken' as const }];
  });
}

/** Keyless daily crypto history. It never answers quotes, so live prices keep their own source. */
export class KrakenHistoryProvider implements MarketDataProvider {
  name = 'kraken' as const;
  displayName = 'Kraken';
  configured() { return true; }
  supports(symbol: string, context: MarketDataProviderContext) { return krakenPair(symbol, context) !== null; }

  async getCandles(symbol: string, _market?: string | null, interval: string | null = '1d', context: MarketDataProviderContext = {}) {
    const pair = krakenPair(symbol, context);
    if (!pair || !DAILY.test(interval ?? '1d')) return [];
    const response = await fetch(`${BASE}?pair=${encodeURIComponent(pair)}&interval=1440`, {
      headers: { accept: 'application/json', 'user-agent': 'THE-SFM/1.0 (+https://www.the-sfm.com)' },
      signal: AbortSignal.timeout(8000), next: { revalidate: 900 },
    });
    if (!response.ok) throw new Error(`provider_http_${response.status}`);
    return parseKrakenDaily(await response.json());
  }

  async getQuote() { return null; }
  async getCompanyProfile() { return null; }
  async getLogo() { return null; }
  async getNews() { return []; }
  async getSymbolSearch() { return []; }
  async getExchangeMetadata() { return null; }
  async healthCheck(): Promise<ProviderHealthResult> {
    const started = Date.now();
    const base = { provider: this.name, displayName: this.displayName, configured: true, remainingQuota: null, lastCheckedAt: new Date().toISOString() };
    try {
      const candles = await this.getCandles('BTC-USD', null, '1d', { assetType: 'crypto' });
      return { ...base, status: candles.length ? 'healthy' : 'no_data', latencyMs: Date.now() - started, latestError: candles.length ? null : 'NO_MARKET_DATA' };
    } catch {
      return { ...base, status: 'error', latencyMs: Date.now() - started, latestError: 'kraken_request_failed' };
    }
  }
}
