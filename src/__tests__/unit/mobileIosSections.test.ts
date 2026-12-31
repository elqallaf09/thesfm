import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GLOBAL_MARKET_STRIPS } from '@/lib/market/globalMarketStrips';
import { TOPICS } from '@/lib/market-news/specialTopics';
import { STOCK_CATEGORY_CONFIGS } from '@/lib/market/stockCategoryConfigs';
import { COMPANY_CATEGORY_CONFIGS } from '@/lib/companyListings';
import { MOBILE_RESOURCES } from '@/lib/mobile/resourceContract';

const read = (file: string) => readFileSync(resolve(process.cwd(), 'ios-native/TheSFM', file), 'utf8');
const all = (source: string, pattern: RegExp) => [...source.matchAll(pattern)].map(match => match[1]);

describe('native iOS section directory', () => {
  const directory = read('Core/Design/SectionDirectory.swift');
  const home = read('Features/Investor/InvestorHomeView.swift');
  const news = read('Features/Investor/InvestorNewsView.swift');

  it('opens only record types that the mobile contract serves to that product', () => {
    const start = (name: string) => directory.indexOf(`private static let ${name}:`);
    const blocks = {
      finance: directory.slice(start('finance'), start('investor')),
      investor: directory.slice(start('investor'), start('business')),
      business: directory.slice(start('business'), directory.indexOf('struct SFMSectionLink')),
    };
    for (const [product, block] of Object.entries(blocks)) {
      const ids = all(block, /\.resource\("([^"]+)"\)/g);
      expect(ids.length).toBeGreaterThan(0);
      for (const id of ids) {
        const resource = MOBILE_RESOURCES.find(item => item.id === id);
        expect(resource?.products, `${product}/${id}`).toContain(product);
      }
    }
  });

  it('leaves no section without a destination and gives each app its own speciality', () => {
    expect(directory).toContain('let destination: SFMDestination\n');
    expect(directory).not.toContain('قريباً');
    const ids = all(directory, /SFMSectionItem\((?:page: )?"([^"]+)"/g);
    expect(new Set(ids).size - new Set(['reports', 'assistant']).size).toBe(ids.length - 4);
  });

  it('shares one sign-in screen, accent and appearance across the phone apps', () => {
    for (const file of ['App/AppRouter.swift', 'Features/Investor/InvestorHomeView.swift', 'Features/Business/BusinessHomeView.swift']) expect(read(file)).toContain('SFMLoginView()');
    expect(read('Core/Auth/SessionGate.swift')).toContain('.tint(SFMPalette.accent)');
    expect(read('Core/Auth/ProviderSignIn.swift')).toContain('"code_challenge_method", value: "s256"');
  });

  it('uses company categories, news topics and market symbols that the server knows', () => {
    const companies = all(directory, /\.companies\("([^"]+)"\)/g);
    expect(companies).toHaveLength(5);
    for (const id of companies) expect(Object.keys(COMPANY_CATEGORY_CONFIGS)).toContain(id);

    const topics = all(news, /\.special\("([^"]+)"/g);
    expect(topics.length).toBeGreaterThan(10);
    for (const id of topics) expect(Object.keys(TOPICS)).toContain(id);
    for (const id of all(news, /\.category\("([^"]+)"/g)) expect(STOCK_CATEGORY_CONFIGS.map(item => item.id as string)).toContain(id);

    const strips = new Map(GLOBAL_MARKET_STRIPS.map(strip => [strip.id as string, strip]));
    const requested = all(home, /return "([a-z_,]+)"/g).flatMap(value => {
      const ids = value.split(',');
      expect(ids.length).toBeLessThanOrEqual(4);
      return ids;
    });
    const symbols = new Set(requested.flatMap(id => {
      expect(strips.has(id), id).toBe(true);
      return strips.get(id)!.items.map(item => item.symbol);
    }));
    const shown = all(home, /StripInstrument\(id: "([^"]+)"/g);
    expect(shown.length).toBeGreaterThan(20);
    for (const symbol of shown) expect(symbols.has(symbol), symbol).toBe(true);
  });

  it('never replaces a missing quote with a number', () => {
    expect(home).toContain('quote?.available == true');
    expect(home).toContain('?? "—"');
  });

  it('compiles the shared design into every phone app', () => {
    const project = read('../TheSFM.xcodeproj/project.pbxproj');
    for (const file of ['SFMDesign', 'SectionDirectory', 'AccountView', 'AdvisorChatView', 'CompanyDirectoryView', 'SFMPage', 'SFMPageView', 'SFMPageBlocks', 'SFMPageFormView', 'SFMPageTools', 'SFMPageDocument', 'SFMListener', 'SFMEntry', 'SFMWidgetFigure', 'ProviderSignIn', 'SFMLoginView']) {
      expect(project.match(new RegExp(`${file}\\.swift in Sources \\*/,`, 'g')), file).toHaveLength(3);
    }
  });

  it('keeps Teams and Decisions on the Business path that survives a lock', () => {
    const business = read('Features/Business/BusinessHomeView.swift');
    expect(business).toContain('stack($sectionsPath) { SFMSectionsView(product: .business');
    expect(business).toContain('case .teams: MobileTeamsView()');
    expect(business).toContain('case .decisions: MobileDecisionsView()');
    expect(business).not.toMatch(/NavigationLink\(value: SFMDestination\.(teams|decisions)/);
  });
});
