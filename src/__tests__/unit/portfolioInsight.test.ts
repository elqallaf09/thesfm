import { describe, expect, it, vi } from 'vitest';
import type { Holding, Portfolio } from '@/lib/server/portfolioValue';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ unstable_cache: (work: unknown) => work }));
vi.mock('@/app/api/market/history/route', () => ({ GET: vi.fn() }));
import { diversificationText } from '@/lib/investments/diversification';
import { baselineOf, changeSince } from '@/lib/server/portfolioAlert';
import { compareWithMarket, portfolioInsight } from '@/lib/server/portfolioInsight';

const DAY = 86_400_000, NOW = Date.parse('2026-12-31T00:00:00Z');
const holding = (id: string, value: number, cost: number, more: Partial<Holding> = {}): Holding => ({ id, name: id, symbol: id, quoteSymbol: id, kind: 'stock', quantity: 1, grams: null, platform: null, location: null, notes: null, purchasedOn: '2026-05-20', value, cost, profit: value - cost, profitPercent: (value / cost - 1) * 100, dayChange: null, dayPercent: null, price: value, priceCurrency: 'KWD', purchasePrice: cost, currency: 'KWD', live: true, ...more });
const portfolio = (holdings: Holding[]): Portfolio => ({ currency: 'KWD', holdings, value: holdings.reduce((sum, item) => sum + item.value!, 0), cost: 1, profit: 0, profitPercent: 0, dayChange: null, dayPercent: null });

describe('portfolio insight', () => {
  const land = holding('land', 900, 900, { kind: 'property', quoteSymbol: null, live: false });
  const book = portfolio([land, holding('KFH', 60, 50, { quoteSymbol: 'KFH.KW' }), holding('a1', 20, 25, { symbol: 'AMD', quoteSymbol: 'AMD', platform: 'XTB' }), holding('a2', 10, 13, { symbol: 'AMD', quoteSymbol: 'AMD', platform: 'zad' }), holding('LUNA', 10, 1, { kind: 'crypto', quoteSymbol: null, live: false })]);
  const insight = portfolioInsight(book, [{ id: 'land', valuation_last_updated_at: '2026-05-20' }], NOW);
  it('names the holding that is most of the money and what can be sold quickly', () => {
    expect(insight.concentrated).toMatchObject({ id: 'land', property: true, share: 0.9 });
    expect(insight.sellable).toBe(100);
    expect(portfolioInsight(portfolio([holding('a', 40, 1), holding('b', 40, 1), holding('c', 40, 1)]), [], NOW).concentrated).toBeNull();
  });
  it('ranks one asset once and leaves out a coin with a doubtful price', () => {
    expect(insight.best.map(item => item.holding.id)).toEqual(['KFH']);
    expect(insight.worst.map(item => [item.holding.symbol, item.count, item.profit])).toEqual([['AMD', 2, -8]]);
  });
  it('points at old valuations, split assets and doubtful prices', () => {
    expect(insight.notes).toEqual([
      { kind: 'old-value', id: 'land', name: 'land', months: 7, atCost: true },
      { kind: 'split', symbol: 'AMD', places: [{ platform: 'XTB', profitPercent: expect.closeTo(-20) }, { platform: 'zad', profitPercent: expect.closeTo(-23.08, 1) }] },
      { kind: 'doubtful', id: 'LUNA', name: 'LUNA' },
    ]);
  });
});

it('does not guess the age of a value that was changed on an unknown day', () => {
  const property = { kind: 'property' as const, quoteSymbol: null, live: false, purchasedOn: '2023-05-01' };
  expect(portfolioInsight(portfolio([holding('stake', 167, 150, property)]), [{ id: 'stake' }], NOW).notes).toMatchObject([{ kind: 'old-value', months: null }]);
  expect(portfolioInsight(portfolio([holding('stake', 167, 150, property)]), [{ id: 'stake', valuation_last_updated_at: '2026-12-01' }], NOW).notes).toEqual([]);
});

describe('comparison with the market', () => {
  const closes = (from: number, to: number, days = 101) => Array.from({ length: days }, (_, index) => ({ at: NOW - (days - 1 - index) * DAY, close: from + (to - from) * index / (days - 1) }));
  it('puts the same money into the market on the same day', () => {
    const answer = compareWithMarket([{ cost: 100, value: 120, boughtAt: NOW - 100 * DAY, closes: closes(10, 12) }], closes(50, 55))!;
    expect(answer.mine.at(-1)).toBeCloseTo(20);
    expect(answer.market.at(-1)).toBeCloseTo(10);
    expect([answer.mine.length, answer.market.length]).toEqual([answer.days.length, answer.days.length]);
    expect(answer.days.at(-1)).toBe('2026-12-31');
  });
  it('counts later money only from the day it was paid', () => {
    const half = compareWithMarket([{ cost: 100, value: 100, boughtAt: NOW - 100 * DAY, closes: closes(10, 10) }, { cost: 100, value: 100, boughtAt: NOW - 50 * DAY, closes: closes(10, 10) }], closes(50, 100))!;
    // 100 doubled, and 100 rose by a third from the middle.
    expect(half.market.at(-1)).toBeCloseTo((200 + 100 * 100 / 75) / 2 - 100, 0);
    expect(half.mine.every(value => Math.abs(value) < 1e-9)).toBe(true);
  });
  it('leaves out a purchase older than the price history, and stays silent without one', () => {
    expect(compareWithMarket([{ cost: 100, value: 120, boughtAt: NOW - 400 * DAY, closes: closes(10, 12) }], closes(50, 55))).toBeNull();
    expect(compareWithMarket([{ cost: 100, value: 120, boughtAt: NOW - 90 * DAY, closes: [] }], closes(50, 55))).toBeNull();
    expect(compareWithMarket([{ cost: 100, value: 120, boughtAt: NOW - 90 * DAY, closes: closes(1, 2) }], [])).toBeNull();
  });
});

describe('portfolio alert', () => {
  const start = [holding('a', 100, 90), holding('b', 100, 90), holding('land', 900, 900, { quoteSymbol: null, live: false })], baseline = baselineOf(start);
  it('measures the priced holdings together, not one share or the land', () => {
    expect(Object.keys(baseline)).toEqual(['a', 'b']);
    expect(changeSince(baseline, [holding('a', 80, 90), holding('b', 110, 90)])).toBeCloseTo(-5);
  });
  it('does not take a sale, a purchase or a missing price for a fall', () => {
    expect(changeSince(baseline, [holding('a', 100, 90)])).toBeCloseTo(0);
    expect(changeSince(baseline, [holding('a', 50, 90, { quantity: 0.5 }), holding('b', 100, 90)])).toBeCloseTo(0);
    expect(changeSince(baseline, [holding('a', 10, 90, { live: false })])).toBeNull();
  });
});

it('does not call a portfolio well spread when one holding is most of it', () => {
  const t = (key: string) => `${key} {pct} {count}`;
  expect(diversificationText(t, [90, 5, 3, 2], 4)).toBe('invest_insights_oneHoldingLeads 90 4');
  expect(diversificationText(t, [30, 30, 20, 20], 4)).toMatch('wellDiversified');
  expect(diversificationText(t, [40, 30, 30], 2)).toMatch('diversifyMore');
});
