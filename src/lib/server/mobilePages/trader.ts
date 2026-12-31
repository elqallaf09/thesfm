import type { SupabaseClient } from '@supabase/supabase-js';
import { unstable_cache } from 'next/cache';
import { after, NextRequest } from 'next/server';
import { POST as saveTrade } from '@/app/api/followed-trades/route';
import type { MobileScreen, PageBlock, PageIcon, PageRow, PageSignal } from '@/lib/mobile/pageContract';
import { createServerSupabaseAdmin } from '@/lib/server/adminAccess';
import { SIGNAL_RULES } from '@/lib/trader/scanMeasures';
import { getTraderAccess } from '@/lib/server/traderAccess';
import { loadOwnTrades, type TradePerformanceRecord, type TradePerformanceSummary, type TradeStatus } from '@/lib/trader/tradePerformance';
import { getUsStockUniverse } from '@/lib/trader/usStockUniverse';
import { COLUMNS, countRows, dailyReadings, latestPass, MEASURES, MIN_DAILY_VALUE, newestPerSymbol, number, previousScores, risingSymbols, signalRecord, type SignalRecord, type ScanRow, type ScanRun } from './traderData';
import { hasReadingAlert, isWatched, setReadingAlert, setWatched } from './traderChoices';
import { change, CURRENCY, day, invalid, moment, notSaved, numberFrom, PageProblem, plain, say, toneOf, unavailable, UUID, type PageContext, type PageLang } from './context';

export const SYMBOL = /^[A-Za-z0-9.^=:_/-]{1,40}$/;
export const sideLabel = (side: string, lang: PageLang) => side === 'buy' ? say(lang, 'شراء', 'Buy', 'Achat') : side === 'sell' ? say(lang, 'بيع', 'Sell', 'Vente') : say(lang, 'انتظار', 'Hold', 'Attente');
export const riskLabel = (risk: string | null, lang: PageLang) => risk === 'low' ? say(lang, 'مخاطرة منخفضة', 'Low risk', 'Risque faible')
  : risk === 'medium' ? say(lang, 'مخاطرة متوسطة', 'Medium risk', 'Risque moyen')
    : risk === 'high' ? say(lang, 'مخاطرة عالية', 'High risk', 'Risque élevé') : say(lang, 'مخاطرة غير محددة', 'Risk not set', 'Risque non défini');

export function disclaimer(lang: PageLang): PageBlock {
  return { kind: 'text', muted: true, body: say(lang, 'قراءة آلية من أسعار متأخرة، وليست توصية استثمارية شخصية. تأكد من السعر عند وسيطك قبل أي قرار.', 'An automated reading of delayed prices, not personal investment advice. Check the price with your broker before deciding.', 'Lecture automatique de cours différés, sans valeur de conseil personnel. Vérifiez le cours auprès de votre courtier avant de décider.') };
}

/** The scanner is shared, so its rows are read with the server key after the reader's access is checked. */
export async function traderAccess(context: PageContext): Promise<SupabaseClient> {
  const owner = await context.owner(), access = await getTraderAccess(context.request, { id: owner.userId, email: owner.email });
  if (!access.allowed || access.userId !== owner.userId) {
    throw new PageProblem('FORBIDDEN', 403, say(context.lang, 'هذا القسم مفتوح للحسابات المعتمدة في التداول فقط. اطلب التفعيل من الدعم.', 'This section is open to approved trading accounts only. Ask support to enable it.', 'Cette section est réservée aux comptes de trading approuvés. Demandez l’activation au support.'));
  }
  const db = createServerSupabaseAdmin();
  if (!db) throw unavailable(context.lang);
  return db as unknown as SupabaseClient;
}

export function runNote(run: ScanRun | null, lang: PageLang) {
  if (!run) return say(lang, 'ما فيه فحص مكتمل حتى الآن.', 'No completed scan yet.', 'Aucune analyse terminée pour l’instant.');
  return say(lang, `آخر فحص: ${moment(run.completed_at, lang)}`, `Last scan: ${moment(run.completed_at, lang)}`, `Dernière analyse : ${moment(run.completed_at, lang)}`);
}

export const price = (value: number | null, lang: PageLang) => value === null ? '—' : plain(value, lang, Math.abs(value) < 1 ? 4 : Math.abs(value) < 10 ? 3 : 2);
export const move = (from: number, to: number) => (to / from - 1) * 100;
/** A move that rounds to nothing at one decimal still has to be shown. */
export const distance = (from: number, to: number, lang: PageLang) => change(move(from, to), lang, Math.abs(move(from, to)) < 0.95 ? 2 : 1);

/** The scanner writes its reasons in English. Known sentences are translated; the rest keep their own words. */
export function reasonText(reason: string, lang: PageLang) {
  if (lang === 'en') return reason;
  const hit = reason.match(/([\d.]+)% first-target hit rate across (\d+) historical trades/);
  if (hit) return say(lang, `وصل السهم إلى هدفه الأول في ${hit[1]}% من ${hit[2]} صفقة تاريخية مشابهة.`, reason, `Premier objectif atteint dans ${hit[1]} % de ${hit[2]} transactions historiques.`);
  if (/^Price is above key moving averages/.test(reason)) return say(lang, 'السعر فوق متوسطاته المتحركة الرئيسية.', reason, 'Le cours est au-dessus de ses moyennes mobiles principales.');
  if (/^Price is below key moving averages/.test(reason)) return say(lang, 'السعر تحت متوسطاته المتحركة الرئيسية.', reason, 'Le cours est sous ses moyennes mobiles principales.');
  const rsi = reason.match(/^RSI 14 is ([\d.]+)/);
  if (rsi) return say(lang, `مؤشر القوة النسبية ${rsi[1]}.`, reason, `Indice de force relative : ${rsi[1]}.`);
  const volume = reason.match(/^Volume ratio is ([\d.]+)x/);
  if (volume) return say(lang, `حجم التداول ${volume[1]} مرة من متوسط 20 يوماً.`, reason, `Volume : ${volume[1]} fois la moyenne sur 20 jours.`);
  if (/^Trend signals are mixed/.test(reason)) return say(lang, 'إشارات الاتجاه متضاربة.', reason, 'Les signaux de tendance divergent.');
  if (/^The model selected hold/.test(reason)) return say(lang, 'المحرك اختار الانتظار لأن الإشارات غير متفقة بما يكفي.', reason, 'Le moteur attend : les signaux ne concordent pas assez.');
  if (/^Too little is traded/.test(reason)) return say(lang, 'التداول اليومي قليل، فما ننشر له إشارة.', reason, 'Trop peu d’échanges quotidiens pour publier un signal.');
  if (/^The usual price move is too small/.test(reason)) return say(lang, 'حركة السعر المعتادة صغيرة، فما ننشر له إشارة.', reason, 'La variation habituelle est trop faible pour publier un signal.');
  const measured = reason.match(/historical first-target hit rate is ([\d.]+)%, below the required ([\d.]+)%/);
  if (measured) return say(lang, `وصل لهدفه الأول في ${measured[1]}% من الحالات السابقة، والمطلوب ${measured[2]}%.`, reason, `Premier objectif atteint dans ${measured[1]} % des cas passés ; ${measured[2]} % requis.`);
  if (/^Precision mode: backtest samples/.test(reason)) return say(lang, 'الحالات السابقة قليلة، فما نقدر نقيس نجاح الإشارة.', reason, 'Trop peu de cas passés pour mesurer ce signal.');
  return reason;
}

/** Company names for the symbols on one screen. A name that is only the symbol again adds nothing. */
export async function companyNames(symbols: string[]): Promise<Map<string, string>> {
  if (!symbols.length) return new Map();
  const assets = await getUsStockUniverse(symbols).catch(() => []);
  return new Map(assets.filter(asset => asset.name && asset.name.toUpperCase() !== asset.symbol).map(asset => [asset.symbol, asset.name.slice(0, 60)]));
}
export const logoOf = (symbol: string) => `/api/mobile/logo/${encodeURIComponent(symbol)}`;
/** A price older than this says nothing about today's market. */
const STALE_MS = 5 * 86_400_000;
export const sideTone = (side: string) => side === 'buy' ? 'rise' as const : side === 'sell' ? 'fall' as const : undefined;
/** The engine's technical score runs from 0 to 10. */
const share = (row: ScanRow) => { const score = number(row.total_score); return score === null ? undefined : Math.min(1, Math.max(0, score / 10)); };
/** Symbols that start with the words typed, then companies whose name contains them. */
async function findSymbols(search: string): Promise<string[]> {
  const wanted = search.toUpperCase(), assets = await getUsStockUniverse();
  const starts = assets.filter(asset => asset.symbol.startsWith(wanted)), named = wanted.length < 2 ? [] : assets.filter(asset => !asset.symbol.startsWith(wanted) && asset.name.toUpperCase().includes(wanted));
  return [...starts, ...named].slice(0, 80).map(asset => asset.symbol);
}
const REASON_ICONS: Array<[RegExp, PageIcon]> = [[/average|Trend/i, 'trend'], [/hit rate|Precision/i, 'target'], [/RSI|Volume|traded|price move/i, 'bars']];
const reasonIcon = (reason: string): PageIcon => REASON_ICONS.find(([pattern]) => pattern.test(reason))?.[1] ?? 'other';
const sonar = (lang: PageLang) => say(lang, 'السونار', 'Sonar', 'Sonar');
const market = (lang: PageLang) => say(lang, 'السوق الأمريكي', 'US market', 'Marché américain');

/** What a loss costs compared with what a win pays. A high hit rate says little without it. */
function lossNote(now: number, target: number, stop: number, lang: PageLang) {
  const ratio = Math.abs(now - stop) / Math.abs(target - now);
  if (ratio < 1.15) return '';
  const times = plain(ratio, lang, 1);
  return say(lang, ratio > 1.85 && ratio < 2.15 ? 'لو وصل الوقف تخسر ضعف اللي تربحه عند الهدف.' : `لو وصل الوقف تخسر ${times} مرة من اللي تربحه عند الهدف.`, `A stop costs ${times} times what the target pays.`, `Un stop coûte ${times} fois le gain à l’objectif.`);
}

export function signalCard(row: ScanRow, lang: PageLang, name?: string): PageSignal | null {
  const now = number(row.current_price), target = number(row.target_price), stop = number(row.stop_loss);
  if (row.signal === 'hold' || !now || !target || !stop || target === stop) return null;
  const low = Math.min(target, stop), high = Math.max(target, stop);
  const confidence = number(row.confidence);
  return {
    id: row.id, symbol: row.symbol, side: row.signal, sideLabel: sideLabel(row.signal, lang),
    confidence: confidence === null ? '' : say(lang, `ثقة ${plain(confidence, lang, 0)}%`, `${plain(confidence, lang, 0)}% confidence`, `Confiance ${plain(confidence, lang, 0)} %`),
    price: price(now, lang), target: price(target, lang), targetChange: distance(now, target, lang),
    stop: price(stop, lang), stopChange: distance(now, stop, lang),
    position: Math.min(1, Math.max(0, (now - low) / (high - low))),
    reasons: [...(row.reasons ?? []).slice(0, 2).map(reason => reasonText(reason, lang)), lossNote(now, target, stop, lang)].filter(Boolean),
    action: { action: 'follow', id: row.id, label: say(lang, 'تابع الصفقة', 'Follow trade', 'Suivre') },
    ...(name ? { name } : {}), logo: logoOf(row.symbol),
    more: { label: say(lang, 'حلّل', 'Analyse', 'Analyser'), link: { page: 'analysis', params: { symbol: row.symbol, type: 'STOCK', name: name ?? row.symbol } } },
  };
}

async function tradeRequest(context: PageContext, handler: (request: NextRequest) => Promise<Response>, body: unknown) {
  const headers = new Headers({ authorization: context.request.headers.get('authorization') ?? '', 'content-type': 'application/json' });
  const response = await handler(new NextRequest(new URL('/api/followed-trades', context.request.url), {
    method: 'POST', headers, body: JSON.stringify(body),
  }));
  return { status: response.status, payload: await response.json().catch(() => null) as Record<string, unknown> | null };
}

async function follow(context: PageContext, db: SupabaseClient) {
  if (!context.id || !UUID.test(context.id)) throw invalid(context.lang, 'التوصية غير صحيحة.', 'That recommendation is not valid.', 'Cette recommandation n’est pas valide.');
  const { data, error } = await db.from('trader_scan_results').select(COLUMNS).eq('id', context.id).maybeSingle();
  const row = data as ScanRow | null;
  if (error) throw unavailable(context.lang);
  if (!row || row.signal === 'hold') throw invalid(context.lang, 'هذي التوصية ما عادت موجودة. حدّث الصفحة.', 'That recommendation is no longer available. Refresh the page.', 'Cette recommandation n’est plus disponible. Actualisez la page.');
  const saved = await tradeRequest(context, saveTrade, {
    symbol: row.symbol, action: row.signal, entryPrice: number(row.current_price), currentPrice: number(row.current_price),
    targetPrice: number(row.target_price), stopLoss: number(row.stop_loss), confidence: number(row.confidence),
    riskLevel: row.risk_level, sourceType: 'recommendation_card', sourceSignalId: row.id,
  });
  if (saved.status !== 200 || !saved.payload?.ok) throw notSaved(context.lang);
}

/** Results of the rules used before 31 December 2026: every published signal since June, followed for 21 days. */
const OLD_RULES = { published: 1447, hits: 70, average: -1.7 };

const RECORD_WAIT_MS = 1500;
/** The record reads months of signals and changes only with a scan, so the list never waits for it. */
async function storedRecord(db: SupabaseClient): Promise<SignalRecord | null> {
  const work = unstable_cache(async () => {
    const record = await signalRecord(db);
    if (!record) throw new Error('SIGNAL_RECORD_UNAVAILABLE');
    return record;
  }, ['mobile-signal-record', String(SIGNAL_RULES)], { revalidate: 7200 })().catch(() => null);
  // Lets a first, slow read finish and be kept for the next reader.
  try { after(() => work); } catch { /* Outside a request there is nothing to extend. */ }
  return Promise.race([work, new Promise<null>(resolve => { setTimeout(resolve, RECORD_WAIT_MS, null); })]);
}

async function recordBlocks(db: SupabaseClient, lang: PageLang): Promise<PageBlock[]> {
  const record = await storedRecord(db), figures: PageBlock[] = [];
  if (record && record.closed > 0) {
    figures.push({ kind: 'figures', title: say(lang, 'سجل القواعد الحالية', 'Record of the current rules', 'Bilan des règles actuelles'), items: [
      { label: say(lang, 'انتهت', 'Finished', 'Terminés'), value: say(lang, `${plain(record.closed, lang, 0)} من ${plain(record.published, lang, 0)}`, `${plain(record.closed, lang, 0)} of ${plain(record.published, lang, 0)}`, `${plain(record.closed, lang, 0)} sur ${plain(record.published, lang, 0)}`) },
      { label: say(lang, 'وصلت الهدف', 'Reached target', 'Objectif atteint'), value: `${plain(record.hits / record.closed * 100, lang, 0)}%` },
      { label: say(lang, 'متوسط النتيجة', 'Average result', 'Résultat moyen'), value: change(record.average ?? 0, lang), tone: toneOf(record.average ?? 0) },
    ], ...(record.closed < 30 ? { note: say(lang, 'العدد قليل، فلا تحكم عليه للحين.', 'Too few to judge yet.', 'Trop peu pour juger.') } : {}) });
  }
  figures.push({ kind: 'figures', title: say(lang, 'سجل القواعد القديمة', 'Record of the old rules', 'Bilan des anciennes règles'), items: [
    { label: say(lang, 'توصيات', 'Signals', 'Signaux'), value: plain(OLD_RULES.published, lang, 0) },
    { label: say(lang, 'وصلت الهدف', 'Reached target', 'Objectif atteint'), value: `${plain(OLD_RULES.hits, lang, 0)}%` },
    { label: say(lang, 'متوسط النتيجة', 'Average result', 'Résultat moyen'), value: change(OLD_RULES.average, lang), tone: 'fall' },
  ], note: say(lang, 'أرقام تقريبية من يونيو إلى ديسمبر 2026. خسرت بالمتوسط لأن الخسارة كانت أكبر من الربح.', 'Approximate, June to December 2026. They lost on average because losses were larger than gains.', 'Chiffres approximatifs, de juin à décembre 2026. Perte moyenne, car les pertes dépassaient les gains.') });
  return figures;
}

/** Stocks that met every rule but the last one. They are not signals. */
async function nearRows(db: SupabaseClient, run: ScanRun, lang: PageLang, limit: number): Promise<ScanRow[]> {
  if (!run.measured) return [];
  const { data, error } = await db.from('trader_scan_results').select(COLUMNS).in('scan_run_id', run.ids).eq(`${MEASURES}->>gate`, 'below-required')
    .order(`${MEASURES}->hitRate`, { ascending: false, nullsFirst: false }).order('symbol').limit(limit);
  if (error) throw unavailable(lang);
  return newestPerSymbol(data as unknown as ScanRow[]);
}
const REQUIRED = 0.9;
const hitShare = (row: ScanRow) => { const rate = number(row.score_breakdown?.measures?.hitRate); return rate === null ? undefined : Math.min(1, rate / 100); };
const hitText = (row: ScanRow, lang: PageLang) => { const rate = number(row.score_breakdown?.measures?.hitRate); return rate === null ? undefined : say(lang, `نجح سابقاً ${plain(rate, lang, 1)}%`, `Worked ${plain(rate, lang, 1)}%`, `Réussi ${plain(rate, lang, 1)} %`); };

export async function recommendationsPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params } = context;
  const db = await traderAccess(context);
  let message: string | undefined;
  if (context.action === 'follow') {
    await follow(context, db);
    message = say(lang, 'انضافت الصفقة. تتابعها من أداء الصفقات.', 'Trade added. Follow it in trade performance.', 'Transaction ajoutée au suivi des performances.');
  }
  const run = await latestPass(db, lang);
  const side = params.get('side') === 'buy' || params.get('side') === 'sell' ? params.get('side')! : 'all';
  const [answer, near, record] = await Promise.all([
    run ? db.from('trader_scan_results').select(COLUMNS).in('scan_run_id', run.ids).in('signal', ['buy', 'sell']).order('confidence', { ascending: false, nullsFirst: false }).order('symbol').limit(120) : null,
    run ? nearRows(db, run, lang, 5) : [], recordBlocks(db, lang),
  ]);
  if (answer?.error) throw unavailable(lang);
  const signals = newestPerSymbol((answer?.data ?? []) as unknown as ScanRow[]), count = (value: string) => signals.filter(row => row.signal === value).length;
  const rows = signals.filter(row => side === 'all' || row.signal === side).slice(0, 60);
  const names = await companyNames([...rows, ...near].map(row => row.symbol));
  const option = (value: string, label: string, total: number) => ({ value, label: `${label} ${plain(total, lang, 0)}` });
  return {
    title: say(lang, 'التوصيات', 'Recommendations', 'Recommandations'), message,
    blocks: [
      { kind: 'chips', param: 'side', value: side, options: [option('all', say(lang, 'الكل', 'All', 'Toutes'), signals.length), option('buy', sideLabel('buy', lang), count('buy')), option('sell', sideLabel('sell', lang), count('sell'))] },
      { kind: 'text', muted: true, body: `${market(lang)} · ${runNote(run, lang)}` },
      { kind: 'signals', items: rows.map(row => signalCard(row, lang, names.get(row.symbol))).filter((card): card is PageSignal => Boolean(card)), empty: say(lang, 'ما فيه توصية تستاهل الآن. ما ننشر إلا إذا كان الهدف واضح والسيولة كافية.', 'Nothing worth publishing now. A signal needs a real target and enough trading.', 'Rien à publier pour l’instant. Un signal exige un objectif réel et assez d’échanges.') },
      ...(near.length ? [{ kind: 'rows' as const, title: say(lang, 'قريبة من توصية', 'Close to a signal', 'Proches d’un signal'), note: say(lang, 'الخط عند 90%، وما ننشر توصية قبله.', 'The line marks 90%. Nothing is published below it.', 'Le trait marque 90 %. Rien n’est publié en dessous.'), items: near.map(row => ({
        id: row.id, title: names.get(row.symbol) ?? row.symbol, symbol: row.symbol, logo: logoOf(row.symbol), valueDetail: hitText(row, lang), share: hitShare(row), mark: REQUIRED, link: { page: 'scan-result', params: { id: row.id } },
      })) }] : []),
      ...record,
      disclaimer(lang),
    ],
  };
}

const FUNNEL = ['thin', 'small-move', 'few-cases', 'below-required', 'passed'] as const;

export async function commandPage(context: PageContext): Promise<MobileScreen> {
  const { lang } = context;
  const db = await traderAccess(context);
  const run = await latestPass(db, lang);
  const blocks: PageBlock[] = [];
  if (run) {
    const count = (column: string, value: string) => countRows(db, run.ids, column, value, lang), measure = (key: string, value: string) => run.measured ? count(`${MEASURES}->>${key}`, value) : Promise.resolve(0);
    const [low, medium, high, up, mixed, down, ...gates] = await Promise.all([
      count('risk_level', 'low'), count('risk_level', 'medium'), count('risk_level', 'high'), measure('trend', 'bullish'), measure('trend', 'mixed'), measure('trend', 'bearish'), ...FUNNEL.map(gate => measure('gate', gate)),
    ]);
    const read = run.successful_assets, trends = up + mixed + down, [thin, small, few, below, passed] = gates, directed = thin + small + few + below + passed;
    blocks.push(trends ? marketHero(run, { up, mixed, down }, lang)
      : { kind: 'hero', label: say(lang, 'أسهم انفحصت', 'Stocks scanned', 'Actions analysées'), value: plain(read, lang, 0), detail: runNote(run, lang) });
    if (trends) {
      const step = (label: string, total: number) => ({ label, value: plain(total, lang, 0), share: read ? total / read : 0 });
      blocks.push({ kind: 'bars', title: say(lang, 'كيف نوصل للتوصيات؟', 'How signals are picked', 'Comment les signaux sont choisis'), items: [
        step(say(lang, 'انفحصت', 'Scanned', 'Analysées'), read), step(say(lang, 'لها اتجاه واضح', 'A clear direction', 'Direction nette'), directed),
        step(say(lang, 'تداولها كافي وحركتها تستاهل', 'Enough trading and movement', 'Échanges et mouvement suffisants'), few + below + passed), step(say(lang, 'لها حالات سابقة كافية', 'Enough past cases', 'Assez de cas passés'), below + passed),
        step(say(lang, 'وصلت شرط 90%', 'Met the 90% rule', 'Règle des 90 % atteinte'), passed),
      ] });
    }
    const total = Math.max(1, low + medium + high);
    blocks.push({ kind: 'bars', title: say(lang, 'توزيع المخاطرة', 'Risk spread', 'Répartition du risque'), items: ([['low', low], ['medium', medium], ['high', high]] as const).map(([risk, amount]) => ({
      label: riskLabel(risk, lang), value: plain(amount, lang, 0), share: amount / total, tone: risk === 'high' ? 'fall' as const : risk === 'low' ? 'rise' as const : undefined,
    })) });
  } else {
    blocks.push({ kind: 'text', body: runNote(null, lang) });
  }
  blocks.push({ kind: 'tiles', title: say(lang, 'الأدوات', 'Tools', 'Outils'), items: [
    { label: say(lang, 'التوصيات', 'Signals', 'Signaux'), icon: 'target', link: { page: 'recommendations' } },
    { label: sonar(lang), icon: 'radar', link: { page: 'scanner' } },
    { label: say(lang, 'الأداء', 'Results', 'Résultats'), icon: 'trend', link: { page: 'performance' } },
  ] }, disclaimer(lang));
  return { title: say(lang, 'القيادة', 'Command', 'Commande'), blocks };
}

/** Which way most of the market is going, in words and in three shares. */
export function marketHero(run: ScanRun, trend: { up: number; mixed: number; down: number }, lang: PageLang, label?: { label: string; value: string }): Extract<PageBlock, { kind: 'hero' }> {
  const total = trend.up + trend.mixed + trend.down, part = (title: string, amount: number) => ({ label: title, value: `${plain(amount / total * 100, lang, 0)}%`, share: amount / total });
  const value = trend.up > total / 2 ? say(lang, 'أغلب الأسهم صاعدة', 'Most stocks are rising', 'La plupart montent') : trend.down > total / 2 ? say(lang, 'أغلب الأسهم نازلة', 'Most stocks are falling', 'La plupart baissent')
    : trend.up > trend.down ? say(lang, 'السوق متذبذب ويميل للصعود', 'Mixed, leaning up', 'Mitigé, plutôt haussier') : say(lang, 'السوق متذبذب ويميل للنزول', 'Mixed, leaning down', 'Mitigé, plutôt baissier');
  return { kind: 'hero', label: label?.label ?? say(lang, 'حالة السوق الأمريكي', 'US market now', 'Marché américain'), value: label?.value ?? value, detail: label ? value : `${say(lang, `${plain(run.successful_assets, lang, 0)} سهم`, `${plain(run.successful_assets, lang, 0)} stocks`, `${plain(run.successful_assets, lang, 0)} actions`)} · ${runNote(run, lang)}`,
    segments: [part(say(lang, 'صاعد', 'Rising', 'Hausse'), trend.up), part(say(lang, 'متذبذب', 'Mixed', 'Mitigé'), trend.mixed), part(say(lang, 'نازل', 'Falling', 'Baisse'), trend.down)] };
}

export function signalsText(count: number, lang: PageLang) {
  const shown = plain(count, lang, 0);
  return count === 0 ? say(lang, 'ما فيه توصيات الآن', 'No signals now', 'Aucun signal actuellement')
    : count === 1 ? say(lang, 'توصية وحدة الآن', '1 signal now', '1 signal actuellement')
      : say(lang, count === 2 ? 'توصيتين الآن' : count <= 10 ? `${shown} توصيات الآن` : `${shown} توصية الآن`, `${shown} signals now`, `${shown} signaux actuellement`);
}

/** How many signals are open now, for the card at the top of the follow tab. */
export async function signalsBriefPage(context: PageContext): Promise<MobileScreen> {
  const { lang } = context, db = await traderAccess(context), run = await latestPass(db, lang);
  const count = run ? (await Promise.all([countRows(db, run.ids, 'signal', 'buy', lang), countRows(db, run.ids, 'signal', 'sell', lang)])).reduce((sum, value) => sum + value, 0) : 0;
  return { title: say(lang, 'التوصيات', 'Recommendations', 'Recommandations'), blocks: [{ kind: 'hero', label: runNote(run, lang), value: signalsText(count, lang) }] };
}

const LISTS = ['strong', 'rising', 'volume', 'near'] as const;
type ListName = typeof LISTS[number];

export async function scannerPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params } = context;
  const db = await traderAccess(context);
  const search = (params.get('symbol') ?? '').trim().slice(0, 60);
  const list = LISTS.find(name => name === params.get('list')) ?? 'strong';
  const signal = ['buy', 'sell', 'hold'].includes(params.get('signal') ?? '') ? params.get('signal')! : 'all';
  const risk = ['low', 'medium', 'high'].includes(params.get('risk') ?? '') ? params.get('risk')! : 'all';
  const page = Math.min(200, Math.max(0, Math.trunc(Number(params.get('page')) || 0)));
  const matches = search ? await findSymbols(search) : null;
  const run = await latestPass(db, lang), needsMeasures = !matches && (list === 'volume' || list === 'near') && !run?.measured;
  let rows: ScanRow[] = [];
  if (run && matches?.length !== 0 && !needsMeasures) {
    const rising = !matches && list === 'rising' ? await risingSymbols(db, run).catch(() => { throw unavailable(lang); }) : null;
    let query = db.from('trader_scan_results').select(COLUMNS).in('scan_run_id', run.ids);
    if (matches ?? rising) query = query.in('symbol', matches ?? rising!);
    if (signal !== 'all') query = query.eq('signal', signal);
    if (risk !== 'all') query = query.eq('risk_level', risk);
    if (!matches) {
      query = query.gte('data_timestamp', new Date(Date.now() - STALE_MS).toISOString());
      if (run.measured && list !== 'near') query = query.gte(`${MEASURES}->dailyValue`, MIN_DAILY_VALUE);
      if (list === 'near') query = query.eq(`${MEASURES}->>gate`, 'below-required').order(`${MEASURES}->hitRate`, { ascending: false, nullsFirst: false });
      if (list === 'volume') query = query.order(`${MEASURES}->volumeRatio`, { ascending: false, nullsFirst: false });
      // Technical strength ranks the market. The engine's confidence in "wait" would put quiet, untraded names first.
      if (list === 'strong') query = query.order('total_score', { ascending: signal === 'sell', nullsFirst: false });
    }
    const { data, error } = await query.order('symbol').range(page * 40, page * 40 + 40);
    if (error) throw unavailable(lang);
    rows = data as unknown as ScanRow[];
    if (rising) rows.sort((a, b) => rising.indexOf(a.symbol) - rising.indexOf(b.symbol));
  }
  const shown = newestPerSymbol(rows.slice(0, 40)), symbols = shown.map(row => row.symbol);
  const [names, before] = await Promise.all([companyNames(symbols), run ? previousScores(db, run, symbols) : new Map<string, number>()]);
  const all = say(lang, 'الكل', 'All', 'Tous');
  const strength = (row: ScanRow) => { const score = number(row.total_score); return score === null ? undefined : say(lang, `قوة ${plain(score, lang, 1)}`, `Strength ${plain(score, lang, 1)}`, `Force ${plain(score, lang, 1)}`); };
  const kept = { ...(search ? { symbol: search } : { list }), signal, risk };
  return {
    title: sonar(lang),
    blocks: [
      { kind: 'form', search: true, method: 'GET', submit: say(lang, 'ابحث', 'Search', 'Rechercher'), fields: [
        { key: 'symbol', type: 'text', label: say(lang, 'اسم السهم أو رمزه', 'Name or symbol', 'Nom ou symbole'), value: search, placeholder: say(lang, 'اسم السهم أو رمزه بالإنجليزي', 'Name or symbol', 'Nom ou symbole') },
      ] },
      ...(search ? [] : [{ kind: 'chips' as const, grid: true, param: 'list', value: list, options: [
        { value: 'strong', label: say(lang, 'الأقوى', 'Strongest', 'Les plus fortes'), icon: 'trend' as const }, { value: 'rising', label: say(lang, 'يتحسن من أمس', 'Improving', 'En progrès'), icon: 'up' as const },
        { value: 'volume', label: say(lang, 'تداول غير عادي', 'Unusual volume', 'Volume inhabituel'), icon: 'bars' as const }, { value: 'near', label: say(lang, 'قريب من توصية', 'Near a signal', 'Proche d’un signal'), icon: 'target' as const },
      ] }]),
      { kind: 'chips', param: 'signal', menu: say(lang, 'القراءة', 'Reading', 'Lecture'), value: signal, options: [{ value: 'all', label: all }, ...['buy', 'sell', 'hold'].map(value => ({ value, label: sideLabel(value, lang) }))] },
      { kind: 'chips', param: 'risk', menu: say(lang, 'المخاطرة', 'Risk', 'Risque'), value: risk, options: [{ value: 'all', label: all }, ...['low', 'medium', 'high'].map(value => ({ value, label: riskLabel(value, lang) }))] },
      { kind: 'text', muted: true, body: `${market(lang)} · ${runNote(run, lang)}` },
      { kind: 'rows', empty: needsMeasures ? say(lang, 'هذي القائمة تجهز بعد فحص كامل للسوق، خلال 6 ساعات تقريباً.', 'This list is ready after one full market scan, in about 6 hours.', 'Cette liste sera prête après une analyse complète, dans environ 6 heures.') : say(lang, 'ما فيه نتائج بهالتصفية.', 'Nothing matches these filters.', 'Aucun résultat pour ces filtres.'), items: [
        ...shown.map(row => ({
          id: row.id, title: names.get(row.symbol) ?? row.symbol, symbol: row.symbol, logo: logoOf(row.symbol),
          detail: rowDetail(row, search ? null : list, before.get(row.symbol), lang) ?? (names.has(row.symbol) ? row.symbol : undefined),
          ...(row.signal === 'hold' ? {} : { badge: { label: sideLabel(row.signal, lang), tone: sideTone(row.signal) } }),
          value: price(number(row.current_price), lang), valueDetail: strength(row), share: share(row),
          link: { page: 'scan-result', params: { id: row.id } },
        })),
        ...(rows.length > 40 ? [{ id: 'next', title: say(lang, 'النتائج التالية', 'Next results', 'Résultats suivants'), link: { page: 'scanner', params: { ...kept, page: String(page + 1) } } }] : []),
      ] },
      { kind: 'text', muted: true, body: say(lang, 'القوة تقيس اتجاه السعر وزخمه الآن، ولا تعني أن السهم بيرتفع. لما راجعنا آخر شهرين، الأسهم القوية ما تفوقت على السوق بشكل ثابت.', 'Strength measures the trend now, not what comes next. Over the last two months, strong stocks did not beat the market consistently.', 'La force mesure la tendance actuelle, pas la suite. Ces deux derniers mois, les actions fortes n’ont pas battu le marché de façon constante.') },
      disclaimer(lang),
    ],
  };
}

/** The one fact that explains why a stock is on this list. */
function rowDetail(row: ScanRow, list: ListName | null, before: number | undefined, lang: PageLang) {
  const volume = number(row.score_breakdown?.measures?.volumeRatio), score = number(row.total_score), shift = score === null || before === undefined ? 0 : score - before;
  if (list === 'near') return hitText(row, lang);
  if (list === 'volume' && volume !== null) return say(lang, `تداوله ${plain(volume, lang, 1)} مرة من المعتاد`, `${plain(volume, lang, 1)}× usual trading`, `${plain(volume, lang, 1)}× le volume habituel`);
  if (Math.abs(shift) < 0.3) return undefined;
  const amount = plain(Math.abs(shift), lang, 1);
  return shift > 0 ? say(lang, `زادت قوته ${amount} من أمس`, `Up ${amount} since yesterday`, `+${amount} depuis hier`) : say(lang, `نقصت قوته ${amount} من أمس`, `Down ${amount} since yesterday`, `−${amount} depuis hier`);
}

/** The largest score each part can reach, so the bars compare like with like. */
const PARTS = [['trendScore', 40], ['momentumScore', 45], ['volatilityScore', 12], ['volumeScore', 16], ['technicalScore', 12]] as const;
function balanceBlock(row: ScanRow, lang: PageLang): PageBlock[] {
  const parts = row.score_breakdown;
  if (!parts) return [];
  const names = { trendScore: say(lang, 'الاتجاه', 'Trend', 'Tendance'), momentumScore: say(lang, 'الزخم', 'Momentum', 'Élan'), volatilityScore: say(lang, 'هدوء الحركة', 'Calm', 'Calme'), volumeScore: say(lang, 'التداول', 'Trading', 'Échanges'), technicalScore: say(lang, 'مكانه بين الدعم والمقاومة', 'Place in its range', 'Place dans sa fourchette') };
  const items = PARTS.flatMap(([key, most]) => { const value = number(parts[key]); return value === null ? [] : [{ label: names[key], value: value > 0 ? say(lang, 'يدعمه', 'Supports', 'Soutient') : value < 0 ? say(lang, 'يضعفه', 'Weighs', 'Pèse') : say(lang, 'محايد', 'Neutral', 'Neutre'), share: Math.max(-1, Math.min(1, value / most)) }]; });
  return items.length ? [{ kind: 'balance', title: say(lang, 'شنو يرفع القراءة وشنو ينزلها', 'What lifts and lowers it', 'Ce qui la hausse ou la baisse'), items }] : [];
}

export async function scanResultPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params, action } = context;
  const db = await traderAccess(context), { userId } = await context.owner();
  const id = params.get('id') ?? '';
  if (!UUID.test(id)) throw invalid(lang, 'النتيجة غير موجودة.', 'That result does not exist.', 'Ce résultat n’existe pas.');
  const { data, error } = await db.from('trader_scan_results').select(COLUMNS).eq('id', id).maybeSingle();
  if (error) throw unavailable(lang);
  const row = data as ScanRow | null;
  if (!row) throw invalid(lang, 'النتيجة غير موجودة.', 'That result does not exist.', 'Ce résultat n’existe pas.');
  const name = (await companyNames([row.symbol])).get(row.symbol) ?? row.symbol;
  let message: string | undefined;
  if (action === 'follow') {
    await follow(context, db);
    message = say(lang, 'انضافت الصفقة. تتابعها من أداء الصفقات.', 'Trade added. Follow it in trade performance.', 'Transaction ajoutée au suivi des performances.');
  } else if (action === 'watch' || action === 'unwatch') {
    await setWatched(db, userId, row.symbol, name, action === 'watch', lang);
    message = action === 'watch' ? say(lang, 'انضاف لأسهمك.', 'Added to your stocks.', 'Ajoutée à vos actions.') : say(lang, 'انشال من أسهمك.', 'Removed from your stocks.', 'Retirée de vos actions.');
  } else if (action === 'alert-on' || action === 'alert-off') {
    await setReadingAlert(db, userId, row.symbol, action === 'alert-on' ? row.signal : null, lang);
    message = action === 'alert-on' ? say(lang, 'بننبهك إذا تغيرت القراءة.', 'You will be told when the reading changes.', 'Vous serez averti si la lecture change.') : say(lang, 'وقفنا التنبيه.', 'Alert stopped.', 'Alerte arrêtée.');
  }
  const [readings, watched, alerted] = await Promise.all([dailyReadings(db, row.symbol, 60), isWatched(db, userId, row.symbol), hasReadingAlert(db, userId, row.symbol)]);
  const card = signalCard(row, lang, name), score = number(row.total_score), rowDay = (row.data_timestamp ?? row.created_at ?? '').slice(0, 10);
  const earlier = readings.filter(reading => reading.time.slice(0, 10) < rowDay).at(-1), now = number(row.current_price);
  const dayMove = number(row.score_breakdown?.measures?.dayChange) ?? (earlier && now ? move(earlier.price, now) : null);
  const shift = score === null || !earlier || earlier.score === null ? null : score - earlier.score;
  const shiftText = shift === null || Math.abs(shift) < 0.1 ? '' : shift > 0 ? say(lang, `زادت ${plain(shift, lang, 1)} عن آخر يوم تداول`, `Up ${plain(shift, lang, 1)} from the last session`, `+${plain(shift, lang, 1)} depuis la dernière séance`) : say(lang, `نقصت ${plain(-shift, lang, 1)} عن آخر يوم تداول`, `Down ${plain(-shift, lang, 1)} from the last session`, `−${plain(-shift, lang, 1)} depuis la dernière séance`);
  const reasons = (row.reasons ?? []).slice(card ? 2 : 0);
  const old = row.data_timestamp !== null && Date.now() - Date.parse(row.data_timestamp) > STALE_MS;
  const strengthText = score === null ? '' : say(lang, `قوة السهم ${plain(score, lang, 1)} من 10`, `Strength ${plain(score, lang, 1)} of 10`, `Force ${plain(score, lang, 1)} sur 10`);
  const sizing = { page: 'position-size', params: { symbol: row.symbol, ...(card ? { entry: String(now), stop: String(number(row.stop_loss)) } : now ? { entry: String(now) } : {}) } };
  return {
    title: name, message,
    blocks: [
      ...(old ? [{ kind: 'text' as const, title: say(lang, 'السعر قديم', 'This price is old', 'Cours ancien'), body: say(lang, 'ما وصل سعر جديد لهذا السهم من أيام، فلا تعتمد على القراءة.', 'No new price has arrived for days, so do not rely on this reading.', 'Aucun nouveau cours depuis plusieurs jours : ne vous fiez pas à cette lecture.') }] : []),
      { kind: 'asset', symbol: row.symbol, name, logo: logoOf(row.symbol), price: price(now, lang), ...(dayMove === null ? {} : { change: change(dayMove, lang), tone: toneOf(dayMove) }), detail: row.data_timestamp ? say(lang, `وقت السعر: ${moment(row.data_timestamp, lang)}`, `Price time: ${moment(row.data_timestamp, lang)}`, `Heure du cours : ${moment(row.data_timestamp, lang)}`) : market(lang) },
      ...(readings.length > 4 ? [{ kind: 'chart' as const, title: say(lang, 'حركة السعر', 'Price', 'Cours'), points: readings.map(reading => ({ date: reading.time.slice(0, 10), label: day(reading.time, lang), value: reading.price, text: price(reading.price, lang) })), ranges: [{ days: 30, label: say(lang, 'شهر', '1M', '1M') }, { days: 60, label: say(lang, 'شهرين', '2M', '2M') }] }] : []),
      ...(card ? [{ kind: 'signals' as const, items: [card] }] : [
        { kind: 'hero' as const, label: say(lang, 'قراءة السونار', 'Sonar reading', 'Lecture du sonar'), value: say(lang, 'انتظر', 'Wait', 'Attendre'), share: share(row), detail: [strengthText, shiftText, riskLabel(row.risk_level, lang)].filter(Boolean).join(' · ') },
      ]),
      ...balanceBlock(row, lang),
      ...(reasons.length ? [{ kind: 'rows' as const, title: card ? say(lang, 'أسباب ثانية', 'More reasons', 'Autres raisons') : say(lang, 'ليش انتظر؟', 'Why wait?', 'Pourquoi attendre ?'), items: reasons.map((reason, index) => ({ id: String(index), title: reasonText(reason, lang), icon: reasonIcon(reason) })) }] : []),
      { kind: 'switch', label: say(lang, 'نبهني إذا تغيرت القراءة', 'Tell me if the reading changes', 'M’avertir si la lecture change'), detail: say(lang, 'مثلاً من انتظار إلى شراء. يفحص كل 6 ساعات تقريباً.', 'For example from wait to buy. Checked about every 6 hours.', 'Par exemple d’attente à achat. Vérifié toutes les 6 heures environ.'), on: alerted, action: { action: alerted ? 'alert-off' : 'alert-on', id: row.id, label: alerted ? say(lang, 'وقف التنبيه', 'Stop', 'Arrêter') : say(lang, 'فعّل التنبيه', 'Turn on', 'Activer') } },
      { kind: 'buttons', items: [
        { label: say(lang, 'حلّل السهم', 'Analyse', 'Analyser'), primary: !card, link: { page: 'analysis', params: { symbol: row.symbol, type: 'STOCK', name } } },
        { label: watched ? say(lang, 'شيله من أسهمي', 'Stop watching', 'Ne plus suivre') : say(lang, 'أضفه لأسهمي', 'Watch', 'Suivre'), action: { action: watched ? 'unwatch' : 'watch', id: row.id, label: watched ? say(lang, 'شيله من أسهمي', 'Stop watching', 'Ne plus suivre') : say(lang, 'أضفه لأسهمي', 'Watch', 'Suivre') } },
      ] },
      { kind: 'buttons', items: [
        { label: say(lang, 'كم أشتري؟', 'How many?', 'Combien ?'), link: sizing },
        { label: say(lang, 'صفحة السهم', 'Stock page', 'Fiche de l’action'), link: { page: 'asset', params: { symbol: row.symbol, name } } },
      ] },
      disclaimer(lang),
    ],
  };
}

export const statusLabel = (status: TradeStatus, lang: PageLang) => ({
  open: say(lang, 'مفتوحة', 'Open', 'Ouverte'), won: say(lang, 'ناجحة', 'Won', 'Gagnée'), lost: say(lang, 'خاسرة', 'Lost', 'Perdue'),
  waiting: say(lang, 'تنتظر السعر', 'Waiting', 'En attente'), watching: say(lang, 'تحت المتابعة', 'Watching', 'Suivie'), expired: say(lang, 'منتهية', 'Expired', 'Expirée'),
})[status];

/** Trades the reader chose to follow. Platform signals and holdings live in their own sections. */
export const OWN_TRADES = new Set(['manual', 'recommendation_card']);

function summarize(trades: TradePerformanceRecord[]): Pick<TradePerformanceSummary, 'won' | 'lost' | 'open'> {
  const count = (status: TradeStatus) => trades.filter(trade => trade.status === status).length;
  return { won: count('won'), lost: count('lost'), open: count('open') + count('waiting') + count('watching') };
}

export async function tradeAddPage(context: PageContext): Promise<MobileScreen> {
  const { lang, values } = context;
  await traderAccess(context);
  const title = say(lang, 'سجّل صفقة', 'Record a trade', 'Enregistrer une transaction');
  if (context.action === 'add-trade') {
    const symbol = (values.symbol ?? '').trim().toUpperCase(), entryPrice = numberFrom(values.entryPrice);
    const targetPrice = numberFrom(values.targetPrice), stopLoss = numberFrom(values.stopLoss);
    const currency = (values.currency ?? '').trim().toUpperCase();
    if (!SYMBOL.test(symbol)) throw invalid(lang, 'اكتب رمز الأصل، مثل AAPL.', 'Enter a symbol such as AAPL.', 'Saisissez un symbole, par exemple AAPL.');
    if (!entryPrice || entryPrice <= 0) throw invalid(lang, 'اكتب سعر الدخول.', 'Enter the entry price.', 'Saisissez le prix d’entrée.');
    if (currency && !CURRENCY.test(currency)) throw invalid(lang, 'رمز العملة ثلاثة حروف، مثل KWD.', 'The currency code has three letters, such as KWD.', 'Le code devise comporte trois lettres, par exemple KWD.');
    const action = values.action === 'sell' ? 'sell' : 'buy';
    const wrongSide = (level: number | null, above: boolean) => level !== null && (level <= 0 || (above ? level <= entryPrice : level >= entryPrice));
    if (wrongSide(targetPrice, action === 'buy') || wrongSide(stopLoss, action === 'sell')) {
      throw invalid(lang, 'راجع الهدف والوقف: في الشراء الهدف أعلى من الدخول والوقف أقل منه، والبيع بالعكس.', 'Check target and stop: when buying, the target is above entry and the stop below it; selling is the reverse.', 'Vérifiez objectif et stop : à l’achat, objectif au-dessus et stop en dessous ; à la vente, l’inverse.');
    }
    const saved = await tradeRequest(context, saveTrade, { manual: true, symbol, action, entryPrice, targetPrice, stopLoss, currency: currency || undefined, notes: values.notes?.trim() || undefined });
    if (saved.status !== 200 || !saved.payload?.ok) throw notSaved(lang);
    return { title, done: true, blocks: [{ kind: 'text', body: say(lang, 'انحفظت الصفقة.', 'Trade saved.', 'Transaction enregistrée.') }] };
  }
  return { title, blocks: [
      { kind: 'form', method: 'POST', action: 'add-trade', submit: say(lang, 'احفظ الصفقة', 'Save trade', 'Enregistrer'), fields: [
        { key: 'action', type: 'choice', label: say(lang, 'النوع', 'Type', 'Type'), value: 'buy', options: ['buy', 'sell'].map(value => ({ value, label: sideLabel(value, lang) })) },
        { key: 'symbol', type: 'text', required: true, label: say(lang, 'رمز الأصل', 'Symbol', 'Symbole'), placeholder: 'AAPL' },
        { key: 'entryPrice', type: 'number', required: true, label: say(lang, 'سعر الدخول', 'Entry price', 'Prix d’entrée') },
        { key: 'targetPrice', type: 'number', label: say(lang, 'الهدف', 'Target', 'Objectif') },
        { key: 'stopLoss', type: 'number', label: say(lang, 'وقف الخسارة', 'Stop loss', 'Stop') },
        { key: 'currency', type: 'text', label: say(lang, 'رمز العملة', 'Currency code', 'Code devise'), placeholder: 'USD' },
        { key: 'notes', type: 'multiline', label: say(lang, 'ملاحظات', 'Notes', 'Notes') },
      ] },
      disclaimer(lang),
  ] };
}

export async function performancePage(context: PageContext): Promise<MobileScreen> {
  const { lang } = context, db = await traderAccess(context), owner = await context.owner();
  const trades = (await loadOwnTrades(db as unknown as Parameters<typeof loadOwnTrades>[0], owner.userId)).filter(trade => OWN_TRADES.has(trade.sourceType));
  const { won, lost, open } = summarize(trades), closed = won + lost;
  const names = await companyNames(trades.slice(0, 80).map(trade => trade.symbol));
  const finished = trades.map(trade => ({ trade, result: tradeResult(trade) })).filter((item): item is { trade: TradePerformanceRecord; result: number } => item.result !== null);
  const mean = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  const average = mean(finished.map(item => item.result)), gain = mean(finished.map(item => item.result).filter(value => value > 0)), loss = mean(finished.map(item => item.result).filter(value => value < 0));
  let total = 0;
  const curve = [0, ...[...finished].sort((a, b) => a.trade.openedAt.localeCompare(b.trade.openedAt)).map(item => total += item.result)];
  const needed = gain !== null && loss !== null ? -loss / (gain - loss) * 100 : null;
  const active = trades.filter(trade => ['open', 'waiting', 'watching'].includes(trade.status)).slice(0, 40), row = (trade: TradePerformanceRecord) => tradeRow(trade, names.get(trade.symbol), lang);
  return {
    title: say(lang, 'أداء الصفقات', 'Trade performance', 'Performance des transactions'),
    add: { label: say(lang, 'سجّل صفقة', 'Record a trade', 'Enregistrer une transaction'), link: { page: 'trade-add' } },
    blocks: [
      average === null
        ? { kind: 'hero', label: say(lang, 'متوسط نتيجة الصفقة', 'Average trade result', 'Résultat moyen'), value: '—', detail: say(lang, 'تظهر بعد أول صفقة توصل الهدف أو الوقف.', 'Appears after the first trade reaches its target or stop.', 'S’affiche dès qu’une transaction atteint son objectif ou son stop.'), stats: [{ label: say(lang, 'مفتوحة', 'Open', 'Ouvertes'), value: plain(open, lang, 0) }, { label: say(lang, 'ناجحة', 'Won', 'Gagnées'), value: plain(won, lang, 0) }, { label: say(lang, 'خاسرة', 'Lost', 'Perdues'), value: plain(lost, lang, 0) }] }
        : { kind: 'hero', label: say(lang, 'متوسط نتيجة الصفقة', 'Average trade result', 'Résultat moyen'), value: change(average, lang), detail: say(lang, `من ${plain(finished.length, lang, 0)} صفقة منتهية`, `Of ${plain(finished.length, lang, 0)} closed trades`, `Sur ${plain(finished.length, lang, 0)} transactions clôturées`), ...(curve.length > 2 ? { points: curve } : {}),
          stats: [{ label: say(lang, 'نسبة النجاح', 'Win rate', 'Réussite'), value: closed ? `${plain(won / closed * 100, lang, 0)}%` : '—' }, { label: say(lang, 'متوسط الربح', 'Average gain', 'Gain moyen'), value: gain === null ? '—' : change(gain, lang) }, { label: say(lang, 'متوسط الخسارة', 'Average loss', 'Perte moyenne'), value: loss === null ? '—' : change(loss, lang) }] },
      ...(needed !== null && gain !== null && loss !== null && finished.length >= 5 ? [{ kind: 'text' as const, title: -loss > gain ? say(lang, 'خسارتك أكبر من ربحك', 'Your losses are larger', 'Vos pertes sont plus grandes') : say(lang, 'ربحك أكبر من خسارتك', 'Your gains are larger', 'Vos gains sont plus grands'), body: say(lang, `بهالأرقام لازم تنجح في أكثر من ${plain(needed, lang, 0)}% من صفقاتك عشان ما تخسر.`, `At these sizes, more than ${plain(needed, lang, 0)}% of your trades must win to avoid losing.`, `À ces niveaux, plus de ${plain(needed, lang, 0)} % de vos transactions doivent gagner pour ne pas perdre.`) }] : []),
      { kind: 'rows', title: say(lang, 'مفتوحة الآن', 'Open now', 'Ouvertes'), empty: trades.length ? say(lang, 'ما عندك صفقات مفتوحة.', 'No open trades.', 'Aucune transaction ouverte.') : say(lang, 'ما سجلت صفقات للحين. أضفها من التوصيات أو من زر +.', 'No trades yet. Add one from the signals or with +.', 'Aucune transaction. Ajoutez-en depuis les signaux ou avec +.'), items: active.map(row) },
      ...(finished.length ? [{ kind: 'rows' as const, title: say(lang, 'انتهت', 'Closed', 'Clôturées'), items: finished.slice(0, 40).map(item => row(item.trade)) }] : []),
      disclaimer(lang),
    ],
  };
}

/** What a finished trade earned, at the price it ended at. Today's price says nothing about a closed trade. */
export function tradeResult(trade: TradePerformanceRecord): number | null {
  if (!trade.entryPrice || !['won', 'lost', 'expired'].includes(trade.status)) return null;
  const exit = number(trade.payload?.exitPrice) ?? (trade.status === 'won' ? trade.targetPrice : trade.status === 'lost' ? trade.stopLoss : null);
  return exit === null ? null : move(trade.entryPrice, exit) * (trade.action === 'sell' ? -1 : 1);
}

export function tradeRow(trade: TradePerformanceRecord, name: string | undefined, lang: PageLang): PageRow {
  const result = tradeResult(trade), shown = result ?? trade.profitLossPercent, { entryPrice: entry, targetPrice: target, stopLoss: stop, currentPrice: now } = trade;
  const live = result === null && now !== null && target !== null && stop !== null && target !== stop;
  return {
    id: trade.id ?? `${trade.symbol}-${trade.openedAt}`, title: name ?? trade.symbol, symbol: trade.symbol, logo: logoOf(trade.symbol),
    detail: result === null ? entry === null ? sideLabel(trade.action, lang) : say(lang, `${sideLabel(trade.action, lang)} من ${price(entry, lang)}`, `${sideLabel(trade.action, lang)} from ${price(entry, lang)}`, `${sideLabel(trade.action, lang)} à ${price(entry, lang)}`) : `${sideLabel(trade.action, lang)} · ${statusLabel(trade.status, lang)}`,
    value: shown === null ? '—' : change(shown, lang), tone: shown === null ? undefined : toneOf(shown),
    ...(live ? { progress: { share: Math.min(1, Math.max(0, (now - stop) / (target - stop))), start: say(lang, `الوقف ${price(stop, lang)}`, `Stop ${price(stop, lang)}`, `Stop ${price(stop, lang)}`), end: say(lang, `الهدف ${price(target, lang)}`, `Target ${price(target, lang)}`, `Objectif ${price(target, lang)}`) } } : {}),
    ...(trade.id && UUID.test(trade.id) ? { link: { page: 'trade', params: { id: trade.id } } } : {}),
  };
}
