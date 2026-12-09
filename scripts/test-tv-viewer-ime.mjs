// Run only on an isolated Android TV emulator with the QA preview APK installed.
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { closeSync, mkdtempSync, mkdirSync, openSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _android, expect as baseExpect } from '@playwright/test';

const pkg = 'com.thesfm.marketstv.preview';
const origin = 'https://viewer-ime.invalid';
const artifacts = 'artifacts/tv-viewer-ime';
const expect = baseExpect.configure({ timeout: 15000 });
const profileKey = 'sfm-markets-tv-profiles-v1';
const viewers = ['First viewer', 'Second viewer'];
const language = process.env.SFM_IME_LANGUAGE || 'en';
const keyboards = {
  en: { rows: ['qwertyuiop'], name: 'Troy', saved: 'Name saved' },
  fr: { rows: ['azertyuiop'], name: 'Aurore', saved: 'Nom enregistré' },
  ar: { rows: ['ضصثقفغعهخحج', 'شسيبلاتنمكط', 'ذءؤرىةوزظد'], name: 'محمد', saved: 'تم حفظ الاسم' },
};
assert.ok(Object.hasOwn(keyboards, language), 'SFM_IME_LANGUAGE must be en, fr or ar');
const keyboard = keyboards[language];
const textOptions = { encoding: 'utf8', timeout: 20000, maxBuffer: 8 * 1024 * 1024 };

const attached = execFileSync('adb', ['devices'], textOptions).trim().split(/\r?\n/).slice(1);
assert.equal(attached.length, 1, 'Connect exactly one isolated Android TV emulator');
const [serial, state] = attached[0].trim().split(/\s+/);
assert.match(serial, /^emulator-\d+$/);
assert.equal(state, 'device');
const adb = (...args) => execFileSync('adb', ['-s', serial, ...args], textOptions).trim();
const shell = (...args) => adb('shell', ...args);
const exec = promisify(execFile);
// Keep CDP responsive while Android waits to finish dispatching a remote key.
const androidShell = (...args) => exec('adb', ['-s', serial, 'shell', ...args], textOptions);
// Send Android remote events to the TV display. The subsequent UI assertion
// waits for delivery, independently of the shell's input-dispatch timeout.
const press = key => androidShell('input', 'dpad', '-d', '0', 'keyevent', '--async', '--duration', '70', `KEYCODE_${key}`);
const focusedWindow = () => shell('dumpsys', 'window').match(/^.*mCurrentFocus=.*$/m)?.[0].trim() || '';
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
    await press('DPAD_DOWN');
    await expect.poll(() => focus(page)).not.toBe(previous);
  }
  await expect(control(page, 'account')).toBeFocused();
  await press('DPAD_CENTER');
  await expect(control(page, 'my-account')).toBeFocused();
}

async function checkViewer(device, session) {
  let page = await launch(device);
  session.page = page;
  await page.evaluate(({ profileKey, viewers, language }) => {
    const existing = JSON.parse(localStorage.getItem(profileKey) || '[]');
    if (existing.length || localStorage.getItem('sfm-markets-tv-device-v1')) {
      throw new Error('Use a fresh preview app on the test emulator');
    }
    const profiles = viewers.map((name, index) => ({ name, token: ['a', 'b'][index].repeat(64) }));
    localStorage.setItem(profileKey, JSON.stringify(profiles));
    localStorage.setItem('sfm-markets-tv-settings-v1', JSON.stringify({ language, autoRotate: false, ticker: false }));
    sessionStorage.setItem('sfm-tv-welcome-shown', '1');
  }, { profileKey, viewers, language });
  await page.reload();
  page.on('console', message => {
    if (message.text().startsWith('TV remote:')) console.log(message.text());
  });
  await page.evaluate(() => {
    document.addEventListener('keydown', event => {
      console.log('TV remote:', event.key, document.activeElement?.getAttribute('data-tv-focus-key'));
    }, { capture: true });
  });
  await expect(control(page, 'account-0')).toBeFocused();
  await expect.poll(focusedWindow, { message: 'Preview activity must own Android window focus' }).toContain(pkg);
  await page.locator('.tv-account-photo').evaluate(async photo => {
    await photo.decode();
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  console.log('Picker and Android window ready for remote selection.');
  screenshot('picker-ready.png');
  await press('DPAD_CENTER');
  await openAccountActions(page);
  await press('DPAD_CENTER');
  await expect(control(page, 'account-profile')).toBeFocused();
  await press('DPAD_UP');
  await expect(control(page, 'edit-viewer-name')).toBeFocused();
  await expect.poll(keyboardState).toEqual({ inputShown: false, windowVisible: false });
  await press('DPAD_CENTER');
  const input = control(page, 'viewer-name');
  await expect(input).toBeFocused();
  await expect(input).toHaveAttribute('lang', language);
  await expect.poll(keyboardState, { message: 'Android must show its IME after remote OK' })
    .toEqual({ inputShown: true, windowVisible: true });
  screenshot('keyboard-visible.png');

  // Preserve the localized keyboard labels and bounds when Gboard exposes
  // them. Screenshots and observed committed characters remain available on
  // system images that omit the IME from the accessibility hierarchy.
  if (language !== 'en') {
    const xml = '/data/local/tmp/sfm-viewer-keyboard.xml';
    try {
      await androidShell('uiautomator', 'dump', '--windows', xml);
      const { stdout } = await androidShell('cat', xml);
      if (stdout.includes('<node')) writeFileSync(join(artifacts, 'keyboard-windows.xml'), stdout);
    } catch {
      console.log('Keyboard accessibility hierarchy unavailable.');
    } finally {
      await androidShell('rm', '-f', xml);
    }
  }

  // Start at the first letter of the pinned Gboard layout. On AZERTY the
  // first OK must enter A; an English QWERTY keyboard fails immediately.
  const letters = keyboard.name.toLowerCase();
  let row = 0;
  let column = 0;
  for (let i = 0; i < letters.length; i++) {
    const nextRow = keyboard.rows.findIndex(keys => keys.includes(letters[i]));
    assert.ok(nextRow >= 0, 'The tested layout must contain each letter of the name');
    const nextColumn = keyboard.rows[nextRow].indexOf(letters[i]);
    for (let step = 0; step < Math.abs(nextRow - row); step++) {
      await press(nextRow > row ? 'DPAD_DOWN' : 'DPAD_UP');
    }
    for (let step = 0; step < Math.abs(nextColumn - column); step++) {
      await press(nextColumn > column ? 'DPAD_RIGHT' : 'DPAD_LEFT');
    }
    row = nextRow;
    column = nextColumn;
    if (i === 0) screenshot('highlighted-key.png');
    await press('DPAD_CENTER');
    await expect.poll(async () => (await input.inputValue()).toLowerCase()).toBe(letters.slice(0, i + 1));
  }
  const alias = await input.inputValue();
  if (language !== 'en') assert.equal(alias, keyboard.name);
  console.log('Name entered using the TV keyboard and remote:', language, alias);
  await press('BACK');
  await expect.poll(keyboardState).toEqual({ inputShown: false, windowVisible: false });
  const save = control(page, 'save-viewer-name');
  await expect(save).toBeEnabled();
  if (await focus(page) === 'account-profile') {
    await press('DPAD_UP');
    await expect(control(page, 'edit-viewer-name')).toBeFocused();
  }
  if (await focus(page) !== 'save-viewer-name') await press('DPAD_DOWN');
  await expect(save).toBeFocused();
  await press('DPAD_CENTER');
  await expect(page.locator('.tv-viewer-name [role=status]')).toHaveText(keyboard.saved);

  await press('BACK');
  await expect(control(page, 'menu-toggle')).toBeFocused();
  await press('DPAD_CENTER');
  await openAccountActions(page);
  await press('DPAD_DOWN');
  await expect(control(page, 'switch-account')).toBeFocused();
  await press('DPAD_CENTER');
  const labels = '.tv-account-picker .tv-account-identity > bdi';
  await expect(page.locator(labels)).toHaveText([alias, viewers[1]]);
  await androidShell('am', 'force-stop', pkg);
  await expect.poll(() => device.webViews().filter(view => view.pkg() === pkg).length).toBe(0);
  page = await launch(device);
  session.page = page;
  await expect(page.locator(labels)).toHaveText([alias, viewers[1]]);
  await expect(page.locator('.sfm-startup')).toHaveCount(0);
  screenshot('picker-after-restart.png');
  console.log('Android TV emulator passed remote activation, typing a name on the visible system keyboard, explicit save and cold restart.');
}

verifyTestBuild();
mkdirSync(artifacts, { recursive: true });
const [device] = await _android.devices({ omitDriverInstall: true });
assert.equal(device?.serial(), serial);
const session = {};
const logFile = openSync(join(artifacts, 'android-events.txt'), 'w');
const logcat = spawn('adb', ['-s', serial, 'logcat', '-T', '1', '-v', 'brief', '-s',
  'ActivityManager:E', 'InputDispatcher:W', 'WindowManager:W', 'AndroidRuntime:E', 'chromium:E'], {
  stdio: ['ignore', logFile, 'ignore'],
});
closeSync(logFile);
try {
  await checkViewer(device, session);
} catch (error) {
  try {
    const window = focusedWindow();
    if (window.includes(pkg) || window.includes('InputMethod')) screenshot('failed-screen.png');
    console.error({
      androidWindow: window,
      ime: shell('settings', 'get', 'secure', 'default_input_method'),
      ...keyboardState(),
      viewerFocus: session.page && !session.page.isClosed()
        ? await session.page.locator(':focus').getAttribute('data-tv-focus-key', { timeout: 3000 }) : null,
    });
  } catch (diagnosticError) {
    console.error('Emulator diagnostic capture failed:', diagnosticError.message);
  }
  throw error;
} finally {
  logcat.kill();
  await device.close();
}
