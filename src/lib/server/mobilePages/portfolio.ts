import type { MobileScreen, PageBlock, PageRow } from '@/lib/mobile/pageContract';
import { fetchYahooNormalizedQuote } from '@/lib/market/fetchYahooQuote';
import { normalizeMarketPrice, resolveMarketCurrency } from '@/lib/market/marketCurrency';
import { createServerSupabaseAdmin } from '@/lib/server/adminAccess';
import { HOLDING_COLUMNS, holdingKind, valuePortfolio, type Holding, type HoldingKind, type HoldingRow } from '@/lib/server/portfolioValue';
import { hasPortfolioAlert, setPortfolioAlert } from '@/lib/server/portfolioAlert';
import { portfolioInsight, startComparison, doubtful, type PortfolioNote, type Ranked } from '@/lib/server/portfolioInsight';
import { alertWords, comparisonWords, concentrationWords, noteWords } from '@/lib/server/portfolioWords';
import { assetPage, assetPrice } from './asset';
import { change, DATE, day, invalid, money, notSaved, numberFrom, plain, say, toneOf, unavailable, UUID, type PageContext, type PageLang } from './context';

const KINDS: HoldingKind[] = ['stock', 'property', 'crypto', 'metal', 'other'];
const kindName = (kind: HoldingKind, lang: PageLang) => ({
  stock: say(lang, 'الأسهم', 'Stocks', 'Actions'), property: say(lang, 'العقارات', 'Property', 'Immobilier'), crypto: say(lang, 'العملات الرقمية', 'Crypto', 'Crypto'),
  metal: say(lang, 'المعادن', 'Metals', 'Métaux'), other: say(lang, 'أخرى', 'Other', 'Autres'),
})[kind];
const logoOf = (symbol: string | null) => symbol ? `/api/mobile/logo/${encodeURIComponent(symbol)}` : undefined;
const signedMoney = (value: number, currency: string, lang: PageLang) => `${value > 0 ? '+' : ''}${money(value, currency, lang)}`;

async function loadRows(context: PageContext, id?: string) {
  const { client, userId } = await context.owner();
  const query = client.from('investment_items').select(HOLDING_COLUMNS).eq('user_id', userId);
  const { data, error } = await (id ? query.eq('id', id).limit(1) : query.order('created_at', { ascending: false }).limit(300));
  if (error) throw unavailable(context.lang);
  return (data ?? []) as unknown as HoldingRow[];
}

function holdingRow(holding: Holding, currency: string, lang: PageLang): PageRow {
  const amount = holding.kind === 'metal' && holding.grams ? say(lang, `${plain(holding.grams, lang, 3)} غرام`, `${plain(holding.grams, lang, 3)} g`, `${plain(holding.grams, lang, 3)} g`)
    : holding.kind === 'stock' && holding.quantity ? say(lang, `${plain(holding.quantity, lang, 4)} سهم`, `${plain(holding.quantity, lang, 4)} shares`, `${plain(holding.quantity, lang, 4)} actions`) : null;
  const detail = [amount, holding.platform ?? holding.location].filter(Boolean).join(say(lang, '، ', ', ', ', '));
  return {
    id: holding.id, title: holding.name, detail: detail || undefined, value: holding.value === null ? say(lang, 'بدون قيمة', 'No value', 'Sans valeur') : money(holding.value, currency, lang),
    valueDetail: holding.profitPercent === null || doubtful(holding) ? undefined : change(holding.profitPercent, lang), tone: holding.profitPercent === null || doubtful(holding) ? undefined : toneOf(holding.profitPercent),
    logo: logoOf(holding.quoteSymbol), symbol: holding.symbol ?? undefined, icon: holding.kind, link: { page: 'holding', params: { id: holding.id } },
  };
}

export async function portfolioPage(context: PageContext, message?: string): Promise<MobileScreen> {
  const { lang, params } = context, rows = await loadRows(context), add = { label: say(lang, 'إضافة استثمار', 'Add investment', 'Ajouter'), link: { page: 'holding-edit' } };
  const title = say(lang, 'محفظتي', 'My portfolio', 'Mon portefeuille');
  if (!rows.length) return { title, message, add, blocks: [
    { kind: 'text', title: say(lang, 'محفظتك فاضية', 'Your portfolio is empty', 'Votre portefeuille est vide'), body: say(lang, 'أضف أول استثمار، سهم أو عقار أو عملة رقمية أو معدن، وتشوف قيمته هنا.', 'Add your first stock, property, crypto or metal to see its value here.', 'Ajoutez une action, un bien, une crypto ou un métal pour voir sa valeur ici.') },
    { kind: 'buttons', items: [{ label: add.label, primary: true, link: add.link }] },
  ] };
  const compare = startComparison(rows), portfolio = await valuePortfolio(rows), { currency, holdings } = portfolio;
  if (context.action === 'alert-on' || context.action === 'alert-off') {
    const { client, userId } = await context.owner(), on = context.action === 'alert-on';
    if (!await setPortfolioAlert(client, userId, on ? holdings : null, lang)) throw notSaved(lang);
    message = on ? say(lang, 'اشتغل التنبيه.', 'Alert on.', 'Alerte activée.') : say(lang, 'وقف التنبيه.', 'Alert off.', 'Alerte désactivée.');
  }
  const groups = KINDS.map(kind => { const items = holdings.filter(item => item.kind === kind); return { kind, items, total: items.reduce((sum, item) => sum + (item.value ?? 0), 0) }; }).filter(group => group.items.length);
  const chosen = groups.find(group => group.kind === params.get('type'))?.kind, share = (total: number) => portfolio.value > 0 ? total / portfolio.value : 0;
  const insight = portfolioInsight(portfolio, rows), warning = concentrationWords(insight, currency, lang);
  // The page does not wait long for the comparison. Its prices keep loading and are ready on the next visit.
  const [comparison, alertOn] = await Promise.all([compare(portfolio, 3500), context.owner().then(({ client, userId }) => hasPortfolioAlert(client, userId)).catch(() => false)]);
  const ranked = (item: Ranked): PageRow => ({ ...holdingRow(item.holding, currency, lang), ...(item.count > 1 ? { detail: say(lang, `${plain(item.count, lang)} سجلات`, `${plain(item.count, lang)} records`, `${plain(item.count, lang)} lignes`) } : {}), value: signedMoney(item.profit, currency, lang), valueDetail: change(item.profitPercent, lang), tone: toneOf(item.profit) });
  const noteRow = (note: PortfolioNote, index: number): PageRow => { const { title, detail } = noteWords(note, lang); return { id: `note-${index}`, title, detail, icon: note.kind === 'old-value' ? 'property' : note.kind === 'split' ? 'scale' : 'crypto', link: note.kind === 'split' ? { page: 'portfolio', params: { type: 'stock' } } : note.kind === 'old-value' ? { page: 'holding-edit', params: { id: note.id } } : { page: 'holding', params: { id: note.id } } }; };
  const lead: PageBlock[] = [{
    kind: 'hero', label: say(lang, 'قيمة محفظتك بأسعار اليوم', 'Portfolio value at today’s prices', 'Valeur du portefeuille aux cours du jour'), value: money(portfolio.value, currency, lang),
    ...(portfolio.dayChange === null || portfolio.dayPercent === null ? {} : { change: `${signedMoney(portfolio.dayChange, currency, lang)} (${change(portfolio.dayPercent, lang, 2)})`, changeTone: toneOf(portfolio.dayChange), changeLabel: say(lang, 'آخر جلسة', 'Last session', 'Dernière séance') }),
    ...(portfolio.profitPercent === null ? {} : { stats: [
      { label: say(lang, 'دفعت', 'Paid', 'Payé'), value: money(portfolio.cost, currency, lang) },
      { label: say(lang, 'الربح', 'Gain', 'Gain'), value: signedMoney(portfolio.profit, currency, lang) },
      { label: say(lang, 'النسبة', 'Return', 'Rendement'), value: change(portfolio.profitPercent, lang) },
    ] }),
  }];
  if (!chosen) {
    if (warning) lead.push({ kind: 'text', warning: true, ...warning });
    if (groups.length > 1) lead.push({ kind: 'split', title: say(lang, 'وين فلوسك؟', 'Where is your money?', 'Où est votre argent ?'), items: groups.toSorted((left, right) => right.total - left.total).map(group => ({ label: kindName(group.kind, lang), amount: money(group.total, currency, lang), value: `${plain(share(group.total) * 100, lang, 1)}%`, share: share(group.total) })) });
    if (comparison) {
      const words = comparisonWords(comparison.count, lang), line = (label: string, points: number[]) => ({ label, value: change(points.at(-1)!, lang), tone: toneOf(points.at(-1)!), points: points.map(point => Number(point.toFixed(2))) });
      lead.push({ kind: 'compare', title: words.title, note: words.note, start: day(comparison.days[0], lang), end: day(comparison.days.at(-1), lang), lines: [line(words.mine, comparison.mine), line(words.market, comparison.market)] });
    }
    if (insight.best.length) lead.push({ kind: 'rows', title: say(lang, 'الأكثر ربحاً', 'Biggest gains', 'Plus fortes hausses'), items: insight.best.map(ranked) });
    if (insight.worst.length) lead.push({ kind: 'rows', title: say(lang, 'الأكثر خسارة', 'Biggest losses', 'Plus fortes baisses'), items: insight.worst.map(ranked) });
    if (insight.notes.length) lead.push({ kind: 'rows', title: say(lang, 'يحتاج انتباهك', 'Needs your attention', 'À vérifier'), items: insight.notes.map(noteRow) });
    if (alertOn || holdings.some(item => item.live && item.quoteSymbol && item.quantity)) { const words = alertWords(lang); lead.push({ kind: 'switch', label: words.title, detail: words.detail, on: alertOn, action: { action: alertOn ? 'alert-off' : 'alert-on', label: words.title } }); }
  }
  if (groups.length > 1) lead.push({ kind: 'chips', param: 'type', value: chosen ?? '', options: [{ value: '', label: say(lang, 'الكل', 'All', 'Tout') }, ...groups.map(group => ({ value: group.kind, label: kindName(group.kind, lang) }))] });
  const saved = holdings.filter(item => !item.live && item.quoteSymbol).length;
  return { title, message, add, blocks: [
    ...lead,
    ...groups.filter(group => !chosen || group.kind === chosen).map((group): PageBlock => ({ kind: 'rows', title: kindName(group.kind, lang), total: money(group.total, currency, lang), items: group.items.map(item => holdingRow(item, currency, lang)) })),
    { kind: 'text', muted: true, body: [say(lang, 'النسبة هي الربح أو الخسارة منذ الشراء بسعر الصرف الحالي. الأسعار متأخرة.', 'The percentage is the gain or loss since purchase at today’s exchange rate. Prices are delayed.', 'Le pourcentage est le gain ou la perte depuis l’achat au taux de change actuel. Cours différés.'),
      ...(saved ? [say(lang, `تعذر تحديث ${saved} من الأسعار، فظهرت قيمتها المحفوظة.`, `${saved} prices could not be refreshed, so their saved value is shown.`, `${saved} cours n’ont pas pu être actualisés ; la valeur enregistrée est affichée.`)] : [])].join(' ') },
  ] };
}

/** The app goes back to the page it came from; the text is for a reader who stays. */
const finished = (context: PageContext, message: string): MobileScreen => ({ title: say(context.lang, 'محفظتي', 'My portfolio', 'Mon portefeuille'), message, done: true, blocks: [{ kind: 'buttons', items: [{ label: say(context.lang, 'افتح محفظتي', 'Open my portfolio', 'Ouvrir mon portefeuille'), primary: true, link: { page: 'portfolio' } }] }] });

async function ownedHolding(context: PageContext, id: string | null) {
  if (!id || !UUID.test(id)) throw invalid(context.lang, 'الاستثمار غير موجود.', 'That investment does not exist.', 'Cet investissement n’existe pas.');
  const [row] = await loadRows(context, id);
  if (!row) throw invalid(context.lang, 'الاستثمار غير موجود.', 'That investment does not exist.', 'Cet investissement n’existe pas.');
  return row;
}

export async function holdingPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params } = context, id = params.get('id');
  if (context.action === 'delete') {
    await ownedHolding(context, id);
    const { client, userId } = await context.owner();
    const { data, error } = await client.from('investment_items').delete().eq('user_id', userId).eq('id', id!).select('id');
    if (error || !data?.length) throw notSaved(lang);
    return finished(context, say(lang, 'انحذف الاستثمار.', 'Investment deleted.', 'Investissement supprimé.'));
  }
  const row = await ownedHolding(context, id), { currency, holdings: [holding] } = await valuePortfolio([row]);
  // The chart is a bonus: a holding still opens when its price history does not.
  const market = holding.quoteSymbol ? await assetPage({ ...context, params: new URLSearchParams({ symbol: holding.quoteSymbol, name: holding.name }) }).then(screen => screen.blocks.filter(block => block.kind === 'asset' || block.kind === 'chart')).catch(() => []) : [];
  const unit = (value: number) => assetPrice(value, holding.quoteSymbol ?? '', holding.currency, lang);
  const figures = [
    holding.value !== null && { label: say(lang, 'القيمة الآن', 'Value now', 'Valeur actuelle'), value: money(holding.value, currency, lang) },
    holding.profit !== null && { label: holding.profit < 0 ? say(lang, 'الخسارة', 'Loss', 'Perte') : say(lang, 'الربح', 'Gain', 'Gain'), value: signedMoney(holding.profit, currency, lang), detail: change(holding.profitPercent!, lang), tone: toneOf(holding.profit) },
    holding.quantity !== null && holding.kind !== 'property' && { label: say(lang, 'الكمية', 'Quantity', 'Quantité'), value: plain(holding.quantity, lang, 6) },
    holding.grams !== null && holding.kind === 'metal' && { label: say(lang, 'الوزن', 'Weight', 'Poids'), value: say(lang, `${plain(holding.grams, lang, 3)} غرام`, `${plain(holding.grams, lang, 3)} g`, `${plain(holding.grams, lang, 3)} g`) },
    holding.purchasePrice !== null && { label: say(lang, 'سعر الشراء', 'Purchase price', 'Prix d’achat'), value: unit(holding.purchasePrice) },
    holding.platform && { label: say(lang, 'المنصة', 'Platform', 'Plateforme'), value: holding.platform },
    holding.location && { label: say(lang, 'الموقع', 'Location', 'Emplacement'), value: holding.location },
    holding.purchasedOn && { label: say(lang, 'تاريخ الشراء', 'Bought on', 'Acheté le'), value: day(holding.purchasedOn, lang) },
  ].filter(item => typeof item === 'object' && item !== null);
  return { title: holding.name, blocks: [
    ...market,
    { kind: 'figures', title: say(lang, 'ملكيتك', 'What you own', 'Ce que vous possédez'), items: figures },
    ...(holding.notes ? [{ kind: 'text' as const, title: say(lang, 'ملاحظات', 'Notes', 'Notes'), body: holding.notes }] : []),
    { kind: 'buttons', items: [
      ...(holding.quoteSymbol ? [{ label: say(lang, 'حلّل هذا الأصل', 'Analyze this asset', 'Analyser cet actif'), primary: true, link: { page: 'analysis', params: { symbol: holding.quoteSymbol, type: holding.kind === 'crypto' ? 'crypto' : 'stock', name: holding.name } } }] : []),
      { label: say(lang, 'تعديل', 'Edit', 'Modifier'), link: { page: 'holding-edit', params: { id: holding.id } } },
      { label: say(lang, 'حذف', 'Delete', 'Supprimer'), action: { action: 'delete', id: holding.id, label: say(lang, 'حذف', 'Delete', 'Supprimer'), destructive: true, confirm: say(lang, `تحذف ${holding.name} من محفظتك؟ ما تقدر ترجعه.`, `Delete ${holding.name} from your portfolio? This cannot be undone.`, `Supprimer ${holding.name} ? Action irréversible.`) } },
    ] },
  ] };
}

const MONEY = ['KWD', 'FILS', 'USD', 'SAR', 'AED', 'QAR', 'BHD', 'OMR', 'EUR', 'GBP'] as const;
const moneyName = (unit: string, lang: PageLang) => unit === 'FILS' ? say(lang, 'فلس كويتي', 'Kuwaiti fils', 'Fils koweïtien') : unit;
const SAVED: Record<HoldingKind, { type: string; asset_type: string }> = { stock: { type: 'stocks', asset_type: 'stock' }, crypto: { type: 'crypto', asset_type: 'crypto' }, metal: { type: 'gold', asset_type: 'commodity' }, property: { type: 'realEstate', asset_type: 'realEstate' }, other: { type: 'other', asset_type: 'other' } };

async function platforms() {
  const admin = createServerSupabaseAdmin();
  const { data } = admin ? await admin.from('investment_platforms').select('id,canonical_name,platform_type').eq('status', 'approved').order('canonical_name', { ascending: true }).limit(100) : { data: null };
  return (data ?? []) as Array<{ id: string; canonical_name: string; platform_type: string }>;
}

async function saveHolding(context: PageContext, kind: HoldingKind, row: HoldingRow | null) {
  const { lang, values } = context, name = values.name?.trim().slice(0, 120) ?? '', unit = values.currency ?? '', symbol = values.symbol?.trim().toUpperCase() ?? '';
  const quantity = kind === 'property' ? 1 : numberFrom(values.quantity), entered = numberFrom(values.price), date = values.date ?? '';
  if (!name) throw invalid(lang, 'اكتب الاسم.', 'Enter a name.', 'Saisissez un nom.');
  if (!(MONEY as readonly string[]).includes(unit)) throw invalid(lang, 'اختر العملة.', 'Choose the currency.', 'Choisissez la devise.');
  if (quantity === null || quantity <= 0 || quantity > 1e12) throw invalid(lang, 'اكتب كمية أكبر من صفر.', 'Enter a quantity above zero.', 'Saisissez une quantité supérieure à zéro.');
  if (entered === null || entered <= 0 || entered > 1e12) throw invalid(lang, 'اكتب سعر شراء أكبر من صفر.', 'Enter a purchase price above zero.', 'Saisissez un prix d’achat supérieur à zéro.');
  if (date && (!DATE.test(date) || date > new Date(Date.now() + 86_400_000).toISOString().slice(0, 10))) throw invalid(lang, 'تاريخ الشراء غير صحيح.', 'The purchase date is not valid.', 'La date d’achat n’est pas valide.');
  if (!row && (kind === 'stock' || kind === 'crypto') && !/^[A-Z0-9.^=-]{1,24}$/.test(symbol)) throw invalid(lang, 'اكتب رمز السهم أو العملة، مثل KFH.KW أو AAPL أو BTC-USD.', 'Enter the symbol, such as KFH.KW, AAPL or BTC-USD.', 'Saisissez le symbole, comme KFH.KW, AAPL ou BTC-USD.');
  const { client, userId } = await context.owner(), currency = unit === 'FILS' ? 'KWD' : unit, price = unit === 'FILS' ? entered / 1000 : entered, total = quantity * price;
  const platform = values.platform ? (await platforms()).find(item => item.id === values.platform) ?? null : null;
  const details = {
    name, asset_name: name, quantity: kind === 'property' ? null : quantity, shares: kind === 'property' ? null : quantity, currency, purchase_price: price, average_buy_price: price,
    purchase_total: total, total_invested: total, invested_amount: total, start_date: date || null, purchase_date: date || null, notes: values.notes?.trim().slice(0, 2000) || null, location: values.location?.trim().slice(0, 160) || null,
    ...(platform ? { purchase_platform_id: platform.id, purchase_platform_name: platform.canonical_name, purchase_platform_type: platform.platform_type } : !row || values.platform === '' ? { purchase_platform_id: null, purchase_platform_name: null, purchase_platform_type: null } : {}),
  };
  if (row) {
    // A metal is priced by weight; the count of coins or bars stays as it was entered.
    const priced = { ...details, grams: quantity, pure_metal_grams: quantity, quantity: row.quantity, shares: row.shares };
    const { data, error } = await client.from('investment_items').update(kind === 'metal' ? priced : details).eq('user_id', userId).eq('id', String(row.id)).select('id');
    if (error || !data?.length) throw notSaved(lang);
    return;
  }
  const priced = symbol && (kind === 'stock' || kind === 'crypto') ? await fetchYahooNormalizedQuote({ requestedSymbol: symbol, symbols: [symbol], name }).catch(() => null) : null;
  const quoteCurrency = priced?.available ? resolveMarketCurrency({ providerCurrency: priced.currency, symbol, providerSymbol: symbol, assetType: SAVED[kind].asset_type }).currency : null;
  const now = quoteCurrency ? normalizeMarketPrice({ price: priced!.price, currency: quoteCurrency, providerCurrency: priced!.currency, symbol, providerSymbol: symbol, assetType: SAVED[kind].asset_type }).price : null;
  const same = now !== null && quoteCurrency === currency, metal = values.metal === 'silver' ? 'silver' : 'gold';
  const { data, error } = await client.from('investment_items').insert({
    ...details, ...SAVED[kind], user_id: userId, amount: total, current_value: same ? quantity * now : total, risk_level: 'medium', monthly_contribution: 0,
    symbol: symbol ? symbol.replace(/\.KW$/, '').replace(/-[A-Z]{3}$/, '') : null, provider_symbol: symbol || null, price_currency: quoteCurrency ?? currency, native_currency: quoteCurrency ?? currency,
    current_price: now, last_price: now, native_unit_price: now, current_market_value: now === null ? null : quantity * now, native_market_value: now === null ? null : quantity * now,
    valuation_source: now === null ? null : 'Yahoo Finance', price_source: now === null ? null : 'Yahoo Finance', data_source: now === null ? null : 'Yahoo Finance', valuation_last_updated_at: now === null ? null : priced!.marketTime, last_price_updated_at: now === null ? null : priced!.marketTime,
    ...(kind === 'metal' ? { type: metal, metal_type: metal, unit: 'gram', grams: quantity, pure_metal_grams: quantity } : {}),
  }).select('id');
  if (error || !data?.length) throw notSaved(lang);
}

export async function holdingEditPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params } = context, row = params.get('id') ? await ownedHolding(context, params.get('id')) : (await context.owner(), null);
  const kind = row ? holdingKind(row) : KINDS.find(item => item === params.get('type') && item !== 'other') ?? 'stock';
  if (context.action === 'save') {
    await saveHolding(context, kind, row);
    return finished(context, row ? say(lang, 'انحفظ التعديل.', 'Changes saved.', 'Modifications enregistrées.') : say(lang, 'انضاف لمحفظتك.', 'Added to your portfolio.', 'Ajouté à votre portefeuille.'));
  }
  const directory = await platforms(), symbol = params.get('symbol') ?? '', gulf = symbol.toUpperCase().endsWith('.KW'), quoted = kind === 'stock' || kind === 'crypto';
  const spent = row ? Number(row.purchase_price) || null : null, bought = row ? String(row.currency ?? 'KWD') : gulf ? 'FILS' : quoted && symbol ? 'USD' : 'KWD';
  return {
    title: row ? say(lang, 'تعديل الاستثمار', 'Edit investment', 'Modifier') : say(lang, 'إضافة استثمار', 'Add investment', 'Ajouter un investissement'),
    blocks: [
      ...(row ? [] : [{ kind: 'chips' as const, param: 'type', value: kind, options: KINDS.filter(item => item !== 'other').map(item => ({ value: item, label: { stock: say(lang, 'سهم', 'Stock', 'Action'), property: say(lang, 'عقار', 'Property', 'Bien'), crypto: say(lang, 'رقمية', 'Crypto', 'Crypto'), metal: say(lang, 'معدن', 'Metal', 'Métal') }[item as 'stock'], icon: item })) }]),
      ...(!row && quoted && !symbol ? [{ kind: 'rows' as const, items: [{ id: 'find', title: say(lang, 'ابحث عن السهم أو العملة', 'Find the stock or coin', 'Trouver l’action ou la crypto'), detail: say(lang, 'افتحه واضغط أضفه لمحفظتي', 'Open it and tap Add to my portfolio', 'Ouvrez-le puis touchez Ajouter'), link: { page: 'markets', params: kind === 'crypto' ? { market: 'crypto' } : {} } }] }] : []),
      { kind: 'form', method: 'POST', action: 'save', submit: row ? say(lang, 'احفظ التعديل', 'Save changes', 'Enregistrer') : say(lang, 'احفظ الاستثمار', 'Save investment', 'Enregistrer'), fields: [
        { key: 'name', type: 'text', required: true, label: say(lang, 'الاسم', 'Name', 'Nom'), value: row ? String(row.name ?? '') : params.get('name') ?? '' },
        ...(quoted && !row ? [{ key: 'symbol', type: 'text' as const, required: true, label: say(lang, 'الرمز', 'Symbol', 'Symbole'), value: symbol, placeholder: kind === 'crypto' ? 'BTC-USD' : 'KFH.KW' }] : []),
        ...(kind === 'metal' && !row ? [{ key: 'metal', type: 'choice' as const, label: say(lang, 'المعدن', 'Metal', 'Métal'), value: 'gold', options: [{ value: 'gold', label: say(lang, 'ذهب', 'Gold', 'Or') }, { value: 'silver', label: say(lang, 'فضة', 'Silver', 'Argent') }] }] : []),
        ...(kind === 'property' ? [] : [{ key: 'quantity', type: 'number' as const, required: true, label: kind === 'metal' ? say(lang, 'الوزن الصافي بالغرام', 'Pure weight in grams', 'Poids pur en grammes') : say(lang, 'الكمية', 'Quantity', 'Quantité'), value: row ? String((kind === 'metal' ? row.pure_metal_grams ?? row.grams : null) ?? row.quantity ?? row.shares ?? '') : '' }]),
        { key: 'price', type: 'number', required: true, label: kind === 'property' ? say(lang, 'مبلغ الشراء', 'Purchase amount', 'Montant d’achat') : kind === 'metal' ? say(lang, 'سعر شراء الغرام', 'Purchase price per gram', 'Prix d’achat au gramme') : say(lang, 'سعر شراء الوحدة', 'Purchase price per unit', 'Prix d’achat unitaire'), value: spent === null ? '' : String(spent) },
        { key: 'currency', type: 'choice', required: true, label: say(lang, 'العملة', 'Currency', 'Devise'), value: bought, options: [...new Set([...MONEY, bought])].map(value => ({ value, label: moneyName(value, lang) })) },
        { key: 'platform', type: 'choice', label: say(lang, 'المنصة', 'Platform', 'Plateforme'), value: String(row?.purchase_platform_id ?? ''), options: [{ value: '', label: say(lang, 'بدون', 'None', 'Aucune') }, ...(row?.purchase_platform_id && !directory.some(item => item.id === row.purchase_platform_id) ? [{ value: String(row.purchase_platform_id), label: String(row.purchase_platform_name ?? '') }] : []), ...directory.map(item => ({ value: item.id, label: item.canonical_name }))] },
        ...(kind === 'property' ? [{ key: 'location', type: 'text' as const, label: say(lang, 'الموقع', 'Location', 'Emplacement'), value: String(row?.location ?? '') }] : []),
        { key: 'date', type: 'date', label: say(lang, 'تاريخ الشراء', 'Purchase date', 'Date d’achat'), value: String(row?.purchase_date ?? row?.start_date ?? '').slice(0, 10) },
        { key: 'notes', type: 'multiline', label: say(lang, 'ملاحظات', 'Notes', 'Notes'), value: String(row?.notes ?? ''), placeholder: say(lang, 'اختياري', 'Optional', 'Facultatif') },
      ] },
    ],
  };
}
