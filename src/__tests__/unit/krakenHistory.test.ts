import { afterEach, expect, it, vi } from 'vitest';
import { KrakenHistoryProvider, krakenPair, parseKrakenDaily } from '@/lib/market/providers/krakenHistory';

afterEach(() => vi.unstubAllGlobals());

it('maps USD crypto pairs and never claims a stock ticker', () => {
  expect(krakenPair('BTC-USD', { assetType: 'crypto' })).toBe('XBTUSD');
  expect(krakenPair('ETH-USD', { assetType: 'crypto' })).toBe('ETHUSD');
  expect(krakenPair('SOL')).toBeNull();
  expect(krakenPair('AAPL', { assetType: 'stock' })).toBeNull();
});

it('reads daily rows and drops malformed or failed responses', () => {
  const row = [1798588800, '48000', '49100', '47800', '48270', '48400', '1200.5', 9000];
  const [candle] = parseKrakenDaily({ error: [], result: { XXBTZUSD: [row, ['x']], last: 1798502400 } });
  expect(candle).toMatchObject({ close: 48270, high: 49100, volume: 1200.5, provider: 'kraken' });
  expect(parseKrakenDaily({ error: ['EQuery:Unknown asset pair'], result: { A: [row] } })).toEqual([]);
  expect(parseKrakenDaily(null)).toEqual([]);
});

it('serves daily history only', async () => {
  const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
  expect(await new KrakenHistoryProvider().getCandles('BTC-USD', null, '5min', { assetType: 'crypto' })).toEqual([]);
  expect(fetch).not.toHaveBeenCalled();
});
