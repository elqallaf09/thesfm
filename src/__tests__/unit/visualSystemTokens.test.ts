import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join(process.cwd(), file), 'utf8');
const themes = read('src/styles/themes.css');
const tokens = read('src/styles/tokens.css');
const globals = read('src/app/globals.css');
const normalizedGlobals = globals.replace(/\r\n/g, '\n');
const layout = read('src/app/layout.tsx');
const loginPage = read('src/app/(auth)/login/page.tsx');
const loginStyles = loginPage.slice(loginPage.indexOf('<style jsx global>'));
const landingPage = read('src/app/page.tsx');
const landingStyles = read('src/components/public/PublicLandingPage.module.css');
const traderAccessGate = read('src/app/thesfm-trader-own/TraderAccessGate.tsx');
const dashboard = read('src/app/dashboard/page.tsx');
const dashboardStyles = read('src/app/dashboard/dashboard.module.css');
const appHeader = read('src/components/AppHeader.tsx');
const shariaNewsStyles = read('src/components/shariah-stocks/ShariahStocksNewsPage.module.css');
const tabs = read('src/components/ui/tabs.tsx');
const toaster = read('src/components/ui/sonner.tsx');
const sheet = read('src/components/ui/sheet.tsx');
const alertDialog = read('src/components/ui/alert-dialog.tsx');
const drawer = read('src/components/ui/drawer.tsx');
const sidebarPrimitive = read('src/components/ui/sidebar.tsx');

const requiredSemanticTokens = [
  'background',
  'surface',
  'surface-secondary',
  'surface-elevated',
  'surface-muted',
  'surface-hover',
  'surface-active',
  'card',
  'card-elevated',
  'modal',
  'popover',
  'tooltip',
  'header',
  'footer',
  'navigation',
  'foreground',
  'foreground-secondary',
  'foreground-muted',
  'placeholder',
  'link',
  'border',
  'border-strong',
  'divider',
  'primary',
  'primary-hover',
  'primary-foreground',
  'accent',
  'accent-hover',
  'success',
  'warning',
  'danger',
  'info',
  'focus-ring',
  'selection-background',
  'background-overlay',
  'sidebar-background',
  'sidebar-foreground',
  'sidebar-active',
  'sidebar-hover',
  'chart-grid',
  'chart-label',
  'chart-tooltip',
  'button-primary-background',
  'button-secondary-background',
  'button-ghost-background',
  'button-danger-background',
  'button-success-background',
  'button-disabled-background',
  'input-background',
  'input-border',
  'input-focus-border',
  'table-header',
  'table-row-hover',
  'table-row-selected',
  'badge-background',
  'tag-background',
  'progress-track',
  'progress-fill',
  'switch-track',
  'switch-track-active',
  'checkbox-active',
  'radio-active',
  'tabs-background',
  'accordion-background',
  'timeline-line',
  'calendar-background',
  'scrollbar-thumb',
  'skeleton-base',
] as const;

function themeBlock(selector: ':root' | '.dark') {
  const start = themes.indexOf(`${selector} {`);
  expect(start, `${selector} theme exists`).toBeGreaterThanOrEqual(0);
  const nextSelector = selector === ':root' ? themes.indexOf('\n.dark {', start) : themes.length;
  return themes.slice(start, nextSelector);
}

function hexToken(block: string, token: string) {
  const value = block.match(new RegExp(`--${token}:\\s*(#[0-9A-F]{6})`, 'i'))?.[1];
  expect(value, `${token} uses an auditable hex source value`).toBeDefined();
  return value!;
}

function contrastRatio(foreground: string, background: string) {
  const luminance = (hex: string) => {
    const channels = hex.slice(1).match(/.{2}/g)!.map(channel => parseInt(channel, 16) / 255);
    const linear = channels.map(channel => channel <= 0.03928
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4);
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  };
  const foregroundLuminance = luminance(foreground);
  const backgroundLuminance = luminance(background);
  return (Math.max(foregroundLuminance, backgroundLuminance) + 0.05)
    / (Math.min(foregroundLuminance, backgroundLuminance) + 0.05);
}

describe('central visual-system contract', () => {
  it('defines every required semantic token in light and dark mode', () => {
    for (const block of [themeBlock(':root'), themeBlock('.dark')]) {
      for (const token of requiredSemanticTokens) {
        expect(block, token).toMatch(new RegExp(`--${token}\\s*:`));
      }
    }
  });

  it('locks the approved light palette at the semantic source', () => {
    const light = themeBlock(':root');
    const approved = {
      background: '#F7F8FE',
      surface: '#FFFFFF',
      'surface-muted': '#EFF1FA',
      foreground: '#14183A',
      'foreground-secondary': '#3A4160',
      'foreground-muted': '#5B6178',
      'foreground-subtle': '#5B6178',
      border: '#E9EBF7',
      'border-strong': '#6E759C',
      primary: '#4F46E5',
      'primary-hover': '#4338CA',
      'primary-soft': '#ECEDFB',
      accent: '#4F46E5',
      'accent-hover': '#4338CA',
      'accent-soft': '#ECEDFB',
      success: '#18794E',
      warning: '#8A4B0F',
      danger: '#C21744',
      info: '#1D65A6',
      'focus-ring': '#4F46E5',
    } as const;

    for (const [token, value] of Object.entries(approved)) {
      expect(light, token).toContain(`--${token}: ${value};`);
    }
  });

  it('keeps dark interactive surfaces on the canonical dark palette', () => {
    const dark = themeBlock('.dark');

    expect(dark).toContain('--surface-hover: #1B2029;');
    expect(dark).toContain('--surface-active: #222833;');
    expect(dark).toContain('--surface-disabled: #101319;');
    expect(dark).toContain('--border-strong: #6E79A8;');
  });

  it('centralizes theme-safe skeleton and print-view colors', () => {
    const light = themeBlock(':root');

    expect(light).toContain('--skeleton-gradient: linear-gradient(90deg, var(--skeleton-base), var(--skeleton-highlight), var(--skeleton-base));');
    expect(tokens).toContain('--active-indicator-shadow: inset 0 -3px 0 var(--primary);');
    for (const token of [
      'print-background',
      'print-surface',
      'print-foreground',
      'print-foreground-secondary',
      'print-foreground-muted',
      'print-border',
    ]) {
      expect(light, token).toMatch(new RegExp(`--${token}\\s*:`));
    }
  });

  it('keeps core text, button, accent, and sidebar pairs at WCAG AA contrast', () => {
    for (const block of [themeBlock(':root'), themeBlock('.dark')]) {
      const pairs = [
        ['foreground', 'background'],
        ['foreground-secondary', 'surface'],
        ['foreground-muted', 'surface'],
        ['foreground-muted', 'background'],
        ['primary-foreground', 'primary'],
        ['accent-foreground', 'accent'],
        ['sidebar-active-foreground', 'sidebar-active'],
        ['success', 'success-soft'],
        ['warning', 'warning-soft'],
        ['danger', 'danger-soft'],
        ['info', 'info-soft'],
        ['tag-foreground', 'tag-background'],
        ['button-disabled-foreground', 'button-disabled-background'],
        ['input-disabled-foreground', 'input-disabled-background'],
      ] as const;

      for (const [foreground, background] of pairs) {
        expect(
          contrastRatio(hexToken(block, foreground), hexToken(block, background)),
          `${foreground} on ${background}`,
        ).toBeGreaterThanOrEqual(4.5);
      }

      for (const heroStop of ['hero-gradient-start', 'hero-gradient-mid', 'hero-gradient-end']) {
        expect(
          contrastRatio(hexToken(block, 'hero-foreground-muted'), hexToken(block, heroStop)),
          `hero-foreground-muted on ${heroStop}`,
        ).toBeGreaterThanOrEqual(4.5);
      }

      expect(
        contrastRatio(hexToken(block, 'border-strong'), hexToken(block, 'surface')),
        'border-strong against surface',
      ).toBeGreaterThanOrEqual(3);
    }
  });

  it('keeps dashboard hero and secondary controls theme-safe', () => {
    expect(dashboard).toContain("import styles from './dashboard.module.css';");
    expect(dashboardStyles).toContain('background: var(--surface);');
    expect(dashboardStyles).toContain('background: var(--primary);');
    expect(dashboardStyles).toContain('color: var(--primary-foreground);');
    expect(dashboardStyles).toContain('color: var(--foreground);');
    expect(dashboardStyles).not.toContain('background: var(--hero-foreground);');
  });

  it('bridges popovers, tooltips, and shadcn colors without a compatibility palette', () => {
    for (const token of [
      'popover',
      'popover-foreground',
      'tooltip',
      'tooltip-foreground',
      'card',
      'input',
      'ring',
    ]) {
      expect(themes, token).toMatch(new RegExp(`--${token}\\s*:`));
    }
    expect(globals).toContain('--color-popover: var(--popover)');
    expect(globals).toContain('--color-tooltip: var(--tooltip)');
  });

  it('rejects obsolete foundation aliases and exposes shared layout geometry', () => {
    const foundation = `${themes}\n${tokens}`;

    expect(tokens).toContain('--layout-section-gap: var(--space-5);');
    expect(tokens).toContain('--layout-card-gap: var(--space-4);');
    expect(tokens).toContain('--layout-card-radius: var(--radius-panel);');
    expect(foundation).not.toMatch(/--sfm-light-[a-z0-9-]+\s*:/i);
    expect(foundation).not.toMatch(/--sfm-[a-z0-9-]+\s*:/i);
    expect(tokens).not.toMatch(/--r-(?:xs|sm|md|lg|xl|2xl)\s*:/i);
    expect(tokens).not.toMatch(/--font-(?:cairo|tajawal|ibm-plex-arabic)\s*:/i);
    expect(themes).not.toMatch(/--(?:background-(?:page|subtle|muted)|surface-raised|text-(?:primary|secondary|muted|disabled|inverse)|border-(?:default|subtle|2|dark)|brand-[a-z0-9-]+|(?:success|warning|danger|info)-muted|neutral(?:-muted)?)\s*:/i);
    expect(themes).not.toMatch(/--(?:bg(?:-2|-card|-input|-muted)?|text-(?:1|2|3|white|white-2|white-3)|green(?:-bg)?|red(?:-bg)?|amber(?:-bg)?|blue(?:-bg)?)\s*:/i);
  });

  it('ships the site font inside the packaged TV clients, which cannot load it from the website', () => {
    const family = /--font-ui: var\(--font-body, "([^"]+)"\)/.exec(read('src/styles/tokens.css'))?.[1];
    const packaged = read('apps/markets-tv/web/packaged.css');
    expect(family).toBeTruthy();
    expect(packaged).toContain(`font-family:"${family}"`);
  });
  it('uses Readex Pro for text, headings, and data', () => {
    const htmlTag = layout.match(/<html[\s\S]*?>/)?.[0] ?? '';
    const bodyTag = layout.match(/<body[\s\S]*?>/)?.[0] ?? '';

    expect(layout).toContain('Readex_Pro');
    expect(layout).not.toMatch(/\b(?:Tajawal|Cairo|IBM_Plex_\w+)\b/);
    expect(layout).toContain("variable: '--font-body'");
    expect(htmlTag).toContain('readexPro.variable');
    expect(bodyTag).not.toContain('readexPro.variable');
    expect(tokens).toContain('--font-ui: var(--font-body');
    for (const role of ['heading', 'data', 'mono']) expect(tokens).toContain(`--font-${role}: var(--font-ui);`);
    expect(globals).toContain('--font-sans: var(--font-ui)');
    expect(globals).not.toContain('--font-mono: var(--font-data)');
    expect(globals).not.toMatch(/--font-(?:sans|mono):\s*["']/);
    expect(globals).toContain('font-family:var(--font-ui)');
    expect(globals).toContain('font-family: var(--font-data) !important');
    expect(globals).not.toMatch(/body\s*\{[^}]*font-family\s*:\s*var\(--font-data\)/);
    expect(globals).not.toMatch(/font(?:-family)?\s*:[^;]*(?:Tajawal|Cairo)[^;]*!important/i);
    expect(globals).toContain('.monaco-editor *,');
    expect(globals).toContain('.cm-editor *,');
    expect(globals).toContain('[data-editor-root] *,');
    expect(globals).toContain('.katex *,');
    expect(globals).toContain('mjx-container *');
    expect(globals).toContain('body :where(input, textarea, select):not(');
    expect(globals).not.toMatch(/\[class\*="(?:Button|Select|Card|Label)/);
    expect(normalizedGlobals).toContain('button{\n  font-family: var(--font-ui);');
    expect(globals.indexOf('font-family: var(--font-data) !important'))
      .toBeGreaterThan(globals.indexOf('.auth-input {'));
  });

  it('keeps authoritative legacy buttons and cards on flat semantic surfaces', () => {
    const primaryStart = normalizedGlobals.indexOf('.gold-btn,\n.mini-gold,');
    const primaryEnd = normalizedGlobals.indexOf('\n}', primaryStart) + 2;
    const primaryBlock = normalizedGlobals.slice(primaryStart, primaryEnd);
    const cardStart = normalizedGlobals.indexOf('.sfm-app-card,\n.sfm-card,');
    const cardEnd = normalizedGlobals.indexOf('\n}\n\n.sfm-app-card {', cardStart) + 2;
    const cardBlock = normalizedGlobals.slice(cardStart, cardEnd);

    expect(primaryStart).toBeGreaterThanOrEqual(0);
    expect(primaryBlock).toContain('background: var(--primary) !important');
    expect(primaryBlock).toContain('color: var(--primary-foreground) !important');
    expect(primaryBlock).toContain('border-color: var(--primary) !important');
    expect(primaryBlock).toContain('box-shadow: var(--shadow-xs) !important');
    expect(primaryBlock).not.toMatch(/#[0-9a-f]{3,8}|rgba\(|gradient\(/i);

    expect(cardStart).toBeGreaterThanOrEqual(0);
    expect(cardBlock).toContain('background: var(--card) !important');
    expect(cardBlock).toContain('border-color: var(--border) !important');
    expect(cardBlock).toContain('box-shadow: var(--shadow-card) !important');
    expect(cardBlock).not.toMatch(/border-color:\s*rgba|box-shadow:\s*[^;]*rgba/i);
    expect(globals).not.toContain('box-shadow: 0 16px 40px rgba(24, 212, 212, 0.28) !important');
  });

  it('keeps the authoritative application modal flat and theme-semantic', () => {
    const modalStart = normalizedGlobals.indexOf('html:has(:where(.sfm-modal-overlay');
    const modalEnd = normalizedGlobals.indexOf('@media (max-width: 760px)', modalStart);
    const modalLayer = normalizedGlobals.slice(modalStart, modalEnd);

    expect(modalStart).toBeGreaterThanOrEqual(0);
    expect(modalEnd).toBeGreaterThan(modalStart);
    expect(modalLayer).toContain('background: var(--backdrop) !important');
    expect(modalLayer).toContain('border: 1px solid var(--border) !important');
    expect(modalLayer).toContain('background: var(--modal) !important');
    expect(modalLayer).toContain('box-shadow: var(--shadow-popover) !important');
    expect(modalLayer).toContain('background: var(--surface-secondary) !important');
    expect(modalLayer).toContain('color: var(--foreground) !important');
    expect(modalLayer).not.toMatch(/#[0-9a-f]{3,8}|rgba\(|(?:linear|radial)-gradient\(/i);
    expect(globals).not.toContain('.dark .sfm-modal-header');
    expect(globals).not.toContain('.dark .sfm-modal-footer');
  });

  it('keeps the app header on semantic surfaces and restrained UI typography', () => {
    // The header moved to a dedicated navy-dock token family
    // (--header-surface / --header-dock-*) rather than the page-theme
    // --surface/--foreground tokens — still fully semantic (no raw
    // values), just a different, intentional token source.
    expect(appHeader).toContain('font-family: var(--font-ui)');
    expect(appHeader).toContain('background: var(--header-surface)');
    expect(appHeader).toContain('color: var(--header-dock-text-muted)');
    expect(appHeader).not.toMatch(/\bTajawal\b|\bCairo\b|#[0-9a-f]{3,8}|rgba\(|(?:linear|radial)-gradient/i);
    expect(appHeader).not.toMatch(/font-weight:\s*(?:[789]00|[789]\d\d)/);
    expect(globals).not.toContain('body.energy-route-active .sfm-global-header');
    expect(globals).not.toContain('body.energy-route-active .sfm-app-layout');
  });

  it('keeps news surfaces on direct semantic tokens', () => {
    const shellStart = globals.indexOf('.news-page-shell[data-news-page-shell="true"] {');
    const newsLayer = globals.slice(shellStart);

    expect(shellStart).toBeGreaterThanOrEqual(0);
    expect(globals).not.toMatch(/--news-[a-z0-9-]+\s*:|var\(--news-/i);
    expect(shariaNewsStyles).toContain('background: var(--surface)');
    expect(shariaNewsStyles).toContain('color: var(--foreground)');
    expect(shariaNewsStyles).not.toMatch(/--sharia-[a-z-]+\s*:|var\(--sharia-/i);
    expect(shariaNewsStyles).toContain('background: var(--skeleton-gradient)');
    expect(shariaNewsStyles).not.toMatch(/#[0-9a-f]{3,8}|rgba\(|\bTajawal\b|\bArial\b/i);
    expect(shariaNewsStyles).not.toMatch(/(?:linear|radial|conic)-gradient\(|:global\(\.dark\)|font-weight:\s*(?:8\d{2}|9\d{2})/i);
    expect(newsLayer).toContain('color: var(--foreground)');
    expect(newsLayer).toContain('font-family: var(--font-ui)');
    expect(newsLayer).toContain('gap: var(--workspace-page-section-gap)');
    expect(newsLayer).toContain('background: var(--surface) !important');
    expect(newsLayer).toContain('border-radius: var(--radius-panel) !important');
    expect(newsLayer).toContain('box-shadow: var(--shadow-xs) !important');
    expect(newsLayer).toContain('background: var(--hero-gradient) !important');
  });

  it('keeps authentication and trader access states on the semantic contract', () => {
    expect(loginStyles).toContain('background:var(--background)');
    expect(loginStyles).toContain('background:var(--hero-gradient)');
    expect(loginStyles).toContain('background:var(--primary)');
    expect(loginStyles).not.toMatch(/#[0-9a-f]{3,8}|rgba\(|\bTajawal\b|\bArial\b/i);

    expect(traderAccessGate).toContain('background:var(--background)');
    expect(traderAccessGate).toContain('background:var(--surface-elevated)');
    expect(traderAccessGate).toContain('outline:2px solid var(--focus-ring)');
    expect(traderAccessGate).not.toMatch(/#[0-9a-f]{3,8}|rgba\(|(?:linear|radial)-gradient/i);
  });

  it('keeps the public homepage on shared semantic colors and typography', () => {
    expect(landingStyles).not.toMatch(/--landing-[a-z0-9-]+\s*:|var\(--landing-/i);
    expect(landingStyles).toContain('color: var(--foreground)');
    expect(landingStyles).toContain('color: var(--foreground-secondary)');
    expect(landingStyles).toContain('color: var(--foreground-muted)');
    expect(landingStyles).toContain('font-family: var(--font-ui)');
    expect(landingStyles).toContain('background: var(--surface)');
    expect(landingStyles).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|\bTajawal\b|\bArial\b/i);
    expect(landingStyles).not.toContain('html.dark .landing-page');
    expect(landingStyles).not.toMatch(/(?:linear|radial|conic)-gradient\(/i);
    expect(landingStyles).not.toContain('var(--hero-gradient)');
    expect(landingPage).toContain('data-financial-value="true"');
  });

  it('keeps navigation and shared primitives flat and theme-safe', () => {
    expect(globals).not.toContain('SFM PREMIUM DAYLIGHT UI');
    expect(globals).not.toContain('.sfm-mobile-view-mode');
    expect(tabs).not.toMatch(/bg-gradient|from-blue|to-cyan|border-cyan/);
    expect(toaster).not.toMatch(/#[0-9a-f]{3,8}|rgba\(/i);
    expect(toaster).toContain('bg-popover');
  });

  it('keeps modal overlays, sheets, and sidebar utilities on direct semantic tokens', () => {
    for (const source of [sheet, alertDialog, drawer]) {
      expect(source).toContain('bg-[var(--background-overlay)]');
      expect(source).not.toContain('bg-black/80');
    }
    expect(sheet).toContain('border border-border bg-popover');
    expect(sheet).toContain('text-popover-foreground');
    expect(sheet).toContain('shadow-[var(--shadow-popover)]');
    expect(globals).toContain('--color-sidebar-ring: var(--focus-ring)');
    expect(sidebarPrimitive).not.toContain('hsl(var(--sidebar-');
    expect(sidebarPrimitive).toContain('group-data-[variant=floating]:border-sidebar-border');
    expect(sidebarPrimitive).toContain('group-data-[variant=floating]:shadow-[var(--shadow-card)]');
    expect(sidebarPrimitive).toContain('border border-sidebar-border bg-background hover:border-sidebar-accent');
  });

  it('keeps normal news cards and ticker controls on flat semantic surfaces', () => {
    const newsStart = globals.indexOf('.news-page-shell[data-news-page-shell="true"] {');
    const newsLayer = globals.slice(newsStart);

    expect(newsLayer).toContain('background: var(--surface) !important');
    expect(newsLayer).toContain('background: var(--hero-gradient) !important');
    expect(newsLayer).not.toMatch(/--news-[a-z0-9-]+\s*:|var\(--news-/i);
  });
});

describe('one interaction colour', () => {
  const blocks = [themeBlock(':root'), themeBlock('.dark')];

  it('keeps the accent role on the primary indigo so green only ever means a gain', () => {
    for (const block of blocks) expect(hexToken(block, 'accent')).toBe(hexToken(block, 'primary'));
  });

  it('keeps the navy accent and hero text readable', () => {
    for (const block of blocks) {
      for (const token of ['hero-accent', 'hero-foreground', 'hero-foreground-muted']) {
        for (const surface of ['hero-gradient-start', 'header-dock-bg']) {
          expect(contrastRatio(hexToken(block, token), hexToken(block, surface)), `${token} on ${surface}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });
});
