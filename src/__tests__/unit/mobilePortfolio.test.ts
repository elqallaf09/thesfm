import { beforeEach, describe, expect, it, vi } from 'vitest';

const market = vi.hoisted(() => ({ quotes: {} as Record<string, { price: number; currency: string; changePercent: number }>, asked: [] as string[] }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/market/fetchYahooQuote', () => ({ fetchYahooNormalizedQuote: async ({ symbols }: { symbols: string[] }) => {
  market.asked.push(symbols[0]);
  const found = market.quotes[symbols[0]];
  return found ? { available: true, symbolUsed: symbols[0], price: found.price, change: 0, changePercent: found.changePercent, currency: found.currency, marketTime: '2026-12-30T10:00:00Z' } : { available: false, price: null };
} }));
vi.mock('@/lib/market/fxRates', () => ({ getFxRate: async (from: string, to: string) => ({ available: true, rate: from === to ? 1 : 0.3 }) }));
vi.mock('@/app/api/market/metals/route', () => ({ GET: async () => Response.json({ success: true, gold: { price: 40, currency: 'KWD' }, silver: { price: 0.7, currency: 'KWD' } }) }));

import { valuePortfolio } from '@/lib/server/portfolioValue';

const stock = { id: '1', name: 'AMD', type: 'stocks', symbol: 'AMD', provider_symbol: 'AMD', currency: 'USD', user_currency: 'KWD', price_currency: 'USD', quantity: 2, purchase_price: 90, purchase_total: 180, amount: 999, converted_market_value: 50, fx_rate_to_user_currency: 0.3 };
beforeEach(() => { market.asked = []; market.quotes = { AMD: { price: 100, currency: 'USD', changePercent: 25 }, 'KFH.KW': { price: 772, currency: 'KWF', changePercent: -0.5 } }; });

describe('portfolio value', () => {
  it('converts a live foreign price and its cost into the portfolio currency', async () => {
    const { holdings: [item], currency, value } = await valuePortfolio([stock]);
    expect(currency).toBe('KWD');
    expect(value).toBeCloseTo(60);
    expect(item.cost).toBeCloseTo(54);
    expect(item.profitPercent).toBeCloseTo(11.11, 1);
    expect(item.dayChange).toBeCloseTo(12);
  });
  it('reads Kuwaiti fils as dinars', async () => {
    const { holdings: [item] } = await valuePortfolio([{ ...stock, symbol: 'KFH', provider_symbol: 'KFH.KW', currency: 'KWD', price_currency: 'KWD', quantity: 263, purchase_total: 201.486 }]);
    expect(item.value).toBeCloseTo(203.036, 3);
  });
  it('keeps the saved converted value, never the raw amount, when no price arrives', async () => {
    market.quotes = {};
    const { holdings: [item] } = await valuePortfolio([stock]);
    expect(item).toMatchObject({ value: 50, live: false, dayChange: null });
  });
  it('does not quote a bare crypto code, which can be another security', async () => {
    const { holdings: [item] } = await valuePortfolio([{ ...stock, type: 'crypto', symbol: 'LUNA', provider_symbol: 'LUNA' }]);
    expect(market.asked).toEqual([]);
    expect(item.value).toBe(50);
  });
  it('prices metal by pure weight and leaves property at its saved value', async () => {
    const result = await valuePortfolio([
      { id: '2', name: 'Lira', type: 'silver', metal_type: 'silver', currency: 'KWD', user_currency: 'KWD', quantity: 1, pure_metal_grams: 7.2, purchase_total: 5.004 },
      { id: '3', name: 'Land', type: 'realEstate', currency: 'KWD', user_currency: 'KWD', price_currency: 'KWD', current_value: 4100, converted_market_value: 4100, purchase_total: 4100 },
    ]);
    expect(result.holdings.map(item => item.name)).toEqual(['Land', 'Lira']);
    expect(result.value).toBeCloseTo(4105.04);
    expect(result.dayChange).toBeNull();
  });
});
