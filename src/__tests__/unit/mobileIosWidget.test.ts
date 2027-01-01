import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(resolve(process.cwd(), 'ios-native', file), 'utf8');

describe('iOS portfolio widget', () => {
  const project = read('TheSFM.xcodeproj/project.pbxproj');

  it('ships one widget inside each phone app, with its own bundle identifier and keychain group', () => {
    for (const [target, app] of [['TheSFM', 'finance'], ['TheSFMInvestor', 'investor'], ['TheSFMBusiness', 'business']]) {
      const host = project.slice(project.indexOf(`/* ${target} */ = {\n\t\t\tisa = PBXNativeTarget`), project.indexOf(`productName = ${target};`));
      expect(host, target).toContain('Embed Foundation Extensions');
      expect(project.split(`PRODUCT_BUNDLE_IDENTIFIER = com.thesfm.${app}.widget;`), app).toHaveLength(3);
      // The watch app and its widgets share the Investor group on the watch.
      expect(project.split(`SFM_WIDGET_OWNER = com.thesfm.${app};`), app).toHaveLength(app === 'investor' ? 7 : 3);
    }
    for (const app of ['TheSFMWidget', 'TheSFMInvestorWidget', 'TheSFMBusinessWidget']) expect(project.split(`/* ${app} */;\n\t\t\ttargetProxy`), app).toHaveLength(2);
  });

  it('gives the Finance and Business widgets one worded figure and nothing to sign in with', () => {
    const widget = read('Widget/FigureWidget.swift');
    expect(widget).not.toMatch(/URLSession|SFMWidgetKey|accessToken|AuthSessionStore/);
    // A figure for one day is not shown on the next.
    expect(widget).toContain('entry.isCurrent || !isFinance');
    const link = read('TheSFM/Core/Widget/SFMWidgetLink.swift');
    const signOut = link.slice(link.indexOf('static func disconnect()'));
    expect(signOut).toContain('SFMReminders.clear()');
    expect(signOut).toContain('SFMWidgetFigure.remove()');
    const groups = [...read('TheSFM/App/SignInWithApple.entitlements').matchAll(/AppIdentifierPrefix\)([^<]+)/g)].map(match => match[1]);
    expect(groups).toEqual(['$(PRODUCT_BUNDLE_IDENTIFIER)', '$(PRODUCT_BUNDLE_IDENTIFIER).shared']);
  });

  it('opens only screens to look at or fill in from a widget or Siri', () => {
    const entry = read('TheSFM/Core/Widget/SFMEntry.swift');
    expect(entry).toContain('Self.pages.contains(page)');
    expect(entry).not.toMatch(/APIClient|perform/);
  });

  it('gives the widget a read-only key and never the account session', () => {
    expect(read('Widget/Widget.entitlements').match(/<string>/g)).toHaveLength(1);
    const groups = [...read('TheSFM/App/Investor.entitlements').matchAll(/AppIdentifierPrefix\)([\w.]+)/g)].map(match => match[1]);
    // New keychain items go to the first group, which the widget cannot open.
    expect(groups).toEqual(['com.thesfm.investor', 'com.thesfm.investor.shared']);
    for (const file of ['Widget/PortfolioWidget.swift', 'Widget/PortfolioReading.swift']) expect(read(file), file).not.toMatch(/accessToken|refreshToken|AuthSessionStore/);
  });

  it('sends the watch the same read-only key and takes it back on sign-out', () => {
    const phone = read('TheSFM/Features/Investor/SFMWatchLink.swift');
    expect(phone).toContain('SFMWidgetKey.load()');
    for (const file of ['TheSFM/Features/Investor/SFMWatchLink.swift', 'Watch/WatchLink.swift', 'Watch/WatchApp.swift', 'Watch/WatchWidgets.swift']) expect(read(file), file).not.toMatch(/accessToken|refreshToken|AuthSessionStore|SessionCredential/);
    const link = read('TheSFM/Core/Widget/SFMWidgetLink.swift');
    expect(link.slice(link.indexOf('static func disconnect()'))).toMatch(/SFMWidgetKey\.remove\(\)\n\s+keyChanged\(\)/);
    expect(read('Watch/WatchLink.swift')).toMatch(/signedOut[\s\S]*SFMWidgetKey\.remove\(\)/);
  });

  it('carries the watch app inside the Investor app only', () => {
    expect(project.split('/* Embed Watch Content */,')).toHaveLength(2);
    expect(read('Watch/Info.plist')).toContain('<string>com.thesfm.investor</string>');
    for (const id of ['com.thesfm.investor.watchkitapp', 'com.thesfm.investor.watchkitapp.widget']) expect(project.split(`PRODUCT_BUNDLE_IDENTIFIER = ${id};`), id).toHaveLength(3);
  });

  it('forgets the key whenever the session is removed', () => {
    const auth = read('TheSFM/Core/Auth/AuthSessionStore.swift');
    const removals = auth.match(/ {8,}storage\.remove\(\)\n/g) ?? [];
    expect(removals.length).toBeGreaterThan(3);
    expect(auth.match(/storage\.remove\(\)\n\s+SFMWidgetLink\.disconnect\(\)/g)).toHaveLength(removals.length);
  });

  it('uses unique identifiers for every object in the project', () => {
    const ids = [...project.matchAll(/^\t\t(\w{24}) (?:\/\*.*?\*\/ )?= \{/gm)].map(match => match[1]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps the website details of a goal when its note is edited', () => {
    const records = read('TheSFM/Core/Networking/MobileRecordsView.swift');
    expect(records).toContain('notes.storing(raw');
    expect(read('TheSFM/Core/Networking/MobileRecordPresentation.swift')).toContain('fields["description"] = text');
  });
});
