import { NextRequest } from 'next/server';
import { GET as loadHistory } from '@/app/api/market/history/route';
import { HOLDING_COLUMNS, holdingQuoteSymbol, valuePortfolio, type HoldingRow } from '@/lib/server/portfolioValue';
import { fetchAssetProfile } from '@/lib/market/fetchAssetProfile';
import type { MobileScreen, PageBlock, PageFigure } from '@/lib/mobile/pageContract';
import { shariahBlock } from './analysis';
import { change, day, invalid, money, plain, say, toneOf, unavailable, type PageContext, type PageLang } from './context';

const SYMBOL = /^[A-Za-z0-9.^=-]{1,24}$/;
const DAY_MS = 86_400_000;
export type Candle = { time: string; high: number; low: number; close: number; volume: number };

/** Boursa Kuwait is quoted in fils, as its readers expect. */
export function assetPrice(value: number, symbol: string, currency: string | null, lang: PageLang) {
  if (symbol.endsWith('.KW')) return say(lang, `${plain(value * 1000, lang, 1)} فلس`, `${plain(value * 1000, lang, 1)} fils`, `${plain(value * 1000, lang, 1)} fils`);
  if (/^\^|=X$/.test(symbol) || !currency) return plain(value, lang, value < 10 ? 4 : 2);
  return value < 1 ? `${plain(value, lang, 4)} ${currency}` : money(value, currency, lang);
}

/** Providers repeat the last price on a closed day with no volume. Those rows are not sessions. */
export function tradingDays(candles: Candle[]) {
  const reportsVolume = candles.filter(candle => candle.volume > 0).length > candles.length / 2;
  return reportsVolume ? candles.filter(candle => candle.volume > 0) : candles;
}

/** Wilder's relative strength index over 14 sessions. */
export function relativeStrength(closes: number[], period = 14) {
  if (closes.length <= period) return null;
  let gain = 0, loss = 0;
  closes.slice(1).forEach((value, index) => {
    const move = value - closes[index], up = Math.max(move, 0), down = Math.max(-move, 0);
    if (index < period) { gain += up / period; loss += down / period; } else { gain = (gain * (period - 1) + up) / period; loss = (loss * (period - 1) + down) / period; }
  });
  if (loss === 0) return gain === 0 ? 50 : 100;
  return 100 - 100 / (1 + gain / loss);
}

const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const compact = (value: number, lang: PageLang) => value >= 1e12 ? say(lang, `${plain(value / 1e12, lang, 2)} تريليون`, `${plain(value / 1e12, lang, 2)}T`, `${plain(value / 1e12, lang, 2)} bill.`)
  : value >= 1e9 ? say(lang, `${plain(value / 1e9, lang, 1)} مليار`, `${plain(value / 1e9, lang, 1)}B`, `${plain(value / 1e9, lang, 1)} Md`)
    : value >= 1e6 ? say(lang, `${plain(value / 1e6, lang, 1)} مليون`, `${plain(value / 1e6, lang, 1)}M`, `${plain(value / 1e6, lang, 1)} M`) : plain(value, lang, 0);

function returnFigures(days: Candle[], lang: PageLang): PageFigure[] {
  const last = days.at(-1)!, end = Date.parse(last.time);
  const since = (span: number) => days.findLast(candle => Date.parse(candle.time) <= end - span * DAY_MS);
  return ([[7, 'أسبوع', '1 week', '1 semaine'], [30, 'شهر', '1 month', '1 mois'], [91, '3 أشهر', '3 months', '3 mois'], [182, '6 أشهر', '6 months', '6 mois']] as const).flatMap(([span, ar, en, fr]) => {
    const from = since(span), move = from ? (last.close / from.close - 1) * 100 : null;
    return move === null ? [] : [{ label: say(lang, ar, en, fr), value: change(move, lang), tone: toneOf(move) }];
  });
}

function readings(days: Candle[], price: (value: number) => string, lang: PageLang): PageBlock | null {
  const closes = days.map(candle => candle.close), last = closes.at(-1)!, items: PageFigure[] = [];
  for (const span of [50, 200]) {
    if (closes.length < span) continue;
    const mean = average(closes.slice(-span));
    items.push({ label: say(lang, `متوسط ${span} يوم`, `${span}-day average`, `Moyenne ${span} jours`), value: price(mean), detail: last >= mean ? say(lang, 'السعر فوقه', 'Price is above', 'Cours au-dessus') : say(lang, 'السعر تحته', 'Price is below', 'Cours en dessous'), tone: last >= mean ? 'rise' : 'fall' });
  }
  const strength = relativeStrength(closes);
  if (strength !== null) items.push({ label: say(lang, 'مؤشر القوة النسبية', 'Relative strength', 'Force relative'), value: plain(strength, lang, 0), detail: strength >= 70 ? say(lang, 'صعود زائد', 'Overbought', 'Suracheté') : strength <= 30 ? say(lang, 'هبوط زائد', 'Oversold', 'Survendu') : say(lang, 'متوازن', 'Balanced', 'Équilibré') });
  return items.length ? { kind: 'figures', title: say(lang, 'قراءة فنية', 'Technical reading', 'Lecture technique'), items } : null;
}

/** A year of daily prices as the website reads them. */
export async function priceHistory(symbol: string, request: Request) {
  const url = new URL('/api/market/history', request.url);
  url.searchParams.set('symbol', symbol); url.searchParams.set('range', '1y');
  const response = await loadHistory(new NextRequest(url, { headers: { 'x-forwarded-for': request.headers.get('x-forwarded-for') ?? '' } }));
  const history = await response.json().catch(() => null) as { points?: Candle[]; currency?: string | null } | null;
  return { status: response.status, currency: history?.currency ?? null, candles: tradingDays((history?.points ?? []).filter(candle => Number.isFinite(candle.close) && candle.close > 0)) };
}

/** What the signed-in reader holds of this symbol. A visitor, or a failed read, holds nothing. */
async function ownedOf(symbol: string, context: PageContext) {
  if (!context.request.headers.get('authorization')) return null;
  try {
    const { client, userId } = await context.owner(), { data, error } = await client.from('investment_items').select(HOLDING_COLUMNS).eq('user_id', userId).limit(300);
    const rows = (data ?? []) as unknown as HoldingRow[];
    if (error || !rows.some(row => holdingQuoteSymbol(row) === symbol)) return null;
    const { currency, value, holdings } = await valuePortfolio(rows), mine = holdings.filter(item => item.quoteSymbol === symbol), sum = (values: Array<number | null>) => values.reduce<number>((total, item) => total + (item ?? 0), 0);
    const quantity = sum(mine.map(item => item.quantity)), same = mine.every(item => item.purchasePrice !== null && item.quantity && item.currency === (item.priceCurrency ?? item.currency));
    return { currency, value: sum(mine.map(item => item.value)), profit: mine.every(item => item.profit !== null) ? sum(mine.map(item => item.profit)) : null, quantity, share: value > 0 ? sum(mine.map(item => item.value)) / value : 0, paid: same && quantity > 0 ? sum(mine.map(item => item.purchasePrice! * item.quantity!)) / quantity : null };
  } catch { return null; }
}

export async function assetPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params, request } = context;
  const symbol = (params.get('symbol') ?? '').trim().toUpperCase();
  if (!SYMBOL.test(symbol)) throw invalid(lang, 'الرمز غير صحيح.', 'That symbol is not valid.', 'Ce symbole n’est pas valide.');
  const profileTimeout = new Promise<null>(resolve => { setTimeout(resolve, 6000, null); });
  const [response, profile, shariah, owned] = await Promise.all([
    priceHistory(symbol, request),
    Promise.race([fetchAssetProfile({ symbol, providerSymbol: symbol, language: lang }).then(result => result.profile).catch(() => null), profileTimeout]),
    shariahBlock(symbol, lang),
    ownedOf(symbol, context),
  ]);
  const { candles } = response;
  const name = params.get('name')?.trim().slice(0, 120) || profile?.name || symbol;
  const last = candles.at(-1), previous = candles.at(-2);
  if (!last || !previous) {
    if (response.status >= 500) throw unavailable(lang);
    throw invalid(lang, 'ما فيه أسعار متوفرة لهذا الرمز حالياً.', 'No prices are available for this symbol right now.', 'Aucun cours disponible pour ce symbole.');
  }
  const { currency } = response, price = (value: number) => assetPrice(value, symbol, currency, lang);
  const move = (last.close / previous.close - 1) * 100;
  const high = Math.max(...candles.map(candle => candle.high ?? candle.close)), low = Math.min(...candles.map(candle => candle.low ?? candle.close));
  const volumes = candles.slice(-20).map(candle => candle.volume).filter(volume => volume > 0), reading = readings(candles, price, lang), marketCap = Number(profile?.marketCap);
  const about = profile?.description?.trim();
  return {
    title: symbol.replace(/\.KW$/, ''),
    blocks: [
      { kind: 'asset', symbol, name, logo: `/api/mobile/logo/${encodeURIComponent(symbol)}`, price: price(last.close), change: change(move, lang, 2), tone: toneOf(move), detail: say(lang, `إغلاق ${day(last.time, lang)}`, `Close of ${day(last.time, lang)}`, `Clôture du ${day(last.time, lang)}`) },
      { kind: 'buttons', items: [
        { label: say(lang, 'حلّل', 'Analyze', 'Analyser'), primary: true, link: { page: 'analysis', params: { symbol, name } } },
        ...(/^\^|=[XF]$/.test(symbol) ? [] : [{ label: say(lang, 'أضفه لمحفظتي', 'Add to my portfolio', 'Ajouter au portefeuille'), link: { page: 'holding-edit', params: { symbol, name, type: /-[A-Z]{3}$/.test(symbol) ? 'crypto' : 'stock' } } }]),
      ] },
      ...(/^\^|=[XF]$/.test(symbol) ? [] : [{ kind: 'buttons' as const, items: [
        { label: say(lang, 'قبل ما تشتري', 'Before you buy', 'Avant d’acheter'), link: { page: 'before-buy', params: { symbol, name } } },
        { label: say(lang, 'قارنه بغيره', 'Compare', 'Comparer'), link: { page: 'compare', params: { a: symbol } } },
      ] }]),
      ...shariah,
      { kind: 'chart', points: candles.map(candle => ({ date: candle.time.slice(0, 10), label: day(candle.time, lang), value: candle.close, text: price(candle.close) })), mark: owned?.paid ? { value: owned.paid, text: say(lang, `سعر شرائك ${price(owned.paid)}`, `You paid ${price(owned.paid)}`, `Votre prix ${price(owned.paid)}`) } : undefined, ranges: [[30, 'شهر', '1M', '1M'], [91, '3 أشهر', '3M', '3M'], [182, '6 أشهر', '6M', '6M'], [366, 'سنة', '1Y', '1A']].map(([days, ar, en, fr]) => ({ days: Number(days), label: say(lang, String(ar), String(en), String(fr)) })) },
      ...(owned ? [{ kind: 'figures' as const, title: say(lang, 'ملكيتك', 'What you own', 'Ce que vous possédez'), items: [
        { label: say(lang, 'القيمة الآن', 'Value now', 'Valeur actuelle'), value: money(owned.value, owned.currency, lang) },
        ...(owned.profit === null ? [] : [{ label: owned.profit < 0 ? say(lang, 'الخسارة', 'Loss', 'Perte') : say(lang, 'الربح', 'Gain', 'Gain'), value: `${owned.profit > 0 ? '+' : ''}${money(owned.profit, owned.currency, lang)}`, tone: toneOf(owned.profit) }]),
        { label: say(lang, 'الكمية', 'Quantity', 'Quantité'), value: plain(owned.quantity, lang, 6) }, { label: say(lang, 'من محفظتك', 'Of your portfolio', 'De votre portefeuille'), value: `${plain(owned.share * 100, lang, 1)}%` },
      ] }] : []),
      { kind: 'figures', title: say(lang, 'أداء السعر', 'Price performance', 'Performance du cours'), items: returnFigures(candles, lang) },
      { kind: 'figures', title: say(lang, 'أرقام مهمة', 'Key figures', 'Chiffres clés'), items: [
        { label: say(lang, 'أعلى سعر في سنة', '1-year high', 'Plus haut sur 1 an'), value: price(high) }, { label: say(lang, 'أقل سعر في سنة', '1-year low', 'Plus bas sur 1 an'), value: price(low) },
        ...(volumes.length ? [{ label: say(lang, 'متوسط التداول اليومي', 'Average daily volume', 'Volume quotidien moyen'), value: compact(average(volumes), lang), detail: say(lang, 'آخر 20 جلسة', 'Last 20 sessions', '20 dernières séances') }] : []),
        ...(marketCap > 0 ? [{ label: say(lang, 'القيمة السوقية', 'Market value', 'Capitalisation'), value: compact(marketCap, lang) }] : []),
        ...(profile?.sector ? [{ label: say(lang, 'القطاع', 'Sector', 'Secteur'), value: profile.sector }] : []),
      ] },
      ...(reading ? [reading] : []),
      ...(about ? [{ kind: 'text' as const, title: say(lang, 'عن الشركة', 'About', 'À propos'), body: about.slice(0, 900) }] : []),
      { kind: 'text', muted: true, body: say(lang, 'الأسعار متأخرة وللمعلومات، وليست توصية بالشراء أو البيع.', 'Prices are delayed and for information, not a recommendation to buy or sell.', 'Cours différés, à titre d’information, sans recommandation d’achat ou de vente.') },
    ],
  };
}
