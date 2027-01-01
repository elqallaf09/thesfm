import { beforeEach, describe, expect, it, vi } from 'vitest';

type Call = { table: string; op: string; filters: Array<[string, unknown]>; values?: unknown };
const state = vi.hoisted(() => ({
  user: 'c52a014b-e3fc-4e4c-9279-418377c2267e', mfa: 'none', trader: true,
  rows: {} as Record<string, Array<Record<string, unknown>>>, calls: [] as Call[], rpc: [] as Array<Record<string, unknown>>, updated: true,
}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('next/cache', () => ({ unstable_cache: (work: () => Promise<unknown>) => work }));
vi.mock('@/lib/server/authSession', () => ({
  bearerToken: (request: Request) => request.headers.get('authorization')?.replace(/^Bearer /, '') ?? null,
  inspectSessionSecurity: vi.fn(async () => ({ status: 'ok', userId: state.user, email: 'qa@example.test', mfaRequirement: state.mfa })),
}));
vi.mock('@/lib/server/rateLimiter', () => ({ rateLimitRequest: () => null, checkRateLimitWithMetadata: () => ({ allowed: true }) }));
vi.mock('@/lib/server/traderAccess', () => ({ getTraderAccess: async () => ({ allowed: state.trader, userId: state.user }) }));
const createClient = vi.hoisted(() => () => ({
  rpc: async (_name: string, args: Record<string, unknown>) => { state.rpc.push(args); return { data: null, error: null }; },
  from(table: string) {
    const call: Call = { table, op: 'select', filters: [] };
    state.calls.push(call);
    const match = () => (state.rows[table] ?? []).filter(row => call.filters.every(([key, value]) => !(key in row) || row[key] === value));
    const written = () => ({ id: '969e672f-e56c-456a-8e42-cf13e8f9d8a7', ...(call.values as object) });
    const answer = () => call.op === 'select' ? { data: match(), count: match().length, error: null } : { data: call.op === 'update' && !state.updated ? [] : [written()], error: null };
    const one = async () => call.op === 'select' ? { data: match()[0] ?? null, error: null } : { data: written(), error: null };
    const query: Record<string, unknown> = {};
    for (const name of ['select', 'order', 'limit', 'or', 'like', 'in', 'is', 'gt', 'gte', 'lt', 'lte', 'range', 'returns']) query[name] = () => query;
    query.in = (key: string, values: unknown[]) => { call.filters.push([`in:${key}`, values]); return query; };
    query.eq = (key: string, value: unknown) => { call.filters.push([key, value]); return query; };
    for (const op of ['insert', 'update', 'delete']) query[op] = (values?: unknown) => { call.op = op; call.values = values; return query; };
    query.single = one; query.maybeSingle = one;
    query.then = (resolve: (value: unknown) => void) => Promise.resolve(answer()).then(resolve);
    return query;
  },
}));
vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn(createClient) }));
vi.mock('@/lib/server/adminAccess', () => ({ createServerSupabaseAdmin: createClient, getUserFromBearerToken: async () => ({ id: state.user }), getCurrentUserFromRequest: async () => ({ id: state.user }) }));

const history = vi.hoisted(() => ({ body: {} as unknown, status: 200, analyses: [] as Array<{ status: number; body: unknown }>, asked: [] as unknown[] }));
vi.mock('@/app/api/market/history/route', () => ({ GET: async () => Response.json(history.body, { status: history.status }) }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/market/fetchYahooQuote', () => ({ fetchYahooNormalizedQuote: async () => ({ available: true, symbolUsed: 'KFH.KW', price: 772, change: 1, changePercent: 0.5, currency: 'KWF', marketTime: '2026-12-30T10:00:00Z' }) }));
vi.mock('@/lib/trader/marketQuotes', async original => ({ ...await original<object>(), fetchTraderQuotes: async (symbols: string[]) => symbols.map(symbol => ({ symbol, requestedSymbol: symbol, providerSymbol: symbol, available: true, price: 0.772, changePercent: 0.5, currency: symbol.endsWith('.KW') ? 'KWD' : 'USD', source: 'test', updatedAt: '2026-12-30T10:00:00Z' })) }));
vi.mock('@/lib/market/fxRates', () => ({ getFxRate: async () => ({ available: true, rate: 1 }) }));
vi.mock('@/lib/market/fetchAssetProfile', () => ({ fetchAssetProfile: async () => ({ profile: null }) }));
vi.mock('@/app/api/market-news/route', () => ({ GET: async () => Response.json({ ok: true, stories: [{ id: 'n', title: 'خبر', sourceName: 'KUNA', originalUrl: 'https://news.example/1', publishedAt: '2026-12-30T10:00:00Z' }, { id: 'bad', title: 'x', originalUrl: 'http://news.example/2', publishedAt: '2026-12-30T10:00:00Z' }] }) }));
vi.mock('@/lib/providers/economic-calendar', () => ({ getEconomicCalendar: async () => ({ data: [{ id: 'fed', title: 'Rate decision', impact: 'High', currency: 'USD', dateTimeUtc: new Date(Date.now() + 86_400_000).toISOString() }] }) }));
vi.mock('@/app/api/intelligence/analyze/route', () => ({ POST: async (request: Request) => { history.asked.push(await request.json()); const next = history.analyses.shift()!; return Response.json(next.body, { status: next.status }); } }));
vi.mock('@/app/api/intelligence/chat/route', () => ({ POST: async () => Response.json({ ok: true, text: 'answer' }) }));
vi.mock('@/lib/server/shariahPublicCatalog', () => ({ loadShariahPublicCatalog: async () => ({ items: [
  { symbol: 'KFH', name: 'Kuwait Finance House', providerSymbol: 'KFH.KW', canonicalSecurityId: 'KFH', shariahStatus: 'compliant', screeningSource: 'Boubyan Capital', lastScreenedAt: '2026-10-03T21:28:24.000Z' },
  { symbol: 'GLD', name: 'SPDR Gold Shares', providerSymbol: 'GLD', canonicalSecurityId: 'GLD', shariahStatus: 'needs_review', screeningSource: 'SFM', lastScreenedAt: null },
] }) }));

import { handleMobilePage, MOBILE_PAGES } from '@/lib/server/mobilePages';
import type { MobileScreen, PageBlock } from '@/lib/mobile/pageContract';
import { kuwaitDay } from '@/lib/finance/moneyPlan';
import { sideBySide, traits } from '@/lib/server/mobilePages/investing';
import { monthlyBuys } from '@/lib/server/mobilePages/investingMore';
import { arrival } from '@/lib/server/mobilePages/moneyMore';
import { cashSteps, nextInvoiceNumber, phoneDigits, readInvoice, usualDelay, writeInvoice } from '@/lib/finance/invoices';
import { addDays, moneyPlan } from '@/lib/finance/moneyPlan';
import { assetPrice, relativeStrength, tradingDays } from '@/lib/server/mobilePages/asset';
import { priceSymbol } from '@/lib/server/mobilePages/directory';
import { reasonText, signalCard, tradeResult } from '@/lib/server/mobilePages/trader';
import { forgetScan, newestPerSymbol, signalOutcome } from '@/lib/server/mobilePages/traderData';
import { positionSize } from '@/lib/server/mobilePages/traderTools';
import { alertResult, deliverTraderAlerts } from '@/lib/server/traderAlertDelivery';

const id = '969e672f-e56c-456a-8e42-cf13e8f9d8a7', user = state.user;
async function call(page: string, options: { query?: string; body?: unknown; token?: boolean } = {}) {
  const response = await handleMobilePage(new Request(`https://sfm.example/api/mobile/pages/${page}${options.query ?? ''}`, {
    method: options.body ? 'POST' : 'GET', headers: options.token === false ? {} : { Authorization: 'Bearer qa' }, ...(options.body ? { body: JSON.stringify(options.body) } : {}),
  }), page);
  return { status: response.status, json: await response.json() as { ok: boolean; code?: string; message?: string; screen: MobileScreen } };
}
const writes = () => state.calls.filter(item => item.op !== 'select');
const block = <K extends PageBlock['kind']>(screen: MobileScreen, kind: K) => screen.blocks.filter((item): item is Extract<PageBlock, { kind: K }> => item.kind === kind);

const scan = { id, symbol: 'AAPL', signal: 'buy', confidence: '89.00', current_price: '100', target_price: '104', stop_loss: '96', risk_level: 'low', total_score: '7', reasons: ['RSI 14 is 64.1, used as a momentum filter rather than a prediction.'], data_timestamp: '2026-12-30T20:00:00Z', delayed: true };
beforeEach(() => {
  forgetScan();
  state.calls = []; state.rpc = []; state.mfa = 'none'; state.trader = true; state.updated = true;
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://auth.example'; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'public-only';
  const time = { created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z' };
  state.rows = {
    trader_scan_runs: [{ id, completed_at: '2026-12-30T20:00:00Z', successful_assets: 3800, failed_assets: 462 }], trader_scan_results: [scan],
    khums_years: [{ id, user_id: user, start_date: '2026-01-01', end_date: '2026-12-30', currency: 'KWD', total_income: 10000, total_expenses: 5000, imam_share_percent: 0.5, sayyid_share_percent: 0.5 }],
    khums_payments: [{ id, user_id: user, khums_year_id: id, amount: 250, currency: 'KWD', payment_date: '2026-12-20', share_type: 'imam' }],
    charity_projects: [{ id, user_id: user, name: 'Well', category: 'water_well', status: 'fundraising', target_amount: 1000, collected_amount: 200, currency: 'KWD', ...time }],
    clients: [{ id, user_id: user, full_name: 'Noor', phone: '+96550000000', ...time }],
    subscriptions: [{ id, user_id: user, client_id: id, amount: 30, currency: 'KWD', subscription_type: 'monthly', next_payment_date: '2026-12-01', automatic_renewal: true, status: 'active', ...time }],
    payments: [{ id, user_id: user, client_id: id, subscription_id: id, amount_due: 30, amount_paid: 0, currency: 'KWD', due_date: '2026-12-01', status: 'pending', ...time }],
    investment_items: [{ id, user_id: user, name: 'KFH', type: 'stocks', asset_type: 'stock', symbol: 'KFH', provider_symbol: 'KFH.KW', currency: 'KWD', user_currency: 'KWD', price_currency: 'KWD', quantity: 263, purchase_price: 0.766, purchase_total: 201.486, current_value: 202.51, purchase_date: '2026-06-09', ...time }],
    projects: [{ id, user_id: user, name: 'Cafe', ...time }],
    monthly_income_sources: [{ id, user_id: user, label: 'Pay', amount: 1650, category: 'salary', currency: 'KWD', is_recurring: true, frequency: 'monthly', start_date: '2026-05-23', ...time }],
    expense_items: [{ id, user_id: user, name: 'Coffee', amount: 95, category: 'food', currency: 'KWD', date: kuwaitDay(), ...time }],
    debts: [{ id, user_id: user, name: 'Car', monthly_payment: 145, remaining_amount: 2000, payment_day: 20, currency: 'KWD', status: 'active', first_payment_date: '2026-01-20', ...time }],
    profiles: [{ id: user, default_currency: 'KWD', dashboard_prefs: { theme: 'kept', budgets: { food: 110 } } }],
    business_customers: [{ id, user_id: user, name: 'Noor Library', phone: '99991234', company: null, ...time }],
    business_invoices: [{ id, user_id: user, customer_id: id, invoice_number: 'INV-1042', title: 'Noor Library', amount: 310, currency: 'KWD', status: 'sent', invoice_date: '2026-11-01', due_date: '2026-11-15', notes: null, ...time }],
    business_sales: [{ user_id: user, amount: 120, currency: 'KWD', status: 'completed', sale_date: kuwaitDay(), customer_name: 'Noor Library', ...time }, { user_id: user, amount: 999, currency: 'USD', status: 'completed', sale_date: kuwaitDay(), customer_name: 'Abroad', ...time }],
    business_operating_expenses: [{ user_id: user, name: 'Rent', category: 'rent', amount: 45, currency: 'KWD', expense_date: '2026-01-01', recurring_monthly: true, ...time }],
    trader_followed_trades: [{ id, user_id: user, symbol: 'AAPL', action: 'buy', entry_price: 0.7, current_price: 0.7, target_price: 0.9, stop_loss: 0.6, status: 'open', source_type: 'manual', opened_at: '2026-12-01T10:00:00Z', payload: {} }],
    trader_alerts: [{ id, user_id: user, symbol: 'AAPL', condition_type: 'price_above', target_price: 900, status: 'active', payload: { lang: 'ar' }, created_at: '2026-12-01T10:00:00Z' }],
    market_watchlist: [{ id, user_id: user, symbol: 'KFH', name: 'بيت التمويل', provider_symbol: 'KFH.KW', asset_type: 'stock' }],
    sfmer_posts: [{ id, author_id: 'c52a014b-e3fc-4e4c-9279-418377c22600', display_name: 'Sara', body: 'A question about saving', created_at: '2026-12-30T10:00:00Z' }],
  };
});

/** Pages that read live prices or a separate engine are covered by those engines' own tests. */
const LIVE = new Set(['investor-today', 'before-buy', 'compare', 'gold', 'oil', 'follow', 'asset', 'analysis', 'analyst', 'markets', 'calendar', 'monthly-buy', 'listen']);
const QUERY: Record<string, string> = { theory: 'personal-budgeting' };

describe('phone pages', () => {
  it.each(Object.keys(MOBILE_PAGES).filter(page => !LIVE.has(page)))('%s is complete in three languages', async page => {
    for (const lang of ['ar', 'en', 'fr']) {
      const { status, json } = await call(page, { query: `?lang=${lang}&capability=coach&id=${QUERY[page] ?? id}` });
      expect(json.message, page).toBeUndefined();
      expect(status).toBe(200);
      expect(json.screen.title).toBeTruthy();
      expect(json.screen.blocks.length).toBeGreaterThan(0);
      const text = JSON.stringify(json.screen);
      expect(text).not.toMatch(/undefined|NaN|\[object|Infinity/);
      expect(text).not.toMatch(/[٠-٩]/);
      if (lang !== 'ar' && page !== 'ebooks') expect(text.match(/[\u0621-\u064A]{2,}/)).toBeNull();
    }
  });
  it('asks for a session and a finished second step before reading records', async () => {
    expect((await call('khums', { token: false })).status).toBe(401);
    state.mfa = 'totp';
    expect((await call('khums')).status).toBe(403);
    expect(state.calls).toHaveLength(0);
  });
  it('rejects unknown pages, actions and oversized values', async () => {
    expect((await call('constructor')).status).toBe(404);
    expect((await call('charity', { body: { action: 'x y' } })).status).toBe(400);
    expect((await call('charity', { body: { action: 'add-donation', values: { name: 'x'.repeat(5000) } } })).status).toBe(400);
    expect(writes()).toHaveLength(0);
  });
  it('limits every owner table to the signed-in account', async () => {
    for (const page of ['khums', 'khums-year', 'charity', 'charity-projects', 'charity-project', 'clients', 'client', 'offers', 'offer', 'real-estate', 'finance-today', 'expense-add', 'budget', 'spending', 'ahead', 'business-today', 'invoice-new', 'invoice', 'collect', 'profit']) await call(page, { query: `?id=${id}` });
    for (const item of state.calls) expect(item.filters, item.table).toContainEqual([item.table === 'profiles' ? 'id' : 'user_id', user]);
  });
});

describe('trading pages', () => {
  it('stay closed without trading access', async () => {
    state.trader = false;
    for (const page of ['command', 'recommendations', 'scanner', 'scan-result', 'performance', 'trade-add', 'signals-brief', 'trade', 'trade-alerts']) {
      const { status, json } = await call(page);
      expect(status).toBe(403);
      expect(json.message).toContain('المعتمدة');
    }
    expect(state.calls).toHaveLength(0);
  });
  it('shows both the gain and the loss of a recommendation', () => {
    const card = signalCard(scan as never, 'ar')!;
    expect(card).toMatchObject({ targetChange: '+4.0%', stopChange: '−4.0%', position: 0.5, side: 'buy' });
    expect(card.reasons).toEqual(['مؤشر القوة النسبية 64.1.']);
    expect(signalCard({ ...scan, current_price: '10.37', target_price: '10.38', stop_loss: '10.32' } as never, 'en')).toMatchObject({ targetChange: '+0.10%', stopChange: '−0.48%' });
    expect(signalCard({ ...scan, signal: 'hold' } as never, 'ar')).toBeNull();
    expect(reasonText('Something new.', 'ar')).toBe('Something new.');
  });
  it('names companies, ranks by strength and shows no confidence for a wait', async () => {
    state.rows.trader_scan_results = [{ ...scan, signal: 'hold', confidence: '94', reasons: ['The model selected hold because confidence or signal agreement is not strong enough.'] }];
    const { json } = await call('scanner');
    expect(block(json.screen, 'chips').map(item => item.param)).toEqual(['list', 'signal', 'risk']);
    expect(block(json.screen, 'rows')[0].items[0]).toMatchObject({ symbol: 'AAPL', logo: '/api/mobile/logo/AAPL', valueDetail: 'قوة 7', share: 0.7 });
    expect(JSON.stringify(json.screen)).not.toContain('94');
    const detail = await call('scan-result', { query: `?id=${id}` });
    expect(JSON.stringify(detail.json.screen)).toContain('المحرك اختار الانتظار');
  });
  it('finds a stock by its company name and says plainly when there is none', async () => {
    const found = await call('scanner', { query: '?symbol=apple%20inc' });
    expect(block(found.json.screen, 'rows')[0].items).toHaveLength(1);
    const none = await call('scanner', { query: '?symbol=zzzzqqq' });
    expect(block(none.json.screen, 'rows')[0].items).toHaveLength(0);
    const asked = state.calls.filter(item => item.table === 'trader_scan_results').flatMap(item => item.filters.filter(([key]) => key === 'in:symbol').map(([, value]) => value));
    expect(asked.every(value => Array.isArray(value) && value.length > 0)).toBe(true);
  });
  it('reads the whole market from the last three runs, without an older pass', async () => {
    const run = (key: string, completed_at: string) => ({ id: key, completed_at, successful_assets: 3000, failed_assets: 100 });
    state.rows.trader_scan_runs = [run('a', '2026-12-30T20:00:00Z'), run('b', '2026-12-30T18:00:00Z'), run('old', '2026-12-28T18:00:00Z')];
    const { json } = await call('command');
    expect(JSON.stringify(json.screen)).toContain('6,000');
    const read = state.calls.filter(item => item.table === 'trader_scan_results' && item.filters.some(([key]) => key === 'in:scan_run_id'));
    expect(read.length).toBeGreaterThan(5);
    expect(read.every(item => item.filters.some(([key, value]) => key === 'in:scan_run_id' && String(value) === 'a,b'))).toBe(true);
    expect(newestPerSymbol([{ symbol: 'FYC', created_at: '2026-12-30T18:00:00Z' }, { symbol: 'A' }, { symbol: 'FYC', created_at: '2026-12-30T20:00:00Z' }]).map(row => row.created_at ?? row.symbol)).toEqual(['A', '2026-12-30T20:00:00Z']);
  });

  it('counts open signals in words', async () => {
    const { json } = await call('signals-brief');
    expect(block(json.screen, 'hero')[0].value).toBe('توصية وحدة الآن');
  });
  it('warns when a scanned price is days old', async () => {
    state.rows.trader_scan_results = [{ ...scan, data_timestamp: '2026-06-08T20:00:00Z' }];
    expect(block((await call('scan-result', { query: `?id=${id}` })).json.screen, 'text')[0].title).toBe('السعر قديم');
  });
  it('loads only the reader’s own trades', async () => {
    state.rows.trader_followed_trades = [{ id, user_id: user, symbol: 'AAPL', action: 'buy', entry_price: 0.7, current_price: 0.7, target_price: 0.9, stop_loss: 0.6, status: 'open', source_type: 'manual', opened_at: '2026-12-01T10:00:00Z', payload: {} }];
    const { status, json } = await call('performance');
    expect(status).toBe(200);
    expect(block(json.screen, 'rows')[0].items).toHaveLength(1);
    const read = state.calls.filter(item => item.op === 'select').map(item => item.table);
    for (const table of ['market_signals', 'signal_history', 'investment_items', 'trader_recommendation_history']) expect(read).not.toContain(table);
    expect(state.calls.find(item => item.table === 'trader_followed_trades')?.filters).toContainEqual(['user_id', user]);
  });
  it('measures a finished trade at the price it ended at, not at today’s price', async () => {
    const trade = { entryPrice: 100, targetPrice: 110, stopLoss: 95, currentPrice: 180, action: 'buy', status: 'won', payload: {} };
    expect(tradeResult(trade as never)).toBeCloseTo(10);
    expect(tradeResult({ ...trade, status: 'lost' } as never)).toBeCloseTo(-5);
    expect(tradeResult({ ...trade, action: 'sell', status: 'lost', payload: { exitPrice: 104 } } as never)).toBeCloseTo(-4);
    expect(tradeResult({ ...trade, status: 'open' } as never)).toBeNull();
  });
  it('closes and deletes only the reader’s own trade', async () => {
    for (const action of ['close', 'delete']) {
      state.calls = [];
      const { json } = await call('trade', { query: `?id=${id}`, body: { action, id } });
      expect(json.screen.done).toBe(true);
      const change = writes().at(-1)!;
      expect(change).toMatchObject({ table: 'trader_followed_trades', op: action === 'close' ? 'update' : 'delete' });
      expect(change.filters).toEqual(expect.arrayContaining([['id', id], ['user_id', user]]));
      if (action === 'close') expect(change.values).toMatchObject({ status: 'won', payload: { exitPrice: 0.772, closedBy: 'owner' } });
    }
    expect((await call('trade', { query: '?id=11111111-2222-4333-8444-555555555555' })).status).toBe(400);
  });
  it('shows the record of the current rules beside the recommendations', async () => {
    const at = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    state.rows.trader_scan_results = [{ ...scan, created_at: at(10) }, { ...scan, signal: 'hold', current_price: '105', created_at: at(8) }];
    const { status, json } = await call('recommendations');
    expect(status).toBe(200);
    const [current, old] = block(json.screen, 'figures');
    expect(current.items.map(item => item.value)).toEqual(['1 من 1', '100%', '+4.0%']);
    expect(current.note).toContain('قليل');
    expect(old.items[2]).toMatchObject({ value: '−1.7%', tone: 'fall' });
  });
  it('sizes a position by the loss at its stop and never above the money available', () => {
    expect(positionSize({ capital: 10_000, risk: 1, entry: 100, stop: 95 })).toEqual({ shares: 20, cost: 2000, loss: 100, limitedByMoney: false });
    expect(positionSize({ capital: 1000, risk: 2, entry: 100, stop: 99 })).toMatchObject({ shares: 10, limitedByMoney: true });
    expect(positionSize({ capital: 100, risk: 0.5, entry: 200, stop: 190 }).shares).toBe(0);
  });
  it('follows a signal to its first level and leaves an unfinished one open', () => {
    const signal = { symbol: 'A', signal: 'buy' as const, entry: 100, target: 102, stop: 96, at: '2026-12-01T00:00:00Z' }, now = Date.parse('2026-12-31T00:00:00Z');
    const at = (day: string, price: number) => ({ at: `2026-12-${day}T00:00:00Z`, price });
    expect(signalOutcome(signal, [at('05', 95), at('03', 103)], now)).toEqual({ outcome: 'target', result: expect.closeTo(2) });
    // A price already past the stop is what the reader would have got.
    expect(signalOutcome(signal, [at('03', 90), at('05', 103)], now)).toEqual({ outcome: 'stop', result: expect.closeTo(-10) });
    expect(signalOutcome(signal, [at('03', 101)], now)).toEqual({ outcome: 'time', result: expect.closeTo(1) });
    expect(signalOutcome(signal, [at('03', 101)], Date.parse('2026-12-05T00:00:00Z')).outcome).toBe('open');
  });
  it('sends an alert once, when its condition is met on a fresh price', async () => {
    const now = Date.parse('2026-12-31T00:00:00Z'), reading = { symbol: 'AAPL', signal: 'buy' as const, currentPrice: 101, dataTimestamp: '2026-12-30T21:00:00Z' };
    const change = { condition_type: 'signal_change', target_price: null, payload: { lang: 'ar', reading: 'hold' } };
    expect(alertResult(change, reading, now)).toBe('تغيرت القراءة من انتظار إلى شراء');
    expect(alertResult(change, { ...reading, signal: 'hold' }, now)).toBeNull();
    expect(alertResult(change, { ...reading, dataTimestamp: '2026-12-01T21:00:00Z' }, now)).toBeNull();
    expect(alertResult({ condition_type: 'price_above', target_price: '101', payload: { lang: 'en' } }, reading, now)).toBe('Price is 101');
    expect(alertResult({ condition_type: 'price_below', target_price: 100, payload: {} }, reading, now)).toBeNull();
    expect(alertResult({ condition_type: 'price_above', target_price: null, payload: {} }, reading, now)).toBeNull();
    const fresh = { ...reading, currentPrice: 950, dataTimestamp: new Date().toISOString() };
    expect(await deliverTraderAlerts(createClient() as never, [fresh])).toEqual({ sent: 1 });
    expect(writes().map(item => `${item.op} ${item.table}`)).toEqual(['update trader_alerts', 'insert notifications']);
    state.calls = []; state.updated = false;
    expect(await deliverTraderAlerts(createClient() as never, [fresh])).toEqual({ sent: 0 });
    expect(writes().some(item => item.table === 'notifications')).toBe(false);
  });
  it('keeps the follow tab useful without trading access', async () => {
    state.trader = false;
    const { status, json } = await call('follow');
    expect(status).toBe(200);
    expect(block(json.screen, 'rows')[0].items[0]).toMatchObject({ title: 'بيت التمويل' });
    expect(block(json.screen, 'tiles')[0].items).toHaveLength(1);
    expect(state.calls.some(item => item.table === 'trader_scan_results' || item.table === 'trader_followed_trades')).toBe(false);
  });
  it('refuses a trade whose target is on the wrong side', async () => {
    const { status } = await call('trade-add', { body: { action: 'add-trade', values: { symbol: 'AAPL', action: 'buy', entryPrice: '100', targetPrice: '90' } } });
    expect(status).toBe(400);
    expect(writes()).toHaveLength(0);
  });
});

describe('records written from phone pages', () => {
  it('takes one fifth of the surplus and counts payments in the same currency only', async () => {
    state.rows.khums_payments.push({ id: 'other', user_id: user, khums_year_id: id, amount: 900, currency: 'USD', payment_date: '2026-12-21', share_type: 'imam' });
    const { json } = await call('khums-year', { query: `?id=${id}&lang=en` });
    expect(block(json.screen, 'headline')[0]).toMatchObject({ value: 'KWD 750.000', share: 0.25 });
  });
  it('saves a khums year with Arabic digits', async () => {
    const { status } = await call('khums', { body: { action: 'add-year', values: { start_date: '2026-01-01', end_date: '2026-12-30', income: '١٠٠٠٠', expenses: '6,000', currency: 'KWD' } } });
    expect(status).toBe(200);
    expect(writes()[0]).toMatchObject({ table: 'khums_years', values: { user_id: user, khums_due: 800, imam_share: 400, status: 'incomplete' } });
    expect(writes()[1].values).toHaveLength(2);
  });
  it('does not add a donation when the project changed meanwhile', async () => {
    state.updated = false;
    const { status } = await call('charity-project', { query: `?id=${id}`, body: { action: 'donate', values: { amount: '50' } } });
    expect(status).toBe(503);
    expect(writes().map(item => item.op)).toEqual(['insert', 'update', 'delete']);
  });
  it('records a client payment once, as income, and opens the next one', async () => {
    const pay = { query: `?id=${id}`, body: { action: 'mark-paid', id } };
    expect((await call('client', pay)).status).toBe(200);
    expect(writes().map(item => `${item.op} ${item.table}`)).toEqual(['update payments', 'insert payment_history', 'insert monthly_income_sources', 'update subscriptions', 'insert payments']);
    expect(writes().at(-1)!.values).toMatchObject({ due_date: '2027-01-01', amount_due: 30 });
    state.calls = []; state.updated = false;
    expect((await call('client', pay)).status).toBe(503);
    expect(writes()).toHaveLength(1);
  });
  it('lets members report and block, and asks for consent before publishing', async () => {
    const { json } = await call('sfmer', { query: '?lang=en' });
    expect(block(json.screen, 'rows')[0].items[0].actions?.map(action => action.action)).toEqual(['report', 'block']);
    expect((await call('sfmer', { body: { action: 'report', id, reason: 'no' } })).status).toBe(400);
    expect((await call('sfmer', { body: { action: 'publish', values: { name: 'Sara', body: 'A useful question', consent: 'false' } } })).status).toBe(400);
    expect(state.rpc).toHaveLength(0);
    await call('sfmer', { body: { action: 'block', id } });
    expect(state.rpc).toEqual([{ p_action: 'block', p_target: id, p_body: null, p_name: null }]);
  });
});

describe('stock page', () => {
  const candle = (index: number, close: number, volume = 1000) => ({ time: new Date(Date.UTC(2026, 0, 1 + index)).toISOString(), high: close, low: close, close, volume });

  it('shows Boursa Kuwait in fils with the change from the last real session', async () => {
    history.body = { currency: 'KWD', points: [...Array.from({ length: 250 }, (_, index) => candle(index, 0.7)), candle(250, 0.77), candle(251, 0.77, 0)] };
    const { status, json } = await call('asset', { query: '?symbol=KFH.KW&name=KFH&lang=en' });
    expect(status).toBe(200);
    expect(block(json.screen, 'asset')[0]).toMatchObject({ name: 'KFH', price: '770 fils', change: '+10.00%', tone: 'rise', logo: '/api/mobile/logo/KFH.KW' });
    expect(block(json.screen, 'rows')[0].items[0]).toMatchObject({ value: '✓ Shariah compliant', tone: 'rise', detail: expect.stringContaining('Boubyan Capital · October') });
    expect(block(json.screen, 'chart')[0].points).toHaveLength(251);
    expect(JSON.stringify(json.screen)).not.toMatch(/undefined|NaN/);
  });
  it('says so when a symbol has no prices instead of drawing an empty page', async () => {
    history.body = { points: [] };
    expect((await call('asset', { query: '?symbol=NONE' })).status).toBe(400);
    expect((await call('asset', { query: '?symbol=../x' })).status).toBe(400);
  });
  it('shows where the money is, what needs attention and one alert on the whole portfolio', async () => {
    const [stock] = state.rows.investment_items;
    state.rows.investment_items = [stock, { ...stock, id: 'land', name: 'أرض', type: 'realEstate', asset_type: 'realEstate', symbol: null, provider_symbol: null, quantity: null, purchase_price: null, purchase_total: 4100, current_value: 4100, purchase_date: '2020-01-01' }];
    state.rows.trader_alerts = [];
    const { screen } = (await call('portfolio')).json;
    expect(block(screen, 'text').find(item => item.warning)?.title).toContain('95%');
    expect(block(screen, 'split')[0].items.map(item => item.value)).toEqual(['95.3%', '4.7%']);
    expect(block(screen, 'rows').find(item => item.title === 'يحتاج انتباهك')?.items[0].link).toEqual({ page: 'holding-edit', params: { id: 'land' } });
    expect(block(screen, 'switch')[0]).toMatchObject({ on: false, action: { action: 'alert-on' } });
    await call('portfolio', { body: { action: 'alert-on' } });
    expect(writes()).toHaveLength(1);
    expect(writes()[0]).toMatchObject({ table: 'trader_alerts', op: 'insert', values: { user_id: user, symbol: 'PORTFOLIO', payload: { baseline: { [stock.id as string]: [263, expect.any(Number)] } } } });
    state.calls = [];
    await call('portfolio', { body: { action: 'alert-off' } });
    expect(writes()[0]).toMatchObject({ op: 'update', values: { status: 'cancelled' } });
    expect(writes()[0].filters).toEqual(expect.arrayContaining([['user_id', user], ['symbol', 'PORTFOLIO']]));
  });
  it('saves a holding for the signed-in account, reading fils as dinars', async () => {
    const values = { name: 'KFH', symbol: 'KFH.KW', quantity: '١٠٠', price: '772', currency: 'FILS', platform: '', date: '2026-12-01', notes: '' };
    const added = await call('holding-edit', { body: { action: 'save', values } });
    expect(added.json.screen.message).toBeTruthy();
    expect(writes()[0]).toMatchObject({ table: 'investment_items', op: 'insert', values: { user_id: user, provider_symbol: 'KFH.KW', symbol: 'KFH', currency: 'KWD', quantity: 100, purchase_price: 0.772 } });
    expect((writes()[0].values as { purchase_total: number }).purchase_total).toBeCloseTo(77.2);
    for (const wrong of [{ quantity: '0' }, { price: 'x' }, { currency: 'XXX' }, { symbol: 'a b' }, { date: '2999-01-01' }, { name: ' ' }]) expect((await call('holding-edit', { body: { action: 'save', values: { ...values, ...wrong } } })).status).toBe(400);
    expect(writes()).toHaveLength(1);
  });
  it('edits and deletes only the owner’s holding', async () => {
    const edited = await call('holding-edit', { query: `?id=${id}`, body: { action: 'save', values: { name: 'KFH', quantity: '5', price: '0.8', currency: 'KWD' } } });
    expect(edited.json.message).toBeUndefined();
    await call('holding', { query: `?id=${id}`, body: { action: 'delete', id } });
    expect(writes().map(item => item.op)).toEqual(['update', 'delete']);
    for (const write of writes()) expect(write.filters).toEqual(expect.arrayContaining([['user_id', user], ['id', id]]));
  });
  it('turns directory codes into the ones prices are quoted under', () => {
    expect(priceSymbol('BTC/USD', undefined, 'crypto')).toBe('BTC-USD');
    expect(priceSymbol('EURUSD', undefined, 'forex')).toBe('EURUSD=X');
    expect(priceSymbol('KFH.KW', 'KFH.KW', 'kuwait')).toBe('KFH.KW');
    expect(priceSymbol('A.BH', 'BH-A', 'us-stocks')).toBe('BH-A');
  });
  it('keeps rows without volume for indices and measures strength at its limits', () => {
    expect(tradingDays([candle(0, 1, 0), candle(1, 2, 0)])).toHaveLength(2);
    expect(relativeStrength(Array.from({ length: 20 }, (_, index) => index + 1))).toBe(100);
    expect(relativeStrength([1, 2])).toBeNull();
    expect(assetPrice(0.772, 'KFH.KW', 'KWD', 'ar')).toBe('772 فلس');
    expect(assetPrice(6900.5, '^GSPC', 'USD', 'en')).toBe('6,900.5');
  });
});

describe('analysis and Shariah pages', () => {
  const reading = { recommendation: 'WAIT', confidence: 64, risk: 'LOW', factors: [{ factor: 'TECHNICAL', availability: 'AVAILABLE', directionalBias: 'BEARISH', normalizedScore: -11, evidence: [{ labelKey: 'intelligence_evidence_price_vs_sma20', value: -1.4 }, { labelKey: 'intelligence_evidence_rsi14', value: 46.8 }] }], recommendationDecision: { reasonCode: 'SCORE_WITHIN_WAIT_BAND' }, marketPrice: { available: true, value: 3532.4, currency: 'USD', observedAt: '2026-12-30T20:04:00Z' }, dataCompleteness: { percentage: 87 }, asset: { name: 'Gold / US Dollar' } };
  it('asks again once when the price source is slow, and sends only what the site sends', async () => {
    history.asked = []; history.analyses = [{ status: 504, body: { ok: false, error: { code: 'PROVIDER_TIMEOUT' } } }, { status: 200, body: { ok: true, result: reading } }];
    const { status, json } = await call('analysis', { query: '?symbol=XAUUSD&type=COMMODITY&lang=en' });
    expect(status).toBe(200);
    expect(block(json.screen, 'headline')[0]).toMatchObject({ value: 'Wait', share: 0.64 });
    expect(block(json.screen, 'balance')[0].items[0]).toEqual({ label: 'Technical trend', value: 'Down', share: -0.5 });
    expect(block(json.screen, 'figures')[1].items).toMatchObject([{ value: '−1.4%', tone: 'fall' }, { value: '47' }]);
    expect(block(json.screen, 'text')[0].body).toContain('neither');
    expect(history.asked).toHaveLength(2);
    expect(history.asked[0]).toMatchObject({ asset: { symbol: 'XAUUSD', assetType: 'COMMODITY' } });
  });
  it('reads a fund that a scan called a share, and stops after one other try', async () => {
    const refused = { status: 422, body: { ok: false, error: { code: 'UNSUPPORTED_ASSET' } } }, types = () => history.asked.map(item => (item as { asset: { assetType: string } }).asset.assetType);
    history.asked = []; history.analyses = [refused, { status: 200, body: { ok: true, result: reading } }];
    expect((await call('analysis', { query: '?symbol=QDF&type=STOCK' })).status).toBe(200);
    expect(types()).toEqual(['STOCK', 'FUND']);
    history.asked = []; history.analyses = [refused, refused];
    expect((await call('analysis', { query: '?symbol=QDF&type=FUND' })).status).toBe(400);
    expect(types()).toEqual(['FUND', 'STOCK']);
  });
  it('sets an open recommendation beside the reading, and leaves it out when there is none to show', async () => {
    const read = (recommendation: string) => { history.analyses = [{ status: 200, body: { ok: true, result: { ...reading, recommendation } } }]; };
    state.rows.trader_scan_results = [{ ...scan, data_timestamp: new Date().toISOString() }];
    read('WAIT');
    const differ = (await call('analysis', { query: '?symbol=AAPL&type=STOCK' })).json.screen;
    expect(differ.blocks.slice(0, 3).map(item => item.kind)).toEqual(['headline', 'rows', 'text']);
    expect(block(differ, 'rows')[0]).toMatchObject({ title: 'ليش التوصية تقول «شراء»؟', items: [{ value: 'شراء', tone: 'rise', link: { page: 'scan-result', params: { id } } }, { value: 'انتظر' }] });
    expect(block(differ, 'text')[0].body).toBe('اختلافهم يعني إن الإشارة مو مؤكدة. الصفقة المقترحة تربح 4% عند الهدف، وتخسر 4% عند الوقف.');
    read('BUY');
    const agree = (await call('analysis', { query: '?symbol=AAPL&type=STOCK' })).json.screen;
    expect(block(agree, 'rows')[0].title).toBe('التوصية والتحليل متفقين');
    expect(block(agree, 'text')[0].body).toContain('ما يضمن الربح');
    const hidden = async (options: { token?: boolean } = {}) => { read('WAIT'); const { status, json } = await call('analysis', { query: '?symbol=AAPL&type=STOCK', ...options }); return status === 200 && !block(json.screen, 'rows').some(item => item.items.some(entry => entry.id === 'signal')); };
    expect(await hidden({ token: false })).toBe(true);
    state.trader = false;
    expect(await hidden()).toBe(true);
    state.trader = true;
    state.rows.trader_scan_results = [{ ...scan, data_timestamp: '2026-06-08T20:00:00Z' }];
    expect(await hidden()).toBe(true);
    state.rows.trader_scan_results = [{ ...scan, symbol: 'MSFT', data_timestamp: new Date().toISOString() }];
    expect(await hidden()).toBe(true);
    const at = (hour: number) => new Date(Date.now() - hour * 3_600_000).toISOString();
    state.rows.trader_scan_results = [{ ...scan, data_timestamp: at(4), created_at: at(4) }, { ...scan, signal: 'hold', data_timestamp: at(2), created_at: at(2) }];
    expect(await hidden()).toBe(true);
  });
  it('explains a failure instead of blaming the connection', async () => {
    history.analyses = [{ status: 422, body: { ok: false, error: { code: 'INSUFFICIENT_MARKET_DATA' } } }];
    const { status, json } = await call('analysis', { query: '?symbol=ZZZ' });
    expect(status).toBe(400);
    expect(json.message).toContain('أسعار كافية');
  });
  it('says plainly whether a stock is compliant, and never treats missing data as a verdict', async () => {
    const { json } = await call('shariah');
    expect(block(json.screen, 'rows')[0].items.map(item => item.value)).toEqual(['✓ متوافق مع الشريعة', 'لم يُحسم']);
    expect(block((await call('shariah', { query: '?q=kfh' })).json.screen, 'rows')[0].items).toHaveLength(1);
  });
});

describe('finance pages', () => {
  it('turns pay, spending and instalments into a daily allowance', async () => {
    const { screen } = (await call('finance-today')).json, [hero] = block(screen, 'hero');
    expect(hero.stats?.map(item => item.value)).toEqual(expect.arrayContaining(['1,555.000 د.ك', '95.000 د.ك']));
    expect(block(screen, 'rows').find(item => item.title === 'يحتاج انتباهك')?.items[0].title).toContain('86%');
    expect(block(screen, 'quick')[0]).toMatchObject({ page: 'expense-add', param: 'text' });
    expect(screen.widget).toMatchObject({ title: hero.label, value: hero.value });
  });
  it('counts what was recorded after midnight in Kuwait, while the server is still on the day before', () => {
    const now = new Date('2027-01-01T21:20:00Z'), rows = { income: [], debts: [], expenses: [{ id: 'e', name: 'Bag', amount: 40, category: 'shopping', currency: 'KWD', date: '2027-01-02', created_at: now.toISOString() }] } as never;
    expect(moneyPlan(rows, 'KWD', now)).toMatchObject({ today: '2027-01-02', spent: 40 });
  });
  it('fills the form from a sentence, saves for the owner and warns near a limit', async () => {
    const { screen } = (await call('expense-add', { query: `?text=${encodeURIComponent('قهوة ٢٫٧٥٠')}` })).json, fields = block(screen, 'form')[0].fields;
    expect(Object.fromEntries(fields.map(field => [field.key, field.value]))).toMatchObject({ amount: '2.75', name: 'قهوة', category: 'food' });
    const saved = (await call('expense-add', { body: { action: 'save', values: { amount: '2.750', name: 'قهوة', category: 'food', date: kuwaitDay() } } })).json.screen;
    expect(writes()[0]).toMatchObject({ table: 'expense_items', op: 'insert', values: { user_id: user, amount: 2.75, category: 'food', currency: 'KWD' } });
    expect(saved.done).toBeUndefined();
    expect(block(saved, 'text')[0]).toMatchObject({ warning: true });
    expect((await call('expense-add', { body: { action: 'save', values: { amount: '6', name: 'بنزين', category: 'transport' } } })).json.screen.done).toBe(true);
    for (const values of [{ amount: '0', name: 'x' }, { amount: '5', name: ' ' }, { amount: '5', name: 'x', date: '2099-01-01' }]) expect((await call('expense-add', { body: { action: 'save', values } })).status).toBe(400);
  });
  it('saves limits beside the other preferences', async () => {
    await call('budget', { body: { action: 'save', values: { food: '120', shopping: '', other: '0' } } });
    expect(writes()).toHaveLength(1);
    expect(writes()[0]).toMatchObject({ table: 'profiles', values: { dashboard_prefs: { theme: 'kept', budgets: { food: 120 } } }, filters: [['id', user]] });
    expect((await call('budget', { body: { action: 'save', values: { food: '-5' } } })).status).toBe(400);
  });
  it('lists the dates ahead with their reminders', async () => {
    const { screen } = (await call('ahead')).json;
    expect(block(screen, 'reminders')[0].items.every(item => Date.parse(item.at) > Date.now())).toBe(true);
    expect(block(screen, 'chart')[0].points).toHaveLength(31);
  });
  it('asks for income instead of inventing an allowance', async () => {
    state.rows.monthly_income_sources = [];
    const { screen } = (await call('finance-today')).json;
    expect(block(screen, 'hero')[0].label).toBe('صرفت هالشهر');
    expect(block(screen, 'buttons')[0].items[0].link).toEqual({ page: 'resource', params: { id: 'income' } });
  });
});

describe('business pages', () => {
  it('puts late invoices first with a reminder, and leaves other currencies out', async () => {
    const { screen } = (await call('business-today')).json, [row] = block(screen, 'rows')[0].items;
    expect(block(screen, 'hero')[0].value).toBe('75.000 د.ك');
    expect(row.button?.url).toMatch(/^https:\/\/wa\.me\/96599991234\?text=/);
    expect(JSON.stringify(screen)).toContain('1 سجل بعملة ثانية');
  });
  it('makes an invoice with the next number and its lines in the notes', async () => {
    await call('invoice-new', { body: { action: 'create', values: { customer: id, item: 'تصميم', quantity: '2', price: '90', discount: '5', days: '7' } } });
    expect(writes()).toHaveLength(1);
    expect(writes()[0]).toMatchObject({ table: 'business_invoices', values: { user_id: user, customer_id: id, invoice_number: '1043', amount: 171, status: 'draft', notes: '• تصميم × 2 × 90\n• − 5%' } });
    expect((await call('invoice-new', { body: { action: 'create', values: { customer: id, item: 'x', price: '0' } } })).status).toBe(400);
  });
  it('adds a line to a draft only, and keeps an amount typed on the website', async () => {
    expect((await call('invoice', { query: `?id=${id}`, body: { action: 'add-line', values: { item: 'توصيل', price: '5' } } })).status).toBe(400);
    state.rows.business_invoices[0].status = 'draft';
    const { screen } = (await call('invoice', { query: `?id=${id}`, body: { action: 'add-line', values: { item: 'توصيل', price: '5' } } })).json;
    expect(writes()[0]).toMatchObject({ op: 'update', values: { amount: 315, notes: '• Noor Library × 1 × 310\n• توصيل × 1 × 5' } });
    expect(writes()[0].filters).toEqual([['user_id', user], ['id', id]]);
    expect(block(screen, 'document')[0].lines.at(-1)).toMatchObject({ value: '315.000 د.ك', strong: true });
  });
  it('is closed to an employee', async () => {
    state.rows.business_user_roles = [{ user_id: user, role: 'employee' }];
    for (const page of ['business-today', 'invoice-new', 'invoice', 'collect', 'profit']) expect((await call(page, { query: `?id=${id}` })).status).toBe(403);
    expect(writes()).toHaveLength(0);
  });
});

describe('investor pages', () => {
  const points = Array.from({ length: 120 }, (_, index) => ({ time: new Date(Date.UTC(2026, 8, 1 + index)).toISOString(), high: 1, low: 1, close: 0.7 + index * 0.001, volume: 1_000_000 }));
  beforeEach(() => { history.status = 200; history.body = { points, currency: 'KWD' }; });
  it('opens on what moved, the markets, the week and the reader’s own news', async () => {
    const { screen } = (await call('investor-today')).json, titles = block(screen, 'rows').map(item => item.title);
    expect(titles).toEqual(['شنو حرّك محفظتك؟', 'الأسواق', 'مواعيد مهمة هالأسبوع', 'أخبار تخص محفظتك']);
    expect(block(screen, 'rows')[3].items).toHaveLength(1);
    expect(JSON.stringify(screen)).not.toMatch(/undefined|NaN/);
  });
  it('shows what a purchase would change without saving anything', async () => {
    const { screen } = (await call('before-buy', { query: '?symbol=KFH.KW&shares=100' })).json;
    expect(block(screen, 'stepper')[0]).toMatchObject({ value: 100, step: 100 });
    expect(block(screen, 'figures')[0].items[1].value).toBe('363');
    expect(block(screen, 'rows')[0].items.map(item => item.icon)).toEqual(['check', 'caution', 'caution', 'check']);
    expect(writes()).toHaveLength(0);
    expect((await call('before-buy', { query: '?symbol=%5EGSPC' })).status).toBe(400);
  });
  it('compares two stocks over the same days', async () => {
    const { screen } = (await call('compare', { query: '?a=KFH.KW&b=AAPL' })).json, [lines] = block(screen, 'compare');
    expect(lines.lines.map(line => line.points.length)).toEqual([60, 60]);
    expect(block(screen, 'table')[0].rows[0]).toMatchObject({ label: 'ربحك فيه' });
    expect(block((await call('compare', { query: '?a=AAPL&b=AAPL' })).json.screen, 'text')[0].warning).toBe(true);
    const flat = points.map(point => ({ ...point, close: 1 }));
    expect(sideBySide(points.slice(60), flat).right.every(value => value === 0)).toBe(true);
    expect(traits([...points.slice(0, 50), { ...points[50], close: 0.35 }]).deepest).toBeCloseTo((0.35 / 0.749 - 1) * 100);
  });
  it('marks the price the owner paid on the chart', async () => {
    const { screen } = (await call('asset', { query: '?symbol=KFH.KW' })).json;
    expect(block(screen, 'chart')[0].mark).toEqual({ value: 0.766, text: 'سعر شرائك 766 فلس' });
    expect(block((await call('asset', { query: '?symbol=KFH.KW', token: false })).json.screen, 'chart')[0].mark).toBeUndefined();
  });
});

describe('the nine tools of version four', () => {
  const goal = { id, user_id: user, goal: 'Trip', amount: 1200, current_amount: 200, duration: null, duration_unit: null, created_at: '2026-12-01T10:00:00Z' };
  const quoteNotes = (sent = false) => writeInvoice({ lines: [{ name: 'Site', quantity: 1, price: 300 }], discount: 0, notes: '', quote: { until: addDays(kuwaitDay(), 5), sent } });

  it('draws every new page without an empty figure in three languages', async () => {
    state.rows.financial_goals = [goal];
    history.status = 200; history.body = { currency: 'KWD', points: Array.from({ length: 200 }, (_, index) => ({ time: new Date(Date.UTC(2026, 0, 10 + index)).toISOString(), high: 0.7, low: 0.7, close: 0.7, volume: 10 })) };
    for (const lang of ['ar', 'en', 'fr']) for (const page of ['year', 'goal', 'stress', 'monthly-buy', 'listen', 'customer', 'customer-files', 'cash', 'quotes', 'quote-new']) {
      const { status, json } = await call(page, { query: `?id=${id}&lang=${lang}` });
      expect([page, status]).toEqual([page, 200]);
      expect(JSON.stringify(json.screen)).not.toMatch(/undefined|NaN|Infinity|Invalid/);
      if (lang !== 'ar') expect(JSON.stringify(json.screen).replace(/خبر|بيت التمويل/g, '')).not.toMatch(/[ء-ي]/);
    }
    expect(writes()).toHaveLength(0);
  });
  it('counts in the year only what was recorded, not renewals nobody wrote', async () => {
    state.rows.expense_items = [{ id: 'sub', user_id: user, name: 'Net', amount: 10, category: 'subscriptions', currency: 'KWD', date: '2026-07-05', created_at: '2026-07-05T10:00:00Z' }, { id: 'one', user_id: user, name: 'Bag', amount: 40, category: 'shopping', currency: 'KWD', date: '2026-08-01', created_at: '2026-08-01T10:00:00Z' }];
    const { screen } = (await call('year', { query: '?year=2026&lang=en' })).json;
    expect(block(screen, 'hero')[0]).toMatchObject({ value: 'KWD 50.000', detail: 'From July to August' });
  });
  it('tells when a goal is reached and keeps the plan beside other preferences', async () => {
    state.rows.financial_goals = [goal];
    expect(arrival(1000, 100, '2026-12-31')).toEqual({ months: 10, month: '2027-10-01' });
    const { screen } = (await call('goal', { query: `?id=${id}&monthly=100` })).json;
    expect(block(screen, 'headline')[1].detail).toBe('بعد 10 شهر');
    expect(block(screen, 'reminders')).toHaveLength(0);
    const saved = await call('goal', { query: `?id=${id}&monthly=100`, body: { action: 'plan', id: `${id}:100` } });
    expect(block(saved.json.screen, 'reminders')[0].items).toHaveLength(10);
    expect(writes()[0]).toMatchObject({ table: 'profiles', values: { dashboard_prefs: { theme: 'kept', budgets: { food: 110 }, goal_plans: { [id]: 100 } } } });
    expect((await call('goal', { body: { action: 'plan', id: `${id}:-5` } })).status).toBe(400);
  });
  it('moves only stocks when the market falls', async () => {
    const [stock] = state.rows.investment_items;
    state.rows.investment_items = [stock, { ...stock, id: 'land', name: 'Land', type: 'realEstate', asset_type: 'realEstate', symbol: null, provider_symbol: null, quantity: null, purchase_price: null, purchase_total: 4100, current_value: 4100 }];
    const { screen } = (await call('stress', { query: '?drop=10&lang=en' })).json;
    expect(block(screen, 'hero')[0].value).toBe('KWD 4,282.732');
    expect(block(screen, 'text')[0].title).toContain('Property');
  });
  it('buys whole shares at the first close of each full month', () => {
    const at = (time: string, close: number) => ({ time, close, high: close, low: close, volume: 1 });
    expect(monthlyBuys([at('2025-12-31T00:00:00Z', 9), at('2026-01-04T00:00:00Z', 0.7), at('2026-01-05T00:00:00Z', 5), at('2026-02-01T00:00:00Z', 0.8)], 50)).toEqual([{ month: '2026-01', price: 0.7, units: 71 }, { month: '2026-02', price: 0.8, units: 62 }]);
  });
  it('offers every amount a receipt showed', async () => {
    const { screen } = (await call('expense-add', { query: `?text=${encodeURIComponent('Cafe 4.250')}&amounts=4.250,3.500,x,3.500` })).json;
    expect(block(screen, 'quick')[0].scan).toBe('amounts');
    expect(block(screen, 'chips')[0]).toMatchObject({ param: 'text', value: 'Cafe 4.25', options: [{ value: 'Cafe 4.25' }, { value: 'Cafe 3.5' }] });
  });
  it('remembers the day an invoice was paid and learns the habit from it', async () => {
    await call('invoice', { query: `?id=${id}`, body: { action: 'paid', id } });
    const { notes } = writes()[0].values as { notes: string };
    expect(readInvoice(notes).paidOn).toBe(kuwaitDay());
    const row = { id, amount: 1, currency: 'KWD', invoice_date: null, title: null, invoice_number: null, customer_id: id };
    expect(usualDelay([{ ...row, status: 'paid', due_date: '2026-12-01', notes: '• ✓ 2026-12-11' }, { ...row, status: 'paid', due_date: '2026-12-01', notes: null }])).toBe(10);
    expect(usualDelay([{ ...row, status: 'paid', due_date: '2026-12-01', notes: null }])).toBeNull();
    expect(phoneDigits('9999 1234')).toBe('96599991234');
  });
  it('finds the lowest balance, taking money out first on a shared day', () => {
    const { lowest, steps } = cashSteps(100, [{ id: 'a', day: '2027-01-02', name: 'in', amount: 200 }, { id: 'b', day: '2027-01-02', name: 'out', amount: -150 }]);
    expect(lowest).toMatchObject({ balance: -50, move: { id: 'b' } });
    expect(steps.at(-1)!.balance).toBe(150);
  });
  // A monthly cost is moved near today, so it falls in the window whatever day the test runs.
  const costDue = (due: string) => { state.rows.business_operating_expenses = state.rows.business_operating_expenses.map(row => ({ ...row, recurring_monthly: true, expense_date: due })); };
  it('counts a fixed cost that is due today', async () => {
    costDue(kuwaitDay());
    const { screen } = (await call('cash', { body: { action: 'balance', values: { amount: '500' } } })).json;
    expect(block(screen, 'rows')[0].items[0].id).toBe(`out-0-${kuwaitDay()}`);
  });
  it('saves the business balance and leaves invoices past their date out of it', async () => {
    costDue(addDays(kuwaitDay(), 5));
    const { screen } = (await call('cash', { body: { action: 'balance', values: { amount: '٥٠٠' } } })).json;
    expect(writes()[0].values).toMatchObject({ dashboard_prefs: { theme: 'kept', business_cash: { amount: 500, day: kuwaitDay(), currency: 'KWD' } } });
    expect(block(screen, 'headline')[0].value).toBe('455.000 د.ك');
    expect(block(screen, 'rows').at(-1)!.items[0].id).toBe(id);
  });
  it('keeps a quote out of money owed until it becomes an invoice with its own number', async () => {
    state.rows.business_invoices = [{ ...state.rows.business_invoices[0], invoice_number: 'Q-1007', status: 'draft', due_date: null, amount: 300, notes: quoteNotes(true) }];
    expect(block((await call('collect')).json.screen, 'headline')[0].value).toBe('0.000 د.ك');
    expect(block((await call('invoice', { query: `?id=${id}` })).json.screen, 'buttons')[0].items[0].link).toEqual({ page: 'quote', params: { id } });
    expect(block((await call('quote', { query: `?id=${id}` })).json.screen, 'headline')[0]).toMatchObject({ value: '300.000 د.ك', share: 0.67 });
    await call('quote', { query: `?id=${id}`, body: { action: 'convert', id } });
    expect(writes()[0].values).toMatchObject({ invoice_number: '1001', due_date: addDays(kuwaitDay(), 14), notes: '• Site × 1 × 300' });
    expect(nextInvoiceNumber(['Q-5000', 'INV-1042'])).toBe('1043');
  });
});
