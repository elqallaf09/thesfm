import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { referenceQuote } from '@/lib/trader/quoteEvidence';
import type { SfmMarketQuote } from '@/lib/sfm-market/types';

const quote = (symbol: string, currency = 'USD') => ({ symbol, currency, price: 339.98, change: -3.42, changePercent: -1, volume: null, previousClose: 343.4, quality: { state: 'stale' }, provenance: { observedAt: '2026-12-30T21:00:00.000Z' } }) as unknown as SfmMarketQuote;

describe('the last price of a US stock', () => {
  it('is a closing price between sessions and an old one during them', () => {
    const kind = (now: string, symbol = 'AAPL', currency = 'USD') => referenceQuote(quote(symbol, currency), Date.parse(now))?.kind;
    expect(kind('2026-12-31T08:00:00Z')).toBe('market_closed');
    // 10:30 in New York: a price from yesterday is old.
    expect(kind('2026-12-31T15:30:00Z')).toBe('stale');
    expect(kind('2027-01-20T08:00:00Z')).toBe('stale');
    expect(kind('2026-12-31T08:00:00Z', 'BTC-USD')).toBe('stale');
    expect(kind('2026-12-31T08:00:00Z', 'KFH.KW', 'KWD')).toBe('stale');
  });
  it('stays visible in the trader ribbon', () => {
    const app = readFileSync('src/trader-app/public/app.js', 'utf8');
    expect(app).toContain('isValidPrice(num(q.lastKnownPrice))');
    expect(app).toContain('observed.references ? "provider_status_last_prices"');
  });
});
