import { openAndroidTvPackage, closeTvMenu, chooseTvDestination, chooseTvBroadcast } from './packageHarness';
import { expect, test, type Page } from '@playwright/test';
import { TV_NEWS_TOPICS } from '../../src/lib/markets-tv/newsReceiver';

// Financial values below are isolated browser fixtures, never app fallbacks.
async function open(page: Page, language = 'ar') {
  await page.clock.install({ time: new Date('2026-11-08T07:10:00Z') });
  await page.addInitScript(language => {
    if (!localStorage.getItem('sfm-markets-tv-settings-v1')) localStorage.setItem('sfm-markets-tv-settings-v1', JSON.stringify({ language, broadcastChannel: 'allStocks' }));
  }, language);
  await page.route('**/api/tv/catalog', route => route.fulfill({ json: { markets: [
    { id: 'US', group: 'us', labelAr: 'الأسهم الأمريكية', labelEn: 'US stocks', labelFr: 'Actions américaines', count: 24, status: 'directory' },
    { id: 'BOURSA_KUWAIT', group: 'gulf', labelAr: 'بورصة الكويت', labelEn: 'Boursa Kuwait', labelFr: 'Bourse du Koweït', count: 12, status: 'directory' },
    { id: 'TD_XTAE', group: 'world', labelAr: 'Excluded', labelEn: 'Excluded', labelFr: 'Excluded', count: 10, status: 'directory' },
  ] } }));
  await page.route('**/api/tv/snapshot?*', route => {
    const params = new URL(route.request().url()).searchParams;
    const kuwait = params.get('market') === 'BOURSA_KUWAIT', size = Number(params.get('pageSize') || 6), page = Number(params.get('page') || 0);
    const quotes = Array.from({ length: size }, (_, index) => ({ symbol: `${kuwait ? 'KW' : 'US'}${page * size + index}`, name: 'A source-backed company name', nameAr: 'شركة استثمار مدرجة في دليل السوق', currency: kuwait ? 'KWD' : 'USD', price: index === 1 ? null : kuwait ? 0.901 : 18.42, changePercent: -1.5, changeBasis: 'session', source: 'QA source', observedAt: '2026-11-06T12:00:00Z', receivedAt: '2026-11-08T07:10:00Z', status: 'closed', exchange: params.get('market'), country: kuwait ? 'KW' : 'US' }));
    return route.fulfill({ json: { quotes, available: size - 1, total: size, directoryTotal: kuwait ? 12 : 24, generatedAt: '2026-11-08T07:10:00Z' } });
  });
  await page.route('**/api/tv/news?*', route => {
    const channel = new URL(route.request().url()).searchParams.get('channel') || 'all';
    return route.fulfill({ json: { channel, stories: Array.from({ length: 6 }, (_, index) => ({ id: `${channel}-${index}`, title: `${channel} ${index} · أخبار الشركات المدرجة ونتائجها المالية وتطورات استثماراتها وأعمالها خلال جلسات التداول الأخيرة مع مصادر وتواريخ النشر الأصلية`, source: 'QA source', publishedAt: '2026-11-08T07:00:00Z', url: 'https://example.com/story' })) } });
  });
  await openAndroidTvPackage(page);
  await expect(page.locator('.tv-receiver-quotes .tv-market-strip-item')).toHaveCount(6);
  await page.evaluate(() => document.fonts.ready);
}

test('receiver numbers and channel keys select separate feeds, respect dialogs and survive reload', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 }); await open(page);
  await page.keyboard.press('2');
  await expect(page.locator('.tv-receiver-technology .tv-headline-items')).toContainText('technology');
  await expect(page.locator('.tv-receiver-technology .tv-headline-items')).not.toContainText('kuwait');
  await page.keyboard.press('3');
  await expect(page.locator('.tv-receiver-kuwait .tv-headline-items')).toContainText('kuwait');
  await expect(page.locator('.tv-receiver-quotes .tv-strip-symbol b').first()).toHaveText('KW0');
  await expect(page.locator('.tv-receiver-quotes .tv-strip-price').first()).toContainText('0.901');
  await expect(page.locator('.tv-receiver-quotes .tv-market-strip-item').nth(1).locator('.tv-strip-price')).toHaveCount(0);
  await page.locator('.tv-headline-items button').first().click();
  await page.keyboard.press('4'); await expect(page.locator('[data-tv-dialog]')).toBeVisible();
  await expect(page.locator('[data-tv-root]')).toHaveAttribute('data-tv-view', 'kuwait');
  await page.keyboard.press('Escape'); await page.keyboard.press('4');
  await expect(page.locator('.tv-session')).toHaveCount(17);
  await page.keyboard.press('5'); await expect(page.locator('[data-tv-root]')).toHaveAttribute('data-tv-view', 'investments');
  await expect(page.locator('.tv-portfolio-gate')).toBeVisible();
  await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ChannelDown', bubbles: true }))); await expect(page.locator('[data-tv-root]')).toHaveAttribute('data-tv-view', 'sessions');
  await page.keyboard.press('3');
  await expect(page.locator('[data-tv-root]')).toHaveAttribute('data-tv-view', 'kuwait');
  await page.reload();await closeTvMenu(page);
  await expect(page.locator('.tv-receiver-kuwait .tv-strip-symbol b').first()).toHaveText('KW0');
});

test('News opens the general feed and keeps topics inside the news page', async ({ page }) => {
  await open(page);
  await chooseTvDestination(page, 'news');
  await expect(page.locator('.tv-receiver-heading h1')).toHaveText('أخبار الأسواق');
  await expect(page.locator('.tv-news-card').first()).toContainText('all 0');
  await page.locator('[data-tv-focus-key="news-topics"]').click();
  await expect(page.locator('[data-tv-focus-key="topic:news"]')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('[data-tv-focus-key="topic:technology"]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.tv-news-card').first()).toContainText('technology 0');
  await chooseTvDestination(page, 'news');
  await page.reload();
  await closeTvMenu(page);
  await expect(page.locator('.tv-news-card').first()).toContainText('all 0');
});

test('empty headlines are centered and readable on a television', async ({ page }) => {
  await open(page);
  await page.route('**/api/market/special-news?*', route => route.fulfill({ json: { topic: 'stocks-under-1', items: [], success: true } }));
  await chooseTvBroadcast(page, 'underDollarNews');
  const status = page.locator('.tv-news-desk [role="status"]');
  await expect(status).toHaveText('لا توجد أخبار متاحة الآن');
  for (const [width, height] of [[960, 540], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    const layout = await status.evaluate(node => {
      const range = document.createRange();
      range.selectNodeContents(node);
      const text = range.getBoundingClientRect();
      return { size: parseFloat(getComputedStyle(node).fontSize), x: text.x + text.width / 2, y: text.y + text.height / 2 };
    });
    expect(layout.size).toBeGreaterThanOrEqual(width >= 1920 ? 36 : 24);
    expect(Math.abs(layout.x - width / 2)).toBeLessThan(width * .1);
    expect(layout.y).toBeGreaterThan(height * .35);
    expect(layout.y).toBeLessThan(height * .8);
  }
});

test('all-stock broadcast gives each exchange airtime every forty seconds and remembers batches', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 }); await open(page);
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 5000));
  const pause = page.locator('.tv-receiver-actions button[aria-pressed]');
  await pause.click(); await pause.click();
  await page.clock.runFor(39999); await expect(page.locator('.tv-strip-symbol b').first()).toHaveText('US0');
  await page.clock.runFor(1); await expect(page.locator('.tv-strip-symbol b').first()).toHaveText('KW0');
  await page.clock.runFor(40000); await expect(page.locator('.tv-strip-symbol b').first()).toHaveText('US6');
  await pause.click(); await page.clock.runFor(80000); await expect(page.locator('.tv-strip-symbol b').first()).toHaveText('US6');
  expect(await page.locator('.tv-receiver-actions select option').allTextContents()).not.toContain('Excluded');
});

test('automatic channel batches wait for provider retry windows', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 }); await open(page);
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 5000));
  let requests = 0;
  await page.route('**/api/tv/snapshot?*', route => { requests++; return route.fulfill({ status: 429, headers: { 'Retry-After': '120', 'Access-Control-Expose-Headers': 'Retry-After' }, json: { code: 'RATE_LIMITED' } }); });
  await page.locator('.tv-receiver-actions button').last().click();
  await expect.poll(() => requests).toBe(1);
  await expect(page.locator('.tv-receiver-notice')).toBeVisible();
  await expect(page.locator('.tv-receiver-market')).toHaveAttribute('aria-busy','false');
  await page.clock.runFor(100000);
  expect(requests).toBe(1);
  await expect(page.locator('.tv-strip-symbol b').first()).toHaveText('US0');
});

test('receiver refuses unscoped legacy news instead of mixing general stories into Kuwait', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 }); await open(page);
  await page.route('**/api/tv/news?*', route => route.fulfill({ json: { stories: [{ id: 'legacy', title: 'GENERAL LEGACY HEADLINE', source: 'QA', publishedAt: '2026-11-08T07:00:00Z', url: 'https://example.com/story' }] } }));
  await page.keyboard.press('3');
  await expect(page.locator('.tv-receiver-news [role=status]')).toBeVisible();
  await expect(page.locator('.tv-receiver-news')).not.toContainText('GENERAL LEGACY HEADLINE');
  await expect(page.locator('.tv-receiver-news [role=status] button')).toBeVisible();
});

for (const language of ['ar','en','fr']) test(`receiver ${language}: complete cards and news fit TV and tablet canvases`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 }); await open(page, language);
  for (const channel of ['allStocks','kuwait','technology']) {
    await chooseTvBroadcast(page, channel);
    for (const [width, height] of [[960,540],[1280,720],[1536,1009],[1920,1080],[3840,2160]]) {
      await page.setViewportSize({ width, height });
      await expect(page.locator('.tv-receiver-screen')).toBeInViewport({ ratio: 1 });
      await expect.poll(() => page.locator('.tv-receiver-screen,.tv-receiver-market,.tv-receiver-quotes,.tv-receiver-news,.tv-receiver-quotes .tv-market-strip-item').evaluateAll(elements => elements.flatMap(element => {
        const b = element.getBoundingClientRect();
        return [...element.children].filter(child => { const r = child.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.top < b.top - 2 || r.bottom > b.bottom + 2 || r.left < b.left - 2 || r.right > b.right + 2); }).map(child => ({ parent: element.className, child: child.className }));
      }))).toEqual([]);
      if (channel !== 'technology') expect(await page.locator('.tv-strip-price').first().evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(width === 960 && channel === 'kuwait' ? 20 : width === 960 || channel === 'kuwait' ? 24 : 28);
      if (channel !== 'allStocks') await expect(page.locator('.tv-headline-items button').first()).toBeInViewport({ ratio: 1 });
    }
  }
  if (language === 'ar') { await page.setViewportSize({ width: 1920, height: 1080 }); await chooseTvBroadcast(page, 'kuwait'); await page.screenshot({ path: testInfo.outputPath('receiver-kuwait.png') }); }
});

test('scoped news movers fit compact screens and preserve news and the price ticker', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.route('**/api/tv/news-movers?*', route => {
    const channel = new URL(route.request().url()).searchParams.get('channel');
    const prefix = channel === 'kuwait' ? 'KW' : 'TECH';
    const rows = (kind: string, sign = 1) => Array.from({ length: 5 }, (_, i) => ({
      symbol: prefix + kind + i, name: i === 0 ? 'The PNC Financial Services Group, Inc.' : 'QA listed company ' + i, currency: channel === 'kuwait' ? 'KWD' : 'USD',
      price: 1.25 + i, changePercent: sign * (i + 1), volume: (i + 1) * 100000,
    }));
    return route.fulfill({ json: { channel, lists: { gainers: rows('G'), losers: rows('L', -1), mostTraded: rows('H'), leastTraded: rows('V') },
      source: 'QA fixture', updatedAt: '2026-11-08T07:10:00Z' } });
  });
  await open(page);
  await chooseTvBroadcast(page, 'kuwait');
  await page.setViewportSize({ width: 960, height: 540 });
  const toggle = page.locator('[data-tv-focus-key="news-movers-toggle"]');
  const board = page.locator('#tv-news-movers-board');
  const headlines = page.locator('.tv-receiver-news-body');
  async function expectCardLayout() {
    await expect(board.locator('.tv-news-mover-quote > bdi[dir="ltr"]')).toHaveCount(20);
    await expect.poll(() => board.locator('.tv-news-mover-card').evaluateAll(cards => cards.every(card => {
      const heading = card.querySelector('h2')!;
      const label = document.createRange();
      label.selectNodeContents(heading.querySelector('span')!);
      const title = label.getBoundingClientRect();
      const bounds = card.getBoundingClientRect();
      if (Math.abs((title.left + title.right - bounds.left - bounds.right) / 2) > 2) return false;
      return [...card.querySelectorAll('.tv-news-mover-quote')].every(quote => {
        const name = quote.querySelector('strong')!.getBoundingClientRect();
        const price = quote.querySelector('bdi[dir="ltr"]')!.getBoundingClientRect();
        const gap = getComputedStyle(quote).direction === 'rtl' ? name.left - price.right : price.left - name.right;
        return name.width > 0 && gap >= 0 && gap <= 12 && price.top < name.bottom && name.top < price.bottom
          && price.left >= bounds.left && price.right <= bounds.right;
      });
    }))).toBe(true);
  }
  await expect(headlines).toBeVisible();
  await expect(board).toBeHidden();
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(board).toBeVisible();
  await expect(board).toHaveAttribute('data-movers-channel', 'kuwait');
  await expect(board.locator('.tv-news-mover-card')).toHaveCount(4);
  await expect(board.locator('li')).toHaveCount(20);
  await expect(board).toContainText('KWG4');
  await expectCardLayout();
  await page.setViewportSize({ width: 768, height: 900 });
  await expect.poll(() => board.locator('.tv-news-movers-grid').evaluate(grid =>
    getComputedStyle(grid).gridTemplateColumns.split(' ').length)).toBe(2);
  await expectCardLayout();
  await page.setViewportSize({ width: 960, height: 540 });
  await expect(board).not.toContainText('TECHG4');
  await expect(headlines).toBeHidden();
  await expect(page.locator('.tv-receiver-screen .tv-quote-marquee')).toBeVisible();
  await expect.poll(() => board.locator('.tv-news-mover-card, li').evaluateAll(elements => elements.flatMap(el => {
    const bounds = el.getBoundingClientRect();
    const parent = el.parentElement!.getBoundingClientRect();
    return bounds.height <= 0 || bounds.left < parent.left - 2 || bounds.right > parent.right + 2
      || bounds.top < parent.top - 2 || bounds.bottom > parent.bottom + 2
      || el.scrollHeight > el.clientHeight + 2 ? [el.className || el.textContent] : [];
  }))).toEqual([]);
  await page.keyboard.press('Enter');
  await expect(headlines).toBeVisible();
  await expect(board).toBeHidden();
  await expect(page.locator('.tv-receiver-market')).toBeVisible();
  await chooseTvBroadcast(page, 'technology');
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(board).toHaveAttribute('data-movers-channel', 'technology');
  await expect(board.locator('li')).toHaveCount(20);
  await expect(board).toContainText('TECHG4');
  await expect(board).not.toContainText('KWG4');
  await page.keyboard.press('Enter');
  await expect(headlines).toBeVisible();
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect(board).toBeVisible();
  await expect(board.locator('li')).toHaveCount(20);
  await expect(headlines).toBeVisible();
  await expectCardLayout();
  // An English company name should sit next to its logo on an Arabic broadcast.
  const name = board.locator('.tv-news-mover-identity strong').first();
  await expect.poll(() => name.evaluate(el => {
    const text = document.createRange();
    text.selectNodeContents(el);
    return Math.abs(el.getBoundingClientRect().right - text.getBoundingClientRect().right);
  })).toBeLessThanOrEqual(2);
  await expect(board.locator('.tv-news-mover-metric > bdi[dir="ltr"]')).toHaveCount(20);
});

for (const channel of [...TV_NEWS_TOPICS, 'kuwait'] as const) {
  test(`all four Arabic mover cards remain reachable without quotes on ${channel}`, async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.route('**/api/tv/news-movers?*', route => {
      const requestedChannel = new URL(route.request().url()).searchParams.get('channel');
      return route.fulfill({ json: {
        channel: requestedChannel, lists: { gainers: [], losers: [], mostTraded: [], leastTraded: [] },
        updatedAt: null, source: null,
      } });
    });
    await open(page);
    await chooseTvBroadcast(page, channel);
    const board = page.locator('#tv-news-movers-board');
    await expect(board).toHaveAttribute('data-movers-channel', channel);
    if (channel === 'kuwait') await page.locator('[data-tv-focus-key="news-movers-toggle"]').click();
    for (const title of ['أعلى 5 ارتفاعاً', 'أعلى 5 انخفاضاً', 'أكثر 5 تداولاً', 'أقل 5 تداولاً']) {
      await expect(board.getByRole('heading', { name: title, exact: true })).toBeInViewport();
    }
    await expect(board.getByText('لا توجد بيانات مؤكدة', { exact: true })).toHaveCount(4);
  });
}

test('Boursa Kuwait prices stay whole beside their change at every common screen size', async ({ page }) => {
  await open(page);
  await chooseTvBroadcast(page, 'kuwait');
  for (const [width, height] of [[1040,992],[1280,960],[1366,768],[1440,900],[1536,1009],[1920,1080]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.locator('.tv-receiver-quotes .tv-market-strip-item[data-priced=true]').evaluateAll(cards => cards.filter(card => {
      const price = document.createRange(); price.selectNodeContents(card.querySelector('.tv-strip-price')!);
      const a = price.getBoundingClientRect(), b = card.querySelector('.tv-strip-change')!.getBoundingClientRect();
      const across = Math.min(a.right, b.right) - Math.max(a.left, b.left), down = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      return across > 0 && down > 12;
    }).length), { message: `${width}x${height}` }).toBe(0);
  }
});
