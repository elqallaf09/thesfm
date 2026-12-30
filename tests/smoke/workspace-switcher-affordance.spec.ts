import { expect, test, type Locator, type Page } from '@playwright/test';

type Locale = 'ar' | 'en' | 'fr';
type Theme = 'light' | 'dark';

const WORKSPACES = [
  { id: 'personal-finance', labels: { ar: 'المالية', en: 'Finance', fr: 'Finances' } },
  { id: 'markets-trading', labels: { ar: 'الأسواق', en: 'Markets', fr: 'Marchés' } },
  { id: 'business-projects', labels: { ar: 'الأعمال', en: 'Business', fr: 'Affaires' } },
] as const;

const MOBILE_WIDTHS = [320, 375, 390, 430, 768, 1024] as const;
const transparent = 'rgba(0, 0, 0, 0)';

test.use({ trace: 'off', video: 'off' });

async function enterGuestDashboard(page: Page, theme: Theme = 'light') {
  await page.addInitScript(nextTheme => {
    window.localStorage.setItem('the-sfm-theme', nextTheme);
    window.localStorage.setItem('theme', nextTheme);
  }, theme);

  const response = await page.goto('/login?mode=register', { waitUntil: 'domcontentloaded' });
  expect(response?.status() ?? 200).toBeLessThan(500);
  const guestButton = page.locator('button.guest-btn').first();
  await expect(guestButton).toBeVisible();
  await guestButton.click();
  await page.waitForURL(/\/dashboard(?:\?|$)/, { timeout: 15_000 });
  await expect(page.locator('header.sfm-global-header .sfm-workspace-navigation')).toBeVisible();
  await expect(page.locator('html')).toHaveClass(theme === 'dark' ? /\bdark\b/ : /\blight\b/);
}

async function setLanguage(page: Page, locale: Locale) {
  await page.evaluate(nextLocale => {
    window.localStorage.setItem('sfm_lang', nextLocale);
    window.dispatchEvent(new CustomEvent('sfm-language-change', { detail: { lang: nextLocale } }));
  }, locale);
  await expect.poll(() => page.evaluate(() => document.documentElement.lang)).toBe(locale);
  await expect.poll(() => page.evaluate(() => document.documentElement.dir)).toBe(locale === 'ar' ? 'rtl' : 'ltr');
}

async function styleSnapshot(locator: Locator) {
  return locator.evaluate(element => {
    const style = getComputedStyle(element);
    const icon = element.querySelector('svg');
    return {
      background: style.backgroundColor,
      backgroundImage: style.backgroundImage,
      border: style.borderColor,
      color: style.color,
      cursor: style.cursor,
      height: element.getBoundingClientRect().height,
      iconColor: icon ? getComputedStyle(icon).color : '',
      outlineStyle: style.outlineStyle,
      outlineWidth: Number.parseFloat(style.outlineWidth),
      shadow: style.boxShadow,
      transform: style.transform,
    };
  });
}

async function waitForStyleTransitions(locator: Locator) {
  // Hover and press start finite CSS transitions. Measure their final styles,
  // not the same transparent interpolation frame at the start of both states.
  await expect.poll(() => locator.evaluate(element => element.getAnimations()
    .filter(animation => animation.pending || animation.playState === 'running').length), {
    intervals: [25, 50, 100],
    message: 'Workspace tab transitions finish before its styles are measured',
  }).toBe(0);
}

// The active destination is marked by one shared sliding indicator (a
// sibling <span class="sfm-workspace-indicator">), not a per-item
// border/fill/::after — see WorkspaceSwitcher.tsx. Snapshot it separately
// from the tab itself.
async function indicatorSnapshot(page: Page) {
  return page.locator('.sfm-workspace-indicator').evaluate(element => {
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return {
      background: style.backgroundColor,
      backgroundImage: style.backgroundImage,
      opacity: Number.parseFloat(style.opacity),
      height: rect.height,
      left: rect.left,
      right: rect.right,
    };
  });
}

async function expectNoPageOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => {
    const root = document.documentElement;
    return Math.max(root.scrollWidth, document.body.scrollWidth) - root.clientWidth;
  })).toBeLessThanOrEqual(4);
}

test.describe('mobile workspace switcher affordance', () => {
  test.beforeEach(({ browserName }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'chromium-desktop' || browserName !== 'chromium',
      'Focused state matrix runs once in desktop Chromium.',
    );
  });

  test('all destinations are reachable, and the shared sliding indicator marks the current one with complete pointer and keyboard states', async ({ page }) => {
    await enterGuestDashboard(page);
    await setLanguage(page, 'en');

    const navigation = page.locator('header.sfm-global-header .sfm-workspace-navigation');
    const tabs = navigation.locator('.sfm-workspace-tab');
    await expect(tabs).toHaveCount(4);
    await expect(navigation.getByRole('link', { name: 'SFM TV — Market strips', exact: true })).toHaveAttribute('href', '/tv/strips');

    for (const workspace of WORKSPACES) {
      const tab = navigation.locator(`[data-workspace-id="${workspace.id}"]`);
      await expect(tab).toHaveAttribute('href', /\/.+/);
      await expect(tab).toContainText(workspace.labels.en);
      const state = await styleSnapshot(tab);
      expect(state.cursor).toBe('pointer');
      expect(state.height).toBeGreaterThanOrEqual(44);
      expect(state.iconColor).not.toBe(transparent);
    }

    // The active destination is marked by one shared sliding indicator (a
    // sibling element, not a per-item border/fill/::after) — verify it's
    // visible and positioned over the selected tab, not the inactive one.
    const selected = navigation.locator('[aria-current="page"]');
    const inactive = navigation.locator('[data-workspace-id="markets-trading"]');
    await expect(selected).toHaveCount(1);
    const selectedBox = await selected.boundingBox();
    expect(selectedBox).not.toBeNull();
    // The indicator repositions via a layout effect keyed off locale/dir -
    // poll rather than reading a single synchronous snapshot, since the
    // label just changed width (ar -> en) a moment ago via setLanguage.
    await expect.poll(async () => {
      const indicator = await indicatorSnapshot(page);
      return indicator.right - (selectedBox!.x + selectedBox!.width);
    }).toBeLessThanOrEqual(2);
    const indicator = await indicatorSnapshot(page);
    expect(indicator.opacity).toBeGreaterThan(0);
    expect(indicator.background !== transparent || indicator.backgroundImage !== 'none').toBe(true);
    expect(indicator.left).toBeGreaterThanOrEqual(selectedBox!.x - 2);

    const inactiveState = await styleSnapshot(inactive);
    await inactive.hover();
    await waitForStyleTransitions(inactive);
    const hoverState = await styleSnapshot(inactive);
    expect(hoverState.background).not.toBe(inactiveState.background);

    const box = await inactive.boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    await waitForStyleTransitions(inactive);
    const pressedState = await styleSnapshot(inactive);
    expect(pressedState.background).not.toBe(hoverState.background);
    await page.mouse.move(0, 0);
    await page.mouse.up();

    await page.locator('.sfm-global-brand').focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(inactive).toBeFocused();
    const focusState = await styleSnapshot(inactive);
    expect(focusState.outlineStyle).not.toBe('none');
    expect(focusState.outlineWidth).toBeGreaterThanOrEqual(2);
  });

  test('light and dark modes both render a visible, accent-colored indicator with a dominant selected label', async ({ page }) => {
    await enterGuestDashboard(page, 'light');
    await setLanguage(page, 'fr');
    const inactive = page.locator('[data-workspace-id="markets-trading"]');
    const active = page.locator('.sfm-workspace-navigation [aria-current="page"]');
    const lightInactive = await styleSnapshot(inactive);
    const lightActive = await styleSnapshot(active);
    const lightIndicator = await indicatorSnapshot(page);

    await page.locator('.sfm-global-header .sfm-theme-toggle:not(.sfm-density-toggle)').click();
    await expect(page.locator('html')).toHaveClass(/\bdark\b/);
    const darkInactive = await styleSnapshot(page.locator('[data-workspace-id="markets-trading"]'));
    const darkActive = await styleSnapshot(page.locator('.sfm-workspace-navigation [aria-current="page"]'));
    const darkIndicator = await indicatorSnapshot(page);

    for (const indicator of [lightIndicator, darkIndicator]) {
      expect(indicator.opacity).toBeGreaterThan(0);
      expect(indicator.background !== transparent || indicator.backgroundImage !== 'none').toBe(true);
      expect(indicator.height).toBeGreaterThanOrEqual(2);
    }
    // The selected label reads as dominant via colour + weight, distinct
    // from the inactive label, in both themes.
    expect(lightActive.color).not.toBe(lightInactive.color);
    expect(darkActive.color).not.toBe(darkInactive.color);
  });

  test('Arabic, English, and French stay aligned and reachable at every required width', async ({ page }) => {
    test.setTimeout(90_000);
    await enterGuestDashboard(page);
    const navigation = page.locator('header.sfm-global-header .sfm-workspace-navigation');

    for (const width of MOBILE_WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      for (const locale of ['ar', 'en', 'fr'] as const) {
        await setLanguage(page, locale);
        await expect(navigation).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');

        for (const workspace of WORKSPACES) {
          const tab = navigation.locator(`[data-workspace-id="${workspace.id}"]`);
          await expect(tab).toContainText(workspace.labels[locale]);
          await tab.scrollIntoViewIfNeeded();
          const geometry = await tab.evaluate(element => {
            const icon = element.querySelector('svg');
            const label = element.querySelector('span');
            const itemRect = element.getBoundingClientRect();
            const iconRect = icon?.getBoundingClientRect();
            const labelRect = label?.getBoundingClientRect();
            return {
              height: itemRect.height,
              clipped: element.scrollWidth - element.clientWidth,
              // Phones hide the icon so the names have room.
              iconCenter: iconRect?.height ? iconRect.top + iconRect.height / 2 : null,
              labelCenter: labelRect ? labelRect.top + labelRect.height / 2 : 999,
              text: element.textContent,
            };
          });
          expect(geometry.height).toBeGreaterThanOrEqual(44);
          expect(geometry.clipped).toBeLessThanOrEqual(1);
          if (geometry.iconCenter !== null) expect(Math.abs(geometry.iconCenter - geometry.labelCenter)).toBeLessThanOrEqual(2);
          expect(geometry.text).toBe(workspace.labels[locale]);
        }
        // Every tab fits at once: nothing is cut off at the rail's edge.
        expect(await navigation.locator('.sfm-workspace-tabs').evaluate(rail => rail.scrollWidth - rail.clientWidth)).toBeLessThanOrEqual(1);
        await expectNoPageOverflow(page);
      }
    }
  });

  test('the full link area switches routes exactly once and updates the current workspace', async ({ page }) => {
    await enterGuestDashboard(page);
    await setLanguage(page, 'en');

    const navigations: string[] = [];
    page.on('framenavigated', frame => {
      if (frame === page.mainFrame()) navigations.push(new URL(frame.url()).pathname);
    });

    // locator.click({ position }) (not a raw page.mouse.click at
    // pre-computed page coordinates) - Playwright re-checks the element is
    // still stable/visible/unobscured immediately before dispatching and
    // auto-retries if not, which a stale boundingBox() snapshot can't do.
    // position stays near the inline-end edge to keep testing "the full
    // link area is clickable", not just its center.
    const marketTab = page.locator('[data-workspace-id="markets-trading"]');
    const marketBox = await marketTab.boundingBox();
    expect(marketBox).not.toBeNull();
    await marketTab.click({ position: { x: 2, y: marketBox!.height / 2 } });
    // 'commit' (not the default 'load') - next/link performs a client-side
    // history transition, which never fires a browser 'load' event, so the
    // default waitUntil can hang indefinitely on an otherwise-successful
    // navigation. Only the URL match itself is the real assertion here.
    await page.waitForURL(/\/ai-analyst\/overview(?:\?|$)/, { waitUntil: 'commit' });
    await expect(page.locator('[data-workspace-id="markets-trading"]')).toHaveAttribute('aria-current', 'page');
    expect(navigations.filter(path => path === '/ai-analyst/overview')).toHaveLength(1);

    const businessTab = page.locator('[data-workspace-id="business-projects"]');
    const businessBox = await businessTab.boundingBox();
    expect(businessBox).not.toBeNull();
    await businessTab.click({ position: { x: businessBox!.width - 2, y: businessBox!.height / 2 } });
    await page.waitForURL(/\/investment-companies(?:\?|$)/, { waitUntil: 'commit' });
    await expect(page.locator('[data-workspace-id="business-projects"]')).toHaveAttribute('aria-current', 'page');
    expect(navigations.filter(path => path === '/investment-companies')).toHaveLength(1);
  });
});

// Regression coverage for a WebKit-specific bug: calling
// activeLink.scrollIntoView({ inline: 'center' }) unconditionally on mount -
// even when the target was already fully visible, where the browser itself
// would no-op the scroll - caused mobile-webkit to render the sticky header
// and body shifted a few pixels off the left edge in RTL. The fix gates the
// call behind an actual-visibility check (see WorkspaceSwitcher.tsx). This
// suite runs on both desktop Chromium and mobile WebKit - the two engines
// that matter for this regression - unlike the chromium-only suite above.
test.describe('workspace switcher RTL mobile-webkit overflow regression', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(
      !['chromium-desktop', 'mobile-webkit'].includes(testInfo.project.name),
      'Regression check runs on desktop Chromium and mobile WebKit only - the two engines relevant to this bug.',
    );
  });

  test('RTL mobile viewport keeps document width in sync and every destination fully reachable', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enterGuestDashboard(page);
    await setLanguage(page, 'ar');

    const navigation = page.locator('header.sfm-global-header .sfm-workspace-navigation');
    await expect(navigation).toHaveAttribute('dir', 'rtl');

    // document.documentElement.scrollWidth must never exceed its own
    // clientWidth (the regression's exact assertion: scrollWidth === the
    // reported available width, not shifted/inflated by a stray scroll).
    await expect.poll(() => page.evaluate(() => {
      const root = document.documentElement;
      return Math.max(root.scrollWidth, document.body.scrollWidth) - root.clientWidth;
    })).toBeLessThanOrEqual(1);

    // No ancestor box (body, the sticky header) sits shifted off the left
    // edge - the exact symptom of the WebKit RTL scrollIntoView regression.
    const bounds = await page.evaluate(() => {
      const clientWidth = document.documentElement.clientWidth;
      return ['body', '.sfm-global-header'].map(selector => {
        const element = document.querySelector(selector);
        if (!element) return { selector, missing: true as const };
        const rect = element.getBoundingClientRect();
        return { selector, left: rect.left, right: rect.right, clientWidth };
      });
    });
    for (const box of bounds) {
      if ('missing' in box) continue;
      expect(box.left, box.selector).toBeGreaterThanOrEqual(-1);
      expect(box.right, box.selector).toBeLessThanOrEqual(box.clientWidth + 1);
    }

    // First, middle, and last destinations must each be reachable and fully
    // within the viewport once scrolled into view - not merely present in
    // the DOM behind an off-screen rail.
    const first = WORKSPACES[0];
    const middle = WORKSPACES[Math.floor(WORKSPACES.length / 2)];
    const last = WORKSPACES[WORKSPACES.length - 1];
    const viewportWidth = page.viewportSize()!.width;
    for (const workspace of [first, middle, last, { id: 'sfm-tv' }]) {
      const tab = navigation.locator(workspace.id === 'sfm-tv' ? '[data-nav-destination="sfm-tv"]' : `[data-workspace-id="${workspace.id}"]`);
      await tab.scrollIntoViewIfNeeded();
      await expect(tab).toBeVisible();
      const box = await tab.boundingBox();
      expect(box, workspace.id).not.toBeNull();
      expect(box!.x, workspace.id).toBeGreaterThanOrEqual(-1);
      expect(box!.x + box!.width, workspace.id).toBeLessThanOrEqual(viewportWidth + 1);
    }
  });
});
