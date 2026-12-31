import 'server-only';
import { unstable_cache } from 'next/cache';
import { NextRequest } from 'next/server';
import { GET as loadHistory } from '@/app/api/market/history/route';
import { holdingQuoteSymbol, type Holding, type HoldingRow, type Portfolio } from './portfolioValue';

const DAY_MS = 86_400_000;
const time = (value: unknown) => { const parsed = Date.parse(String(value ?? '')); return Number.isFinite(parsed) ? parsed : null; };

/** Land and buildings take months to sell. Everything else here can be sold within days. */
const sellable = (holding: Holding) => holding.kind !== 'property';
/** A coin without a full pair has no price of its own; its saved figure can belong to another coin. */
export const doubtful = (holding: Holding) => holding.kind === 'crypto' && !holding.quoteSymbol;

export type PortfolioNote =
  | { kind: 'old-value'; id: string; name: string; /** Null when the value was changed on a day nobody recorded. */ months: number | null; atCost: boolean }
  | { kind: 'split'; symbol: string; places: Array<{ platform: string; profitPercent: number | null }> }
  | { kind: 'doubtful'; id: string; name: string };
/** All records of one asset together. */
export type Ranked = { holding: Holding; count: number; profit: number; profitPercent: number };
export type PortfolioInsight = {
  /** One holding worth half the portfolio or more. */
  concentrated: { id: string; name: string; property: boolean; share: number } | null;
  sellable: number;
  best: Ranked[]; worst: Ranked[]; notes: PortfolioNote[];
};

export function portfolioInsight(portfolio: Portfolio, rows: HoldingRow[], now = Date.now()): PortfolioInsight {
  const { holdings, value } = portfolio, saved = new Map(rows.map(row => [String(row.id), row]));
  const top = holdings.find(item => item.value !== null && value > 0 && item.value / value >= 0.5);
  const assets = new Map<string, Holding[]>();
  for (const item of holdings) if (item.profit !== null && item.cost && !doubtful(item)) { const key = item.quoteSymbol ?? item.id; assets.set(key, [...(assets.get(key) ?? []), item]); }
  const measured = [...assets.values()].map((items): Ranked => { const profit = items.reduce((sum, item) => sum + item.profit!, 0); return { holding: items[0], count: items.length, profit, profitPercent: profit / items.reduce((sum, item) => sum + item.cost!, 0) * 100 }; }).filter(item => Math.abs(item.profit) >= 0.05);
  const notes: PortfolioNote[] = [];
  for (const item of holdings.filter(holding => holding.kind === 'property')) {
    const row = saved.get(item.id), atCost = item.profit !== null && Math.abs(item.profit) < 0.001;
    // A value still equal to the price paid dates from the purchase. Any other undated value has no known age.
    const valued = time(row?.valuation_last_updated_at) ?? (atCost ? time(item.purchasedOn) ?? time(row?.created_at) : null);
    const months = valued === null ? null : Math.floor((now - valued) / (30.4 * DAY_MS));
    if (item.value !== null && (months === null || months >= 6)) notes.push({ kind: 'old-value', id: item.id, name: item.name, months, atCost });
  }
  const bySymbol = new Map<string, Holding[]>();
  for (const item of holdings) if (item.quoteSymbol) bySymbol.set(item.quoteSymbol, [...(bySymbol.get(item.quoteSymbol) ?? []), item]);
  for (const items of bySymbol.values()) {
    const places = items.flatMap(item => item.platform ? [{ platform: item.platform, profitPercent: item.profitPercent }] : []);
    if (new Set(places.map(place => place.platform.toLowerCase())).size > 1) notes.push({ kind: 'split', symbol: items[0].symbol ?? items[0].quoteSymbol!, places });
  }
  for (const item of holdings.filter(doubtful)) notes.push({ kind: 'doubtful', id: item.id, name: item.name });
  return {
    concentrated: top && holdings.length > 1 ? { id: top.id, name: top.name, property: top.kind === 'property', share: top.value! / value } : null,
    sellable: holdings.filter(sellable).reduce((sum, item) => sum + (item.value ?? 0), 0),
    best: measured.filter(item => item.profit > 0).sort((a, b) => b.profit - a.profit).slice(0, 3),
    worst: measured.filter(item => item.profit < 0).sort((a, b) => a.profit - b.profit).slice(0, 3), notes,
  };
}

/** Exchanges open at different hours, so every time here is the start of its day. */
type Close = { at: number; close: number };
const dayStart = (at: number) => Math.floor(at / DAY_MS) * DAY_MS;
/** Buying the benchmark with the same money on the same days. */
export type Comparison = { days: string[]; mine: number[]; market: number[]; count: number };
export type Bought = { cost: number; value: number; boughtAt: number; closes: Close[] };
export const BENCHMARK = '^GSPC';
const MOST_POINTS = 60;

const closeOn = (closes: Close[], at: number) => { let found: number | null = null; for (const item of closes) { if (item.at > at) break; found = item.close; } return found; };

/** Both lines are the change in the money paid so far, in percent. Exchange rates stay at today's. */
export function compareWithMarket(holdings: Bought[], benchmark: Close[]): Comparison | null {
  const first = benchmark[0]?.at;
  if (first === undefined) return null;
  // A purchase older than the price history has no starting price to compare with.
  const used = holdings.filter(item => item.cost > 0 && item.boughtAt >= first - 5 * DAY_MS && closeOn(benchmark, item.boughtAt) !== null && item.closes.length > 1);
  if (!used.length) return null;
  const start = Math.min(...used.map(item => item.boughtAt)), days = benchmark.filter(item => item.at >= start);
  if (days.length < 10) return null;
  const line = (value: (item: Bought, at: number) => number) => days.map(({ at }) => {
    const owned = used.filter(item => item.boughtAt <= at), paid = owned.reduce((sum, item) => sum + item.cost, 0);
    return paid > 0 ? (owned.reduce((sum, item) => sum + value(item, at), 0) / paid - 1) * 100 : 0;
  });
  const mine = line((item, at) => { const last = item.closes.at(-1)!.close, then = closeOn(item.closes, at); return then === null ? item.cost : item.value * then / last; });
  const market = line((item, at) => item.cost * closeOn(benchmark, at)! / closeOn(benchmark, item.boughtAt)!);
  const step = Math.max(1, Math.ceil(days.length / MOST_POINTS)), keep = (_: unknown, index: number) => (days.length - 1 - index) % step === 0;
  return { days: days.filter(keep).map(item => new Date(item.at).toISOString().slice(0, 10)), mine: mine.filter(keep), market: market.filter(keep), count: used.length };
}

/** A year of daily closes, kept for half an hour so a page does not wait for it each time. */
const history = unstable_cache(async (symbol: string): Promise<Close[]> => {
  const url = new URL('https://www.the-sfm.com/api/market/history');
  url.searchParams.set('symbol', symbol); url.searchParams.set('range', '1y');
  const response = await loadHistory(new NextRequest(url)), body = await response.json() as { points?: Array<{ time: string; close: number }> };
  const closes = (body.points ?? []).flatMap(point => { const at = time(point.time); return at !== null && point.close > 0 ? [{ at: dayStart(at), close: point.close }] : []; }).sort((a, b) => a.at - b.at);
  // An empty answer is not kept.
  if (closes.length < 2) throw new Error('HISTORY_UNAVAILABLE');
  return closes;
}, ['portfolio-history-1y'], { revalidate: 1800 });

/** Asks for the price histories at once, so they load beside the valuation. The answer is null when there is too little to compare or it takes too long. */
export function startComparison(rows: HoldingRow[]): (portfolio: Portfolio, timeout?: number) => Promise<Comparison | null> {
  const symbols = [...new Set(rows.flatMap(row => holdingQuoteSymbol(row) ?? []))].slice(0, 25);
  if (!symbols.length) return async () => null;
  const loading = Promise.all([BENCHMARK, ...symbols].map(async symbol => [symbol, await history(symbol).catch(() => [] as Close[])] as const)).then(found => new Map(found));
  return async (portfolio, timeout = 9000) => {
    const closes = await Promise.race([loading, new Promise<null>(resolve => { setTimeout(resolve, timeout, null); })]);
    if (!closes) return null;
    return compareWithMarket(portfolio.holdings.flatMap(item => { const boughtAt = time(item.purchasedOn); return item.live && item.quoteSymbol && item.cost && item.value && boughtAt !== null ? [{ cost: item.cost, value: item.value, boughtAt: dayStart(boughtAt), closes: closes.get(item.quoteSymbol) ?? [] }] : []; }), closes.get(BENCHMARK) ?? []);
  };
}
