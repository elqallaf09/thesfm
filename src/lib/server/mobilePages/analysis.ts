import { NextRequest } from 'next/server';
import { POST as askMarket } from '@/app/api/intelligence/chat/route';
import { POST as runAnalysis } from '@/app/api/intelligence/analyze/route';
import { GET as searchMarket } from '@/app/api/market/search/route';
import { INTELLIGENCE_ASSET_TYPES, type AnalysisResult, type DirectionalBias, type IntelligenceAssetType, type IntelligenceFactorKey } from '@/domain/intelligence/contracts';
import type { MobileScreen, PageBlock, PageTone } from '@/lib/mobile/pageContract';
import { loadShariahPublicCatalog } from '@/lib/server/shariahPublicCatalog';
import { assetPrice } from './asset';
import { day, invalid, moment, PageProblem, plain, say, unavailable, type PageContext, type PageLang } from './context';

const SYMBOL = /^[A-Za-z0-9.^=:_/-]{1,32}$/;
type Catalog = Awaited<ReturnType<typeof loadShariahPublicCatalog>>['items'];
type CatalogItem = Catalog[number];

function forward(context: PageContext, path: string, body?: unknown) {
  const headers = new Headers({ 'x-forwarded-for': context.request.headers.get('x-forwarded-for') ?? '' });
  const token = context.request.headers.get('authorization');
  if (token) headers.set('authorization', token);
  if (body) headers.set('content-type', 'application/json');
  return new NextRequest(new URL(path, context.request.url), { method: body ? 'POST' : 'GET', headers, ...(body ? { body: JSON.stringify(body) } : {}) });
}

export function shariahLabel(status: string, lang: PageLang): { text: string; tone?: PageTone } {
  if (status === 'compliant') return { text: say(lang, '✓ متوافق مع الشريعة', '✓ Shariah compliant', '✓ Conforme à la charia'), tone: 'rise' };
  if (status === 'non_compliant') return { text: say(lang, '✕ غير متوافق', '✕ Not compliant', '✕ Non conforme'), tone: 'fall' };
  if (status === 'needs_review') return { text: say(lang, 'لم يُحسم', 'Not decided', 'Non tranché') };
  return { text: say(lang, 'غير مصنف', 'Unclassified', 'Non classé') };
}
const reviewed = (item: CatalogItem, lang: PageLang) => [item.screeningSource === 'Boubyan Capital' ? say(lang, 'بوبيان كابيتال', 'Boubyan Capital', 'Boubyan Capital') : item.shariahStatus === 'compliant' ? say(lang, 'جهة شرعية منشورة', 'Published Shariah opinion', 'Avis charia publié') : say(lang, 'فحص SFM', 'SFM screening', 'Filtre SFM'), item.lastScreenedAt ? day(item.lastScreenedAt, lang) : ''].filter(Boolean).join(' · ');

/** One listing's published status. A missing or unreadable catalogue adds nothing. */
export async function shariahBlock(symbol: string, lang: PageLang): Promise<PageBlock[]> {
  const items = await loadShariahPublicCatalog({ now: new Date() }).then(result => result.items, () => [] as Catalog);
  const item = items.find(row => row.providerSymbol?.toUpperCase() === symbol);
  if (!item) return [];
  const status = shariahLabel(item.shariahStatus, lang);
  return [{ kind: 'rows', items: [{ id: 'shariah', title: say(lang, 'الحكم الشرعي', 'Shariah status', 'Statut charia'), detail: reviewed(item, lang), value: status.text, tone: status.tone }] }];
}

export async function shariahPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params } = context, query = (params.get('q') ?? '').trim().toLowerCase().slice(0, 80);
  const filter = ['compliant', 'non_compliant', 'needs_review'].includes(params.get('status') ?? '') ? params.get('status')! : 'all';
  const { items } = await loadShariahPublicCatalog({ now: new Date() }).catch(() => { throw unavailable(lang); });
  const order = { compliant: 0, non_compliant: 1, needs_review: 2, unclassified: 3 } as Record<string, number>;
  const shown = items.filter(item => (filter === 'all' || item.shariahStatus === filter) && (!query || [item.symbol, item.name, item.providerSymbol].some(value => value?.toLowerCase().includes(query))))
    .sort((left, right) => (order[left.shariahStatus] ?? 9) - (order[right.shariahStatus] ?? 9) || left.symbol.localeCompare(right.symbol));
  const labels: Array<[string, string]> = [['all', say(lang, 'الكل', 'All', 'Tous')], ...['compliant', 'non_compliant', 'needs_review'].map((status): [string, string] => [status, shariahLabel(status, lang).text.replace(/^[✓✕] /, '')])];
  return {
    title: say(lang, 'الأسهم الشرعية', 'Shariah stocks', 'Actions charia'),
    blocks: [
      { kind: 'form', method: 'GET', submit: say(lang, 'ابحث', 'Search', 'Rechercher'), fields: [
        { key: 'q', type: 'text', label: say(lang, 'اسم الشركة أو الرمز', 'Company or symbol', 'Entreprise ou symbole'), value: params.get('q') ?? '', placeholder: 'GOOGL' },
        { key: 'status', type: 'choice', label: say(lang, 'النتيجة', 'Result', 'Résultat'), value: filter, options: labels.map(([value, label]) => ({ value, label })) },
      ] },
      { kind: 'rows', note: say(lang, `${plain(shown.length, lang, 0)} نتيجة`, `${plain(shown.length, lang, 0)} results`, `${plain(shown.length, lang, 0)} résultats`), empty: say(lang, 'السهم غير موجود في القائمة. هذا ما يعني إنه متوافق أو غير متوافق.', 'Not in the list. That says nothing about whether it is compliant.', 'Absent de la liste, ce qui ne préjuge pas de sa conformité.'),
        items: shown.slice(0, 80).map(item => { const status = shariahLabel(item.shariahStatus, lang); return { id: item.canonicalSecurityId ?? item.symbol, title: item.name, detail: `${item.symbol} · ${reviewed(item, lang)}`, value: status.text, tone: status.tone, ...(item.providerSymbol ? { link: { page: 'asset', params: { symbol: item.providerSymbol, name: item.name } } } : {}) }; }) },
      { kind: 'text', muted: true, body: say(lang, '«متوافق» يعني إن السهم مدرج في قائمة منشورة من جهة شرعية. «لم يُحسم» يعني البيانات ناقصة، مو إنه غير متوافق. القائمة للاسترشاد وليست فتوى.', '“Compliant” means the stock is on a list published by a Shariah body. “Not decided” means data is missing, not that it fails. This is guidance, not a fatwa.', '« Conforme » signifie que le titre figure sur une liste publiée par une instance charia. « Non tranché » signale des données manquantes. Ceci n’est pas une fatwa.') },
    ],
  };
}

type Found = { symbol?: string; displaySymbol?: string; name?: string; companyNameAr?: string | null; assetType?: string; exchange?: string | null; market?: string | null };
export function analysisType(value: string | undefined | null): IntelligenceAssetType {
  const type = (value ?? '').toUpperCase();
  if ((INTELLIGENCE_ASSET_TYPES as readonly string[]).includes(type)) return type as IntelligenceAssetType;
  return ['METAL', 'GOLD', 'ENERGY'].includes(type) ? 'COMMODITY' : type === 'ETF' ? 'FUND' : 'STOCK';
}

export async function analystPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params } = context, query = (params.get('q') ?? '').trim().slice(0, 80);
  const popular: Array<[string, string, string]> = [['XAUUSD', 'COMMODITY', say(lang, 'الذهب', 'Gold', 'Or')], ['KFH.KW', 'STOCK', say(lang, 'بيت التمويل الكويتي', 'Kuwait Finance House', 'Kuwait Finance House')], ['2222.SR', 'STOCK', say(lang, 'أرامكو السعودية', 'Saudi Aramco', 'Saudi Aramco')], ['AAPL', 'STOCK', say(lang, 'أبل', 'Apple', 'Apple')], ['BTC-USD', 'CRYPTO', say(lang, 'بيتكوين', 'Bitcoin', 'Bitcoin')]];
  let found: Found[] = [];
  if (query) {
    const response = await searchMarket(forward(context, `/api/market/search?query=${encodeURIComponent(query)}`));
    if (!response.ok) throw unavailable(lang);
    found = (await response.json() as { results?: Found[] }).results ?? [];
  }
  const rows = query ? found.filter(item => SYMBOL.test(item.displaySymbol ?? item.symbol ?? '')).slice(0, 25).map(item => {
    const symbol = (item.displaySymbol ?? item.symbol)!, name = (lang === 'ar' ? item.companyNameAr : null) || item.name || symbol;
    return { id: `${symbol}:${item.exchange ?? ''}`, title: name, detail: [symbol, item.exchange ?? item.market].filter(Boolean).join(' · '), link: { page: 'analysis', params: { symbol, type: analysisType(item.assetType), name } } };
  }) : popular.map(([symbol, type, name]) => ({ id: symbol, title: name, detail: symbol, link: { page: 'analysis', params: { symbol, type, name } } }));
  return {
    title: say(lang, 'تحليل أصل', 'Analyse an asset', 'Analyser un actif'),
    blocks: [
      { kind: 'form', method: 'GET', submit: say(lang, 'ابحث', 'Search', 'Rechercher'), fields: [{ key: 'q', type: 'text', label: say(lang, 'اسم الأصل أو رمزه', 'Name or symbol', 'Nom ou symbole'), value: query, placeholder: say(lang, 'مثال: ذهب، أبل، بيتك', 'For example: gold, Apple', 'Par exemple : or, Apple') }] },
      { kind: 'rows', title: query ? say(lang, 'اختر الأصل', 'Choose the asset', 'Choisissez l’actif') : say(lang, 'ابدأ بسرعة', 'Quick start', 'Démarrage rapide'), empty: say(lang, 'ما لقينا أصل بهذا الاسم.', 'No asset has that name.', 'Aucun actif ne porte ce nom.'), items: rows },
    ],
  };
}

const bias = (value: DirectionalBias, lang: PageLang): { value: string; tone?: PageTone } => {
  const text = String(value).toUpperCase();
  if (text.includes('BULL') || text === 'POSITIVE') return { value: say(lang, 'صاعد', 'Up', 'Haussier'), tone: 'rise' };
  if (text.includes('BEAR') || text === 'NEGATIVE') return { value: say(lang, 'هابط', 'Down', 'Baissier'), tone: 'fall' };
  return { value: say(lang, 'غير واضح', 'Unclear', 'Incertain') };
};
const FACTORS: Record<IntelligenceFactorKey, [string, string, string]> = {
  TECHNICAL: ['الاتجاه الفني', 'Technical trend', 'Tendance technique'], FUNDAMENTAL: ['أرقام الشركة', 'Company figures', 'Fondamentaux'], SENTIMENT: ['مزاج المتداولين', 'Trader sentiment', 'Sentiment'], NEWS: ['الأخبار', 'News', 'Actualités'], MACRO: ['الاقتصاد', 'Economy', 'Économie'],
  MOMENTUM: ['قوة الحركة', 'Momentum', 'Momentum'], LIQUIDITY: ['السيولة', 'Liquidity', 'Liquidité'], VOLATILITY: ['التذبذب', 'Volatility', 'Volatilité'], RISK: ['المخاطرة', 'Risk', 'Risque'], SHARIA: ['الشريعة', 'Shariah', 'Charia'],
};

function resultBlocks(result: AnalysisResult, symbol: string, lang: PageLang): PageBlock[] {
  const call = { BUY: [say(lang, 'شراء', 'Buy', 'Achat'), 'rise'], SELL: [say(lang, 'بيع', 'Sell', 'Vente'), 'fall'], WAIT: [say(lang, 'انتظر', 'Wait', 'Attendre'), undefined], INSUFFICIENT_DATA: [say(lang, 'البيانات ما تكفي', 'Not enough data', 'Données insuffisantes'), undefined] }[result.recommendation] as [string, PageTone | undefined];
  const risk = { LOW: say(lang, 'منخفضة', 'Low', 'Faible'), MEDIUM: say(lang, 'متوسطة', 'Medium', 'Moyen'), HIGH: say(lang, 'عالية', 'High', 'Élevé'), VERY_HIGH: say(lang, 'عالية جداً', 'Very high', 'Très élevé'), UNAVAILABLE: '—' }[result.risk];
  const factors = result.factors.filter(factor => factor.availability !== 'UNAVAILABLE' && !['RISK', 'SHARIA', 'LIQUIDITY', 'VOLATILITY'].includes(factor.factor));
  const price = result.marketPrice;
  return [
    { kind: 'headline', label: say(lang, 'قراءة المحرك', 'Engine reading', 'Lecture du moteur'), value: call[0], tone: call[1], ...(result.recommendation === 'INSUFFICIENT_DATA' ? {} : { share: result.confidence / 100, detail: say(lang, `ثقة ${plain(result.confidence, lang, 0)}% في الأدلة، وليست احتمال ربح`, `${plain(result.confidence, lang, 0)}% confidence in the evidence, not odds of profit`, `Confiance de ${plain(result.confidence, lang, 0)} % dans les données, pas une probabilité de gain`) }) },
    { kind: 'figures', items: [
      ...(price.available ? [{ label: say(lang, 'السعر', 'Price', 'Cours'), value: assetPrice(price.value, symbol.endsWith('.KW') && price.value > 20 ? '' : symbol, price.currency, lang), detail: price.observedAt ? moment(price.observedAt, lang) : undefined }] : []),
      { label: say(lang, 'المخاطرة', 'Risk', 'Risque'), value: risk }, { label: say(lang, 'اكتمال البيانات', 'Data coverage', 'Couverture des données'), value: `${plain(result.dataCompleteness.percentage, lang, 0)}%` },
    ] },
    { kind: 'rows', title: say(lang, 'على أي أساس؟', 'Based on what?', 'Sur quelle base ?'), empty: say(lang, 'ما توفرت عوامل كافية.', 'Too few factors were available.', 'Trop peu de facteurs disponibles.'), items: factors.map(factor => ({ id: factor.factor, title: say(lang, ...FACTORS[factor.factor]), ...bias(factor.directionalBias, lang) })) },
  ];
}

async function analyse(context: PageContext, symbol: string, assetType: IntelligenceAssetType, retry = true): Promise<AnalysisResult> {
  const { lang } = context;
  const response = await runAnalysis(forward(context, '/api/intelligence/analyze', { asset: { symbol, assetType }, horizon: 'SWING', locale: lang, requestedModules: [], source: 'SMART_MARKET_ANALYSIS', forceRefresh: false }));
  const body = await response.json().catch(() => null) as { result?: AnalysisResult; error?: { code?: string } } | null;
  if (response.ok && body?.result) return body.result;
  const code = body?.error?.code ?? '';
  // The first call for an asset can lose its price source; the second normally finds it ready.
  if (retry && ['PROVIDER_TIMEOUT', 'PROVIDER_UNAVAILABLE'].includes(code)) return analyse(context, symbol, assetType, false);
  if (response.status === 429) throw new PageProblem('RATE_LIMITED', 429, say(lang, 'طلبات كثيرة. انتظر دقيقة وأعد المحاولة.', 'Too many requests. Wait a minute and retry.', 'Trop de demandes. Patientez une minute.'));
  if (['INVALID_SYMBOL', 'INVALID_ASSET', 'UNSUPPORTED_ASSET', 'INSUFFICIENT_MARKET_DATA', 'STALE_DATA', 'INVALID_REQUEST'].includes(code)) throw invalid(lang, 'ما تتوفر أسعار كافية لتحليل هذا الأصل.', 'There are not enough prices to analyse this asset.', 'Les cours sont insuffisants pour analyser cet actif.');
  throw new PageProblem('PROVIDER_UNAVAILABLE', 503, say(lang, 'مصدر الأسعار ما رد. أعد المحاولة بعد لحظات.', 'The price source did not answer. Try again in a moment.', 'La source de cours n’a pas répondu. Réessayez dans un instant.'));
}

export async function analysisPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params, values } = context, symbol = (params.get('symbol') ?? '').trim().toUpperCase(), type = analysisType(params.get('type'));
  if (!SYMBOL.test(symbol)) throw invalid(lang, 'الرمز غير صحيح.', 'That symbol is not valid.', 'Ce symbole n’est pas valide.');
  let answer: PageBlock[] = [];
  if (context.action === 'ask') {
    await context.owner();
    const question = values.question?.trim() ?? '';
    if (!question || question.length > 2000) throw invalid(lang, 'اكتب سؤالك.', 'Write your question.', 'Écrivez votre question.');
    const response = await askMarket(forward(context, '/api/intelligence/chat', { domain: 'market', messages: [{ role: 'user', content: question }], asset: { symbol, assetType: type }, locale: lang, sourceRoute: '/ai-analyst/assistant' }));
    const body = await response.json().catch(() => null) as { ok?: boolean; text?: string } | null;
    if (response.status === 429) throw new PageProblem('RATE_LIMITED', 429, say(lang, 'وصلت حد الأسئلة لليوم.', 'You have reached today’s question limit.', 'Limite quotidienne de questions atteinte.'));
    if (!response.ok || !body?.ok || !body.text) throw new PageProblem('PROVIDER_UNAVAILABLE', 503, say(lang, 'المساعد ما رد. أعد المحاولة بعد لحظات.', 'The assistant did not answer. Try again in a moment.', 'L’assistant n’a pas répondu. Réessayez dans un instant.'));
    answer = [{ kind: 'text', title: question, body: body.text }];
  }
  const [result, shariah] = await Promise.all([analyse(context, symbol, type), type === 'STOCK' || type === 'FUND' ? shariahBlock(symbol, lang) : []]);
  return {
    title: params.get('name')?.trim().slice(0, 80) || result.asset.name || symbol,
    blocks: [
      ...answer, ...resultBlocks(result, symbol, lang), ...shariah,
      { kind: 'rows', items: [{ id: 'asset', title: say(lang, 'السعر والرسم البياني', 'Price and chart', 'Cours et graphique'), link: { page: 'asset', params: { symbol: symbol === 'XAUUSD' ? 'GC=F' : symbol, name: params.get('name') ?? result.asset.name ?? symbol } } }] },
      { kind: 'form', method: 'POST', action: 'ask', title: say(lang, 'اسأل عن هذا الأصل', 'Ask about this asset', 'Posez une question'), submit: say(lang, 'اسأل', 'Ask', 'Demander'), fields: [{ key: 'question', type: 'multiline', required: true, label: say(lang, 'سؤالك', 'Your question', 'Votre question') }] },
      { kind: 'text', muted: true, body: say(lang, 'قراءة آلية للمعلومات، وليست توصية شخصية بالشراء أو البيع.', 'An automated reading for information, not personal advice to buy or sell.', 'Lecture automatique à titre d’information, sans conseil personnel.') },
    ],
  };
}
