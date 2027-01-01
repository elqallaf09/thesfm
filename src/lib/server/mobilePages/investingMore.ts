import type { MobileScreen, PageBlock, PageRow } from '@/lib/mobile/pageContract';
import { kuwaitDay } from '@/lib/finance/moneyPlan';
import { formatDate } from '@/lib/locale';
import { valuePortfolio, type HoldingKind } from '@/lib/server/portfolioValue';
import { assetPrice, priceHistory, type Candle } from './asset';
import { change, invalid, money, moment, plain, say, toneOf, unavailable, type PageContext, type PageLang } from './context';
import { eventRows, holdingRows, joined, logoOf, marketRows, newsRows, POPULAR, signed, within } from './investing';
import { monthly1st } from './moneyMore';

const KIND: Record<HoldingKind, [string, string, string]> = { stock: ['الأسهم والصناديق', 'Stocks and funds', 'Actions et fonds'], property: ['العقار', 'Property', 'Immobilier'], crypto: ['العملات الرقمية', 'Crypto', 'Crypto'], metal: ['الذهب والفضة', 'Gold and silver', 'Or et argent'], other: ['استثمارات ثانية', 'Other investments', 'Autres placements'] };
const DROPS = [10, 20, 30];

export async function stressPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params } = context, title = say(lang, 'لو طاح السوق؟', 'If markets fall', 'Si le marché chute'), { currency, value, holdings } = await valuePortfolio(await holdingRows(context)), cash = (amount: number) => money(amount, currency, lang);
  if (value <= 0) return { title, blocks: [{ kind: 'text', title: say(lang, 'محفظتك فاضية', 'Your portfolio is empty', 'Portefeuille vide'), body: say(lang, 'أضف استثماراتك عشان نحسب لك.', 'Add your investments to see this.', 'Ajoutez vos placements pour ce calcul.') }, { kind: 'buttons', items: [{ label: say(lang, 'أضف استثمار', 'Add an investment', 'Ajouter un placement'), primary: true, link: { page: 'holding-edit' } }] }] };
  const totals = new Map<HoldingKind, number>();
  for (const item of holdings) totals.set(item.kind, (totals.get(item.kind) ?? 0) + (item.value ?? 0));
  const drop = DROPS.find(item => item === Number(params.get('drop'))) ?? 20, stocks = totals.get('stock') ?? 0, loss = stocks * drop / 100, parts = [...totals].filter(([, amount]) => amount > 0).sort((left, right) => right[1] - left[1]), [top, topValue] = parts[0], topName = say(lang, ...KIND[top]), topLoss = topValue / 10;
  const share = (amount: number) => `${plain(amount / value * 100, lang, 1)}%`;
  return { title, blocks: [
    { kind: 'chips', param: 'drop', value: String(drop), options: DROPS.map(item => ({ value: String(item), label: say(lang, `الأسهم −${item}%`, `Stocks −${item}%`, `Actions −${item} %`) })) },
    { kind: 'hero', label: say(lang, `لو نزلت الأسهم ${drop}%، تصير محفظتك`, `If stocks fall ${drop}%, your portfolio becomes`, `Si les actions perdent ${drop} %, votre portefeuille vaut`), value: cash(value - loss), detail: stocks > 0 ? say(lang, `تنقص ${cash(loss)}، يعني ${share(loss)} من محفظتك.`, `Down ${cash(loss)}, which is ${share(loss)} of your portfolio.`, `Soit ${cash(loss)} de moins, ${share(loss)} du portefeuille.`) : say(lang, 'ما عندك أسهم، فما يتغير شي.', 'You hold no stocks, so nothing changes.', 'Vous n’avez pas d’actions : rien ne change.') },
    { kind: 'split', title: say(lang, 'شنو في محفظتك؟', 'What you hold', 'Ce que vous détenez'), items: parts.map(([kind, amount]) => ({ label: say(lang, ...KIND[kind]), amount: cash(amount), value: share(amount), share: amount / value })) },
    ...(topValue / value > 0.5 ? [{ kind: 'text' as const, warning: top !== 'stock', title: say(lang, `الخطر الأكبر عندك: ${topName}.`, `Your largest risk: ${topName}.`, `Votre plus grand risque : ${topName}.`), body: say(lang, `${share(topValue)} من محفظتك. لو نزل 10% تخسر ${cash(topLoss)}.${top === 'property' ? ' وسعره ما له متابعة يومية، فحدّث قيمته بنفسك.' : ''}`, `${share(topValue)} of your portfolio. A 10% fall costs ${cash(topLoss)}.${top === 'property' ? ' It has no daily price, so update its value yourself.' : ''}`, `${share(topValue)} du portefeuille. Une baisse de 10 % coûte ${cash(topLoss)}.${top === 'property' ? ' Sans cours quotidien, mettez sa valeur à jour vous-même.' : ''}`) }] : []),
    { kind: 'text', muted: true, body: say(lang, 'حساب بسيط: كل أسهمك تنزل بنفس النسبة والباقي ما يتغير. مو توقع للسوق.', 'A simple sum: every stock falls by the same share and the rest stays. It is not a forecast.', 'Calcul simple : toutes les actions baissent d’autant, le reste ne bouge pas. Ce n’est pas une prévision.') },
  ] };
}

export type Buy = { month: string; price: number; units: number };
/** One purchase at the first close of each full month. Only whole shares are bought unless `parts` is true. */
export function monthlyBuys(candles: Candle[], amount: number, parts = false): Buy[] {
  const first = new Map<string, number>();
  for (const candle of candles) { const month = candle.time.slice(0, 7); if (!first.has(month)) first.set(month, candle.close); }
  // The first month of the history can start in its middle.
  return [...first].slice(1).slice(-12).map(([month, price]) => ({ month, price, units: parts ? amount / price : Math.floor(amount / price + 1e-9) }));
}

export async function monthlyBuyPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params, request } = context, title = say(lang, 'لو اشتريت كل شهر', 'Buying every month', 'Achat mensuel');
  const mine = joined((await valuePortfolio(await holdingRows(context))).holdings), names = new Map([...POPULAR.map(([symbol, ar, en]): [string, string] => [symbol, say(lang, ar, en, en)]), ...mine.map((item): [string, string] => [item.symbol, item.name])]);
  const asked = (params.get('symbol') ?? '').trim().toUpperCase(), symbol = /^[A-Z0-9.^=-]{1,24}$/.test(asked) ? asked : mine[0]?.symbol ?? 'KFH.KW', name = names.get(symbol) ?? symbol, wanted = Number(params.get('amount')), amount = wanted > 0 && wanted <= 1e7 ? wanted : symbol.endsWith('.KW') ? 50 : 200;
  const { candles, currency, status } = await priceHistory(symbol, request), last = candles.at(-1);
  if (!last) { if (status >= 500) throw unavailable(lang); throw invalid(lang, 'ما فيه أسعار لهذا الرمز.', 'No prices for this symbol.', 'Aucun cours pour ce symbole.'); }
  const coin = currency ?? 'USD', cash = (value: number) => money(value, coin, lang), price = (value: number) => assetPrice(value, symbol, coin, lang), split = symbol.includes('-'), buys = monthlyBuys(candles, amount, split), units = buys.reduce((sum, item) => sum + item.units, 0), paid = buys.reduce((sum, item) => sum + item.units * item.price, 0), worth = units * last.close, gain = worth - paid;
  const controls: PageBlock[] = [
    { kind: 'chips', menu: say(lang, 'السهم', 'Stock', 'Action'), param: 'symbol', value: symbol, options: [...new Map([[symbol, name], ...names])].map(([value, label]) => ({ value, label })) },
    { kind: 'stepper', label: say(lang, 'كم كل شهر؟', 'How much each month?', 'Combien par mois ?'), text: cash(amount), value: amount, step: amount >= 300 ? 50 : 10, param: 'amount' },
  ];
  if (!units) return { title, blocks: [...controls, { kind: 'text', warning: true, title: say(lang, 'المبلغ أقل من سعر سهم واحد.', 'This is less than one share.', 'C’est moins qu’une action.'), body: say(lang, `سعر السهم الحين ${price(last.close)}. زيد المبلغ.`, `One share is ${price(last.close)} now. Raise the amount.`, `Une action vaut ${price(last.close)}. Augmentez le montant.`) }] };
  const high = Math.max(...buys.map(item => item.price)), bought = buys.filter(item => item.units > 0).length;
  return { title, blocks: [
    ...controls,
    { kind: 'hero', label: say(lang, `اليوم عندك ${plain(units, lang, split ? 6 : 0)} ${split ? 'وحدة' : 'سهم'}`, `Today you hold ${plain(units, lang, split ? 6 : 0)} ${split ? 'units' : 'shares'}`, `Vous détenez ${plain(units, lang, split ? 6 : 0)} ${split ? 'unités' : 'actions'}`), value: cash(worth), change: change(gain / paid * 100, lang, 1), changeTone: toneOf(gain), detail: say(lang, `دفعت ${cash(paid)} في ${bought} شهر.`, `You paid ${cash(paid)} over ${bought} months.`, `Payé ${cash(paid)} en ${bought} mois.`) },
    { kind: 'figures', items: [{ label: say(lang, 'الفرق', 'Difference', 'Écart'), value: signed(gain, coin, lang), tone: toneOf(gain) }, { label: say(lang, 'متوسط سعرك', 'Your average price', 'Prix moyen'), value: price(paid / units) }, { label: say(lang, 'آخر سعر', 'Last price', 'Dernier cours'), value: price(last.close) }] },
    { kind: 'columns', title: symbol.endsWith('.KW') ? say(lang, 'سعر كل شراء بالفلس', 'Price of each purchase, in fils', 'Prix de chaque achat, en fils') : say(lang, 'سعر كل شراء', 'Price of each purchase', 'Prix de chaque achat'), items: buys.map(item => ({ label: formatDate(`${item.month}-01`, lang, { month: buys.length > 7 ? 'numeric' : 'short' }), value: plain(symbol.endsWith('.KW') ? item.price * 1000 : item.price, lang, item.price * (symbol.endsWith('.KW') ? 1000 : 1) >= 100 ? 0 : 2), shares: [item.price / high] })) },
    { kind: 'reminders', id: 'monthly-buy', label: say(lang, 'ذكرني أول كل شهر', 'Remind me on the 1st', 'Me rappeler le 1er'), detail: say(lang, 'إشعار على جهازك. التطبيق ما ينفذ أي شراء.', 'A notice on this device. The app never buys for you.', 'Une notification sur cet appareil. L’app n’achète jamais.'), items: monthly1st(kuwaitDay(), 12).map(date => ({ id: date, title: name, body: say(lang, `موعد شراء ${cash(amount)} من ${name}.`, `Time to buy ${cash(amount)} of ${name}.`, `C’est le moment d’acheter ${cash(amount)} de ${name}.`), at: `${date}T09:00:00+03:00` })) },
    { kind: 'text', muted: true, body: say(lang, `محسوبة على أول إغلاق في كل شهر${split ? '' : ' وبأسهم كاملة'}، بدون عمولة الوسيط ولا التوزيعات. اللي صار ما يضمن الجاي.`, `Uses the first close of each month${split ? '' : ' and whole shares'}, without broker fees or dividends. The past does not promise the future.`, `Calculé sur la première clôture du mois${split ? '' : ', en actions entières'}, hors frais et dividendes. Le passé ne garantit pas l’avenir.`) },
    { kind: 'asset', symbol, name, logo: logoOf(symbol), price: price(last.close) },
  ] };
}

/** An amount as a voice should say it. */
export function spoken(value: number, currency: string, lang: PageLang) {
  if (currency !== 'KWD') return `${plain(Math.abs(value), lang, 0)} ${currency}`;
  const dinars = Math.abs(value) >= 10, amount = plain(dinars ? Math.abs(value) : Math.round(Math.abs(value) * 1000), lang, 0);
  return dinars ? say(lang, `${amount} دينار`, `${amount} dinars`, `${amount} dinars`) : say(lang, `${amount} فلس`, `${amount} fils`, `${amount} fils`);
}
const percentWords = (value: number, lang: PageLang) => say(lang, `${value < 0 ? 'نزل' : 'صعد'} ${plain(Math.abs(value), lang, 1)} بالمية`, `${value < 0 ? 'down' : 'up'} ${plain(Math.abs(value), lang, 1)} percent`, `${value < 0 ? 'en baisse' : 'en hausse'} de ${plain(Math.abs(value), lang, 1)} pour cent`);

export async function listenPage(context: PageContext): Promise<MobileScreen> {
  const { lang } = context, title = say(lang, 'اسمع ملخصك', 'Listen to your summary', 'Écouter votre résumé'), rows = await holdingRows(context);
  const [portfolio, markets, events] = await Promise.all([valuePortfolio(rows), marketRows(lang), within(eventRows(lang), 4000)]), mine = joined(portfolio.holdings), news = await within(newsRows(context, mine.toSorted((left, right) => right.value - left.value)), 4500);
  const { currency, value, dayChange } = portfolio, parts: Array<{ label: string; text: string }> = [], amount = (sum: number) => spoken(sum, currency, lang), date = formatDate(kuwaitDay(), lang, { weekday: 'long', month: 'long', day: 'numeric' });
  if (rows.length) parts.push({ label: say(lang, 'محفظتك', 'Your portfolio', 'Votre portefeuille'), text: `${say(lang, `محفظتك الحين ${amount(value)}.`, `Your portfolio is now ${amount(value)}.`, `Votre portefeuille vaut ${amount(value)}.`)} ${dayChange === null || Math.abs(dayChange) < 0.0005 ? say(lang, 'ما تغيرت في آخر جلسة.', 'It did not change in the last session.', 'Il n’a pas changé à la dernière séance.') : dayChange > 0 ? say(lang, `زادت ${amount(dayChange)} في آخر جلسة.`, `It gained ${amount(dayChange)} in the last session.`, `Il a gagné ${amount(dayChange)} à la dernière séance.`) : say(lang, `نقصت ${amount(dayChange)} في آخر جلسة.`, `It lost ${amount(dayChange)} in the last session.`, `Il a perdu ${amount(dayChange)} à la dernière séance.`)}` });
  const movers = mine.filter(item => item.dayPercent !== null && Math.abs(item.dayChange) >= 0.0005).sort((left, right) => Math.abs(right.dayChange) - Math.abs(left.dayChange)).slice(0, 3);
  if (movers.length) parts.push({ label: say(lang, 'شنو حرّكها', 'What moved it', 'Ce qui l’a fait bouger'), text: `${say(lang, 'أكثر شي أثّر عليها:', 'The largest effects:', 'Les plus grands effets :')} ${movers.map(item => `${item.name} ${percentWords(item.dayPercent!, lang)}`).join(say(lang, '، ', ', ', ', '))}.` });
  const moved = markets.filter(item => item.value);
  if (moved.length) parts.push({ label: say(lang, 'الأسواق', 'Markets', 'Marchés'), text: `${moved.map(item => `${item.title} ${percentWords(Number(item.value!.replace('−', '-').replace(/[^\d.-]/g, '')) || 0, lang)}`).join(say(lang, '، ', ', ', ', '))}.` });
  if (events?.length) parts.push({ label: say(lang, 'مواعيد جاية', 'Coming up', 'À venir'), text: `${events.map((item: PageRow) => `${item.title}, ${item.detail}`).join('. ')}.` });
  if (news?.length) parts.push({ label: say(lang, 'أخبار تخصك', 'News about you', 'Vos actualités'), text: `${news.map((item: PageRow) => item.title.replace(/[.\s]+$/, '')).join('. ')}.` });
  if (!parts.length) throw unavailable(lang);
  return { title, blocks: [
    { kind: 'listen', title: say(lang, `ملخص ${date}`, `Summary for ${date}`, `Résumé du ${date}`), parts },
    ...parts.map((part): PageBlock => ({ kind: 'text', title: part.label, body: part.text })),
    { kind: 'text', muted: true, body: say(lang, `آخر تحديث ${moment(new Date().toISOString(), lang)}.`, `Updated ${moment(new Date().toISOString(), lang)}.`, `Mis à jour ${moment(new Date().toISOString(), lang)}.`) },
  ] };
}
