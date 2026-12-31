import type { SupabaseClient } from '@supabase/supabase-js';
import { NextRequest } from 'next/server';
import { POST as saveTrade } from '@/app/api/followed-trades/route';
import type { MobileScreen, PageBlock, PageIcon, PageSignal } from '@/lib/mobile/pageContract';
import { createServerSupabaseAdmin } from '@/lib/server/adminAccess';
import { getTraderAccess } from '@/lib/server/traderAccess';
import { loadOwnTrades, type TradePerformanceRecord, type TradePerformanceSummary, type TradeStatus } from '@/lib/trader/tradePerformance';
import { getUsStockUniverse } from '@/lib/trader/usStockUniverse';
import { change, CURRENCY, invalid, moment, notSaved, numberFrom, PageProblem, plain, say, toneOf, unavailable, UUID, type PageContext, type PageLang } from './context';

const SYMBOL = /^[A-Za-z0-9.^=:_/-]{1,40}$/;
const COLUMNS = 'id,symbol,signal,confidence,current_price,target_price,stop_loss,risk_level,total_score,reasons,data_timestamp,delayed,created_at';

type ScanRow = {
  id: string; symbol: string; signal: 'buy' | 'sell' | 'hold'; confidence: number | string | null;
  current_price: number | string | null; target_price: number | string | null; stop_loss: number | string | null;
  risk_level: string | null; total_score: number | string | null; reasons: string[] | null; data_timestamp: string | null; delayed: boolean | null; created_at?: string | null;
};
type ScanRun = { ids: string[]; completed_at: string | null; successful_assets: number | null; failed_assets: number | null };

const sideLabel = (side: string, lang: PageLang) => side === 'buy' ? say(lang, 'شراء', 'Buy', 'Achat') : side === 'sell' ? say(lang, 'بيع', 'Sell', 'Vente') : say(lang, 'انتظار', 'Hold', 'Attente');
const riskLabel = (risk: string | null, lang: PageLang) => risk === 'low' ? say(lang, 'مخاطرة منخفضة', 'Low risk', 'Risque faible')
  : risk === 'medium' ? say(lang, 'مخاطرة متوسطة', 'Medium risk', 'Risque moyen')
    : risk === 'high' ? say(lang, 'مخاطرة عالية', 'High risk', 'Risque élevé') : say(lang, 'مخاطرة غير محددة', 'Risk not set', 'Risque non défini');

function disclaimer(lang: PageLang): PageBlock {
  return { kind: 'text', muted: true, body: say(lang, 'قراءة آلية من أسعار متأخرة، وليست توصية استثمارية شخصية. تأكد من السعر عند وسيطك قبل أي قرار.', 'An automated reading of delayed prices, not personal investment advice. Check the price with your broker before deciding.', 'Lecture automatique de cours différés, sans valeur de conseil personnel. Vérifiez le cours auprès de votre courtier avant de décider.') };
}

/** The scanner is shared, so its rows are read with the server key after the reader's access is checked. */
async function traderAccess(context: PageContext): Promise<SupabaseClient> {
  const [owner, access] = await Promise.all([context.owner(), getTraderAccess(context.request)]);
  if (!access.allowed || access.userId !== owner.userId) {
    throw new PageProblem('FORBIDDEN', 403, say(context.lang, 'هذا القسم مفتوح للحسابات المعتمدة في التداول فقط. اطلب التفعيل من الدعم.', 'This section is open to approved trading accounts only. Ask support to enable it.', 'Cette section est réservée aux comptes de trading approuvés. Demandez l’activation au support.'));
  }
  const db = createServerSupabaseAdmin();
  if (!db) throw unavailable(context.lang);
  return db as unknown as SupabaseClient;
}

/** One run covers about a third of the market, in symbol order, so the last three runs together are one full pass. */
const RUNS_PER_PASS = 3;
/** Runs start two hours apart. Anything older than this belongs to an earlier pass. */
const PASS_MS = 12 * 3_600_000;
type StoredRun = { id: string; completed_at: string | null; successful_assets: number | null; failed_assets: number | null };

async function latestPass(db: SupabaseClient, lang: PageLang): Promise<ScanRun | null> {
  const { data, error } = await db.from('trader_scan_runs').select('id,completed_at,successful_assets,failed_assets')
    .in('status', ['completed', 'partial']).gt('successful_assets', 0).order('completed_at', { ascending: false }).limit(RUNS_PER_PASS);
  if (error) throw unavailable(lang);
  const stored = (data ?? []) as StoredRun[], newest = stored[0];
  if (!newest) return null;
  const runs = stored.filter(run => Date.parse(newest.completed_at ?? '') - Date.parse(run.completed_at ?? '') <= PASS_MS || run === newest);
  const total = (key: 'successful_assets' | 'failed_assets') => runs.reduce((sum, run) => sum + (run[key] ?? 0), 0);
  return { ids: runs.map(run => run.id), completed_at: newest.completed_at, successful_assets: total('successful_assets'), failed_assets: total('failed_assets') };
}

/** Where two runs meet, a few symbols are read twice. The newer reading stays, in the order given. */
export function newestPerSymbol<Row extends { symbol: string; created_at?: string | null }>(rows: Row[]): Row[] {
  const newest = new Map<string, Row>();
  for (const row of rows) { const kept = newest.get(row.symbol); if (!kept || (row.created_at ?? '') > (kept.created_at ?? '')) newest.set(row.symbol, row); }
  return rows.filter(row => newest.get(row.symbol) === row);
}

function runNote(run: ScanRun | null, lang: PageLang) {
  if (!run) return say(lang, 'ما فيه فحص مكتمل حتى الآن.', 'No completed scan yet.', 'Aucune analyse terminée pour l’instant.');
  return say(lang, `آخر فحص: ${moment(run.completed_at, lang)}`, `Last scan: ${moment(run.completed_at, lang)}`, `Dernière analyse : ${moment(run.completed_at, lang)}`);
}

const number = (value: unknown) => value === null || value === undefined || value === '' ? null : Number.isFinite(Number(value)) ? Number(value) : null;
const price = (value: number | null, lang: PageLang) => value === null ? '—' : plain(value, lang, Math.abs(value) < 1 ? 4 : Math.abs(value) < 10 ? 3 : 2);
const move = (from: number, to: number) => (to / from - 1) * 100;
/** A move that rounds to nothing at one decimal still has to be shown. */
const distance = (from: number, to: number, lang: PageLang) => change(move(from, to), lang, Math.abs(move(from, to)) < 0.95 ? 2 : 1);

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
async function companyNames(symbols: string[]): Promise<Map<string, string>> {
  if (!symbols.length) return new Map();
  const assets = await getUsStockUniverse(symbols).catch(() => []);
  return new Map(assets.filter(asset => asset.name && asset.name.toUpperCase() !== asset.symbol).map(asset => [asset.symbol, asset.name.slice(0, 60)]));
}
const logoOf = (symbol: string) => `/api/mobile/logo/${encodeURIComponent(symbol)}`;
/** A price older than this says nothing about today's market. */
const STALE_MS = 5 * 86_400_000;
const sideTone = (side: string) => side === 'buy' ? 'rise' as const : side === 'sell' ? 'fall' as const : undefined;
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
    reasons: (row.reasons ?? []).slice(0, 2).map(reason => reasonText(reason, lang)),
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
  let rows: ScanRow[] = [];
  if (run) {
    const query = db.from('trader_scan_results').select(COLUMNS).in('scan_run_id', run.ids).in('signal', side === 'all' ? ['buy', 'sell'] : [side])
      .order('confidence', { ascending: false, nullsFirst: false }).order('symbol').limit(60);
    const { data, error } = await query;
    if (error) throw unavailable(lang);
    rows = newestPerSymbol(data as unknown as ScanRow[]);
  }
  const names = await companyNames(rows.map(row => row.symbol));
  return {
    title: say(lang, 'التوصيات', 'Recommendations', 'Recommandations'), message,
    blocks: [
      { kind: 'chips', param: 'side', value: side, options: [{ value: 'all', label: say(lang, 'الكل', 'All', 'Toutes') }, { value: 'buy', label: sideLabel('buy', lang) }, { value: 'sell', label: sideLabel('sell', lang) }] },
      { kind: 'text', muted: true, body: `${market(lang)} · ${runNote(run, lang)}` },
      { kind: 'signals', items: rows.map(row => signalCard(row, lang, names.get(row.symbol))).filter((card): card is PageSignal => Boolean(card)), empty: say(lang, 'ما فيه توصية تستاهل الآن. ما ننشر إلا إذا كان الهدف واضح والسيولة كافية.', 'Nothing worth publishing now. A signal needs a real target and enough trading.', 'Rien à publier pour l’instant. Un signal exige un objectif réel et assez d’échanges.') },
      disclaimer(lang),
    ],
  };
}

async function countRows(db: SupabaseClient, runIds: string[], column: 'signal' | 'risk_level', value: string, lang: PageLang) {
  const { count, error } = await db.from('trader_scan_results').select('id', { count: 'exact', head: true }).in('scan_run_id', runIds).eq(column, value);
  if (error) throw unavailable(lang);
  return count ?? 0;
}

export async function commandPage(context: PageContext): Promise<MobileScreen> {
  const { lang } = context;
  const db = await traderAccess(context);
  const run = await latestPass(db, lang);
  const blocks: PageBlock[] = [];
  if (run) {
    const [buy, sell, hold, low, medium, high] = await Promise.all([
      countRows(db, run.ids, 'signal', 'buy', lang), countRows(db, run.ids, 'signal', 'sell', lang), countRows(db, run.ids, 'signal', 'hold', lang),
      countRows(db, run.ids, 'risk_level', 'low', lang), countRows(db, run.ids, 'risk_level', 'medium', lang), countRows(db, run.ids, 'risk_level', 'high', lang),
    ]);
    const total = Math.max(1, buy + sell + hold);
    blocks.push(
      { kind: 'hero', label: say(lang, 'أسهم انفحصت', 'Stocks scanned', 'Actions analysées'), value: plain(run.successful_assets ?? 0, lang, 0),
        detail: `${runNote(run, lang)} · ${say(lang, `${plain(run.failed_assets ?? 0, lang, 0)} ما توفرت بياناتها`, `${plain(run.failed_assets ?? 0, lang, 0)} had no data`, `${plain(run.failed_assets ?? 0, lang, 0)} sans données`)}`,
        segments: ([['hold', hold], ['buy', buy], ['sell', sell]] as const).map(([side, count]) => ({ label: sideLabel(side, lang), value: plain(count, lang, 0), share: count / total })) },
      { kind: 'bars', title: say(lang, 'توزيع المخاطرة', 'Risk spread', 'Répartition du risque'), items: ([['low', low], ['medium', medium], ['high', high]] as const).map(([risk, count]) => ({
        label: riskLabel(risk, lang), value: plain(count, lang, 0), share: count / total, tone: risk === 'high' ? 'fall' as const : risk === 'low' ? 'rise' as const : undefined,
      })) },
    );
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

/** How many signals are open now, for the card at the top of the follow tab. */
export async function signalsBriefPage(context: PageContext): Promise<MobileScreen> {
  const { lang } = context, db = await traderAccess(context), run = await latestPass(db, lang);
  const count = run ? (await Promise.all([countRows(db, run.ids, 'signal', 'buy', lang), countRows(db, run.ids, 'signal', 'sell', lang)])).reduce((sum, value) => sum + value, 0) : 0;
  const shown = plain(count, lang, 0);
  const value = count === 0 ? say(lang, 'ما فيه توصيات الآن', 'No signals now', 'Aucun signal actuellement')
    : count === 1 ? say(lang, 'توصية وحدة الآن', '1 signal now', '1 signal actuellement')
      : say(lang, count === 2 ? 'توصيتين الآن' : count <= 10 ? `${shown} توصيات الآن` : `${shown} توصية الآن`, `${shown} signals now`, `${shown} signaux actuellement`);
  return { title: say(lang, 'التوصيات', 'Recommendations', 'Recommandations'), blocks: [{ kind: 'hero', label: runNote(run, lang), value }] };
}

export async function scannerPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params } = context;
  const db = await traderAccess(context);
  const search = (params.get('symbol') ?? '').trim().slice(0, 60);
  const signal = ['buy', 'sell', 'hold'].includes(params.get('signal') ?? '') ? params.get('signal')! : 'all';
  const risk = ['low', 'medium', 'high'].includes(params.get('risk') ?? '') ? params.get('risk')! : 'all';
  const page = Math.min(200, Math.max(0, Math.trunc(Number(params.get('page')) || 0)));
  const matches = search ? await findSymbols(search) : null;
  const run = await latestPass(db, lang);
  let rows: ScanRow[] = [];
  if (run && matches?.length !== 0) {
    let query = db.from('trader_scan_results').select(COLUMNS).in('scan_run_id', run.ids);
    if (matches) query = query.in('symbol', matches);
    if (signal !== 'all') query = query.eq('signal', signal);
    if (risk !== 'all') query = query.eq('risk_level', risk);
    // Technical strength ranks the market. The engine's confidence in "wait" would put quiet, untraded names first.
    query = matches ? query.order('symbol') : query.gte('data_timestamp', new Date(Date.now() - STALE_MS).toISOString()).order('total_score', { ascending: signal === 'sell', nullsFirst: false }).order('symbol');
    const { data, error } = await query.range(page * 40, page * 40 + 40);
    if (error) throw unavailable(lang);
    rows = data as unknown as ScanRow[];
  }
  const shown = newestPerSymbol(rows.slice(0, 40)), names = await companyNames(shown.map(row => row.symbol));
  const all = say(lang, 'الكل', 'All', 'Tous');
  const strength = (row: ScanRow) => { const score = number(row.total_score); return score === null ? undefined : say(lang, `قوة ${plain(score, lang, 1)}`, `Strength ${plain(score, lang, 1)}`, `Force ${plain(score, lang, 1)}`); };
  const paging = (target: number, id: string, title: string) => ({ id, title, link: { page: 'scanner', params: { ...(search ? { symbol: search } : {}), signal, risk, page: String(target) } } });
  return {
    title: sonar(lang),
    blocks: [
      { kind: 'form', search: true, method: 'GET', submit: say(lang, 'ابحث', 'Search', 'Rechercher'), fields: [
        { key: 'symbol', type: 'text', label: say(lang, 'اسم السهم أو رمزه', 'Name or symbol', 'Nom ou symbole'), value: search, placeholder: say(lang, 'اسم السهم أو رمزه بالإنجليزي', 'Name or symbol', 'Nom ou symbole') },
      ] },
      { kind: 'chips', param: 'signal', value: signal, options: [{ value: 'all', label: all }, ...['buy', 'sell', 'hold'].map(value => ({ value, label: sideLabel(value, lang) }))] },
      { kind: 'chips', param: 'risk', menu: say(lang, 'المخاطرة', 'Risk', 'Risque'), value: risk, options: [{ value: 'all', label: all }, ...['low', 'medium', 'high'].map(value => ({ value, label: riskLabel(value, lang) }))] },
      { kind: 'text', muted: true, body: `${market(lang)} · ${runNote(run, lang)}` },
      { kind: 'rows', empty: say(lang, 'ما فيه نتائج بهالتصفية.', 'Nothing matches these filters.', 'Aucun résultat pour ces filtres.'), items: [
        ...shown.map(row => ({
          id: row.id, title: names.get(row.symbol) ?? row.symbol, symbol: row.symbol, logo: logoOf(row.symbol),
          detail: names.has(row.symbol) ? row.symbol : undefined, badge: { label: sideLabel(row.signal, lang), tone: sideTone(row.signal) },
          value: price(number(row.current_price), lang), valueDetail: strength(row), share: share(row),
          link: { page: 'scan-result', params: { id: row.id } },
        })),
        ...(rows.length > 40 ? [paging(page + 1, 'next', say(lang, 'النتائج التالية', 'Next results', 'Résultats suivants'))] : []),
      ] },
      disclaimer(lang),
    ],
  };
}

export async function scanResultPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params } = context;
  const db = await traderAccess(context);
  const id = params.get('id') ?? '';
  if (!UUID.test(id)) throw invalid(lang, 'النتيجة غير موجودة.', 'That result does not exist.', 'Ce résultat n’existe pas.');
  let message: string | undefined;
  if (context.action === 'follow') {
    await follow(context, db);
    message = say(lang, 'انضافت الصفقة. تتابعها من أداء الصفقات.', 'Trade added. Follow it in trade performance.', 'Transaction ajoutée au suivi des performances.');
  }
  const { data, error } = await db.from('trader_scan_results').select(COLUMNS).eq('id', id).maybeSingle();
  if (error) throw unavailable(lang);
  const row = data as ScanRow | null;
  if (!row) throw invalid(lang, 'النتيجة غير موجودة.', 'That result does not exist.', 'Ce résultat n’existe pas.');
  const name = (await companyNames([row.symbol])).get(row.symbol) ?? row.symbol, card = signalCard(row, lang, name), score = number(row.total_score);
  const reasons = (row.reasons ?? []).slice(card ? 2 : 0);
  const old = row.data_timestamp !== null && Date.now() - Date.parse(row.data_timestamp) > STALE_MS;
  return {
    title: name, message,
    blocks: [
      ...(old ? [{ kind: 'text' as const, title: say(lang, 'السعر قديم', 'This price is old', 'Cours ancien'), body: say(lang, 'ما وصل سعر جديد لهذا السهم من أيام، فلا تعتمد على القراءة.', 'No new price has arrived for days, so do not rely on this reading.', 'Aucun nouveau cours depuis plusieurs jours : ne vous fiez pas à cette lecture.') }] : []),
      ...(card ? [{ kind: 'signals' as const, items: [card] }] : [
        { kind: 'asset' as const, symbol: row.symbol, name, logo: logoOf(row.symbol), price: price(number(row.current_price), lang), detail: market(lang) },
        { kind: 'hero' as const, label: say(lang, 'قراءة السونار', 'Sonar reading', 'Lecture du sonar'), value: say(lang, 'انتظر', 'Wait', 'Attendre'), share: share(row),
          detail: [score === null ? '' : say(lang, `قوة السهم ${plain(score, lang, 1)} من 10`, `Strength ${plain(score, lang, 1)} of 10`, `Force ${plain(score, lang, 1)} sur 10`), riskLabel(row.risk_level, lang)].filter(Boolean).join(' · ') },
      ]),
      ...(reasons.length ? [{ kind: 'rows' as const, title: card ? say(lang, 'أسباب ثانية', 'More reasons', 'Autres raisons') : say(lang, 'ليش انتظر؟', 'Why wait?', 'Pourquoi attendre ?'), items: reasons.map((reason, index) => ({ id: String(index), title: reasonText(reason, lang), icon: reasonIcon(reason) })) }] : []),
      { kind: 'buttons', items: [
        ...(card ? [] : [{ label: say(lang, 'حلّل', 'Analyse', 'Analyser'), primary: true, link: { page: 'analysis', params: { symbol: row.symbol, type: 'STOCK', name } } }]),
        { label: say(lang, 'الرسم البياني', 'Chart', 'Graphique'), link: { page: 'asset', params: { symbol: row.symbol, name } } },
      ] },
      ...(row.data_timestamp ? [{ kind: 'text' as const, muted: true, body: say(lang, `وقت السعر: ${moment(row.data_timestamp, lang)}`, `Price time: ${moment(row.data_timestamp, lang)}`, `Heure du cours : ${moment(row.data_timestamp, lang)}`) }] : []),
      disclaimer(lang),
    ],
  };
}

const statusLabel = (status: TradeStatus, lang: PageLang) => ({
  open: say(lang, 'مفتوحة', 'Open', 'Ouverte'), won: say(lang, 'ناجحة', 'Won', 'Gagnée'), lost: say(lang, 'خاسرة', 'Lost', 'Perdue'),
  waiting: say(lang, 'تنتظر السعر', 'Waiting', 'En attente'), watching: say(lang, 'تحت المتابعة', 'Watching', 'Suivie'), expired: say(lang, 'منتهية', 'Expired', 'Expirée'),
})[status];

/** Trades the reader chose to follow. Platform signals and holdings live in their own sections. */
const OWN_TRADES = new Set(['manual', 'recommendation_card']);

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
  const { lang, params } = context, db = await traderAccess(context), owner = await context.owner();
  const trades = (await loadOwnTrades(db as unknown as Parameters<typeof loadOwnTrades>[0], owner.userId)).filter(trade => OWN_TRADES.has(trade.sourceType));
  const { won, lost, open } = summarize(trades), closed = won + lost;
  const status = params.get('status') === 'open' || params.get('status') === 'closed' ? params.get('status')! : 'all';
  const isOpen = (trade: TradePerformanceRecord) => ['open', 'waiting', 'watching'].includes(trade.status);
  const shown = trades.filter(trade => status === 'all' || isOpen(trade) === (status === 'open')).slice(0, 60), names = await companyNames(shown.map(trade => trade.symbol));
  return {
    title: say(lang, 'أداء الصفقات', 'Trade performance', 'Performance des transactions'),
    add: { label: say(lang, 'سجّل صفقة', 'Record a trade', 'Enregistrer une transaction'), link: { page: 'trade-add' } },
    blocks: [
      { kind: 'hero', label: say(lang, 'نسبة النجاح', 'Win rate', 'Taux de réussite'), value: closed ? `${plain(won / closed * 100, lang, 0)}%` : '—',
        detail: closed ? say(lang, `من ${plain(closed, lang, 0)} صفقة منتهية`, `Of ${plain(closed, lang, 0)} closed trades`, `Sur ${plain(closed, lang, 0)} transactions clôturées`) : say(lang, 'تظهر بعد أول صفقة توصل الهدف أو الوقف.', 'Appears after the first trade reaches its target or stop.', 'S’affiche dès qu’une transaction atteint son objectif ou son stop.'),
        stats: [{ label: say(lang, 'مفتوحة', 'Open', 'Ouvertes'), value: plain(open, lang, 0) }, { label: say(lang, 'ناجحة', 'Won', 'Gagnées'), value: plain(won, lang, 0) }, { label: say(lang, 'خاسرة', 'Lost', 'Perdues'), value: plain(lost, lang, 0) }] },
      ...(trades.length ? [{ kind: 'chips' as const, param: 'status', value: status, options: [{ value: 'all', label: say(lang, 'الكل', 'All', 'Toutes') }, { value: 'open', label: say(lang, 'مفتوحة', 'Open', 'Ouvertes') }, { value: 'closed', label: say(lang, 'منتهية', 'Closed', 'Clôturées') }] }] : []),
      { kind: 'rows', empty: trades.length ? say(lang, 'ما فيه صفقات من هذا النوع.', 'No trades of this kind.', 'Aucune transaction de ce type.') : say(lang, 'ما سجلت صفقات للحين. أضفها من التوصيات أو من زر +.', 'No trades yet. Add one from the signals or with +.', 'Aucune transaction. Ajoutez-en depuis les signaux ou avec +.'),
        items: shown.map((trade, index) => ({
          id: trade.id ?? `${trade.symbol}-${index}`, title: names.get(trade.symbol) ?? trade.symbol, symbol: trade.symbol, logo: logoOf(trade.symbol),
          detail: `${sideLabel(trade.action, lang)} · ${statusLabel(trade.status, lang)}`,
          value: price(trade.currentPrice ?? trade.entryPrice, lang),
          valueDetail: trade.profitLossPercent === null ? undefined : change(trade.profitLossPercent, lang),
          tone: trade.profitLossPercent === null ? undefined : toneOf(trade.profitLossPercent),
          link: { page: 'asset', params: { symbol: trade.symbol, name: names.get(trade.symbol) ?? trade.symbol } },
        })) },
      disclaimer(lang),
    ],
  };
}
