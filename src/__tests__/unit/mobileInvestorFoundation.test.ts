import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';
import { TV_NEWS_FEEDS } from '@/lib/markets-tv/newsReceiver';
import { TV_SESSIONS } from '@/lib/markets-tv/sessions';

const read = (file: string) => readFileSync(resolve(process.cwd(), file), 'utf8');

describe('THE SFM Investor iOS foundation', () => {
  it('defines a separate iPhone target, bundle identity, and shared scheme', () => {
    const project = read('ios-native/TheSFM.xcodeproj/project.pbxproj');
    const scheme = read('ios-native/TheSFM.xcodeproj/xcshareddata/xcschemes/TheSFMInvestor.xcscheme');

    expect(project).toContain('TheSFMInvestor */ = {');
    expect(project).toContain('PRODUCT_BUNDLE_IDENTIFIER = com.thesfm.investor;');
    expect(project).toContain('PRODUCT_NAME = "THE SFM Investor";');
    expect(scheme).toContain('BlueprintName="TheSFMInvestor"');
  });

  it('uses a native RTL market directory and does not embed credentials', () => {
    const app = read('ios-native/TheSFM/Features/Investor/TheSFMInvestorApp.swift');
    const directory = read('ios-native/TheSFM/Features/Investor/InvestorMarketDirectory.swift');
    const view = read('ios-native/TheSFM/Features/Investor/InvestorDashboardView.swift');
    const expo = read('apps/expo-go/src/MarketsScreen.tsx');
    const android = read('apps/native-shared/android/src/main/java/com/thesfm/mobile/MobileActivity.kt');

    expect(app).toContain('@main');
    expect(app).toContain('SessionGate');
    expect(read('ios-native/TheSFM/Core/Auth/SessionGate.swift')).toContain('language == "ar" ? .rightToLeft : .leftToRight');
    expect(directory).toContain('api/markets');
    expect(directory).not.toContain('service_role');
    // The directory is pushed inside the stack that each tab owns.
    expect(read('ios-native/TheSFM/Core/Design/SFMDesign.swift')).toContain('NavigationStack');
    expect(read('ios-native/TheSFM/Features/Investor/InvestorHomeView.swift')).toContain('SFMTabStack');
    expect(view).toContain('List');
    expect(view).toContain('.searchable');
    expect(directory).toContain('limit", value: "60"');
    expect(view).toContain('Picker(sfmText("فئة الأصل", "Asset class", "Classe d’actifs")');
    expect(expo).toContain('ابحث بالاسم أو الرمز');
    expect(expo).toContain('selected={category === id}');
    expect(android).toContain('OutlinedTextField');
    expect(android).toContain('FilterChip');
    expect(android).toContain('أعد المحاولة');
  });
});

describe('THE SFM Business native foundation', () => {
  it('defines independent iPhone and Android/Huawei identities', () => {
    const project = read('ios-native/TheSFM.xcodeproj/project.pbxproj');
    const android = read('apps/sfm-business/android/app/build.gradle');
    const app = read('apps/native-shared/android/src/main/java/com/thesfm/mobile/MobileActivity.kt');

    expect(project).toContain('TheSFMBusiness */ = {');
    expect(project).toContain('PRODUCT_BUNDLE_IDENTIFIER = com.thesfm.business;');
    expect(android).toContain("applicationId 'com.thesfm.business'");
    expect(android).toContain("huawei { dimension 'distribution' }");
    expect(android).not.toContain('com.google.gms.google-services');
    expect(app).toContain('LayoutDirection.Rtl');
    expect(app).toContain('LazyColumn');
    expect(app).toContain('/api/mobile/$productId/manifest');
    expect(app).toContain('MobileSession(this, productId');
    expect(app).toContain('تسجيل الخروج');
  });
});

describe('THE SFM TV Apple TV foundation', () => {
  it('defines a separate tvOS target alongside Android, Huawei, and LG TV packaging', () => {
    const project = read('ios-native/TheSFM.xcodeproj/project.pbxproj');
    const view = read('ios-native/TheSFM/Features/TV/MarketsTVHomeView.swift');
    const webos = read('apps/markets-tv/webos/appinfo.json');

    expect(project).toContain('TheSFMtv */ = {');
    expect(project).toContain('PRODUCT_BUNDLE_IDENTIFIER = com.thesfm.tv;');
    expect(project).toContain('SUPPORTED_PLATFORMS = "appletvos appletvsimulator";');
    expect(view).toContain('/api/tv/snapshot?group=global&scene=overview');
    expect(view).toContain('TVMenuView');
    expect(webos).toContain('com.thesfm.marketstv');
  });

  it('follows the website: same news channels, groups and market hours', () => {
    const data = read('ios-native/TheSFM/Features/TV/TVData.swift');
    for (const path of Object.values(TV_NEWS_FEEDS)) {
      const topic = path.match(/topic=([a-z0-9-]+)/)?.[1];
      const category = path.match(/^\/api\/([a-z]+)-stocks\/news$/)?.[1];
      expect(data, path).toContain(topic ? `special("${topic}")` : category ? `stocks("${category}")` : `${path}?lang=`);
    }
    for (const session of TV_SESSIONS) {
      expect(data).toContain(`id: "${session.id}"`);
      const periods = session.hours.split(' · ').map(period => period.split('–').map(time => {
        const [hour, minute] = time.split(':').map(Number);
        return hour * 60 + minute;
      }).join(', '));
      expect(data).toContain(`periods: [${periods.map(period => `(${period})`).join(', ')}]`);
    }
  });
});
