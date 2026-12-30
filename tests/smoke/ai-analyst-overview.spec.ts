import { expect, test } from '@playwright/test';

const strategies = [{ id: 'trend', score: 59 }, { id: 'support_resistance', score: 56 }, { id: 'momentum', score: 55 }, { id: 'breakout', score: 50 }, { id: 'mean_reversion', score: 50 }, { id: 'volume_confirmation', score: 44 }];
const apple = {
  symbol: 'AAPL', assetType: 'STOCK', exchange: 'NASDAQ', currency: 'USD', price: 343.4, changePercent: -0.1, priceAsOf: '2026-12-29T20:59:00.000Z', readingAsOf: '2026-12-29',
  source: 'Twelve Data', tone: 'watch', trend: 'bullish', rsi: 50.6, risk: 'low', support: 323.2, resistance: 354.7, volumeRatio: 0.5, regime: 'ranging', agreementPercent: 88,
  volatilityPercent: 20.34, drawdownPercent: 11.12, samples: 260, strategies,
};
const missing = {
  ...apple, symbol: 'KFH.KW', exchange: 'Boursa Kuwait', currency: 'KWD', price: 0.776, changePercent: 0.78, readingAsOf: null, source: 'Finnhub', tone: 'unavailable', trend: null, rsi: null,
  risk: null, support: null, resistance: null, volumeRatio: null, regime: null, agreementPercent: null, volatilityPercent: null, drawdownPercent: null, samples: 0, strategies: [],
};
const index = (symbol: string, price: number, changePercent: number) => ({ symbol, price, changePercent, available: true });

test.beforeEach(async ({ page }) => {
  await page.route('**/api/ai-analyst/readings', route => route.fulfill({ json: { ok: true, generatedAt: '2026-12-30T08:00:00.000Z', readings: [
    apple, { ...apple, symbol: 'NVDA', tone: 'positive', trend: 'neutral', risk: 'high', changePercent: 1.42, price: 188.1 }, { ...apple, symbol: 'GLD', assetType: 'ETF', tone: 'negative', trend: 'bearish', risk: 'medium', price: 327.55 }, missing,
  ] } }));
  await page.route('**/api/market-strips?ids=global_indices', route => route.fulfill({ json: { success: true, lastUpdated: '2026-12-30T08:44:42.618Z', prices: Object.fromEntries([
    index('^GSPC', 7393.4, -0.34), index('^DJI', 50455.9, -0.05), index('^NDX', 27755.77, -0.6), index('^FTSE', 10979.89, 0.31), index('^GDAXI', 26589.11, 0.36), index('^N225', 61060.46, 0.5),
  ].map(item => [item.symbol, item])) } }));
  await page.route('**/api/market-news?**', route => route.fulfill({ json: { ok: true, items: [
    { id: '1', title: 'Central bank keeps rates unchanged', sourceName: 'Example News', url: 'https://example.com/1', publishedAt: '2026-12-30T07:00:00.000Z', whyItMatters: 'event:interest_rate_decision' },
  ] } }));
  await page.route('**/api/market/economic-calendar?impact=high', route => route.fulfill({ json: { ok: true, items: [
    { id: 'e1', title: 'GDP monthly estimate, UK: November 2026', country: 'GB', dateTimeUtc: '2027-01-15T07:00:00.000Z' },
  ] } }));
});

test('analyst overview shows the market, readings and details of the chosen asset', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('sfm_lang', 'ar'));
  await page.goto('/ai-analyst/overview');
  await expect(page.getByText('المؤشرات المرتفعة: 3، والمنخفضة: 3. أكبر حركة في ناسداك 100.')).toBeVisible();
  const details = page.getByTestId('ai-analyst-reading-details');
  await expect(details.getByRole('heading', { name: 'أبل', exact: true })).toBeVisible();
  await expect(details.getByText('88%', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /بيت التمويل/ }).click();
  await expect(details.getByRole('heading', { name: 'بيت التمويل', exact: true })).toBeVisible();
  await expect(details.getByText('لا يتوفر تاريخ أسعار كافٍ لحساب قراءة لهذا الأصل حالياً.')).toBeVisible();
  await expect(details.getByRole('link', { name: 'افتح التحليل الكامل' })).toHaveAttribute('href', '/ai-analyst/analyze/KFH.KW?assetType=STOCK');
  await expect(page.getByText('الناتج المحلي الشهري')).toBeVisible();
});

for (const width of [1440, 834, 390, 320]) {
  test(`analyst overview fits ${width}px in every language`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    for (const lang of ['ar', 'en', 'fr']) {
      await page.addInitScript(value => localStorage.setItem('sfm_lang', value), lang);
      await page.goto('/ai-analyst/overview');
      await expect(page.getByTestId('ai-analyst-reading-details')).toBeVisible();
      const overflow = await page.evaluate(() => {
        const root = document.querySelector('[data-testid="ai-analyst-workspace"]')!;
        const clipped = [...root.querySelectorAll('main h2, section h2, td, dd, li')].filter(node => {
          const box = node.getBoundingClientRect();
          return node.checkVisibility() && box.width > 1 && (box.left < -1 || box.right > innerWidth + 1);
        });
        return { page: document.documentElement.scrollWidth - document.documentElement.clientWidth, clipped: clipped.length };
      });
      expect(overflow).toEqual({ page: 0, clipped: 0 });
    }
  });
}

test('a failed feed offers a retry and leaves the rest of the overview working', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('sfm_lang', 'en'));
  let calls = 0;
  await page.route('**/api/ai-analyst/readings', route => (calls++ < 2 ? route.fulfill({ status: 503, json: { ok: false } }) : route.fallback()));
  await page.goto('/ai-analyst/overview');
  await expect(page.getByRole('heading', { name: 'The market now' })).toBeVisible();
  await expect(async () => {
    const retry = page.getByRole('button', { name: 'Try again' });
    if (await retry.isVisible()) await retry.click();
    await expect(page.getByTestId('ai-analyst-reading-details')).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
});
