import type { MobileScreen, PageBlock, PageRow } from '@/lib/mobile/pageContract';
import { fetchTraderQuotes } from '@/lib/trader/marketQuotes';
import { loadOwnTrades, type TradePerformanceRecord } from '@/lib/trader/tradePerformance';
import { assetPrice } from './asset';
import { change, day, invalid, money, moment, notSaved, numberFrom, PageProblem, plain, say, toneOf, unavailable, UUID, type PageContext, type PageLang } from './context';
import { companyNames, disclaimer, logoOf, marketHero, move, OWN_TRADES, price, runNote, sideLabel, signalsText, statusLabel, SYMBOL, traderAccess, tradeResult, tradeRow } from './trader';
import { addAlert, loadAlerts, type TraderAlert } from './traderChoices';
import { countRows, dailyReadings, latestPass, MEASURES, number } from './traderData';

const WATCH_LIMIT = 8;
type Watched = { symbol: string; name: string | null; provider_symbol: string | null; asset_type: string };

/** The follow tab: the market, the reader's stocks and the trades they have open. */
export async function followPage(context: PageContext): Promise<MobileScreen> {
  const { lang } = context, owner = await context.owner();
  const db = await traderAccess(context).catch(error => { if (error instanceof PageProblem && error.code === 'FORBIDDEN') return null; throw error; });
  const { data, error } = await owner.client.from('market_watchlist').select('symbol,name,provider_symbol,asset_type').eq('user_id', owner.userId).order('created_at', { ascending: false }).limit(WATCH_LIMIT);
  if (error) throw unavailable(lang);
  const watched = data as Watched[], quoted = (item: Watched) => item.provider_symbol || item.symbol;
  const [run, quotes, trades, lines] = await Promise.all([
    db ? latestPass(db, lang) : null,
    watched.length ? fetchTraderQuotes(watched.map(quoted)).catch(() => []) : [],
    db ? loadOwnTrades(db as unknown as Parameters<typeof loadOwnTrades>[0], owner.userId).then(list => list.filter(trade => OWN_TRADES.has(trade.sourceType) && trade.status === 'open').slice(0, 3)) : [] as TradePerformanceRecord[],
    db ? Promise.all(watched.map(item => dailyReadings(db, quoted(item), 14))) : [],
  ]);
  const blocks: PageBlock[] = [];
  if (db && run) {
    const count = (column: string, value: string) => countRows(db, run.ids, column, value, lang), trend = (value: string) => run.measured ? count(`${MEASURES}->>trend`, value) : Promise.resolve(0);
    const [buy, sell, up, mixed, down] = await Promise.all([count('signal', 'buy'), count('signal', 'sell'), trend('bullish'), trend('mixed'), trend('bearish')]);
    const words = { label: runNote(run, lang), value: signalsText(buy + sell, lang) };
    blocks.push(up + mixed + down ? marketHero(run, { up, mixed, down }, lang, words) : { kind: 'hero', ...words },
      { kind: 'buttons', items: [{ label: say(lang, 'شوف التوصيات', 'See signals', 'Voir les signaux'), primary: true, link: { page: 'recommendations' } }] });
  }
  const names = await companyNames(trades.map(trade => trade.symbol));
  blocks.push({ kind: 'rows', title: say(lang, 'أسهم تتابعها', 'Stocks you watch', 'Actions suivies'), items: [
    ...watched.map((item, index): PageRow => {
      const symbol = quoted(item), quote = quotes.find(entry => entry.requestedSymbol === symbol || entry.symbol === symbol || entry.providerSymbol === symbol), move = quote?.available ? quote.changePercent : null, line = lines[index]?.map(reading => reading.price) ?? [];
      return { id: `${item.asset_type}-${item.symbol}`, title: item.name || item.symbol, symbol: item.symbol, logo: logoOf(symbol), detail: item.name && item.name !== item.symbol ? item.symbol : undefined,
        value: quote?.available && quote.price !== null ? assetPrice(quote.price, symbol, quote.currency, lang) : '—', ...(move === null ? {} : { valueDetail: change(move, lang), tone: toneOf(move) }), ...(line.length > 3 ? { spark: line } : {}), link: { page: 'asset', params: { symbol, name: item.name || item.symbol } } };
    }),
    { id: 'edit', title: watched.length ? say(lang, 'عدّل القائمة', 'Edit the list', 'Modifier la liste') : say(lang, 'أضف أول سهم تتابعه', 'Add your first stock', 'Ajouter une première action'), icon: 'eye', link: { page: 'resource', params: { id: 'watchlist' } } },
  ] });
  if (trades.length) blocks.push({ kind: 'rows', title: say(lang, 'صفقاتك المفتوحة', 'Your open trades', 'Vos transactions ouvertes'), items: trades.map(trade => tradeRow(trade, names.get(trade.symbol), lang)) });
  const calendar = { label: say(lang, 'التقويم', 'Calendar', 'Calendrier'), icon: 'calendar' as const, link: { page: 'calendar' } };
  blocks.push({ kind: 'tiles', title: say(lang, 'أدوات التداول', 'Trading tools', 'Outils'), items: db ? [
    { label: say(lang, 'السونار', 'Sonar', 'Sonar'), icon: 'radar', link: { page: 'scanner' } }, { label: say(lang, 'القيادة', 'Command', 'Commande'), icon: 'bars', link: { page: 'command' } }, { label: say(lang, 'الأداء', 'Results', 'Résultats'), icon: 'trend', link: { page: 'performance' } },
    { label: say(lang, 'كم أشتري؟', 'How many?', 'Combien ?'), icon: 'scale', link: { page: 'position-size' } }, { label: say(lang, 'التنبيهات', 'Alerts', 'Alertes'), icon: 'bell', link: { page: 'trade-alerts' } }, calendar,
  ] : [calendar] });
  return { title: say(lang, 'متابعة', 'Follow', 'Suivi'), blocks };
}

/** One trade: where it stands, and the ways to end it. */
export async function tradePage(context: PageContext): Promise<MobileScreen> {
  const { lang, params, action } = context, db = await traderAccess(context), { userId } = await context.owner(), id = params.get('id') ?? '';
  const missing = () => invalid(lang, 'الصفقة غير موجودة.', 'That trade does not exist.', 'Cette transaction n’existe pas.');
  if (!UUID.test(id)) throw missing();
  const trade = (await loadOwnTrades(db as unknown as Parameters<typeof loadOwnTrades>[0], userId)).find(item => item.id === id);
  if (!trade) throw missing();
  const name = (await companyNames([trade.symbol])).get(trade.symbol) ?? trade.symbol, side = trade.action === 'sell' ? -1 : 1, title = name;
  if (action === 'close' || action === 'delete') {
    const table = db.from('trader_followed_trades');
    let answer;
    if (action === 'delete') answer = await table.delete().eq('id', id).eq('user_id', userId).select('id');
    else {
      if (trade.status !== 'open' || !trade.entryPrice || trade.currentPrice === null) throw invalid(lang, 'ما نقدر نقفلها لأن السعر الحالي مو متوفر أو الصفقة منتهية.', 'It cannot be closed: no current price, or the trade is over.', 'Clôture impossible : cours indisponible ou transaction terminée.');
      const result = move(trade.entryPrice, trade.currentPrice) * side;
      answer = await table.update({ status: result > 0 ? 'won' : 'lost', current_price: trade.currentPrice, payload: { ...trade.payload, exitPrice: trade.currentPrice, closedAt: new Date().toISOString(), closedBy: 'owner' }, updated_at: new Date().toISOString() }).eq('id', id).eq('user_id', userId).eq('status', 'open').select('id');
    }
    if (answer.error || !answer.data?.length) throw notSaved(lang);
    return { title, done: true, blocks: [{ kind: 'text', body: say(lang, 'تم.', 'Done.', 'Terminé.') }] };
  }
  const result = tradeResult(trade), shown = result ?? trade.profitLossPercent, open = trade.status === 'open', figure = (label: string, value: number | null, detail?: string) => value === null ? [] : [{ label, value: price(value, lang), ...(detail ? { detail } : {}) }];
  const from = (value: number | null) => trade.entryPrice && value !== null ? change(move(trade.entryPrice, value) * side, lang) : undefined;
  const { progress, ...row } = tradeRow(trade, name, lang);
  const exit = result === null ? null : number(trade.payload?.exitPrice) ?? (trade.status === 'won' ? trade.targetPrice : trade.stopLoss);
  return { title, blocks: [
    { kind: 'hero', label: result === null ? say(lang, 'النتيجة الآن', 'Result now', 'Résultat actuel') : say(lang, 'النتيجة النهائية', 'Final result', 'Résultat final'), value: shown === null ? '—' : change(shown, lang), detail: `${sideLabel(trade.action, lang)} · ${statusLabel(trade.status, lang)}` },
    ...(progress ? [{ kind: 'rows' as const, items: [{ ...row, value: price(trade.currentPrice, lang), tone: undefined, progress, link: { page: 'asset', params: { symbol: trade.symbol, name } } }] }] : []),
    { kind: 'figures', items: [...figure(say(lang, 'سعر الدخول', 'Entry', 'Entrée'), trade.entryPrice, day(trade.openedAt, lang)), ...figure(say(lang, 'سعر الخروج', 'Exit', 'Sortie'), exit), ...figure(say(lang, 'الهدف', 'Target', 'Objectif'), trade.targetPrice, from(trade.targetPrice)), ...figure(say(lang, 'وقف الخسارة', 'Stop', 'Stop'), trade.stopLoss, from(trade.stopLoss))] },
    ...(trade.notes ? [{ kind: 'text' as const, title: say(lang, 'ملاحظات', 'Notes', 'Notes'), body: trade.notes }] : []),
    { kind: 'buttons', items: [
      ...(open && trade.currentPrice !== null ? [{ label: say(lang, 'أقفل الصفقة', 'Close trade', 'Clôturer'), primary: true, action: { action: 'close', id, label: say(lang, 'أقفل الصفقة', 'Close trade', 'Clôturer'), confirm: say(lang, `نسجل خروجك بسعر ${price(trade.currentPrice, lang)}. هذا تسجيل في التطبيق فقط، وما يبيع عند وسيطك.`, `Records your exit at ${price(trade.currentPrice, lang)}. This is a record only; it does not trade with your broker.`, `Enregistre votre sortie à ${price(trade.currentPrice, lang)}. Simple suivi : aucun ordre n’est envoyé au courtier.`) } }] : []),
      { label: say(lang, 'احذفها', 'Delete', 'Supprimer'), action: { action: 'delete', id, label: say(lang, 'احذفها', 'Delete', 'Supprimer'), destructive: true, confirm: say(lang, 'تنحذف الصفقة ونتيجتها نهائياً.', 'The trade and its result are deleted for good.', 'La transaction et son résultat seront supprimés définitivement.') } },
    ] },
  ] };
}

/** How many shares keep a loss at the stop within the share of money the reader accepts to lose. */
export function positionSize(input: { capital: number; risk: number; entry: number; stop: number }) {
  const perShare = Math.abs(input.entry - input.stop), byRisk = Math.floor(input.capital * input.risk / 100 / perShare + 1e-9), byMoney = Math.floor(input.capital / input.entry + 1e-9), shares = Math.min(byRisk, byMoney);
  return { shares, cost: shares * input.entry, loss: shares * perShare, limitedByMoney: byMoney < byRisk };
}

export async function positionSizePage({ lang, params }: PageContext): Promise<MobileScreen> {
  const read = (key: string) => numberFrom(params.get(key) ?? ''), capital = read('capital'), entry = read('entry'), stop = read('stop');
  const risk = ['0.5', '1', '2'].includes(params.get('risk') ?? '') ? params.get('risk')! : '1', symbol = (params.get('symbol') ?? '').toUpperCase(), shownSymbol = SYMBOL.test(symbol) ? symbol : '';
  const asked = capital !== null, ready = capital !== null && entry !== null && stop !== null && capital > 0 && entry > 0 && stop > 0 && entry !== stop;
  const size = ready ? positionSize({ capital, entry, stop, risk: Number(risk) }) : null, cash = (value: number) => money(value, 'USD', lang);
  return { title: say(lang, 'كم أشتري؟', 'How many shares?', 'Combien d’actions ?'), blocks: [
    ...(size ? [{ kind: 'hero' as const, label: shownSymbol || say(lang, 'العدد المناسب', 'Shares to buy', 'Nombre d’actions'), value: size.shares === 0 ? say(lang, 'ولا سهم', 'None', 'Aucune') : say(lang, `${plain(size.shares, lang, 0)} سهم`, `${plain(size.shares, lang, 0)} shares`, `${plain(size.shares, lang, 0)} actions`),
      detail: size.shares === 0 ? say(lang, 'حتى سهم واحد يعرضك لخسارة أكبر من اللي حددتها، أو سعره أعلى من مبلغك.', 'Even one share risks more than you chose, or costs more than you have.', 'Même une action dépasse le risque choisi ou votre budget.') : size.limitedByMoney ? say(lang, 'العدد محدود بمبلغك، والخسارة أقل من حدك.', 'Limited by your money; the loss stays under your limit.', 'Limité par votre budget ; la perte reste sous votre limite.') : say(lang, `لو وصل الوقف تخسر ${risk}% من مبلغك تقريباً.`, `At the stop you lose about ${risk}% of your money.`, `Au stop, vous perdez environ ${risk} % de votre budget.`),
      stats: [{ label: say(lang, 'تكلفتها', 'Cost', 'Coût'), value: cash(size.cost) }, { label: say(lang, 'أقصى خسارة', 'Loss at stop', 'Perte au stop'), value: cash(size.loss) }] }]
      : asked ? [{ kind: 'text' as const, title: say(lang, 'راجع الأرقام', 'Check the numbers', 'Vérifiez les chiffres'), body: say(lang, 'اكتب المبلغ وسعر الشراء والوقف، والوقف لازم يختلف عن سعر الشراء.', 'Enter the amount, entry and stop. The stop must differ from the entry.', 'Saisissez le budget, l’entrée et le stop. Le stop doit différer de l’entrée.') }] : []),
    { kind: 'form', method: 'GET', submit: say(lang, 'احسب', 'Calculate', 'Calculer'), note: say(lang, 'المبالغ بالدولار.', 'Amounts in US dollars.', 'Montants en dollars.'), fields: [
      { key: 'capital', type: 'number', required: true, label: say(lang, 'المبلغ المخصص للتداول', 'Money set aside for trading', 'Budget de trading'), value: params.get('capital') ?? '' },
      { key: 'risk', type: 'choice', label: say(lang, 'أقصى خسارة تقبلها', 'Most you accept to lose', 'Perte maximale acceptée'), value: risk, options: ['0.5', '1', '2'].map(value => ({ value, label: `${value}%` })) },
      { key: 'entry', type: 'number', required: true, label: say(lang, 'سعر الشراء', 'Entry price', 'Prix d’entrée'), value: params.get('entry') ?? '' },
      { key: 'stop', type: 'number', required: true, label: say(lang, 'وقف الخسارة', 'Stop loss', 'Stop'), value: params.get('stop') ?? '' },
    ] },
    { kind: 'text', muted: true, body: say(lang, 'السعر ممكن يقفز فوق الوقف وقت الأخبار، فالخسارة ممكن تزيد عن هذا الرقم.', 'A price can jump past the stop on news, so the loss can be larger than this.', 'Le cours peut sauter le stop en cas de nouvelle : la perte peut dépasser ce montant.') },
  ] };
}

const alertText = (alert: TraderAlert, lang: PageLang) => alert.condition_type === 'signal_change' ? say(lang, 'إذا تغيرت القراءة', 'If the reading changes', 'Si la lecture change')
  : alert.condition_type === 'price_above' ? say(lang, `إذا وصل ${price(number(alert.target_price), lang)} أو أعلى`, `At ${price(number(alert.target_price), lang)} or higher`, `À ${price(number(alert.target_price), lang)} ou plus`)
    : say(lang, `إذا نزل إلى ${price(number(alert.target_price), lang)} أو أقل`, `At ${price(number(alert.target_price), lang)} or lower`, `À ${price(number(alert.target_price), lang)} ou moins`);

export async function tradeAlertsPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params, values, action } = context, db = await traderAccess(context), { userId } = await context.owner();
  let message: string | undefined;
  if (action === 'add') {
    const symbol = (values.symbol ?? '').trim().toUpperCase(), target = numberFrom(values.price), condition = values.when === 'price_below' ? 'price_below' as const : 'price_above' as const;
    if (!(await companyNames([symbol])).has(symbol)) throw invalid(lang, 'هالرمز مو من الأسهم الأمريكية اللي نفحصها. مثال: AAPL.', 'That is not a US stock we scan. For example: AAPL.', 'Cette action américaine n’est pas suivie. Exemple : AAPL.');
    if (!target || target <= 0) throw invalid(lang, 'اكتب السعر.', 'Enter a price.', 'Saisissez un prix.');
    await addAlert(db, userId, { symbol, condition, price: target }, lang);
    message = say(lang, 'انضاف التنبيه.', 'Alert added.', 'Alerte ajoutée.');
  } else if (action === 'remove') {
    if (!context.id || !UUID.test(context.id)) throw invalid(lang, 'التنبيه غير موجود.', 'That alert does not exist.', 'Cette alerte n’existe pas.');
    const { error } = await db.from('trader_alerts').delete().eq('id', context.id).eq('user_id', userId);
    if (error) throw notSaved(lang);
    message = say(lang, 'انحذف التنبيه.', 'Alert deleted.', 'Alerte supprimée.');
  }
  const alerts = await loadAlerts(db, userId, lang), names = await companyNames(alerts.map(alert => alert.symbol));
  const row = (alert: TraderAlert): PageRow => ({ id: alert.id, title: names.get(alert.symbol) ?? alert.symbol, symbol: alert.symbol, logo: logoOf(alert.symbol), detail: alert.status === 'triggered' ? `${String(alert.payload?.result ?? alertText(alert, lang))} · ${moment(alert.triggered_at, lang)}` : alertText(alert, lang),
    actions: [{ action: 'remove', id: alert.id, label: say(lang, 'احذف', 'Delete', 'Supprimer'), destructive: true }] });
  const active = alerts.filter(alert => alert.status === 'active'), sent = alerts.filter(alert => alert.status === 'triggered').slice(0, 20);
  return { title: say(lang, 'التنبيهات', 'Alerts', 'Alertes'), message, blocks: [
    { kind: 'rows', title: say(lang, 'شغالة', 'Active', 'Actives'), empty: say(lang, 'ما عندك تنبيهات شغالة.', 'No active alerts.', 'Aucune alerte active.'), items: active.map(row) },
    { kind: 'form', method: 'POST', action: 'add', title: say(lang, 'تنبيه سعر جديد', 'New price alert', 'Nouvelle alerte de prix'), submit: say(lang, 'أضف التنبيه', 'Add alert', 'Ajouter'), fields: [
      { key: 'symbol', type: 'text', required: true, label: say(lang, 'رمز السهم', 'Symbol', 'Symbole'), value: params.get('symbol') ?? '', placeholder: 'AAPL' },
      { key: 'when', type: 'choice', label: say(lang, 'نبهني إذا السعر', 'When the price', 'Quand le cours'), value: 'price_above', options: [{ value: 'price_above', label: say(lang, 'وصل أو تعدى', 'Reaches or passes', 'Atteint ou dépasse') }, { value: 'price_below', label: say(lang, 'نزل إلى أو أقل', 'Falls to or below', 'Descend à ou sous') }] },
      { key: 'price', type: 'number', required: true, label: say(lang, 'السعر بالدولار', 'Price in dollars', 'Prix en dollars') },
    ] },
    ...(sent.length ? [{ kind: 'rows' as const, title: say(lang, 'وصلت', 'Sent', 'Envoyées'), items: sent.map(row) }] : []),
    { kind: 'text', muted: true, body: say(lang, 'نفحص كل سهم كل 6 ساعات تقريباً، فالتنبيه مو لحظي. يوصلك في مركز التنبيهات، وعلى القنوات اللي فعلتها في الموقع.', 'Each stock is checked about every 6 hours, so alerts are not instant. They arrive in your notification center and the channels you turned on.', 'Chaque action est vérifiée toutes les 6 heures environ : les alertes ne sont pas instantanées. Elles arrivent dans votre centre de notifications et sur vos canaux activés.') },
  ] };
}
