import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(resolve(process.cwd(), file), 'utf8');

describe('native Investor public-source feeds', () => {
  it('keeps Android news, calendar, and Shariah views bound to the existing website routes', () => {
    const activity = read('apps/native-shared/android/src/main/java/com/thesfm/mobile/MobileActivity.kt');

    expect(activity).toContain('loadInvestorFeed(kind: String, language: String, nextPage: Int = 1)');
    expect(activity).toContain('/api/market-news?language=${URLEncoder.encode(language, "UTF-8")}&page=$nextPage&pageSize=30');
    expect(activity).toContain('/api/economic-calendar?timezone=Asia%2FKuwait');
    expect(activity).toContain('/api/sharia-stocks/screening');
    expect(activity).toContain('openInvestorSource(source)');
  });

  it('opens the iOS calendar, Shariah list and stock pages from the website, with nothing filled in locally', () => {
    const home = read('ios-native/TheSFM/Features/Investor/InvestorHomeView.swift');
    const news = read('ios-native/TheSFM/Features/Investor/InvestorNewsView.swift');
    const page = read('ios-native/TheSFM/Core/Pages/SFMPage.swift');

    for (const id of ['markets', 'calendar', 'shariah']) expect(home).toContain(`.page("${id}", [:])`);
    expect(home).toContain('SFMDestination.page("asset", ["symbol": instrument.id');
    expect(news).toContain('$0.scheme == "https"');
    expect(page).toContain('address.scheme == "https"');
    expect(page).toContain('default: self = .unknown');
  });

  it('uses only recorded history and the existing technical endpoint for the native market-analysis views', () => {
    const expo = read('apps/expo-go/src/MarketsScreen.tsx');
    const android = read('apps/native-shared/android/src/main/java/com/thesfm/mobile/MobileActivity.kt');

    expect(expo).toContain('/api/sfm-market/v1/history/${encodeURIComponent(symbol)}?limit=60');
    expect(expo).toContain('/api/sfm-market/v1/trader/technical/${encodeURIComponent(symbol)}');
    expect(expo).toContain('No verified recorded history is available');
    expect(android).toContain('/api/sfm-market/v1/history/${URLEncoder.encode(symbol, "UTF-8")}?limit=60');
    expect(android).toContain('/api/sfm-market/v1/trader/technical/${URLEncoder.encode(symbol, "UTF-8")}');
    expect(android).toContain('marketAnalysisSymbol');
  });
});
