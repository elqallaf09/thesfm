import 'server-only';
import { investmentValueInCurrency } from '@/lib/investments/currencyIntegrity';
import { fetchYahooNormalizedQuote } from '@/lib/market/fetchYahooQuote';
import { getFxRate } from '@/lib/market/fxRates';
import { normalizeMarketPrice, resolveMarketCurrency } from '@/lib/market/marketCurrency';

export const HOLDING_COLUMNS = 'id,name,asset_name,type,asset_type,symbol,provider_symbol,market,exchange,currency,user_currency,native_currency,price_currency,quantity,shares,grams,pure_metal_grams,metal_type,location,notes,purchase_price,purchase_total,total_invested,purchase_date,start_date,current_value,amount,current_market_value,native_market_value,converted_market_value,fx_rate_to_user_currency,fx_source,invested_amount,purchase_platform_id,purchase_platform_name,valuation_last_updated_at,created_at';
export type HoldingRow = Record<string, unknown>;
export type HoldingKind = 'stock' | 'property' | 'crypto' | 'metal' | 'other';
export type Holding = {
  id: string; name: string; symbol: string | null; quoteSymbol: string | null; kind: HoldingKind;
  quantity: number | null; grams: number | null; platform: string | null; location: string | null; notes: string | null; purchasedOn: string | null;
  /** In the portfolio's own currency. */
  value: number | null; cost: number | null; profit: number | null; profitPercent: number | null; dayChange: number | null; dayPercent: number | null;
  /** In the currency the asset is quoted or was bought in. */
  price: number | null; priceCurrency: string | null; purchasePrice: number | null; currency: string;
  /** True when the value uses a price fetched now rather than the saved one. */
  live: boolean;
};
export type Portfolio = { currency: string; holdings: Holding[]; value: number; cost: number; profit: number; profitPercent: number | null; dayChange: number | null; dayPercent: number | null };

const number = (value: unknown) => {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};
const text = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : null;
const code = (value: unknown) => { const found = text(value)?.toUpperCase(); return found && /^[A-Z]{3}$/.test(found) ? found : null; };

export function holdingKind(row: HoldingRow): HoldingKind {
  const kind = `${text(row.type) ?? ''} ${text(row.asset_type) ?? ''}`.toLowerCase();
  if (/real|property/.test(kind)) return 'property';
  if (/crypto/.test(kind)) return 'crypto';
  if (/gold|silver/.test(kind)) return 'metal';
  return /stock|fund|etf/.test(kind) ? 'stock' : 'other';
}

/** A bare crypto code can belong to another security, so only a full pair is quoted. */
export function holdingQuoteSymbol(row: HoldingRow): string | null {
  const symbol = text(row.provider_symbol)?.toUpperCase() ?? null, kind = holdingKind(row);
  if (!symbol || !/^[A-Z0-9.^=-]{1,24}$/.test(symbol)) return null;
  if (kind === 'crypto') return /^[A-Z0-9]+-[A-Z]{3}$/.test(symbol) ? symbol : null;
  return kind === 'stock' || kind === 'other' ? symbol : null;
}

type Quote = { price: number; currency: string; dayPercent: number | null };
async function quoteFor(symbol: string, row: HoldingRow): Promise<Quote | null> {
  const quote = await fetchYahooNormalizedQuote({ requestedSymbol: symbol, symbols: [symbol], name: text(row.name) ?? symbol });
  if (!quote.available || quote.price === null) return null;
  const identity = { symbol, providerSymbol: quote.symbolUsed ?? symbol, exchange: text(row.exchange), market: text(row.market), assetType: text(row.asset_type) };
  const { currency } = resolveMarketCurrency({ providerCurrency: quote.currency, ...identity });
  const { price } = normalizeMarketPrice({ price: quote.price, currency, providerCurrency: quote.currency, ...identity });
  return price !== null && price > 0 && currency ? { price, currency, dayPercent: quote.changePercent } : null;
}

async function metalPrices(currency: string) {
  const { GET } = await import('@/app/api/market/metals/route');
  const body = await (await GET(new Request(`https://www.the-sfm.com/api/market/metals?currency=${currency}`))).json() as { success?: boolean; gold?: { price: number; currency: string }; silver?: { price: number; currency: string } };
  const gram = (metal?: { price: number; currency: string }) => metal && metal.currency === currency && metal.price > 0 ? metal.price : null;
  return body.success ? { gold: gram(body.gold), silver: gram(body.silver) } : null;
}

/** Values every holding now. A price that cannot be fetched leaves the saved value in place. */
export async function valuePortfolio(rows: HoldingRow[]): Promise<Portfolio> {
  const currency = rows.map(row => code(row.user_currency)).find(Boolean) ?? 'KWD';
  const symbols = new Map(rows.flatMap(row => { const symbol = holdingQuoteSymbol(row); return symbol ? [[symbol, row] as const] : []; }));
  const [quoted, metals] = await Promise.all([
    Promise.all([...symbols].map(async ([symbol, row]) => [symbol, await quoteFor(symbol, row).catch(() => null)] as const)),
    rows.some(row => holdingKind(row) === 'metal') ? metalPrices(currency).catch(() => null) : null,
  ]);
  const quotes = new Map(quoted);
  const currencies = new Set([...quoted.flatMap(([, quote]) => quote ? [quote.currency] : []), ...rows.flatMap(row => code(row.currency) ?? [])]);
  const rates = new Map(await Promise.all([...currencies].map(async from => { const result = await getFxRate(from, currency); return [from, result.available ? result.rate : null] as const; })));
  const holdings = rows.map((row): Holding => {
    const kind = holdingKind(row), quoteSymbol = holdingQuoteSymbol(row), quote = quoteSymbol ? quotes.get(quoteSymbol) ?? null : null;
    const quantity = number(row.quantity) ?? number(row.shares), grams = number(row.pure_metal_grams) ?? number(row.grams), bought = code(row.currency) ?? currency;
    const recorded = investmentValueInCurrency(row, currency), saved = recorded && recorded.currency === currency ? recorded.amount : null;
    const rate = quote ? rates.get(quote.currency) ?? null : null, gram = kind === 'metal' ? metals?.[/gold/i.test(`${text(row.metal_type)} ${text(row.type)}`) ? 'gold' : 'silver'] ?? null : null;
    const now = quote && quantity && rate ? quantity * quote.price * rate : gram && grams ? gram * grams : null;
    const value = now ?? saved, spent = number(row.purchase_total) ?? number(row.total_invested) ?? number(row.invested_amount), costRate = rates.get(bought) ?? null;
    const cost = spent !== null && spent > 0 && costRate ? spent * costRate : null, profit = value !== null && cost !== null ? value - cost : null;
    const dayPercent = now !== null && quote ? quote.dayPercent : null;
    return {
      id: String(row.id), name: text(row.name) ?? text(row.asset_name) ?? text(row.symbol) ?? '—', symbol: text(row.symbol), quoteSymbol, kind, quantity, grams,
      platform: text(row.purchase_platform_name), location: text(row.location), notes: text(row.notes), purchasedOn: text(row.purchase_date) ?? text(row.start_date),
      value, cost, profit, profitPercent: profit !== null && cost ? profit / cost * 100 : null,
      dayPercent, dayChange: dayPercent !== null && value !== null && dayPercent > -100 ? value - value / (1 + dayPercent / 100) : null,
      price: quote?.price ?? null, priceCurrency: quote?.currency ?? null, purchasePrice: number(row.purchase_price), currency: bought, live: now !== null,
    };
  }).sort((left, right) => (right.value ?? 0) - (left.value ?? 0));
  const sum = (pick: (holding: Holding) => number | null) => holdings.reduce((total, holding) => total + (pick(holding) ?? 0), 0);
  const priced = holdings.filter(holding => holding.profit !== null), value = sum(holding => holding.value);
  const cost = priced.reduce((total, holding) => total + holding.cost!, 0), profit = priced.reduce((total, holding) => total + holding.profit!, 0);
  const moved = holdings.some(holding => holding.dayChange !== null), dayChange = moved ? sum(holding => holding.dayChange) : null;
  return { currency, holdings, value, cost, profit, profitPercent: cost > 0 ? profit / cost * 100 : null, dayChange, dayPercent: dayChange !== null && value - dayChange > 0 ? dayChange / (value - dayChange) * 100 : null };
}
