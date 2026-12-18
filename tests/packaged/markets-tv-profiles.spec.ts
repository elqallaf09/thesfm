import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { focusTvMenuAction } from '../helpers/tv-menu-layout';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { chooseTvDestination, openAndroidTvPackage, openTvMenu } from './packageHarness';
import type { TvLanguage } from '../../src/lib/markets-tv/types';

// Isolated account fixtures only; credentials and holdings never enter app fallbacks.
const tokens = ['a'.repeat(64), 'b'.repeat(64)];
const names = ['First household', 'Second household'];
const holdings = ['Private account Alpha holding', 'Private account Beta holding'];
const instant = '2026-11-19T10:00:00Z';
const pickerCopy = {
  ar: { title: 'من يشاهد الآن؟', guest: 'المشاهدة كضيف', add: 'إضافة حساب' },
  en: { title: 'Who is watching?', guest: 'Watch as guest', add: 'Add account' },
  fr: { title: 'Qui regarde ?', guest: 'Regarder en invité', add: 'Ajouter un compte' },
};
type ObservedRequest = { path: string; url: string; token?: string; body: string; referrer: string };

async function fixture(page: Page, language: TvLanguage, profileCount = tokens.length) {
  await page.clock.install({ time: new Date(instant) });
  await page.addInitScript(({ language, tokens, names }) => {
    sessionStorage.setItem('sfm-tv-welcome-shown', '1');
    if (localStorage.getItem('sfm-markets-tv-profiles-v1')) return;
    localStorage.setItem('sfm-markets-tv-profiles-v1', JSON.stringify(tokens.map((token, index) => ({ token, name: names[index] }))));
    localStorage.setItem('sfm-markets-tv-device-v1', tokens[0]);
    localStorage.setItem('sfm-markets-tv-settings-v1', JSON.stringify({ language, theme: 'dark', displayMode: 'viewing', broadcastChannel: 'investments', autoRotate: false, sessionAutoRotate: false, ticker: false }));
  }, { language, tokens: tokens.slice(0, profileCount), names });
  const requests: ObservedRequest[] = [], messages: string[] = [], errors: string[] = [];
  page.on('request', request => requests.push({ path: new URL(request.url()).pathname, url: request.url(),
    token: request.headers()['x-sfm-tv-token'], body: request.postData() || '', referrer: request.headers().referer || '' }));
  page.on('console', message => messages.push(message.text()));
  page.on('pageerror', error => { messages.push(error.message); errors.push(error.message); });
  await page.route('**/api/**', route => {
    const request = route.request(), url = new URL(request.url());
    const account = tokens.indexOf(request.headers()['x-sfm-tv-token']);
    if (url.pathname === '/api/tv/device' || url.pathname === '/api/tv/portfolio') {
      if (account < 0) return route.fulfill({ status: 401, json: { code: 'UNAUTHORIZED' } });
      if (url.pathname === '/api/tv/device') return route.fulfill({ json: {
        device: { id: `test-device-${account}`, name: names[account], settings: { language, theme: 'dark', displayMode: 'viewing', broadcastChannel: 'investments', autoRotate: false, sessionAutoRotate: false, ticker: false } }, symbols: [], alerts: [],
      } });
      const amount = account === 0 ? 11111.01 : 22222.02;
      return route.fulfill({ json: { currency: 'USD', generatedAt: instant, total: 1, totalValue: amount, totalCost: 1000, valueCoverage: 1, costCoverage: 1,
        positions: [{ id: `private-position-${account}`, name: holdings[account], symbol: '', assetClass: 'funds', quantity: 1,
          value: { amount, currency: 'USD' }, baseValue: amount, baseCost: 1000, platform: 'QA', source: 'Recorded test source', valuedAt: instant, freshness: 'recorded' }],
        allocation: [{ assetClass: 'funds', amount, count: 1 }],
      } });
    }
    return route.fulfill({ json: { markets: [], quotes: [], summary: [], items: [], stories: [], points: [], total: 0, available: 0, generatedAt: instant } });
  });
  await openAndroidTvPackage(page, { keepMenu: true });
  return { requests, messages, errors };
}

async function expectNoRenderedCredentials(page: Page) {
  const rendered = `${page.url()}\n${await page.content()}`;
  for (const token of tokens) expect(rendered).not.toContain(token);
}

for (const language of ['ar', 'en', 'fr'] as const) {
  test(`profiles ${language}: explicit account choice, isolated holdings, guest access and no credential leaks`, async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 540 });
    const { requests, messages, errors } = await fixture(page, language);
    const privateRequests = () => requests.filter(request => ['/api/tv/device', '/api/tv/portfolio'].includes(request.path));
    const picker = page.locator('.tv-account-picker');
    await expect(picker).toBeVisible();
    await expect(picker.getByRole('heading')).toHaveText(pickerCopy[language].title);
    await expect(picker.locator('[data-tv-focus-key=account-guest]')).toHaveText(pickerCopy[language].guest);
    await expect(picker.locator('[data-tv-focus-key=account-add]')).toHaveText(pickerCopy[language].add);
    await expect(picker.locator('.tv-account-list button > span > bdi')).toHaveText(names);
    await expect(picker.locator('[data-tv-focus-key=account-0]')).toBeFocused();
    for (const [width, height] of [[960, 540], [390, 844], [1920, 1080]]) {
      await page.setViewportSize({ width, height });
      await expect(picker).toBeInViewport({ ratio: 1 });
      for (const control of await picker.locator('button').all()) await expect(control).toBeInViewport({ ratio: 1 });
      expect(await picker.evaluate(element => element.scrollWidth <= element.clientWidth + 1 && element.scrollHeight <= element.clientHeight + 1)).toBe(true);
    }
    // Back and channel shortcuts cannot silently select the saved legacy token.
    await page.keyboard.press('Escape');
    await page.keyboard.press('2');
    await page.clock.fastForward(61_000);
    await expect(picker).toBeVisible();
    expect(privateRequests()).toEqual([]);
    await expectNoRenderedCredentials(page);

    await picker.locator('[data-tv-focus-key=account-0]').press('Enter');
    await expect(picker).toHaveCount(0);
    await chooseTvDestination(page, 'investments');
    await expect(page.locator('.tv-portfolio-position')).toContainText(holdings[0]);
    await expect(page.locator('.tv-portfolio-metrics article').first()).toContainText('11,111.01');
    expect(privateRequests().length).toBeGreaterThan(0);
    expect(privateRequests().every(request => request.token === tokens[0])).toBe(true);
    await expectNoRenderedCredentials(page);

    await openTvMenu(page);
    await page.locator('[data-tv-focus-key=account]').click();
    await page.locator('[data-tv-focus-key=switch-account]').click();
    await expect(picker).toBeVisible();
    await expect(page.locator('.tv-portfolio-position')).toHaveCount(0);
    for (const holding of holdings) await expect(page.locator('[data-tv-root]')).not.toContainText(holding);
    const beforeSecondChoice = privateRequests().length;
    await page.clock.fastForward(61_000);
    expect(privateRequests()).toHaveLength(beforeSecondChoice);
    await picker.locator('[data-tv-focus-key=account-1]').press('Enter');
    await chooseTvDestination(page, 'investments');
    await expect(page.locator('.tv-portfolio-position')).toContainText(holdings[1]);
    await expect(page.locator('.tv-portfolio-metrics article').first()).toContainText('22,222.02');
    await expect(page.locator('[data-tv-root]')).not.toContainText(holdings[0]);
    const secondRequests = privateRequests().slice(beforeSecondChoice);
    expect(secondRequests.length).toBeGreaterThan(0);
    expect(secondRequests.every(request => request.token === tokens[1])).toBe(true);
    await expectNoRenderedCredentials(page);

    await openTvMenu(page);
    await page.locator('[data-tv-focus-key=account]').click();
    await page.locator('[data-tv-focus-key=switch-account]').click();
    await expect(picker).toBeVisible();
    await picker.locator('[data-tv-focus-key=account-guest]').press('Enter');
    await expect(picker).toHaveCount(0);
    await chooseTvDestination(page, 'investments');
    await expect(page.locator('.tv-portfolio-gate')).toBeVisible();
    await expect(page.locator('.tv-portfolio-position')).toHaveCount(0);
    const beforeGuestRefresh = privateRequests().length;
    await page.clock.fastForward(90_000);
    expect(privateRequests()).toHaveLength(beforeGuestRefresh);
    expect(await page.evaluate(() => localStorage.getItem('sfm-markets-tv-device-v1'))).toBeNull();
    const stored = await page.evaluate(() => ({ local: JSON.stringify(localStorage), session: JSON.stringify(sessionStorage) }));
    for (const holding of holdings) {
      await expect(page.locator('[data-tv-root]')).not.toContainText(holding);
      expect(stored.local + stored.session).not.toContain(holding);
    }

    // Guest viewing retains saved account choices but never restores access on reload.
    await page.reload();
    await expect(picker).toBeVisible();
    await expect(picker.locator('.tv-account-list button > span > bdi')).toHaveText(names);
    await page.clock.fastForward(61_000);
    expect(privateRequests()).toHaveLength(beforeGuestRefresh);
    await expectNoRenderedCredentials(page);
    for (const token of tokens) {
      expect(messages.join('\n')).not.toContain(token);
      expect(requests.map(request => request.url + request.body + request.referrer).join('\n')).not.toContain(token);
    }
    expect(requests.filter(request => !['/api/tv/device', '/api/tv/portfolio'].includes(request.path)).every(request => !request.token)).toBe(true);
    expect(errors).toEqual([]);
  });
}

test('single profile fills its row and offers both alternatives by remote', async ({ page }) => {
  await page.setViewportSize({ width: 1067, height: 1470 });
  await fixture(page, 'ar', 1);
  const picker = page.getByRole('dialog', { name: pickerCopy.ar.title });
  const profile = picker.locator('[data-tv-focus-key=account-0]');
  await expect(profile).toBeFocused();
  await expect.poll(() => picker.locator('.tv-account-photo').evaluate(photo => (photo as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  for (const [width, height] of [[1067, 1470], [960, 540]]) {
    await page.setViewportSize({ width, height });
    const list = await picker.locator('nav').boundingBox();
    const tile = await profile.boundingBox();
    expect(tile!.width).toBeGreaterThan(list!.width * 0.9);
    for (const control of await picker.getByRole('button').all()) await expect(control).toBeInViewport({ ratio: 1 });
  }
  await page.keyboard.press('ArrowDown');
  await expect(picker.locator('.tv-account-actions button:focus')).toHaveCount(1);
  const guest = picker.getByRole('button', { name: pickerCopy.ar.guest });
  const add = picker.getByRole('button', { name: pickerCopy.ar.add });
  if (await guest.evaluate(el => el === document.activeElement)) await page.keyboard.press('ArrowLeft');
  await expect(add).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(guest).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(picker).toHaveCount(0);
});

const renameCases = {
  ar: { label: 'اسم المشاهد على هذا الجهاز', save: 'حفظ الاسم', saved: 'تم حفظ الاسم', alias: 'محمد القلّاف' },
  en: { label: 'Viewer name on this device', save: 'Save name', saved: 'Name saved', alias: 'Alex Morgan 2' },
  fr: { label: 'Nom du spectateur sur cet appareil', save: 'Enregistrer le nom', saved: 'Nom enregistré', alias: 'Élodie Noël' },
};

async function openAccountActionsWithRemote(page: Page) {
  await expect(page.locator('.tv-side-menu [aria-current=page]')).toBeFocused();
  await focusTvMenuAction(page, 'account');
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-tv-focus-key=my-account]')).toBeFocused();
}

for (const language of ['ar', 'en', 'fr'] as const) {
  test(`rename viewer ${language} by remote and keep the alias after a cold browser restart`, async ({ playwright, launchOptions }) => {
    const copy = renameCases[language];
    const directory = await mkdtemp(join(tmpdir(), 'sfm-tv-viewer-'));
    const launch = () => playwright.chromium.launchPersistentContext(directory, {
      ...launchOptions, viewport: { width: 960, height: 540 },
    });
    let context: BrowserContext | undefined;
    try {
      context = await launch();
      const page = await context.newPage();
      const { errors } = await fixture(page, language);
      await expect(page.locator('[data-tv-focus-key=account-0]')).toBeFocused();
      await page.keyboard.press('Enter');
      await openAccountActionsWithRemote(page);
      await page.keyboard.press('Enter');
      await expect(page.locator('[data-tv-focus-key=account-profile]')).toBeFocused();
      await page.keyboard.press('ArrowUp');
      const edit = page.getByRole('button', { name: new RegExp(copy.label) });
      await expect(edit).toBeFocused();
      await expect(edit).toBeInViewport();
      await page.keyboard.press('Enter');
      const input = page.getByRole('textbox', { name: copy.label });
      await expect(input).toBeFocused();
      await expect(input).toHaveAttribute('inputmode', 'text');
      await expect(input).toHaveAttribute('enterkeyhint', 'done');
      await expect(input).toHaveValue('');
      await expect(input).toHaveAttribute('placeholder', names[0]);
      const save = page.getByRole('button', { name: copy.save, exact: true });

      if (language === 'en') {
        await page.keyboard.press('Escape');
        await expect(page.locator('[data-tv-focus-key=account-profile]')).toBeFocused();
        await page.keyboard.press('ArrowUp');
        await expect(edit).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(input).toBeFocused();
      }
      if (language === 'fr') {
        await page.keyboard.type('X');
        await input.dispatchEvent('keydown', { key: 'Unidentified', keyCode: 65385, bubbles: true });
        await expect(edit).toBeFocused();
        await expect(edit).toContainText(names[0]);
        await expect(save).toBeDisabled();
        await page.keyboard.press('Enter');
        await expect(input).toBeFocused();
      }

      // The IME may collapse selections when it opens. Type directly to replace the label.
      await expect(input).toHaveValue('');
      await expect(save).toBeDisabled();
      if (language === 'en') {
        await page.keyboard.type(copy.alias);
      } else {
        // Drive Chromium's composition pipeline without claiming a vendor IME layout.
        const cdp = await context.newCDPSession(page);
        await cdp.send('Input.imeSetComposition', { text: copy.alias, selectionStart: copy.alias.length, selectionEnd: copy.alias.length });
        await input.dispatchEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true });
        await expect(input).toBeFocused();
        await cdp.send('Input.insertText', { text: copy.alias });
        await cdp.detach();
      }
      await expect(input).toHaveValue(copy.alias);
      if (language === 'fr') {
        await input.dispatchEvent('keydown', { key: 'Unidentified', keyCode: 65376, bubbles: true });
      } else {
        await page.keyboard.press(language === 'ar' ? 'Enter' : 'ArrowDown');
      }
      await expect(save).toBeFocused();
      await expect(save).toBeInViewport();
      const storedNames = () => page.evaluate(() => (JSON.parse(localStorage.getItem('sfm-markets-tv-profiles-v1')!) as
        { name: string; alias?: string }[]).map(({ name, alias }) => ({ name, alias: alias ?? null })));
      expect(await storedNames()).toEqual(names.map(name => ({ name, alias: null })));
      await page.keyboard.press('Enter');
      await expect(page.getByRole('status').filter({ hasText: copy.saved })).toBeVisible();
      await expect(edit).toBeFocused();
      expect(await storedNames()).toEqual([{ name: names[0], alias: copy.alias }, { name: names[1], alias: null }]);

      await page.keyboard.press('Escape');
      await expect(page.locator('[data-tv-focus-key=menu-toggle]')).toBeFocused();
      await page.keyboard.press('Enter');
      await openAccountActionsWithRemote(page);
      await page.keyboard.press('ArrowDown');
      await expect(page.locator('[data-tv-focus-key=switch-account]')).toBeFocused();
      await page.keyboard.press('Enter');
      const labels = '.tv-account-picker .tv-account-identity > bdi';
      await expect(page.locator(labels)).toHaveText([copy.alias, names[1]]);
      await expectNoRenderedCredentials(page);
      expect(errors).toEqual([]);
      await context.close();

      // Same on-disk browser profile, fresh browser process, no account fixture or storage replay.
      context = await launch();
      const restarted = await context.newPage();
      await restarted.route('**/api/**', route => route.abort());
      await openAndroidTvPackage(restarted, { keepMenu: true });
      await expect(restarted.locator(labels)).toHaveText([copy.alias, names[1]]);
      await expect(restarted.locator('[data-tv-focus-key=account-0]')).toBeFocused();
      await expectNoRenderedCredentials(restarted);
    } finally {
      await context?.close();
      await rm(directory, { recursive: true, force: true });
    }
  });
}
