import { scanMeasures } from '@/lib/trader/scanMeasures';
import { describe, expect, it, vi } from 'vitest';
import { analyzeStock } from '@/lib/trader/analysisEngine';
import type { MarketCandle, MarketQuote, TradableAsset } from '@/lib/trader/types';

const asset: TradableAsset = {
  symbol: 'AAPL',
  providerSymbol: 'AAPL',
  name: 'Apple Inc.',
  exchange: 'NASDAQ',
  market: 'US',
  currency: 'USD',
  sector: 'Technology',
  industry: 'Consumer Electronics',
  logoUrl: null,
  active: true,
};

function makeQuote(price: number): MarketQuote {
  return {
    symbol: asset.symbol,
    price,
    open: null,
    high: null,
    low: null,
    previousClose: price - 1,
    change: 1,
    changePercent: 0.5,
    volume: null,
    timestamp: new Date().toISOString(),
    currency: 'USD',
    delayed: true,
    provider: 'Yahoo Finance',
  };
}

function makeCandles(count: number, start: number, step: number, wave = 0, frequency = 10): MarketCandle[] {
  const base = Date.UTC(2025, 0, 1);
  return Array.from({ length: count }, (_, index) => {
    const close = start + step * index + Math.sin(index / frequency) * wave;
    const open = close - step * 0.35 + Math.sin(index / frequency + 1) * wave * 0.1;
    return {
      timestamp: new Date(base + index * 86_400_000).toISOString(),
      open,
      high: Math.max(open, close) + 1.5,
      low: Math.min(open, close) - 1.5,
      close,
      volume: index % 10 === 0 ? 0 : 1_000_000 + index * 4_000,
    };
  });
}

describe('trader analysis engine', () => {
  it('returns hold and no target when historical data is insufficient', () => {
    const result = analyzeStock({
      asset,
      quote: makeQuote(103),
      candles: makeCandles(25, 100, 0.1),
      generatedAt: '2026-06-24T10:00:00.000Z',
    });

    expect(result.signal).toBe('hold');
    expect(result.targetPrice).toBeNull();
    expect(result.stopLoss).toBeNull();
    expect(result.warnings).toContain('Insufficient historical candles for a high-confidence scan.');
  });

  it('withholds a bullish signal when the precision gate is not proven (default 90% threshold)', () => {
    // هذا الإعداد الصاعد نسبة إصابة هدفه الأول تاريخياً ≈51% — أقل من حد بوابة
    // الدقة الافتراضي 90%، لذلك يمتنع المحرك عن نشر إشارة الشراء عمداً.
    const candles = makeCandles(240, 100, 0.08, 2, 13);
    const result = analyzeStock({
      asset,
      quote: makeQuote(candles.at(-1)?.close ?? 207),
      candles,
      generatedAt: '2026-06-24T10:00:00.000Z',
    });

    expect(result.signal).toBe('hold');
    expect(result.targetPrice).toBeNull();
    expect(result.stopLoss).toBeNull();
    expect(result.scoreBreakdown.totalScore).toBeGreaterThan(0);
    expect(result.precisionMode).toMatchObject({ enabled: true, passed: false });
    expect(result.reasons.some(reason => reason.includes('Precision mode'))).toBe(true);
  });

  it('derives a buy signal from aligned bullish technical data once the precision gate passes', async () => {
    // نخفض عتبة البوابة عبر البيئة (حدها الأدنى 50) ونعيد تحميل الموديول،
    // فيثبت أن منطق اشتقاق الشراء نفسه سليم عندما تجتاز الإشارة البوابة.
    vi.stubEnv('PRECISION_MIN_WINRATE', '50');
    vi.resetModules();
    try {
      const { analyzeStock: analyzeRelaxed } = await import('@/lib/trader/analysisEngine');
      const candles = makeCandles(240, 100, 0.45, 2, 13);
      const result = analyzeRelaxed({
        asset,
        quote: makeQuote(candles.at(-1)?.close ?? 207),
        candles,
        generatedAt: '2026-06-24T10:00:00.000Z',
      });

      expect(result.signal).toBe('buy');
      expect(result.confidence).toBeGreaterThanOrEqual(55);
      expect(result.targetPrice).toBeGreaterThan(result.currentPrice);
      expect(result.stopLoss).toBeLessThan(result.currentPrice);
      expect(result.scoreBreakdown.totalScore).toBeGreaterThan(0);
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });

  it('derives a sell signal from aligned bearish technical data', () => {
    const candles = makeCandles(240, 220, -0.45);
    const result = analyzeStock({
      asset,
      quote: makeQuote(candles.at(-1)?.close ?? 112),
      candles,
      generatedAt: '2026-06-24T10:00:00.000Z',
    });

    expect(result.signal).toBe('sell');
    expect(result.confidence).toBeGreaterThanOrEqual(55);
    expect(result.targetPrice).toBeLessThan(result.currentPrice);
    expect(result.stopLoss).toBeGreaterThan(result.currentPrice);
    expect(result.scoreBreakdown.totalScore).toBeLessThan(0);
  });

  it('never publishes a signal on a price that barely moves, however often it drifts to target', () => {
    // A cash shell near 10 that gains a cent a day: the old engine called this a 90%+ buy.
    const candles = Array.from({ length: 300 }, (_, index) => {
      const close = 10 + index * 0.002;
      return { timestamp: new Date(Date.UTC(2025, 0, 1) + index * 86_400_000).toISOString(), open: close, high: close + 0.01, low: close - 0.01, close, volume: 2_000_000 };
    });
    const result = analyzeStock({ asset, quote: makeQuote(candles.at(-1)!.close), candles });
    expect(result.signal).toBe('hold');
    expect(result.targetPrice).toBeNull();
    expect(result.confidence).toBeLessThanOrEqual(58);
  });

  it('holds when too little is traded each day', () => {
    const candles = makeCandles(240, 220, -0.45).map(candle => ({ ...candle, volume: 500 }));
    const result = analyzeStock({ asset, quote: makeQuote(candles.at(-1)!.close), candles });
    expect(result.signal).toBe('hold');
    expect(result.reasons.join(' ')).toContain('Too little is traded');
  });

  it('publishes the same stop and target that the backtest measured', () => {
    const candles = makeCandles(240, 220, -0.45);
    const result = analyzeStock({ asset, quote: makeQuote(candles.at(-1)!.close), candles });
    const reward = result.currentPrice - result.targetPrice!, risk = result.stopLoss! - result.currentPrice;
    expect(result.signal).toBe('sell');
    expect(risk / reward).toBeCloseTo(result.backtest!.slAtrMultiple / result.backtest!.tpAtrMultiple, 1);
  });

  it('counts each past case once, never two that share the same days', () => {
    // The target is about eight days away, so 141 days hold fewer than twenty separate cases. Counting every third day gave 47.
    const slow = makeCandles(240, 100, 0.45).map(candle => ({ ...candle, high: candle.close + 4, low: candle.close - 4 }));
    const samples = analyzeStock({ asset, quote: makeQuote(slow.at(-1)!.close), candles: slow }).backtest!.samples;
    expect(samples).toBeGreaterThan(5);
    expect(samples).toBeLessThan(20);
  });

  it('stores why a reading was or was not published', () => {
    const falling = makeCandles(240, 220, -0.45);
    const read = (candles: MarketCandle[]) => scanMeasures(analyzeStock({ asset, quote: makeQuote(candles.at(-1)!.close), candles }));
    expect(read(falling)).toMatchObject({ rules: 2, gate: 'passed', trend: 'bearish' });
    expect(read(falling.map(candle => ({ ...candle, volume: 500 })))).toMatchObject({ gate: 'thin' });
  });
});
