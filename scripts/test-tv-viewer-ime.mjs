// Run only on an isolated Android TV emulator with the QA preview APK installed.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _android, expect as baseExpect } from '@playwright/test';

const pkg = 'com.thesfm.marketstv.preview';
const origin = 'https://viewer-ime.invalid';
const artifacts = 'artifacts/tv-viewer-ime';
const expect = baseExpect.configure({ timeout: 15000 });
const profileKey = 'sfm-markets-tv-profiles-v1';
const viewers = ['First viewer', 'Second viewer'];
const alias = 'Room2';
const textOptions = { encoding: 'utf8', timeout: 20000, maxBuffer: 8 * 1024 * 1024 };

const attached = execFileSync('adb', ['devices'], textOptions).trim().split(/\r?\n/).slice(1);
assert.equal(attached.length, 1, 'Connect exactly one isolated Android TV emulator');
const [serial, state] = attached[0].trim().split(/\s+/);
assert.match(serial, /^emulator-\d+$/);
assert.equal(state, 'device');
const adb = (...args) => execFileSync('adb', ['-s', serial, ...args], textOptions).trim();
const shell = (...args) => adb('shell', ...args);
const press = key => shell('input', 'keyevent', `KEYCODE_${key}`);
const focus = page => page.evaluate(() => document.activeElement?.getAttribute('data-tv-focus-key'));
const control = (page, key) => page.locator(`[data-tv-focus-key="${key}"]`);

function verifyTestBuild() {
  assert.ok([shell('getprop', 'ro.kernel.qemu'), shell('getprop', 'ro.boot.qemu')].includes('1'));
  assert.match(shell('pm', 'list', 'features'), /feature:android\.software\.leanback\b/);
  assert.match(shell('run-as', pkg, 'id'), /uid=\d+/, 'Preview package must be debuggable');
  const installed = shell('pm', 'path', pkg).match(/^package:(\/[^\n]+\/base\.apk)$/m);
  assert.ok(installed, 'The preview APK must be installed');
  const dir = mkdtempSync(join(tmpdir(), 'tv-ime-apk-'));
  try {
    const apk = join(dir, 'base.apk');
    adb('pull', installed[1], apk);
    const config = execFileSync('unzip', ['-p', apk, 'assets/configuration.js'], textOptions);
    assert.ok(config.startsWith(`window.SFM_TV_ORIGIN = ${JSON.stringify(origin)};\n`),
      'Rebuild the APK with the isolated viewer IME test origin before launching it');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function launch(device) {
  shell('am', 'start', '-W', '-n', `${pkg}/com.thesfm.marketstv.MainActivity`);
  const webview = await device.webView({ pkg }, { timeout: 30000 });
  const page = await webview.page();
  await expect(page).toHaveURL('https://appassets.androidplatform.net/assets/index.html');
  await expect.poll(() => page.evaluate(() => window.SFM_TV_ORIGIN)).toBe(origin);
  return page;
}

// Check Android's input-method service and window manager. A focused DOM input
// or a JavaScript keyboard event alone cannot satisfy this assertion.
function keyboardState() {
  const method = shell('dumpsys', 'input_method');
  const windows = shell('dumpsys', 'window', 'windows');
  const imeWindow = windows.split(/(?=^\s*Window #\d+ Window\{)/m)
    .find(block => /^\s*Window #\d+ Window\{[^}\n]*\bInputMethod\}/.test(block));
  const vis = method.match(/\bmImeWindowVis=(0x[\da-f]+|\d+)/i);
  return {
    inputShown: /\bmInputShown=true\b/.test(method),
    windowVisible: Boolean(Number(vis?.[1]) & 2) || /\bisVisible=true\b|\bSurface: shown=true\b/.test(imeWindow ?? ''),
  };
}

function screenshot(filename) {
  const png = execFileSync('adb', ['-s', serial, 'exec-out', 'screencap', '-p'], { timeout: 15000, maxBuffer: 16 * 1024 * 1024 });
  writeFileSync(join(artifacts, filename), png);
}

async function openAccountActions(page) {
  await expect(page.locator('.tv-side-menu [aria-current=page]')).toBeFocused();
  const limit = await page.locator('.tv-side-menu button').count();
  for (let i = 0; i < limit; i++) {
    const previous = await focus(page);
    if (previous === 'account') break;
    press('DPAD_DOWN');
    await expect.poll(() => focus(page)).not.toBe(previous);
  }
  await expect(control(page, 'account')).toBeFocused();
  press('DPAD_CENTER');
  await expect(control(page, 'my-account')).toBeFocused();
}

async function checkViewer(device) {
  let page = await launch(device);
  await page.evaluate(({ profileKey, viewers }) => {
    const existing = JSON.parse(localStorage.getItem(profileKey) || '[]');
    if (existing.length || localStorage.getItem('sfm-markets-tv-device-v1')) {
      throw new Error('Use a fresh preview app on the test emulator');
    }
    const profiles = viewers.map((name, index) => ({ name, token: ['a', 'b'][index].repeat(64) }));
    localStorage.setItem(profileKey, JSON.stringify(profiles));
    localStorage.setItem('sfm-markets-tv-settings-v1', JSON.stringify({ language: 'en', autoRotate: false, ticker: false }));
    sessionStorage.setItem('sfm-tv-welcome-shown', '1');
  }, { profileKey, viewers });
  await page.reload();
  await expect(control(page, 'account-0')).toBeFocused();
  press('DPAD_CENTER');
  await openAccountActions(page);
  press('DPAD_CENTER');
  await expect(control(page, 'account-profile')).toBeFocused();
  press('DPAD_UP');
  await expect(control(page, 'edit-viewer-name')).toBeFocused();
  await expect.poll(keyboardState).toEqual({ inputShown: false, windowVisible: false });
  press('DPAD_CENTER');
  const input = control(page, 'viewer-name');
  await expect(input).toBeFocused();
  await expect.poll(keyboardState, { message: 'Android must show its IME after remote OK' })
    .toEqual({ inputShown: true, windowVisible: true });
  screenshot('keyboard-visible.png');

  // adb input text injects ASCII hardware key events. Locale layouts on a
  // vendor remote are covered by the separate physical TV acceptance steps.
  shell('input', 'text', alias);
  await expect(input).toHaveValue(alias);
  press('BACK');
  await expect.poll(keyboardState).toEqual({ inputShown: false, windowVisible: false });
  const save = control(page, 'save-viewer-name');
  await expect(save).toBeEnabled();
  if (await focus(page) === 'account-profile') {
    press('DPAD_UP');
    await expect(control(page, 'edit-viewer-name')).toBeFocused();
  }
  if (await focus(page) !== 'save-viewer-name') press('DPAD_DOWN');
  await expect(save).toBeFocused();
  press('DPAD_CENTER');
  await expect(page.locator('.tv-viewer-name [role=status]')).toHaveText('Name saved');

  press('BACK');
  await expect(control(page, 'menu-toggle')).toBeFocused();
  press('DPAD_CENTER');
  await openAccountActions(page);
  press('DPAD_DOWN');
  await expect(control(page, 'switch-account')).toBeFocused();
  press('DPAD_CENTER');
  const labels = '.tv-account-picker .tv-account-identity > bdi';
  await expect(page.locator(labels)).toHaveText([alias, viewers[1]]);
  shell('am', 'force-stop', pkg);
  await expect.poll(() => device.webViews().filter(view => view.pkg() === pkg).length).toBe(0);
  page = await launch(device);
  await expect(page.locator(labels)).toHaveText([alias, viewers[1]]);
  await expect(page.locator('.sfm-startup')).toHaveCount(0);
  screenshot('picker-after-restart.png');
  console.log('Android TV emulator passed remote activation, visible system keyboard, Android text events, explicit save and cold restart.');
}

verifyTestBuild();
mkdirSync(artifacts, { recursive: true });
const [device] = await _android.devices({ omitDriverInstall: true });
assert.equal(device?.serial(), serial);
try {
  await checkViewer(device);
} finally {
  await device.close();
}
