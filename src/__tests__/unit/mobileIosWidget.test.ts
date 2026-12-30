import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(resolve(process.cwd(), 'ios-native', file), 'utf8');

describe('iOS portfolio widget', () => {
  const project = read('TheSFM.xcodeproj/project.pbxproj');

  it('ships inside the Investor app only, with its own bundle identifier', () => {
    const investor = project.slice(project.indexOf('/* TheSFMInvestor */ = {'), project.indexOf('productName = TheSFMInvestor;'));
    expect(investor).toContain('Embed Foundation Extensions');
    expect(project.match(/PRODUCT_BUNDLE_IDENTIFIER = com\.thesfm\.investor\.widget;/g)).toHaveLength(2);
    expect(project.match(/dependencies = \(\s*\w+ \/\* PBXTargetDependency/g)).toHaveLength(1);
  });

  it('gives the widget a read-only key and never the account session', () => {
    expect(read('Widget/Widget.entitlements').match(/<string>/g)).toHaveLength(1);
    const groups = [...read('TheSFM/App/Investor.entitlements').matchAll(/AppIdentifierPrefix\)([\w.]+)/g)].map(match => match[1]);
    // New keychain items go to the first group, which the widget cannot open.
    expect(groups).toEqual(['com.thesfm.investor', 'com.thesfm.investor.shared']);
    expect(read('Widget/PortfolioWidget.swift')).not.toMatch(/accessToken|refreshToken|AuthSessionStore/);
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
