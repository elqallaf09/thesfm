import type { SupabaseClient } from '@supabase/supabase-js';
import { SIGNAL_RULES, type ScanMeasures } from '@/lib/trader/scanMeasures';
import type { PageLang } from './context';
import { unavailable } from './context';

export const COLUMNS = 'id,symbol,signal,confidence,current_price,target_price,stop_loss,risk_level,total_score,score_breakdown,reasons,data_timestamp,delayed,created_at';

export type ScanRow = {
  id: string; symbol: string; signal: 'buy' | 'sell' | 'hold'; confidence: number | string | null;
  current_price: number | string | null; target_price: number | string | null; stop_loss: number | string | null;
  risk_level: string | null; total_score: number | string | null; reasons: string[] | null; data_timestamp: string | null; delayed: boolean | null; created_at?: string | null;
  score_breakdown?: (Record<string, unknown> & { measures?: Partial<ScanMeasures> }) | null;
};
/** `measured` is true once every run of the pass carries the figures its lists are sorted by. */
export type ScanRun = { ids: string[]; completed_at: string | null; successful_assets: number; failed_assets: number; measured: boolean };

/** One run covers about a third of the market, in symbol order, so the last three runs together are one full pass. */
const RUNS_PER_PASS = 3;
/** Runs start two hours apart. Anything older than this belongs to an earlier pass. */
const PASS_MS = 12 * 3_600_000;
const HOUR_MS = 3_600_000;
export const MEASURES = 'score_breakdown->measures';
type StoredRun = { id: string; completed_at: string | null; successful_assets: number | null; failed_assets: number | null };

export const number = (value: unknown) => value === null || value === undefined || value === '' ? null : Number.isFinite(Number(value)) ? Number(value) : null;

export async function latestPass(db: SupabaseClient, lang: PageLang): Promise<ScanRun | null> {
  const { data, error } = await db.from('trader_scan_runs').select('id,completed_at,successful_assets,failed_assets')
    .in('status', ['completed', 'partial']).gt('successful_assets', 0).order('completed_at', { ascending: false }).limit(RUNS_PER_PASS);
  if (error) throw unavailable(lang);
  const stored = (data ?? []) as StoredRun[], newest = stored[0];
  if (!newest) return null;
  const runs = stored.filter(run => Date.parse(newest.completed_at ?? '') - Date.parse(run.completed_at ?? '') <= PASS_MS || run === newest);
  const total = (key: 'successful_assets' | 'failed_assets') => runs.reduce((sum, run) => sum + (run[key] ?? 0), 0);
  const samples = await Promise.all(runs.map(run => db.from('trader_scan_results').select('id').eq('scan_run_id', run.id).eq(`${MEASURES}->>rules`, String(SIGNAL_RULES)).limit(1)));
  return { ids: runs.map(run => run.id), completed_at: newest.completed_at, successful_assets: total('successful_assets'), failed_assets: total('failed_assets'), measured: samples.every(sample => !sample.error && (sample.data ?? []).length > 0) };
}

/** Where two runs meet, a few symbols are read twice. The newer reading stays, in the order given. */
export function newestPerSymbol<Row extends { symbol: string; created_at?: string | null }>(rows: Row[]): Row[] {
  const newest = new Map<string, Row>();
  for (const row of rows) { const kept = newest.get(row.symbol); if (!kept || (row.created_at ?? '') > (kept.created_at ?? '')) newest.set(row.symbol, row); }
  return rows.filter(row => newest.get(row.symbol) === row);
}

const chunks = <T,>(items: T[], size: number) => Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));

/** Yesterday's score for each symbol. A symbol without one is left out. */
export async function previousScores(db: SupabaseClient, run: ScanRun, symbols: string[]): Promise<Map<string, number>> {
  const end = Date.parse(run.completed_at ?? '');
  if (!symbols.length || !Number.isFinite(end)) return new Map();
  const answers = await Promise.all(chunks(symbols, 200).map(part => db.from('trader_scan_results').select('symbol,total_score,created_at').in('symbol', part)
    .gte('created_at', new Date(end - 33 * HOUR_MS).toISOString()).lt('created_at', new Date(end - 20 * HOUR_MS).toISOString()).order('created_at', { ascending: false })));
  const scores = new Map<string, number>();
  for (const answer of answers) {
    // A comparison is an extra. Without it the list still stands.
    for (const row of (answer.data ?? []) as Array<{ symbol: string; total_score: number | string | null }>) {
      const score = number(row.total_score);
      if (score !== null && !scores.has(row.symbol)) scores.set(row.symbol, score);
    }
  }
  return scores;
}

const risingMemory = new Map<string, Promise<string[]>>();
/** Symbols among the strongest thousand whose score rose most since yesterday. The same for every reader of one pass. */
export function risingSymbols(db: SupabaseClient, run: ScanRun): Promise<string[]> {
  const key = run.ids.join(',');
  const known = risingMemory.get(key);
  if (known) return known;
  const work = (async () => {
    let query = db.from('trader_scan_results').select('symbol,total_score,created_at').in('scan_run_id', run.ids);
    if (run.measured) query = query.gte(`${MEASURES}->dailyValue`, MIN_DAILY_VALUE);
    const { data, error } = await query.order('total_score', { ascending: false, nullsFirst: false }).order('symbol').limit(1000);
    if (error) throw new Error('RISING_UNAVAILABLE');
    const rows = newestPerSymbol((data ?? []) as Array<{ symbol: string; total_score: number | string | null; created_at: string | null }>);
    const before = await previousScores(db, run, rows.map(row => row.symbol));
    return rows.flatMap(row => { const now = number(row.total_score), then = before.get(row.symbol); return now === null || then === undefined || now - then < 0.5 ? [] : [{ symbol: row.symbol, rise: now - then }]; })
      .sort((a, b) => b.rise - a.rise || a.symbol.localeCompare(b.symbol)).slice(0, 40).map(row => row.symbol);
  })();
  risingMemory.clear();
  risingMemory.set(key, work);
  work.catch(() => risingMemory.delete(key));
  return work;
}

/** Dollars traded on an average day. Below this a listed price is hard to buy or sell at. */
export const MIN_DAILY_VALUE = 1_000_000;

const countMemory = new Map<string, Promise<number>>();
/** A finished scan never changes, so its totals are counted once for every reader. */
export function countRows(db: SupabaseClient, runIds: string[], column: string, value: string, lang: PageLang): Promise<number> {
  const key = `${runIds.join(',')}|${column}|${value}`, known = countMemory.get(key);
  if (known) return known;
  const work = (async () => {
    const { count, error } = await db.from('trader_scan_results').select('id', { count: 'exact', head: true }).in('scan_run_id', runIds).eq(column, value);
    if (error) throw unavailable(lang);
    return count ?? 0;
  })();
  if (countMemory.size > 60) countMemory.clear();
  countMemory.set(key, work);
  work.catch(() => countMemory.delete(key));
  return work;
}
export function forgetScan() { countMemory.clear(); risingMemory.clear(); }

export type Reading = { time: string; price: number; score: number | null };
/** One reading a day for a symbol, oldest first. A split would draw a cliff, so days before one are left out. */
export async function dailyReadings(db: SupabaseClient, symbol: string, days: number): Promise<Reading[]> {
  const { data, error } = await db.from('trader_scan_results').select('current_price,total_score,data_timestamp,created_at').eq('symbol', symbol)
    .gte('created_at', new Date(Date.now() - days * 24 * HOUR_MS).toISOString()).order('created_at', { ascending: false }).limit(900);
  if (error) return [];
  const byDay = new Map<string, Reading>();
  for (const row of data as Array<Pick<ScanRow, 'current_price' | 'total_score' | 'data_timestamp' | 'created_at'>>) {
    const time = row.data_timestamp ?? row.created_at, price = number(row.current_price);
    if (time && price && price > 0 && !byDay.has(time.slice(0, 10))) byDay.set(time.slice(0, 10), { time, price, score: number(row.total_score) });
  }
  const newestFirst = [...byDay.values()].sort((a, b) => b.time.localeCompare(a.time));
  const cliff = newestFirst.findIndex((reading, index) => index > 0 && Math.abs(Math.log(newestFirst[index - 1].price / reading.price)) > Math.log(1.8));
  return (cliff === -1 ? newestFirst : newestFirst.slice(0, cliff)).reverse();
}

export type SignalOutcome = 'target' | 'stop' | 'time' | 'open';
type Published = { symbol: string; signal: 'buy' | 'sell'; entry: number; target: number; stop: number; at: string };
/** The backtest gives a trade 15 sessions, about 21 days. The record uses the same limit. */
const HOLD_MS = 21 * 24 * HOUR_MS;

/** What a signal came to: the first later price past its target or its stop, or the price when time ran out. */
export function signalOutcome(signal: Published, later: Array<{ price: number; at: string }>, now = Date.now()): { outcome: SignalOutcome; result: number | null } {
  const side = signal.signal === 'buy' ? 1 : -1, start = Date.parse(signal.at), result = (price: number) => (price / signal.entry - 1) * 100 * side;
  let last: number | null = null;
  for (const { price, at } of [...later].sort((a, b) => a.at.localeCompare(b.at))) {
    if (Date.parse(at) <= start || Date.parse(at) > start + HOLD_MS) continue;
    last = price;
    if ((price - signal.stop) * side <= 0) return { outcome: 'stop', result: result(price) };
    if ((price - signal.target) * side >= 0) return { outcome: 'target', result: result(signal.target) };
  }
  return now - start > HOLD_MS && last !== null ? { outcome: 'time', result: result(last) } : { outcome: 'open', result: null };
}

export type SignalRecord = { published: number; closed: number; hits: number; average: number | null };
/** How signals published under today's rules turned out. Null when it cannot be read. */
export async function signalRecord(db: SupabaseClient): Promise<SignalRecord | null> {
  const { data, error } = await db.from('trader_scan_results').select('symbol,signal,current_price,target_price,stop_loss,created_at').in('signal', ['buy', 'sell'])
    .eq(`${MEASURES}->>rules`, String(SIGNAL_RULES)).gte('created_at', new Date(Date.now() - 90 * 24 * HOUR_MS).toISOString()).order('created_at', { ascending: true }).limit(1000);
  if (error) return null;
  const signals: Published[] = [];
  for (const row of data as unknown as ScanRow[]) {
    const entry = number(row.current_price), target = number(row.target_price), stop = number(row.stop_loss), at = row.created_at;
    if (!entry || !target || !stop || !at || row.signal === 'hold') continue;
    // Every scan repeats a signal that still holds. It is one signal until its time is up.
    const before = signals.findLast(item => item.symbol === row.symbol && item.signal === row.signal);
    if (before && Date.parse(at) - Date.parse(before.at) < HOLD_MS) continue;
    signals.push({ symbol: row.symbol, signal: row.signal, entry, target, stop, at });
  }
  const recent = signals.slice(-80);
  const prices = new Map<string, Array<{ price: number; at: string }>>();
  const answers = await Promise.all(recent.map(item => db.from('trader_scan_results').select('symbol,current_price,created_at').eq('symbol', item.symbol)
    .gt('created_at', item.at).lte('created_at', new Date(Date.parse(item.at) + HOLD_MS).toISOString()).order('created_at').limit(200)));
  if (answers.some(answer => answer.error)) return null;
  answers.forEach((answer, index) => prices.set(`${recent[index].symbol}:${recent[index].at}`, (answer.data as Array<{ current_price: number | string; created_at: string }>).flatMap(row => { const price = number(row.current_price); return price ? [{ price, at: row.created_at }] : []; })));
  const results = recent.map(item => signalOutcome(item, prices.get(`${item.symbol}:${item.at}`) ?? [])).filter(item => item.result !== null);
  return { published: recent.length, closed: results.length, hits: results.filter(item => item.outcome === 'target').length, average: results.length ? results.reduce((sum, item) => sum + item.result!, 0) / results.length : null };
}
