import { NextRequest } from 'next/server';
import { GET as loadNews } from '@/app/api/market-news/route';
import { fetchTraderQuotes } from '@/lib/trader/marketQuotes';
import type { MobileScreen, PageBlock, PageRow, PageTone } from '@/lib/mobile/pageContract';
import { TV_SESSIONS } from '@/lib/markets-tv/sessions';
import { sessionTimeline } from '@/lib/markets-tv/sessionTimeline';
import { getEconomicCalendar } from '@/lib/providers/economic-calendar';
import { HOLDING_COLUMNS, valuePortfolio, type Holding, type HoldingRow } from '@/lib/server/portfolioValue';
import { shariahBlock } from './analysis';
import { assetPrice, priceHistory, type Candle } from './asset';
import { change, day, invalid, moment, money, plain, say, toneOf, unavailable, type PageContext, type PageLang } from './context';

const SYMBOL = /^[A-Z0-9.^=-]{1,24}$/;
const DAY_MS = 86_400_000;
export const logoOf = (symbol: string) => `/api/mobile/logo/${encodeURIComponent(symbol)}`;
export const signed = (value: number, currency: string, lang: PageLang) => `${value > 0 ? '+' : ''}${money(value, currency, lang)}`;
/** Extra parts of a page never hold up its figures. */
export const within = <T>(work: Promise<T>, timeout: number): Promise<T | null> => Promise.race([work.catch(() => null), new Promise<null>(resolve => { setTimeout(resolve, timeout, null); })]);

export async function holdingRows(context: PageContext) {
  const { client, userId } = await context.owner(), { data, error } = await client.from('investment_items').select(HOLDING_COLUMNS).eq('user_id', userId).order('created_at', { ascending: false }).limit(300);
  if (error) throw unavailable(context.lang);
  return (data ?? []) as unknown as HoldingRow[];
}

export type Together = { symbol: string; name: string; code: string; value: number; quantity: number; dayChange: number; dayPercent: number | null; profit: number | null; cost: number };
/** Records of one stock on several platforms are one stock to its owner. */
export function joined(holdings: Holding[]): Together[] {
  const found = new Map<string, Together>();
  for (const item of holdings) {
    if (!item.quoteSymbol || item.value === null) continue;
    const known = found.get(item.quoteSymbol) ?? { symbol: item.quoteSymbol, name: item.name, code: item.symbol ?? item.quoteSymbol, value: 0, quantity: 0, dayChange: 0, dayPercent: item.dayPercent, profit: 0, cost: 0 };
    found.set(item.quoteSymbol, { ...known, value: known.value + item.value, quantity: known.quantity + (item.quantity ?? 0), dayChange: known.dayChange + (item.dayChange ?? 0), profit: known.profit === null || item.profit === null ? null : known.profit + item.profit, cost: known.cost + (item.cost ?? 0) });
  }
  return [...found.values()];
}

const MARKETS = [['XKUW', '^BKP.KW'], ['XSAU', '^TASI.SR'], ['XNYS', '^GSPC']] as const;
function clock(ms: number, lang: PageLang) {
  const minutes = Math.max(1, Math.round(ms / 60_000)), days = Math.floor(minutes / 1440), hours = Math.floor(minutes / 60);
  if (days >= 1) return say(lang, days === 1 ? 'يوم' : days === 2 ? 'يومين' : `${days} أيام`, days === 1 ? '1 day' : `${days} days`, days === 1 ? '1 jour' : `${days} jours`);
  return hours >= 1 ? say(lang, `${hours} س${minutes % 60 ? ` و${minutes % 60} د` : ''}`, `${hours} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`, `${hours} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`) : say(lang, `${minutes} دقيقة`, `${minutes} min`, `${minutes} min`);
}
export async function marketRows(lang: PageLang): Promise<PageRow[]> {
  const quotes = await within(fetchTraderQuotes(MARKETS.map(([, symbol]) => symbol)), 5000) ?? [];
  return MARKETS.map(([id, symbol]): PageRow => {
    const session = TV_SESSIONS.find(item => item.id === id)!, time = sessionTimeline(session, Date.now()), quote = quotes.find(item => item.requestedSymbol === symbol || item.symbol === symbol), move = quote?.available && Number.isFinite(quote.changePercent) ? Number(quote.changePercent) : null;
    return { id, title: say(lang, session.names[0], session.names[1], session.names[2]), icon: 'bars', value: move === null ? undefined : change(move, lang, 2), tone: move === null ? undefined : toneOf(move),
      detail: time.remaining === null ? undefined : time.open ? say(lang, `وقت التداول، يسكر بعد ${clock(time.remaining, lang)}`, `Trading hours, closes in ${clock(time.remaining, lang)}`, `Séance, ferme dans ${clock(time.remaining, lang)}`) : say(lang, `مسكر، يفتح بعد ${clock(time.remaining, lang)}`, `Closed, opens in ${clock(time.remaining, lang)}`, `Fermé, ouvre dans ${clock(time.remaining, lang)}`) };
  });
}

type Story = { id: string; title: string; sourceName?: string; originalUrl?: string; publishedAt: string; symbols?: string[]; companyNames?: string[] };
export async function newsRows(context: PageContext, holdings: Together[]): Promise<PageRow[]> {
  const { lang, request } = context, codes = holdings.filter(item => !item.symbol.includes('-')).slice(0, 8).map(item => item.symbol);
  if (!codes.length) return [];
  const url = new URL('/api/market-news', request.url);
  for (const [key, value] of Object.entries({ scope: 'asset', symbols: codes.join(','), lang, limit: '4' })) url.searchParams.set(key, value);
  const response = await loadNews(new NextRequest(url, { headers: { 'x-forwarded-for': request.headers.get('x-forwarded-for') ?? '' } }));
  const body = response.ok ? await response.json() as { stories?: Story[]; items?: Story[] } : null;
  return (body?.stories ?? body?.items ?? []).filter(story => story.title && /^https:\/\//.test(story.originalUrl ?? '')).slice(0, 3).map(story => ({ id: story.id, title: story.title, detail: [story.sourceName, moment(story.publishedAt, lang)].filter(Boolean).join(say(lang, '، ', ', ', ', ')), url: story.originalUrl, icon: 'news' }));
}

export async function eventRows(lang: PageLang): Promise<PageRow[]> {
  const iso = (offset: number) => new Date(Date.now() + offset * DAY_MS).toISOString().slice(0, 10), { data } = await getEconomicCalendar({ from: iso(0), to: iso(7) });
  return data.filter(event => String(event.impact).toLowerCase() === 'high' && Date.parse(event.dateTimeUtc) > Date.now()).sort((left, right) => left.dateTimeUtc.localeCompare(right.dateTimeUtc)).slice(0, 3).map(event => ({ id: event.id, title: event.title, detail: moment(event.dateTimeUtc, lang), value: event.currency ?? event.country ?? undefined, icon: 'calendar' as const }));
}

export async function investorTodayPage(context: PageContext): Promise<MobileScreen> {
  const { lang } = context, rows = await holdingRows(context), title = say(lang, 'اليوم', 'Today', 'Aujourd’hui');
  const [portfolio, markets, events] = await Promise.all([valuePortfolio(rows), marketRows(lang), within(eventRows(lang), 4000)]);
  const { currency } = portfolio, mine = joined(portfolio.holdings), news = await within(newsRows(context, mine.toSorted((left, right) => right.value - left.value)), 4500);
  const movers = mine.filter(item => item.dayPercent !== null && Math.abs(item.dayChange) >= 0.0005).sort((left, right) => Math.abs(right.dayChange) - Math.abs(left.dayChange)).slice(0, 4), closest = portfolio.dayChange;
  const blocks: PageBlock[] = rows.length ? [{
    kind: 'hero', label: say(lang, 'محفظتك الآن', 'Your portfolio now', 'Votre portefeuille'), value: money(portfolio.value, currency, lang),
    ...(closest === null || portfolio.dayPercent === null ? {} : { change: `${signed(closest, currency, lang)} (${change(portfolio.dayPercent, lang, 2)})`, changeTone: toneOf(closest), changeLabel: say(lang, 'آخر جلسة', 'Last session', 'Dernière séance') }),
  }, { kind: 'buttons', items: [{ label: say(lang, 'افتح محفظتي', 'Open my portfolio', 'Ouvrir mon portefeuille'), link: { page: 'portfolio' } }] }] : [
    { kind: 'text', title: say(lang, 'ابدأ بمحفظتك', 'Start your portfolio', 'Créez votre portefeuille'), body: say(lang, 'أضف أول استثمار، ونقول لك كل يوم شنو تحرك فيه.', 'Add your first investment and see each day what moved.', 'Ajoutez un investissement pour suivre ses mouvements.') },
    { kind: 'buttons', items: [{ label: say(lang, 'إضافة استثمار', 'Add investment', 'Ajouter'), primary: true, link: { page: 'holding-edit' } }] },
  ];
  if (movers.length) blocks.push({ kind: 'rows', title: say(lang, 'شنو حرّك محفظتك؟', 'What moved it?', 'Qu’est-ce qui a bougé ?'), items: movers.map(item => ({ id: item.symbol, title: item.name, symbol: item.code, logo: logoOf(item.symbol), detail: money(item.value, currency, lang), value: signed(item.dayChange, currency, lang), valueDetail: change(item.dayPercent!, lang, 2), tone: toneOf(item.dayChange), link: { page: 'asset', params: { symbol: item.symbol, name: item.name } } })) });
  blocks.push({ kind: 'rows', title: say(lang, 'الأسواق', 'Markets', 'Marchés'), note: say(lang, 'حسب ساعات التداول المعتادة، وقد تختلف أيام العطل.', 'By regular trading hours. Holidays may differ.', 'Selon les horaires habituels, hors jours fériés.'), items: markets });
  if (events?.length) blocks.push({ kind: 'rows', title: say(lang, 'مواعيد مهمة هالأسبوع', 'Key dates this week', 'Dates clés de la semaine'), items: [...events, { id: 'all', title: say(lang, 'كل المواعيد', 'All dates', 'Toutes les dates'), link: { page: 'calendar' } }] });
  if (news?.length) blocks.push({ kind: 'rows', title: say(lang, 'أخبار تخص محفظتك', 'News on your holdings', 'Actualités de vos titres'), items: news });
  blocks.push({ kind: 'buttons', items: [{ label: say(lang, 'اسمع ملخصك', 'Listen to your summary', 'Écouter votre résumé'), link: { page: 'listen' } }] });
  blocks.push({ kind: 'tiles', title: say(lang, 'أدواتك', 'Your tools', 'Vos outils'), items: [
    { label: say(lang, 'قارن سهمين', 'Compare two stocks', 'Comparer deux actions'), icon: 'scale', link: { page: 'compare' } }, { label: say(lang, 'الأسهم الشرعية', 'Shariah stocks', 'Actions charia'), icon: 'check', link: { page: 'shariah' } },
    { label: say(lang, 'لو طاح السوق؟', 'If markets fall', 'Si le marché chute'), icon: 'caution', link: { page: 'stress' } }, { label: say(lang, 'شراء كل شهر', 'Monthly buying', 'Achat mensuel'), icon: 'calendar', link: { page: 'monthly-buy' } },
    { label: say(lang, 'دليل الأسواق', 'Market directory', 'Marchés'), icon: 'eye', link: { page: 'markets' } }, { label: say(lang, 'توقعات الذهب', 'Gold forecast', 'Prévision de l’or'), icon: 'metal', link: { page: 'gold' } },
  ] });
  return { title, add: { label: say(lang, 'إضافة استثمار', 'Add investment', 'Ajouter'), link: { page: 'holding-edit' } }, blocks };
}

const CHECK_SHARE = 0.1;
export async function beforeBuyPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params } = context, symbol = (params.get('symbol') ?? '').trim().toUpperCase(), title = say(lang, 'قبل ما تشتري', 'Before you buy', 'Avant d’acheter');
  if (!SYMBOL.test(symbol) || /^\^|=[XF]$/.test(symbol)) throw invalid(lang, 'اختر سهم أول.', 'Choose a stock first.', 'Choisissez d’abord une action.');
  const step = symbol.endsWith('.KW') || symbol.endsWith('.SR') ? 100 : 1, asked = Math.trunc(Number(params.get('shares'))), shares = asked > 0 && asked <= 1e9 ? asked : step;
  const [rows, history, shariah] = await Promise.all([holdingRows(context), priceHistory(symbol, context.request), shariahBlock(symbol, lang)]);
  const last = history.candles.at(-1);
  if (!last || !history.currency) throw invalid(lang, 'ما فيه سعر متوفر لهذا السهم حالياً.', 'No price is available for this stock right now.', 'Aucun cours disponible pour cette action.');
  // The purchase is valued with the holdings, so both use the same exchange rate.
  const planned: HoldingRow = { id: 'planned', name: symbol, type: 'stocks', asset_type: 'stock', symbol, provider_symbol: symbol, quantity: shares, purchase_price: last.close, purchase_total: shares * last.close, currency: history.currency, price_currency: history.currency, user_currency: rows[0]?.user_currency ?? 'KWD' };
  const { currency, holdings, value } = await valuePortfolio([...rows, planned]), bought = holdings.find(item => item.id === 'planned')?.value ?? null;
  if (bought === null || value <= 0) throw unavailable(lang);
  const mine = holdings.filter(item => item.quoteSymbol === symbol && item.id !== 'planned'), sum = (items: Holding[]) => items.reduce((total, item) => total + (item.value ?? 0), 0), owned = sum(mine), count = mine.reduce((total, item) => total + (item.quantity ?? 0), 0);
  const total = owned + bought, before = value - bought > 0 ? owned / (value - bought) : 0, after = total / value, stocks = sum(holdings.filter(item => item.kind === 'stock')), inStocks = stocks > 0 ? total / stocks : 0;
  const volumes = history.candles.slice(-20).map(candle => candle.volume).filter(volume => volume > 0), usual = volumes.length ? volumes.reduce((left, right) => left + right, 0) / volumes.length : null;
  const percent = (part: number) => `${plain(part * 100, lang, 1)}%`, name = params.get('name')?.trim().slice(0, 120) || mine[0]?.name || symbol, price = (amount: number) => assetPrice(amount, symbol, history.currency, lang);
  const status = shariah[0]?.kind === 'rows' ? shariah[0].items[0] : null, good: PageTone = 'rise', bad: PageTone = 'fall';
  const paid = mine.length && mine.every(item => item.purchasePrice !== null && item.quantity && item.currency === history.currency) ? (mine.reduce((all, item) => all + item.purchasePrice! * item.quantity!, 0) + shares * last.close) / (count + shares) : null;
  const checks: PageRow[] = [
    { id: 'shariah', title: status ? String(status.value).replace(/^[✓✕] /, '') : say(lang, 'ما له حكم شرعي عندنا', 'No Shariah status here', 'Statut charia inconnu'), detail: status?.detail ?? say(lang, 'مو موجود في القائمة المنشورة', 'It is not in the published list', 'Absent de la liste publiée'), icon: status?.tone === 'rise' ? 'check' : 'caution', tone: status?.tone === 'rise' ? good : bad, link: { page: 'shariah', params: { q: symbol.replace(/\..*$/, '') } } },
    { id: 'share', title: after <= CHECK_SHARE ? say(lang, 'حصته معقولة', 'A moderate share', 'Part raisonnable') : say(lang, 'حصته كبيرة', 'A large share', 'Part élevée'), detail: say(lang, `${percent(after)} من محفظتك كلها`, `${percent(after)} of your whole portfolio`, `${percent(after)} de votre portefeuille`), icon: after <= CHECK_SHARE ? 'check' : 'caution', tone: after <= CHECK_SHARE ? good : bad },
    { id: 'stocks', title: inStocks <= 0.4 ? say(lang, 'أسهمك موزعة', 'Your stocks are spread', 'Vos actions sont réparties') : say(lang, 'أغلب أسهمك بيكون فيه', 'Most of your stocks would be here', 'L’essentiel de vos actions'), detail: say(lang, `${percent(inStocks)} من أسهمك في هذا السهم`, `${percent(inStocks)} of your stocks in this one`, `${percent(inStocks)} de vos actions sur ce titre`), icon: inStocks <= 0.4 ? 'check' : 'caution', tone: inStocks <= 0.4 ? good : bad },
    ...(usual ? [{ id: 'volume', title: shares + count <= usual * 0.01 ? say(lang, 'يسهل بيعه', 'Easy to sell', 'Facile à vendre') : say(lang, 'بيعه ممكن ياخذ وقت', 'Selling may take time', 'La vente peut prendre du temps'), detail: say(lang, `يتداول منه ${plain(usual, lang, 0)} سهم باليوم تقريباً`, `About ${plain(usual, lang, 0)} shares trade each day`, `Environ ${plain(usual, lang, 0)} titres échangés par jour`), icon: shares + count <= usual * 0.01 ? 'check' as const : 'caution' as const, tone: shares + count <= usual * 0.01 ? good : bad }] : []),
  ];
  return { title, blocks: [
    { kind: 'asset', symbol, name, logo: logoOf(symbol), price: price(last.close), detail: say(lang, `إغلاق ${day(last.time, lang)}`, `Close of ${day(last.time, lang)}`, `Clôture du ${day(last.time, lang)}`) },
    { kind: 'stepper', label: say(lang, 'كم سهم؟', 'How many shares?', 'Combien d’actions ?'), text: say(lang, `${plain(shares, lang, 0)} سهم`, `${plain(shares, lang, 0)} shares`, `${plain(shares, lang, 0)} actions`), detail: money(bought, currency, lang), value: shares, step, param: 'shares' },
    { kind: 'figures', title: say(lang, 'شنو بيتغيّر عليك', 'What changes for you', 'Ce qui change'), items: [
      { label: say(lang, 'حصته من محفظتك', 'Share of portfolio', 'Part du portefeuille'), value: percent(after), detail: say(lang, `الحين ${percent(before)}`, `Now ${percent(before)}`, `Actuellement ${percent(before)}`) },
      { label: say(lang, 'أسهمك تصير', 'You would hold', 'Vous détiendriez'), value: plain(count + shares, lang, 6), ...(paid ? { detail: say(lang, `متوسط ${price(paid)}`, `Average ${price(paid)}`, `Moyenne ${price(paid)}`) } : {}) },
      { label: say(lang, 'لو نزل 10%', 'If it falls 10%', 'S’il baisse de 10 %'), value: money(-total * 0.1, currency, lang), tone: 'fall' }, { label: say(lang, 'لو صعد 10%', 'If it rises 10%', 'S’il monte de 10 %'), value: signed(total * 0.1, currency, lang), tone: 'rise' },
    ] },
    { kind: 'rows', title: say(lang, 'فحص سريع', 'Quick check', 'Contrôle rapide'), items: checks },
    { kind: 'buttons', items: [{ label: say(lang, 'سجّل الشراء في محفظتي', 'Record this purchase', 'Enregistrer cet achat'), primary: true, link: { page: 'holding-edit', params: { symbol, name, type: /-[A-Z]{3}$/.test(symbol) ? 'crypto' : 'stock' } } }] },
    { kind: 'text', muted: true, body: say(lang, 'للمعلومات، وليست توصية بالشراء أو البيع. التطبيق ما ينفذ أي شراء.', 'For information, not advice to buy or sell. The app places no orders.', 'À titre d’information, sans conseil. L’application ne passe aucun ordre.') },
  ] };
}

export type Traits = { year: number | null; month: number | null; deepest: number | null; swing: number | null; volume: number | null };
/** Plain measures from daily closes. */
export function traits(candles: Candle[]): Traits {
  if (candles.length < 20) return { year: null, month: null, deepest: null, swing: null, volume: null };
  const last = candles.at(-1)!, end = Date.parse(last.time), since = (span: number) => candles.findLast(candle => Date.parse(candle.time) <= end - span * DAY_MS), move = (from: Candle | undefined) => from ? (last.close / from.close - 1) * 100 : null;
  let peak = candles[0].close, deepest = 0;
  for (const { close } of candles) { peak = Math.max(peak, close); deepest = Math.min(deepest, close / peak - 1); }
  const moves = candles.slice(1).map((candle, index) => Math.log(candle.close / candles[index].close)), mean = moves.reduce((sum, value) => sum + value, 0) / moves.length;
  const volumes = candles.slice(-20).map(candle => candle.volume).filter(value => value > 0);
  return { year: move(candles[0]), month: move(since(30)), deepest: deepest * 100, swing: Math.sqrt(moves.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (moves.length - 1)) * Math.sqrt(252) * 100, volume: volumes.length ? volumes.reduce((sum, value) => sum + value, 0) / volumes.length : null };
}

/** Two closing histories over the same days, each as a change in percent. */
export function sideBySide(left: Candle[], right: Candle[]) {
  const dayOf = (candle: Candle) => candle.time.slice(0, 10), start = [left[0], right[0]].map(dayOf).sort().at(-1)!, days = [...new Set([...left, ...right].map(dayOf))].filter(item => item >= start).sort();
  const line = (candles: Candle[]) => { let index = 0; const base = candles.findLast(candle => dayOf(candle) <= start) ?? candles[0]; return days.map(item => { while (index + 1 < candles.length && dayOf(candles[index + 1]) <= item) index += 1; return (candles[index].close / base.close - 1) * 100; }); };
  const step = Math.max(1, Math.ceil(days.length / 60)), keep = (_: unknown, index: number) => (days.length - 1 - index) % step === 0;
  return { days: days.filter(keep), left: line(left).filter(keep), right: line(right).filter(keep) };
}

export const POPULAR: Array<[symbol: string, ar: string, en: string]> = [['KFH.KW', 'بيت التمويل الكويتي', 'Kuwait Finance House'], ['NBK.KW', 'بنك الكويت الوطني', 'National Bank of Kuwait'], ['BOUBYAN.KW', 'بنك بوبيان', 'Boubyan Bank'], ['2222.SR', 'أرامكو السعودية', 'Saudi Aramco'], ['1120.SR', 'مصرف الراجحي', 'Al Rajhi Bank'], ['AAPL', 'أبل', 'Apple'], ['MSFT', 'مايكروسوفت', 'Microsoft'], ['NVDA', 'إنفيديا', 'NVIDIA'], ['AMD', 'AMD', 'AMD'], ['BTC-USD', 'بتكوين', 'Bitcoin']];
export async function comparePage(context: PageContext): Promise<MobileScreen> {
  const { lang, params } = context, title = say(lang, 'قارن', 'Compare', 'Comparer'), mine = joined((await valuePortfolio(await holdingRows(context))).holdings).sort((left, right) => right.value - left.value);
  const names = new Map([...POPULAR.map(([symbol, ar, en]): [string, string] => [symbol, say(lang, ar, en, en)]), ...mine.map((item): [string, string] => [item.symbol, item.name])]), clean = (value: string | null) => { const found = (value ?? '').trim().toUpperCase(); return SYMBOL.test(found) ? found : null; };
  const a = clean(params.get('a')) ?? mine[0]?.symbol ?? 'KFH.KW', b = clean(params.get('b')) ?? [...mine.map(item => item.symbol), ...POPULAR.map(([symbol]) => symbol)].find(symbol => symbol !== a)!;
  const label = (symbol: string) => names.get(symbol) ?? symbol, options = [...new Set([a, b, ...names.keys()])].map(value => ({ value, label: label(value) }));
  const form: PageBlock = { kind: 'form', method: 'GET', submit: say(lang, 'قارن', 'Compare', 'Comparer'), fields: [{ key: 'a', type: 'choice', label: say(lang, 'الأول', 'First', 'Premier'), value: a, options }, { key: 'b', type: 'choice', label: say(lang, 'الثاني', 'Second', 'Second'), value: b, options }] };
  if (a === b) return { title, blocks: [form, { kind: 'text', warning: true, body: say(lang, 'اختر سهمين مختلفين.', 'Choose two different stocks.', 'Choisissez deux actions différentes.') }] };
  const [left, right, leftLaw, rightLaw] = await Promise.all([priceHistory(a, context.request), priceHistory(b, context.request), shariahBlock(a, lang), shariahBlock(b, lang)]);
  if (left.candles.length < 20 || right.candles.length < 20) return { title, blocks: [form, { kind: 'text', warning: true, body: say(lang, `ما فيه أسعار كافية لـ ${label(left.candles.length < 20 ? a : b)}.`, `There are not enough prices for ${label(left.candles.length < 20 ? a : b)}.`, `Pas assez de cours pour ${label(left.candles.length < 20 ? a : b)}.`) }] };
  const lines = sideBySide(left.candles, right.candles), first = traits(left.candles), second = traits(right.candles), dash = '—', held = [a, b].map(symbol => mine.find(item => item.symbol === symbol));
  const better = (one: number | null, two: number | null, higher = true) => one === null || two === null || one === two ? undefined : (one > two) === higher ? 0 : 1;
  const move = (value: number | null) => value === null ? dash : change(value, lang), law = (blocks: PageBlock[]) => blocks[0]?.kind === 'rows' ? String(blocks[0].items[0].value).replace(/^[✓✕] /, '') : say(lang, 'غير مصنف', 'Unclassified', 'Non classé');
  const gain = held.map(item => item && item.profit !== null && item.cost > 0 ? item.profit / item.cost * 100 : null), round = (points: number[]) => points.map(value => Number(value.toFixed(2)));
  return { title, blocks: [
    form,
    { kind: 'compare', start: day(lines.days[0], lang), end: day(lines.days.at(-1), lang), lines: [{ label: label(a), value: change(lines.left.at(-1)!, lang), tone: toneOf(lines.left.at(-1)!), points: round(lines.left) }, { label: label(b), value: change(lines.right.at(-1)!, lang), tone: toneOf(lines.right.at(-1)!), points: round(lines.right) }] },
    { kind: 'table', columns: [label(a), label(b)], rows: [
      ...(gain.some(value => value !== null) ? [{ label: say(lang, 'ربحك فيه', 'Your gain', 'Votre gain'), cells: gain.map(move), best: better(gain[0], gain[1]) }] : []),
      { label: say(lang, 'آخر شهر', 'Last month', 'Dernier mois'), cells: [move(first.month), move(second.month)], best: better(first.month, second.month) },
      { label: say(lang, 'أكبر نزول بالسنة', 'Largest fall in a year', 'Plus forte baisse sur un an'), cells: [move(first.deepest), move(second.deepest)], best: better(first.deepest, second.deepest) },
      { label: say(lang, 'التذبذب السنوي', 'Yearly swing', 'Volatilité annuelle'), cells: [first.swing, second.swing].map(value => value === null ? dash : `${plain(value, lang, 0)}%`), best: better(first.swing, second.swing, false) },
      { label: say(lang, 'التداول اليومي', 'Daily volume', 'Volume quotidien'), cells: [first.volume, second.volume].map(value => value === null ? dash : plain(value, lang, 0)), best: better(first.volume, second.volume) },
      { label: say(lang, 'الحكم الشرعي', 'Shariah status', 'Statut charia'), cells: [law(leftLaw), law(rightLaw)] },
    ], note: say(lang, 'الرقم الملون هو الأفضل بينهم. نزول أقل وتذبذب أقل أحسن.', 'The coloured figure is the better of the two. A smaller fall and swing are better.', 'Le chiffre en couleur est le meilleur. Une baisse et une volatilité plus faibles valent mieux.') },
    { kind: 'buttons', items: [a, b].map(symbol => ({ label: label(symbol), link: { page: 'asset', params: { symbol, name: label(symbol) } } })) },
    { kind: 'text', muted: true, body: say(lang, 'أداء السنة الماضية ما يضمن الجاي. للمعلومات، وليست توصية.', 'The past year does not promise the next. For information, not advice.', 'Les performances passées ne garantissent rien. À titre d’information.') },
  ] };
}
