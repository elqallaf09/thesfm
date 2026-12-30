import type { OverviewReading } from '@/lib/ai-analyst/overviewReadings';
import { aiAnalystNumber, type AiAnalystLocale } from './copy';

export const OVERVIEW_COPY = {
  ar: {
    market: 'قراءة السوق الآن', readings: 'قراءات الأصول', readingsBody: 'تُحسب بالقواعد نفسها لكل أصل. اختر أصلاً لعرض تفاصيله.',
    asset: 'الأصل', price: 'السعر', change: 'التغير', trend: 'الاتجاه', risk: 'المخاطر', reading: 'القراءة',
    tones: { positive: 'إيجابي', watch: 'مراقبة', negative: 'سلبي', unavailable: 'بيانات غير كافية' },
    trends: { bullish: 'صاعد', bearish: 'هابط', neutral: 'عرضي' }, risks: { low: 'منخفضة', medium: 'متوسطة', high: 'مرتفعة' },
    regimes: { trending: 'سوق باتجاه واضح', ranging: 'سوق عرضي', mixed: 'سوق انتقالي' },
    range: 'موقع السعر بين الدعم والمقاومة', support: 'الدعم', resistance: 'المقاومة', regime: 'حالة السوق', agreement: 'توافق الاستراتيجيات',
    volatility: 'التذبذب السنوي', drawdown: 'أكبر تراجع', rsi: 'مؤشر القوة RSI', open: 'افتح التحليل الكامل',
    days: 'يوم تداول', asOf: 'حتى', noHistory: 'لا يتوفر تاريخ أسعار كافٍ لحساب قراءة لهذا الأصل حالياً.',
    strategies: 'درجات الاستراتيجيات', strategiesBody: 'من 100. لا تدخل الأخبار في الحساب.',
    strategy: { trend: 'اتباع الاتجاه', momentum: 'الزخم', support_resistance: 'الدعم والمقاومة', breakout: 'الاختراق مع الحجم', mean_reversion: 'العودة للمتوسط', volume_confirmation: 'تأكيد الحجم' },
    news: 'أخبار مؤثرة', newsEmpty: 'لا توجد أخبار عالية التأثير الآن.', allNews: 'كل الأخبار',
    events: 'الأحداث القادمة', eventsEmpty: 'لا توجد أحداث عالية التأثير في الأيام الثلاثين القادمة من المصادر المتاحة.', allEvents: 'التقويم كاملاً',
    gdp: 'الناتج المحلي الشهري', cpi: 'تضخم المستهلك', ppi: 'تضخم المنتجين', jobs: 'تقرير الوظائف', fed: 'قرار الفائدة من الفدرالي', ecb: 'قرار الفائدة من المركزي الأوروبي',
    loading: 'جارٍ التحميل…', failed: 'تعذر تحميل البيانات. حاول مرة أخرى.', retry: 'إعادة المحاولة',
    updated: 'بيانات متأخرة · آخر تحديث', note: 'للمعلومات، وليست توصية بالشراء أو البيع.',
  },
  en: {
    market: 'The market now', readings: 'Asset readings', readingsBody: 'The same rules score every asset. Choose one to see its details.',
    asset: 'Asset', price: 'Price', change: 'Change', trend: 'Trend', risk: 'Risk', reading: 'Reading',
    tones: { positive: 'Positive', watch: 'Watch', negative: 'Negative', unavailable: 'Not enough data' },
    trends: { bullish: 'Rising', bearish: 'Falling', neutral: 'Sideways' }, risks: { low: 'Low', medium: 'Medium', high: 'High' },
    regimes: { trending: 'Trending', ranging: 'Ranging', mixed: 'In transition' },
    range: 'Price between support and resistance', support: 'Support', resistance: 'Resistance', regime: 'Market state', agreement: 'Strategy agreement',
    volatility: 'Yearly volatility', drawdown: 'Largest drop', rsi: 'RSI strength', open: 'Open the full analysis',
    days: 'trading days', asOf: 'to', noHistory: 'There is not enough price history to score this asset right now.',
    strategies: 'Strategy scores', strategiesBody: 'Out of 100. News is not part of the score.',
    strategy: { trend: 'Trend following', momentum: 'Momentum', support_resistance: 'Support and resistance', breakout: 'Breakout with volume', mean_reversion: 'Mean reversion', volume_confirmation: 'Volume confirmation' },
    news: 'High-impact news', newsEmpty: 'No high-impact news right now.', allNews: 'All news',
    events: 'Coming up', eventsEmpty: 'The available sources list no high-impact events in the next 30 days.', allEvents: 'Full calendar',
    gdp: 'Monthly GDP', cpi: 'Consumer inflation', ppi: 'Producer inflation', jobs: 'Jobs report', fed: 'Fed rate decision', ecb: 'ECB rate decision',
    loading: 'Loading…', failed: 'The data could not be loaded. Please try again.', retry: 'Try again',
    updated: 'Delayed data · updated', note: 'For information only, not advice to buy or sell.',
  },
  fr: {
    market: 'Le marché maintenant', readings: 'Lectures des actifs', readingsBody: 'Les mêmes règles notent chaque actif. Choisissez-en un pour voir le détail.',
    asset: 'Actif', price: 'Prix', change: 'Variation', trend: 'Tendance', risk: 'Risque', reading: 'Lecture',
    tones: { positive: 'Positive', watch: 'À surveiller', negative: 'Négative', unavailable: 'Données insuffisantes' },
    trends: { bullish: 'Haussière', bearish: 'Baissière', neutral: 'Latérale' }, risks: { low: 'Faible', medium: 'Moyen', high: 'Élevé' },
    regimes: { trending: 'Marché directionnel', ranging: 'Marché latéral', mixed: 'En transition' },
    range: 'Prix entre support et résistance', support: 'Support', resistance: 'Résistance', regime: 'État du marché', agreement: 'Accord des stratégies',
    volatility: 'Volatilité annuelle', drawdown: 'Plus forte baisse', rsi: 'Force RSI', open: 'Ouvrir l’analyse complète',
    days: 'jours de bourse', asOf: 'jusqu’au', noHistory: 'L’historique de prix ne suffit pas pour noter cet actif actuellement.',
    strategies: 'Notes des stratégies', strategiesBody: 'Sur 100. Les actualités n’entrent pas dans la note.',
    strategy: { trend: 'Suivi de tendance', momentum: 'Momentum', support_resistance: 'Support et résistance', breakout: 'Cassure avec volume', mean_reversion: 'Retour à la moyenne', volume_confirmation: 'Confirmation du volume' },
    news: 'Actualités à fort impact', newsEmpty: 'Aucune actualité à fort impact pour le moment.', allNews: 'Toutes les actualités',
    events: 'À venir', eventsEmpty: 'Les sources disponibles n’annoncent aucun événement à fort impact dans les 30 prochains jours.', allEvents: 'Calendrier complet',
    gdp: 'PIB mensuel', cpi: 'Inflation à la consommation', ppi: 'Inflation à la production', jobs: 'Rapport sur l’emploi', fed: 'Décision de taux de la Fed', ecb: 'Décision de taux de la BCE',
    loading: 'Chargement…', failed: 'Impossible de charger les données. Réessayez.', retry: 'Réessayer',
    updated: 'Données différées · mises à jour le', note: 'À titre d’information, pas un conseil d’achat ou de vente.',
  },
} as const;

export const INDICES = [
  { symbol: '^GSPC', ar: 'إس آند بي 500', en: 'S&P 500', fr: 'S&P 500' },
  { symbol: '^DJI', ar: 'داو جونز', en: 'Dow Jones', fr: 'Dow Jones' },
  { symbol: '^NDX', ar: 'ناسداك 100', en: 'Nasdaq 100', fr: 'Nasdaq 100' },
  { symbol: '^FTSE', ar: 'فوتسي 100', en: 'FTSE 100', fr: 'FTSE 100' },
  { symbol: '^GDAXI', ar: 'داكس 40', en: 'DAX 40', fr: 'DAX 40' },
  { symbol: '^N225', ar: 'نيكاي 225', en: 'Nikkei 225', fr: 'Nikkei 225' },
] as const;

const ASSET_NAMES: Record<string, Record<AiAnalystLocale, string>> = {
  AAPL: { ar: 'أبل', en: 'Apple', fr: 'Apple' },
  MSFT: { ar: 'مايكروسوفت', en: 'Microsoft', fr: 'Microsoft' },
  NVDA: { ar: 'إنفيديا', en: 'Nvidia', fr: 'Nvidia' },
  SPY: { ar: 'صندوق إس آند بي 500', en: 'S&P 500 fund', fr: 'Fonds S&P 500' },
  GLD: { ar: 'صندوق الذهب', en: 'Gold fund', fr: 'Fonds or' },
  'KFH.KW': { ar: 'بيت التمويل', en: 'Kuwait Finance House', fr: 'Kuwait Finance House' },
  BTCUSD: { ar: 'بتكوين', en: 'Bitcoin', fr: 'Bitcoin' },
  ETHUSD: { ar: 'إيثريوم', en: 'Ethereum', fr: 'Ethereum' },
};
export const assetName = (locale: AiAnalystLocale, symbol: string) => ASSET_NAMES[symbol]?.[locale] ?? symbol;

/** One sentence on how many indices rose or fell, and the largest move. */
export function marketSentence(locale: AiAnalystLocale, moves: Array<{ name: string; change: number }>) {
  if (!moves.length) return '';
  const count = (value: number) => aiAnalystNumber(locale, value);
  const up = count(moves.filter(item => item.change > 0).length);
  const down = count(moves.filter(item => item.change < 0).length);
  const { name } = moves.reduce((best, item) => Math.abs(item.change) > Math.abs(best.change) ? item : best);
  if (locale === 'ar') return `المؤشرات المرتفعة: ${up}، والمنخفضة: ${down}. أكبر حركة في ${name}.`;
  if (locale === 'fr') return `Indices en hausse : ${up}, en baisse : ${down}. Plus fort mouvement : ${name}.`;
  return `Indices up: ${up}, down: ${down}. Largest move: ${name}.`;
}

/** Plain-language summary built only from the numbers shown beside it. */
export function readingSentence(locale: AiAnalystLocale, item: OverviewReading) {
  const pick = (ar: string, en: string, fr: string) => ({ ar, en, fr })[locale];
  const parts: string[] = [];
  if (item.trend === 'bullish') parts.push(pick('السعر فوق متوسطي 20 و50 يوماً', 'The price is above its 20 and 50-day averages', 'Le prix est au-dessus de ses moyennes à 20 et 50 jours'));
  if (item.trend === 'bearish') parts.push(pick('السعر تحت متوسطي 20 و50 يوماً', 'The price is below its 20 and 50-day averages', 'Le prix est sous ses moyennes à 20 et 50 jours'));
  if (item.trend === 'neutral') parts.push(pick('متوسطات السعر لا تُظهر اتجاهاً واضحاً', 'Price averages show no clear direction', 'Les moyennes de prix ne montrent pas de direction claire'));
  if (item.rsi !== null) parts.push(item.rsi >= 70
    ? pick('الزخم مرتفع جداً', 'momentum is very high', 'le momentum est très élevé')
    : item.rsi <= 30 ? pick('الزخم منخفض جداً', 'momentum is very low', 'le momentum est très faible')
      : pick('الزخم في نطاقه المعتاد', 'momentum is in its normal range', 'le momentum est dans sa zone normale'));
  if (item.volumeRatio !== null) parts.push(item.volumeRatio >= 1.3
    ? pick('حجم التداول أعلى من المعتاد', 'volume is above normal', 'le volume est supérieur à la normale')
    : item.volumeRatio <= 0.7 ? pick('حجم التداول أقل من المعتاد', 'volume is below normal', 'le volume est inférieur à la normale')
      : pick('حجم التداول قريب من المعتاد', 'volume is near normal', 'le volume est proche de la normale'));
  if (!parts.length) return '';
  return `${parts.join(locale === 'ar' ? '، و' : ', ')}.`;
}
