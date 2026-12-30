import { expect, test } from '@playwright/test';

// The old unlayered dashboard reset set margins/padding to zero, which passed
// no-overflow checks but anchored the entire public page to one side at 2560px.
for (const lang of ['ar', 'en', 'fr'] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`public home stays centered and readable in ${lang}/${theme}`, async ({ page }) => {
      await page.addInitScript(({ lang, theme }) => {
        localStorage.setItem('sfm_lang', lang);
        localStorage.setItem('the-sfm-theme', theme);
      }, { lang, theme });
      await page.goto('/');
      const landing = page.locator('.landing-page');
      // Retry both checks together while React removes hidden streamed markup.
      await expect(async () => {
        await expect(landing).toHaveCount(1);
        await expect(landing).toBeVisible();
      }).toPass({ timeout: 15_000 });
      await expect(page.locator('.landing-page')).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
      await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${theme}\\b`));
      await page.evaluate(() => document.fonts.ready);
      for (const width of [2560, 1440, 834, 390, 320]) {
        await page.setViewportSize({ width, height: 1000 });
        const geometry = await page.locator('.landing-page').evaluate(root => {
          const content = root.querySelector('main > div')!;
          const rect = content.getBoundingClientRect();
          const title = root.querySelector('h1')!;
          const bodyStyle = getComputedStyle(document.body);
          const cardTitle = root.querySelector('main nav strong')!;
          const links = [...root.querySelectorAll('header a, header button')].filter(el => el.getBoundingClientRect().width > 0);
          return {
            left: rect.left, right: document.documentElement.clientWidth - rect.right,
            padding: parseFloat(getComputedStyle(content).paddingTop),
            titleSize: parseFloat(getComputedStyle(title).fontSize),
            titleLeading: parseFloat(getComputedStyle(title).lineHeight),
            titleFamily: getComputedStyle(title).fontFamily,
            sectionFamilies: [...root.querySelectorAll('h2')].map(heading => getComputedStyle(heading).fontFamily),
            cardTitleFamily: getComputedStyle(cardTitle).fontFamily,
            bodyFamily: bodyStyle.fontFamily,
            bodySize: parseFloat(bodyStyle.fontSize),
            bodyLeading: parseFloat(bodyStyle.lineHeight),
            loadedFontFamilies: [...document.fonts]
              .filter(face => face.status === 'loaded' && !face.family.toLowerCase().includes('fallback'))
              .map(face => face.family.replace(/[^a-z]/gi, '').toLowerCase()),
            undersizedText: [...root.querySelectorAll('*')].filter(element => {
              const box = element.getBoundingClientRect();
              const hasOwnText = [...element.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
              return hasOwnText && box.width > 0 && box.height > 0 && parseFloat(getComputedStyle(element).fontSize) < 14;
            }).length,
            overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            clippedControls: links.filter(el => { const box = el.getBoundingClientRect(); return box.left < -1 || box.right > innerWidth + 1; }).length,
          };
        });
        expect(Math.abs(geometry.left - geometry.right)).toBeLessThan(2);
        expect(geometry.left).toBeGreaterThanOrEqual(17);
        expect(geometry.padding).toBeGreaterThanOrEqual(40);
        expect(geometry.titleSize).toBe(width <= 640 ? 34 : 48);
        expect(geometry.titleLeading).toBe(width <= 640 ? 48 : 66);
        for (const family of [geometry.titleFamily, ...geometry.sectionFamilies, geometry.bodyFamily, geometry.cardTitleFamily]) {
          expect(family.replace(/[^a-z]/gi, '').toLowerCase()).toContain('ibmplexsansarabic');
        }
        expect(geometry.bodySize).toBe(16);
        expect(geometry.bodyLeading).toBe(28);
        expect(geometry.bodyLeading / geometry.bodySize).toBeGreaterThanOrEqual(1.6);
        expect(geometry.undersizedText).toBe(0);
        expect([...new Set(geometry.loadedFontFamilies)]).toEqual(['ibmplexsansarabic']);
        expect(geometry.overflow).toBeLessThanOrEqual(1);
        expect(geometry.clippedControls).toBe(0);
        await expect(page.locator('h1')).toBeVisible();
      }
    });
  }
}

test('public home offers one start button, three areas and the open calculators', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('sfm_lang', 'ar'));
  await page.goto('/');
  const main = page.getByRole('main');
  await expect(main.getByRole('link', { name: 'ابدأ مجاناً', exact: true })).toHaveAttribute('href', '/login?mode=register&next=%2Fdashboard');
  const areas = page.getByRole('navigation', { name: 'أقسام المنصة' }).getByRole('link');
  await expect(areas).toHaveCount(3);
  await expect(areas.nth(0)).toHaveAttribute('href', '/login?mode=register&next=%2Fdashboard');
  await expect(areas.nth(1)).toHaveAttribute('href', '/global-markets');
  await expect(areas.nth(2)).toHaveAttribute('href', '/login?mode=register&next=%2Fbusiness-hub');
  for (const [name, href] of [['حاسبة الزكاة', '/zakat-calculator'], ['حاسبة القرض', '/loan-calculator'], ['العائد المركب', '/compound-interest-calculator']]) {
    await expect(main.getByRole('link', { name, exact: true })).toHaveAttribute('href', href);
  }
  // The page was rebuilt because it said too much; keep the visible copy short.
  const words = (await page.locator('.landing-page').innerText()).split(/\s+/).filter(Boolean).length;
  expect(words).toBeLessThan(80);
  // Pricing is currently intentionally disabled by temporary-product-flags.css.
  await expect(page.locator('#pricing')).toBeHidden();
  await expect(page.locator('a[href="/#pricing"]')).toBeHidden();
  // Phones hide the header login link, so the hero has to offer it.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(main.getByRole('link', { name: 'تسجيل الدخول', exact: true })).toBeVisible();
});

test('public FAQ opens from the home footer and answers on click', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('sfm_lang', 'ar'));
  await page.goto('/');
  await page.getByRole('link', { name: 'الأسئلة الشائعة', exact: true }).click();
  await expect(page).toHaveURL(/\/faq$/);
  await expect(page.getByRole('heading', { level: 1, name: 'الأسئلة الشائعة' })).toBeVisible();
  const answer = page.getByText('حاسبة الزكاة العامة متاحة بدون تسجيل دخول', { exact: false });
  await expect(answer).toBeHidden();
  await page.getByText('هل حاسبة الزكاة تحتاج تسجيل؟', { exact: true }).click();
  await expect(answer).toBeVisible();
});
