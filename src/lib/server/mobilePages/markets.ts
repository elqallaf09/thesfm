import { assetLabels, caseLabels, copy, factorLabels, horizonLabels, regimeLabels, templateLabels } from '@/components/macro-simulator/copy';
import { GET as loadGold, POST as simulateGold } from '@/app/api/gold-intelligence/route';
import { GET as loadOil } from '@/app/api/market/oil-intelligence/route';
import { ASSETS, FACTORS, HORIZONS, simulate, template, TEMPLATES, type Horizon, type Regime, type Template } from '@/lib/mobile/macroSimulator';
import { calculateOilScenario, DEFAULT_OIL_SCENARIO_INPUT, type OilScenarioInput } from '@/lib/mobile/oilScenario';
import { MAJOR_CURRENCIES } from '@/lib/mobile/pageCurrencies';
import type { MobileScreen, PageBlock, PageRow } from '@/lib/mobile/pageContract';
import type { GoldHorizon, GoldHorizonForecast, GoldScenarioSnapshot, GoldWhatIfResult } from '@/lib/gold-intelligence/types';
import { analyzeRealEstateAsset } from '@/lib/investments/intelligence/analyst';
import { parseRealEstateAsset } from '@/lib/investments/intelligence/request-validation';
import { isRealEstateInvestment } from '@/lib/investments/realEstateHandoff';
import type { OilEvidenceCategorySummary, OilEvidenceItem } from '@/lib/market/oilIntelligence';
import { checkRateLimitWithMetadata } from '@/lib/server/rateLimiter';
import { change, CURRENCY, day, invalid, moment, money, numberFrom, PageProblem, plain, say, toneOf, unavailable, type PageContext, type PageLang } from './context';

const dollars = (value: number, lang: PageLang) => money(value, 'USD', lang);
const range = (low: number | null, high: number | null, lang: PageLang) => low === null || high === null ? '—' : `${plain(low, lang, 0)} – ${plain(high, lang, 0)} $`;
const own = (text: { ar: string; en: string; fr: string }, lang: PageLang) => text[lang];

function modelNote(lang: PageLang): PageBlock {
  return { kind: 'text', muted: true, body: say(lang, 'سيناريوهات محسوبة من نموذج، وليست أسعاراً مضمونة ولا توصية استثمارية.', 'Scenarios from a model, not guaranteed prices or investment advice.', 'Scénarios issus d’un modèle, sans garantie ni conseil en investissement.') };
}

const HORIZONS_GOLD: Array<[GoldHorizon, string, string, string]> = [
  ['24h', 'يوم', '24 hours', '24 heures'], ['7d', 'أسبوع', '1 week', '1 semaine'], ['1m', 'شهر', '1 month', '1 mois'],
  ['3m', '3 أشهر', '3 months', '3 mois'], ['6m', '6 أشهر', '6 months', '6 mois'], ['12m', 'سنة', '1 year', '1 an'],
];

function goldScenarios(forecast: GoldHorizonForecast, lang: PageLang, title: string): PageBlock {
  const names = { base: say(lang, 'الأقرب', 'Base case', 'Central'), bull: say(lang, 'صعود', 'Upside', 'Hausse'), bear: say(lang, 'هبوط', 'Downside', 'Baisse'), tail: say(lang, 'حدث استثنائي', 'Extreme event', 'Événement extrême') };
  return { kind: 'rows', title, items: forecast.scenarios.map(scenario => ({
    id: scenario.id, title: names[scenario.id], detail: lang === 'ar' ? scenario.thesisAr : scenario.thesis,
    value: range(scenario.low, scenario.high, lang), valueDetail: say(lang, `احتمال ${plain(scenario.probability, lang, 0)}%`, `${plain(scenario.probability, lang, 0)}% likely`, `Probabilité ${plain(scenario.probability, lang, 0)} %`),
    tone: scenario.id === 'bull' ? 'rise' as const : scenario.id === 'bear' ? 'fall' as const : undefined,
  })) };
}

export async function goldPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params, values, request } = context;
  await context.owner();
  const wanted = values.horizon ?? params.get('horizon');
  const horizon = HORIZONS_GOLD.find(([id]) => id === wanted)?.[0] ?? '1m';
  const shocks: Record<string, number> = {};
  if (context.action === 'what-if') {
    for (const key of ['dollarPct', 'oilPct', 'realYieldBps'] as const) {
      const value = values[key]?.trim() ? numberFrom(values[key]) : 0;
      const limit = key === 'dollarPct' ? 10 : key === 'oilPct' ? 30 : 100;
      if (value === null || Math.abs(value) > limit) throw invalid(lang, `القيمة لازم تكون بين −${limit} و${limit}.`, `Values must be between −${limit} and ${limit}.`, `La valeur doit être comprise entre −${limit} et ${limit}.`);
      shocks[key] = value;
    }
  }
  const url = new URL('/api/gold-intelligence', request.url), headers = new Headers({ 'x-forwarded-for': request.headers.get('x-forwarded-for') ?? '' });
  const response = context.action === 'what-if'
    ? await simulateGold(new Request(url, { method: 'POST', headers: { ...Object.fromEntries(headers), 'content-type': 'application/json' }, body: JSON.stringify({ horizon, shocks }) }))
    : await loadGold(new Request(url, { headers }));
  if (!response.ok) throw unavailable(lang);
  const { snapshot, simulation } = await response.json() as { snapshot: GoldScenarioSnapshot; simulation?: GoldWhatIfResult };
  const names = Object.fromEntries(HORIZONS_GOLD.map(([id, ar, en, fr]) => [id, say(lang, ar, en, fr)]));
  const forecast = snapshot.horizons.find(item => item.horizon === horizon);
  const drivers = snapshot.drivers.filter(driver => driver.available && driver.score !== null);
  return {
    title: say(lang, 'توقعات الذهب', 'Gold outlook', 'Perspectives de l’or'),
    blocks: [
      { kind: 'headline', label: say(lang, 'سعر الأونصة الآن', 'Ounce price now', 'Cours de l’once'), value: dollars(snapshot.spot.price, lang),
        detail: [snapshot.spot.changePercent === null ? '' : change(snapshot.spot.changePercent, lang, 2), snapshot.spot.asOf ? moment(snapshot.spot.asOf, lang) : ''].filter(Boolean).join(' · ') || undefined,
        tone: snapshot.spot.changePercent === null ? undefined : toneOf(snapshot.spot.changePercent) },
      ...(simulation ? [goldScenarios(simulation.forecast, lang, say(lang, `نتيجة تجربتك بعد ${names[horizon]}`, `Your test after ${names[horizon]}`, `Votre test à ${names[horizon]}`))] : []),
      { kind: 'form', method: 'GET', submit: say(lang, 'عرض', 'Show', 'Afficher'), fields: [{ key: 'horizon', type: 'choice', label: say(lang, 'المدة', 'Horizon', 'Horizon'), value: horizon, options: HORIZONS_GOLD.map(([value]) => ({ value, label: names[value] })) }] },
      ...(forecast ? [goldScenarios(forecast, lang, say(lang, 'السيناريوهات', 'Scenarios', 'Scénarios'))] : []),
      { kind: 'rows', title: say(lang, 'وش يحرك السعر', 'What moves the price', 'Ce qui influence le cours'), items: drivers.map(driver => ({
        id: driver.id, title: lang === 'ar' ? driver.labelAr : driver.label, detail: lang === 'ar' ? driver.explanationAr : driver.explanation,
        value: driver.score! > 0.05 ? say(lang, 'يدعم', 'Supports', 'Soutient') : driver.score! < -0.05 ? say(lang, 'يضغط', 'Weighs', 'Pèse') : say(lang, 'محايد', 'Neutral', 'Neutre'),
        tone: driver.score! > 0.05 ? 'rise' as const : driver.score! < -0.05 ? 'fall' as const : undefined,
      })) },
      { kind: 'form', method: 'POST', action: 'what-if', title: say(lang, 'جرّب: ماذا لو؟', 'Try a what-if', 'Testez une hypothèse'), submit: say(lang, 'احسب', 'Calculate', 'Calculer'), fields: [
        { key: 'horizon', type: 'choice', label: say(lang, 'المدة', 'Horizon', 'Horizon'), value: horizon, options: HORIZONS_GOLD.map(([value]) => ({ value, label: names[value] })) },
        { key: 'dollarPct', type: 'number', label: say(lang, 'تغير الدولار %', 'Dollar change %', 'Variation du dollar %'), value: values.dollarPct ?? '0' },
        { key: 'oilPct', type: 'number', label: say(lang, 'تغير النفط %', 'Oil change %', 'Variation du pétrole %'), value: values.oilPct ?? '0' },
        { key: 'realYieldBps', type: 'number', label: say(lang, 'تغير العائد الحقيقي (نقطة أساس)', 'Real-yield change (basis points)', 'Variation du taux réel (pb)'), value: values.realYieldBps ?? '0' },
      ] },
      modelNote(lang),
    ],
  };
}

type OilQuote = { available?: boolean; price?: number | null; changePercent?: number | null } | null;
type OilPayload = {
  quotes: { brent: OilQuote; wti: OilQuote };
  inventory: { latest: number; weeklyChange: number; asOf: string } | null;
  chokepoints: { hormuz: { millionBarrelsPerDay: number; period: string }; babElMandeb: { millionBarrelsPerDay: number; period: string }; source: string } | null;
  evidence: { categories: OilEvidenceCategorySummary[]; items: OilEvidenceItem[] };
};
const OIL_FIELDS: Array<[keyof OilScenarioInput, number, number, string, string, string]> = [
  ['hormuzDisruptionPct', 0, 100, 'تعطل هرمز %', 'Hormuz disruption %', 'Perturbation d’Ormuz %'],
  ['babElMandebDisruptionPct', 0, 100, 'تعطل باب المندب %', 'Bab el-Mandeb disruption %', 'Perturbation de Bab el-Mandeb %'],
  ['offlineProductionMbd', 0, 20, 'إنتاج متوقف (مليون برميل يومياً)', 'Output offline (million b/d)', 'Production à l’arrêt (M b/j)'],
  ['demandChangePct', -15, 15, 'تغير الطلب %', 'Demand change %', 'Variation de la demande %'],
  ['durationDays', 1, 365, 'المدة بالأيام', 'Duration in days', 'Durée en jours'],
];

export async function oilPage(context: PageContext): Promise<MobileScreen> {
  const { lang, values, request } = context;
  await context.owner();
  const response = await loadOil(new Request(new URL('/api/market/oil-intelligence', request.url), { headers: { 'x-forwarded-for': request.headers.get('x-forwarded-for') ?? '' } }) as never);
  if (!response?.ok) throw unavailable(lang);
  const data = await response.json() as OilPayload;
  const brent = data.quotes.brent?.available ? data.quotes.brent : null, wti = data.quotes.wti?.available ? data.quotes.wti : null;
  const blocks: PageBlock[] = [{ kind: 'headline', label: say(lang, 'برنت', 'Brent', 'Brent'), value: brent?.price ? dollars(brent.price, lang) : '—', detail: brent?.changePercent == null ? say(lang, 'السعر غير متوفر الآن', 'Price unavailable now', 'Cours indisponible') : change(brent.changePercent, lang, 2), tone: brent?.changePercent == null ? undefined : toneOf(brent.changePercent) }];
  const figures = [
    ...(wti?.price ? [{ label: say(lang, 'الخام الأمريكي', 'WTI', 'WTI'), value: dollars(wti.price, lang), detail: wti.changePercent == null ? undefined : change(wti.changePercent, lang, 2) }] : []),
    ...(data.inventory ? [{ label: say(lang, 'مخزون أمريكا', 'US stocks', 'Stocks américains'), value: say(lang, `${plain(data.inventory.latest, lang, 1)} مليون برميل`, `${plain(data.inventory.latest, lang, 1)}M barrels`, `${plain(data.inventory.latest, lang, 1)} M barils`), detail: say(lang, `${plain(data.inventory.weeklyChange, lang, 1)} عن الأسبوع السابق`, `${plain(data.inventory.weeklyChange, lang, 1)} on the week`, `${plain(data.inventory.weeklyChange, lang, 1)} sur la semaine`) }] : []),
    ...(data.chokepoints ? [{ label: say(lang, 'عبور هرمز', 'Through Hormuz', 'Transit d’Ormuz'), value: say(lang, `${plain(data.chokepoints.hormuz.millionBarrelsPerDay, lang, 1)} مليون ب/ي`, `${plain(data.chokepoints.hormuz.millionBarrelsPerDay, lang, 1)}M b/d`, `${plain(data.chokepoints.hormuz.millionBarrelsPerDay, lang, 1)} M b/j`), detail: data.chokepoints.hormuz.period }] : []),
  ];
  if (figures.length) blocks.push({ kind: 'figures', items: figures });
  if (context.action === 'what-if') {
    const input = { ...DEFAULT_OIL_SCENARIO_INPUT };
    const reference = numberFrom(values.referencePrice);
    if (!reference || reference <= 0 || reference > 500) throw invalid(lang, 'اكتب سعر بداية بين 1 و500 دولار.', 'Enter a starting price between 1 and 500 dollars.', 'Saisissez un prix de départ entre 1 et 500 dollars.');
    input.referencePrice = reference;
    for (const [key, min, max] of OIL_FIELDS) {
      const value = values[key]?.trim() ? numberFrom(values[key]) : DEFAULT_OIL_SCENARIO_INPUT[key];
      if (value === null || value < min || value > max) throw invalid(lang, 'فيه رقم خارج الحدود. راجع القيم.', 'One of the numbers is out of range.', 'Une valeur est hors limites.');
      input[key] = value;
    }
    const result = calculateOilScenario(input, data.chokepoints ? { hormuzReferenceMbd: data.chokepoints.hormuz.millionBarrelsPerDay, babElMandebReferenceMbd: data.chokepoints.babElMandeb.millionBarrelsPerDay, sourceLabel: data.chokepoints.source, referencePeriod: data.chokepoints.hormuz.period } : undefined);
    const names = { lower: say(lang, 'أثر محدود', 'Milder', 'Effet limité'), central: say(lang, 'الأثر الأساسي', 'Central', 'Central'), higher: say(lang, 'أثر أقوى', 'Stronger', 'Effet renforcé') };
    blocks.push({ kind: 'rows', title: say(lang, 'نتيجة تجربتك', 'Your test', 'Votre test'), items: result.scenarios.map(band => ({ id: band.id, title: names[band.id], value: dollars(band.priceMid, lang), valueDetail: change(band.modeledChangePct, lang), tone: toneOf(band.modeledChangePct) })) });
  }
  blocks.push({ kind: 'form', method: 'POST', action: 'what-if', title: say(lang, 'جرّب: ماذا لو؟', 'Try a what-if', 'Testez une hypothèse'), submit: say(lang, 'احسب', 'Calculate', 'Calculer'), fields: [
    { key: 'referencePrice', type: 'number', required: true, label: say(lang, 'سعر البداية ($)', 'Starting price ($)', 'Prix de départ ($)'), value: values.referencePrice ?? (brent?.price ? String(brent.price) : '') },
    ...OIL_FIELDS.map(([key, , , ar, en, fr]) => ({ key, type: 'number' as const, label: say(lang, ar, en, fr), value: values[key] ?? String(DEFAULT_OIL_SCENARIO_INPUT[key]) })),
  ] });
  const news = data.evidence.items.filter(item => item.kind === 'news').slice(0, 10);
  if (news.length) blocks.push({ kind: 'rows', title: say(lang, 'أخبار مؤثرة', 'News that matters', 'Actualités importantes'), items: news.map((item): PageRow => ({ id: item.id, title: item.title, detail: `${item.source} · ${moment(item.publishedAt, lang)}`, url: item.url?.startsWith('https://') ? item.url : undefined })) });
  blocks.push(modelNote(lang));
  return { title: say(lang, 'توقعات النفط', 'Oil outlook', 'Perspectives du pétrole'), blocks };
}

export async function simulatorPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params } = context;
  const event = TEMPLATES.find(id => id === params.get('event')) ?? 'hike' as Template;
  const input = template(event);
  const regime = (['balanced', 'inflationary', 'recessionary'] as Regime[]).find(id => id === params.get('regime'));
  const horizon = HORIZONS.find(id => id === params.get('horizon')) as Horizon | undefined;
  if (regime) input.regime = regime;
  input.horizon = horizon ?? '1m';
  const report = simulate(input), reference = report.scenarios.find(item => item.id === 'reference')!;
  return {
    title: say(lang, 'مختبر المحاكاة', 'Simulation lab', 'Laboratoire de simulation'),
    blocks: [
      { kind: 'text', body: own(copy.subtitle, lang) },
      { kind: 'form', method: 'GET', submit: own(copy.run, lang), fields: [
        { key: 'event', type: 'choice', label: say(lang, 'الحدث', 'Event', 'Événement'), value: event, options: TEMPLATES.map(value => ({ value, label: own(templateLabels[value], lang) })) },
        { key: 'regime', type: 'choice', label: own(copy.world, lang), value: input.regime, options: (['balanced', 'inflationary', 'recessionary'] as const).map(value => ({ value, label: own(regimeLabels[value], lang) })) },
        { key: 'horizon', type: 'choice', label: say(lang, 'المدة', 'Horizon', 'Horizon'), value: input.horizon, options: HORIZONS.map(value => ({ value, label: own(horizonLabels[value], lang) })) },
      ] },
      { kind: 'rows', title: own(copy.portfolioImpact, lang), note: say(lang, 'على محفظة تجريبية متنوعة', 'On a mixed sample portfolio', 'Sur un portefeuille type diversifié'), items: report.scenarios.map(item => ({ id: item.id, title: own(caseLabels[item.id], lang), value: change(item.impact, lang), tone: toneOf(item.impact) })) },
      { kind: 'rows', title: own(copy.markets, lang), items: ASSETS.filter(asset => asset !== 'cash').map(asset => ({ id: asset, title: own(assetLabels[asset], lang), value: change(reference.returns[asset], lang), tone: toneOf(reference.returns[asset]) })) },
      { kind: 'rows', title: own(copy.transmission, lang), items: FACTORS.map(factor => { const value = reference.factors[factor]; return { id: factor, title: own(factorLabels[factor], lang), value: own(Math.abs(value) < 0.005 ? copy.neutral : value > 0 ? copy.positive : copy.negative, lang) }; }) },
      { kind: 'text', muted: true, body: own(copy.disclaimer, lang) },
    ],
  };
}

const PROPERTY_TYPES: Array<[string, string, string, string]> = [['LAND', 'أرض', 'Land', 'Terrain'], ['HOUSE', 'بيت', 'House', 'Maison'], ['APARTMENT', 'شقة', 'Apartment', 'Appartement'], ['BUILDING', 'عمارة', 'Building', 'Immeuble'], ['COMMERCIAL', 'تجاري', 'Commercial', 'Commercial']];
/** Countries with a connected official source; New York City and Chicago in the United States. */
const PROPERTY_COUNTRIES: Array<[string, string, string, string]> = [['QA', 'قطر', 'Qatar', 'Qatar'], ['GB', 'بريطانيا', 'United Kingdom', 'Royaume-Uni'], ['US', 'أمريكا (نيويورك وشيكاغو)', 'United States (New York, Chicago)', 'États-Unis (New York, Chicago)']];

async function propertyResult(context: PageContext, userId: string): Promise<PageBlock[]> {
  const { lang, values } = context;
  const rate = checkRateLimitWithMetadata(userId, { max: 6, windowMs: 60_000, prefix: 'property-analysis' });
  if (!rate.allowed) throw new PageProblem('RATE_LIMITED', 429, say(lang, 'طلبات كثيرة. انتظر دقيقة وأعد المحاولة.', 'Too many requests. Wait a minute and retry.', 'Trop de demandes. Patientez une minute.'));
  const area = values.area?.trim() ? numberFrom(values.area) : null;
  if (!values.city?.trim()) throw invalid(lang, 'اكتب المدينة.', 'Enter the city.', 'Saisissez la ville.');
  if (values.area?.trim() && (area === null || area <= 0)) throw invalid(lang, 'اكتب المساحة بالمتر المربع.', 'Enter the area in square metres.', 'Saisissez la surface en mètres carrés.');
  const currency = CURRENCY.test(values.currency ?? '') ? values.currency : 'USD', land = values.propertyType === 'LAND';
  const asset = parseRealEstateAsset({ countryCode: values.country, propertyType: values.propertyType, city: values.city, district: values.district, ...(area ? land ? { landArea: area, landAreaUnit: 'M2' } : { builtArea: area, builtAreaUnit: 'M2' } : {}) });
  if (!asset) throw invalid(lang, 'راجع بيانات العقار.', 'Check the property details.', 'Vérifiez les informations du bien.');
  const analysis = await analyzeRealEstateAsset(asset, currency, [], area ? 'valuation' : 'market_context').catch(() => { throw unavailable(lang); });
  const blocks: PageBlock[] = [], value = analysis.valuation;
  if (analysis.status === 'VALUED' && value?.midpointValue && value.currency) {
    blocks.push({ kind: 'headline', label: say(lang, 'القيمة التقديرية', 'Estimated value', 'Valeur estimée'), value: money(value.midpointValue, value.currency, lang), detail: value.lowValue && value.highValue ? `${money(value.lowValue, value.currency, lang)} – ${money(value.highValue, value.currency, lang)}` : undefined });
    blocks.push({ kind: 'figures', items: [
      ...(value.midpointPerM2 ? [{ label: say(lang, 'سعر المتر', 'Per m²', 'Prix au m²'), value: money(value.midpointPerM2, value.currency, lang) }] : []),
      { label: say(lang, 'صفقات مشابهة', 'Similar sales', 'Ventes similaires'), value: plain(analysis.evidenceCount, lang, 0) },
    ] });
  } else {
    blocks.push({ kind: 'text', title: say(lang, 'ما تكفي الصفقات للتقييم', 'Not enough sales to value it', 'Ventes insuffisantes pour estimer'), body: say(lang, 'ما لقينا صفقات رسمية حديثة كافية لهذا العقار، فما نعطيك رقم تخميني. تحت السجلات الرسمية المتوفرة.', 'There are not enough recent official sales for this property, so no guessed figure is shown. Any official records are below.', 'Les ventes officielles récentes sont insuffisantes ; aucune estimation n’est donnée. Les données officielles disponibles figurent ci-dessous.') });
  }
  const official = analysis.officialContext;
  if (official?.records.length) blocks.push({ kind: 'rows', title: say(lang, 'سجلات رسمية', 'Official records', 'Données officielles'), note: official.sourceName, items: official.records.slice(0, 20).map(record => ({
    id: record.id, title: (lang === 'ar' ? record.districtAr || record.municipalityAr : '') || record.district || record.municipality, detail: [day(record.observedOn, lang), record.areaM2 ? `${plain(record.areaM2, lang, 0)} m²` : ''].filter(Boolean).join(' · '),
    value: record.reportedValue === null ? undefined : record.currency ? money(record.reportedValue, record.currency, lang) : plain(record.reportedValue, lang, 0), url: record.sourceUrl.startsWith('https://') ? record.sourceUrl : undefined,
  })) });
  return blocks;
}

export async function realEstatePage(context: PageContext): Promise<MobileScreen> {
  const { lang, values } = context;
  const owner = await context.owner();
  const result = context.action === 'analyze' ? await propertyResult(context, owner.userId) : [];
  const saved = await owner.client.from('investment_items').select('id,name,asset_name,type,asset_type,native_market_value,native_currency').eq('user_id', owner.userId).order('created_at', { ascending: false }).limit(500);
  if (saved.error) throw unavailable(lang);
  const properties = (saved.data ?? []).filter(row => isRealEstateInvestment({ assetType: row.asset_type, type: row.type }));
  const options = (rows: Array<[string, string, string, string]>) => rows.map(([value, ar, en, fr]) => ({ value, label: say(lang, ar, en, fr) }));
  return {
    title: say(lang, 'محلل العقار', 'Property analyst', 'Analyste immobilier'),
    blocks: [
      ...result,
      { kind: 'form', method: 'POST', action: 'analyze', title: say(lang, 'قيّم عقار', 'Value a property', 'Estimer un bien'), submit: say(lang, 'حلّل', 'Analyse', 'Analyser'), note: say(lang, 'من سجلات البيع الرسمية المربوطة، بدون أرقام تخمينية.', 'From connected official sale records, with no guessed figures.', 'À partir des ventes officielles connectées, sans chiffre inventé.'), fields: [
        { key: 'country', type: 'choice', label: say(lang, 'الدولة', 'Country', 'Pays'), value: values.country ?? 'QA', options: options(PROPERTY_COUNTRIES) },
        { key: 'city', type: 'text', required: true, label: say(lang, 'المدينة', 'City', 'Ville'), value: values.city },
        { key: 'district', type: 'text', label: say(lang, 'المنطقة (اختياري)', 'District (optional)', 'Quartier (facultatif)'), value: values.district },
        { key: 'propertyType', type: 'choice', label: say(lang, 'النوع', 'Type', 'Type'), value: values.propertyType ?? 'HOUSE', options: options(PROPERTY_TYPES) },
        { key: 'area', type: 'number', label: say(lang, 'المساحة (م²)', 'Area (m²)', 'Surface (m²)'), value: values.area },
        { key: 'currency', type: 'choice', label: say(lang, 'عملة النتيجة', 'Result currency', 'Devise du résultat'), value: values.currency ?? 'USD', options: MAJOR_CURRENCIES.map(value => ({ value, label: value })) },
      ] },
      { kind: 'rows', title: say(lang, 'عقاراتي', 'My properties', 'Mes biens'), empty: say(lang, 'ما فيه عقارات في محفظتك.', 'No properties in your portfolio.', 'Aucun bien dans votre portefeuille.'), items: properties.map(row => ({ id: String(row.id), title: String(row.name ?? row.asset_name ?? ''), value: row.native_market_value == null ? undefined : money(Number(row.native_market_value), row.native_currency || 'KWD', lang) })) },
    ],
  };
}
