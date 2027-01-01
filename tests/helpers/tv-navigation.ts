import { expect, type Page } from '@playwright/test';
import { TV_NEWS_GROUPS } from '../../src/lib/markets-tv/newsReceiver';

export type TvTestDestination = 'hall' | 'allStocks' | 'strips' | 'world' | 'kuwait' | 'news' | 'sessions' | 'watchlist' | 'investments' | 'gulf' | 'assets' | 'crypto' | 'brief' | 'map';

async function waitForTvRoot(page: Page) {
  // Next's streamed response can briefly include a hidden replacement tree.
  // Wait for exactly one root; a persistent duplicate must still fail.
  await expect(page.locator('[data-tv-root]')).toHaveCount(1);
  await expect(page.locator('[data-tv-root]')).toBeVisible();
}

export async function waitForTvIntro(page: Page) {
  await expect.poll(() => page.evaluate(() => Boolean(sessionStorage.getItem('sfm-tv-welcome-shown')))).toBe(true);
  const intro = page.locator('.sfm-startup');
  await expect(intro.getByRole('button', { name: /^(تخطي|Skip|Passer)$/ })).toHaveCount(0);
  await expect(intro).not.toBeVisible();
}

/** Saved credentials remain idle until the viewer explicitly chooses an account. */
export async function selectTvProfile(page: Page, index: number) {
  await waitForTvIntro(page);
  const picker = page.locator('.tv-account-picker');
  await expect(picker).toBeVisible();
  await picker.locator(`[data-tv-focus-key="account-${index}"]`).click();
  await expect(picker).toHaveCount(0);
  await expect(page.locator('.tv-side-menu')).toBeVisible();
}

/** Open the same labelled side menu available to a TV remote or touch user. */
export async function openTvMenu(page: Page) {
  await waitForTvRoot(page);
  await waitForTvIntro(page);
  const menu = page.locator('.tv-side-menu');
  if (!await menu.isVisible()) await page.locator('[data-tv-focus-key="menu-toggle"]').click();
  await expect(menu).toBeVisible();
  return menu;
}

export async function closeTvMenu(page: Page) {
  await waitForTvRoot(page);
  await waitForTvIntro(page);
  const close = page.locator('[data-tv-focus-key="menu-close"]');
  // A press on the server's markup, before React answers it, is lost. A viewer would press again.
  await expect(async () => {
    if (await close.isVisible()) await close.click({ timeout: 2_000 });
    await expect(page.locator('.tv-side-menu')).not.toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
  // A TV has no pointer; leaving it over the content would read as hovering a row.
  await page.mouse.move(0, 0);
}

/** Secondary display tools remain labelled in a bounded global dialog. */
export async function openTvHeaderActions(page: Page) {
  const tools = page.locator('#tv-tools-dialog');
  if (!await tools.isVisible()) {
    await openTvMenu(page);
    await page.locator('[data-tv-focus-key="settings"]').click();
    await page.locator('[data-tv-focus-key="settings-tab-display"]').click();
    await page.locator('[data-tv-focus-key="settings-tools"]').click();
  }
  await expect(tools).toBeVisible();
  return tools;
}

export async function closeTvHeaderActions(page: Page) {
  if (await page.locator('#tv-tools-dialog').isVisible()) {
    await page.keyboard.press('Escape');
    await expect(page.locator('#tv-tools-dialog')).toHaveCount(0);
    await expect(page.locator('[data-tv-focus-key="menu-toggle"]')).toBeFocused();
  }
}

/** News channels sit one level down, inside their topic group. */
export async function openTvNewsGroup(page: Page, channel: string) {
  const group = TV_NEWS_GROUPS.find(({ channels }) => channels.some(item => item === channel));
  if (group) await page.locator(`[data-tv-focus-key="group:${group.id}"]`).click();
}

export async function chooseTvDestination(page: Page, destination: string) {
  await openTvMenu(page);
  await openTvNewsGroup(page, destination);
  await page.locator(`[data-tv-focus-key="menu:${destination}"]`).click();
  await expect(page.locator('.tv-side-menu')).not.toBeVisible();
  await expect(page.locator('#tv-tools-dialog')).toHaveCount(0);
}

export async function chooseTvBroadcast(page: Page, channel: string) {
  const numberedChannels: Record<string, string> = { allStocks: '1', kuwait: '3', sessions: '4', investments: '5' };
  const receiverNumber = numberedChannels[channel];
  if (receiverNumber) {
    await closeTvMenu(page);
    await page.keyboard.press(receiverNumber);
    await expect(page.locator('[data-tv-root]')).toHaveAttribute('data-tv-view', channel);
    return;
  }
  if (!await page.locator('[data-tv-focus-key="news-topics"]').isVisible()) await chooseTvDestination(page, 'news');
  await page.locator('[data-tv-focus-key="news-topics"]').click();
  await page.locator(`[data-tv-focus-key="topic:${channel}"]`).click();
  await expect(page.locator('.tv-side-menu')).toHaveCount(0);
  await expect(page.locator('[data-tv-dialog]')).toHaveCount(0);
  await expect(page.locator('[data-tv-root]')).toHaveAttribute('data-tv-view', channel);
}
