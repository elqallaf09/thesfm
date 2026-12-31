import type { AnalysisResult } from '@/domain/intelligence/contracts';
import type { PageBlock } from '@/lib/mobile/pageContract';
import { PageProblem, plain, say, type PageContext, type PageLang } from './context';
import { move, runNote, sideLabel, sideTone, traderAccess } from './trader';
import { COLUMNS, latestPass, newestPerSymbol, number, type ScanRow, type ScanRun } from './traderData';

export type OpenSignal = { row: ScanRow; run: ScanRun; gain: number; loss: number };
const WAIT_MS = 4000;
/** A signal from an old price says nothing beside a reading made now. */
const STALE_MS = 5 * 86_400_000;

async function find(context: PageContext, symbol: string): Promise<OpenSignal | null> {
  const db = await traderAccess(context), run = await latestPass(db, context.lang);
  if (!run) return null;
  const { data, error } = await db.from('trader_scan_results').select(COLUMNS).in('scan_run_id', run.ids).eq('symbol', symbol).order('created_at', { ascending: false }).limit(4);
  // A newer reading of the same pass may have withdrawn the signal.
  const row = error ? undefined : newestPerSymbol((data ?? []) as unknown as ScanRow[])[0];
  const now = number(row?.current_price), target = number(row?.target_price), stop = number(row?.stop_loss);
  if (!row || !now || !target || !stop || !['buy', 'sell'].includes(row.signal)) return null;
  if (row.data_timestamp && Date.now() - Date.parse(row.data_timestamp) > STALE_MS) return null;
  return { row, run, gain: Math.abs(move(now, target)), loss: Math.abs(move(now, stop)) };
}

/** The recommendation still open on this symbol, for readers allowed to see recommendations. It never holds up or breaks the analysis. */
export async function openSignal(context: PageContext, symbol: string): Promise<OpenSignal | null> {
  if (!context.request.headers.get('authorization')) return null;
  const late = new Promise<null>(resolve => { setTimeout(resolve, WAIT_MS, null); });
  return Promise.race([late, find(context, symbol).catch((error: unknown) => {
    if (!(error instanceof PageProblem)) console.error('[mobile-pages] analysis signal failed', error instanceof Error ? error.name : 'unknown');
    return null;
  })]);
}

/** Two methods read one symbol: past trades that looked like it, and its trend now. */
export function signalBlocks(signal: OpenSignal, reading: AnalysisResult['recommendation'], readingLabel: string, lang: PageLang): PageBlock[] {
  const { row, run, gain, loss } = signal, side = sideLabel(row.signal, lang), agree = reading === row.signal.toUpperCase();
  const size = (value: number) => `${plain(value, lang, value < 0.95 ? 2 : 1)}%`;
  const trade = say(lang, `الصفقة المقترحة تربح ${size(gain)} عند الهدف، وتخسر ${size(loss)} عند الوقف.`, `The suggested trade gains ${size(gain)} at its target and loses ${size(loss)} at its stop.`, `L’opération proposée gagne ${size(gain)} à l’objectif et perd ${size(loss)} au stop.`);
  const meaning = agree ? say(lang, 'اتفاقهم ما يضمن الربح.', 'Agreement does not promise a profit.', 'Leur accord ne garantit pas un gain.')
    : reading === 'INSUFFICIENT_DATA' ? say(lang, 'التحليل ما عنده بيانات كافية يأكد التوصية.', 'The analysis has too little data to confirm the signal.', 'L’analyse manque de données pour confirmer le signal.')
      : say(lang, 'اختلافهم يعني إن الإشارة مو مؤكدة.', 'Their disagreement means the signal is not confirmed.', 'Leur désaccord signifie que le signal n’est pas confirmé.');
  return [
    { kind: 'rows', title: agree ? say(lang, 'التوصية والتحليل متفقين', 'The signal and the analysis agree', 'Le signal et l’analyse concordent') : say(lang, `ليش التوصية تقول «${side}»؟`, `Why does the signal say “${side}”?`, `Pourquoi le signal dit « ${side} » ?`), note: runNote(run, lang), items: [
      { id: 'signal', icon: 'target', title: say(lang, 'التوصية', 'Signal', 'Signal'), detail: say(lang, 'تقارن بصفقات قديمة مشابهة', 'Compares with similar past trades', 'Compare à des opérations passées'), value: side, tone: sideTone(row.signal), link: { page: 'scan-result', params: { id: row.id } } },
      { id: 'reading', icon: 'spark', title: say(lang, 'هذا التحليل', 'This analysis', 'Cette analyse'), detail: say(lang, 'يقرأ الاتجاه وقوة الحركة الحين', 'Reads the trend and momentum now', 'Lit la tendance et l’élan actuels'), value: readingLabel, tone: reading === 'BUY' ? 'rise' : reading === 'SELL' ? 'fall' : undefined },
    ] },
    { kind: 'text', title: say(lang, 'شنو يعني هذا؟', 'What does this mean?', 'Qu’est-ce que cela signifie ?'), body: `${meaning} ${trade}` },
  ];
}
