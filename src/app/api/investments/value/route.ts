import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseAdmin, getCurrentUserFromRequest } from '@/lib/server/adminAccess';
import { sameOrigin } from '@/lib/server/markets-tv/http';
import { hasPortfolioAlert, setPortfolioAlert } from '@/lib/server/portfolioAlert';
import { doubtful, portfolioInsight, startComparison } from '@/lib/server/portfolioInsight';
import { HOLDING_COLUMNS, valuePortfolio, type HoldingRow } from '@/lib/server/portfolioValue';
import { alertWords, comparisonWords, concentrationWords, noteWords } from '@/lib/server/portfolioWords';
import { checkRateLimitWithMetadata } from '@/lib/server/rateLimiter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'cache-control': 'private, no-store' } });
const language = (value: string | null) => value === 'en' || value === 'fr' ? value : 'ar';

async function owned(request: NextRequest) {
  const user = await getCurrentUserFromRequest(request).catch(() => null);
  if (!user) return { stop: reply({ ok: false, code: 'UNAUTHENTICATED' }, 401) };
  if (!checkRateLimitWithMetadata(`user:${user.id}`, { max: 30, windowMs: 60_000, prefix: 'investment-value' }).allowed) return { stop: reply({ ok: false, code: 'RATE_LIMITED' }, 429) };
  const db = createServerSupabaseAdmin();
  if (!db) return { stop: reply({ ok: false, code: 'LOAD_UNAVAILABLE' }, 503) };
  const { data, error } = await db.from('investment_items').select(HOLDING_COLUMNS).eq('user_id', user.id).order('created_at', { ascending: false }).limit(300);
  if (error) return { stop: reply({ ok: false, code: 'LOAD_UNAVAILABLE' }, 503) };
  return { db: db as never, userId: user.id, rows: (data ?? []) as unknown as HoldingRow[] };
}

/** The signed-in owner's holdings at today's prices, as the phone apps show them. `view=market` answers the slower comparison with the market. */
export async function GET(request: NextRequest) {
  const found = await owned(request);
  if (found.stop) return found.stop;
  const { rows } = found, { searchParams } = request.nextUrl, lang = language(searchParams.get('lang'));
  if (searchParams.get('view') === 'market') {
    const compare = startComparison(rows), comparison = await compare(await valuePortfolio(rows), 30_000);
    return reply({ ok: true, comparison: comparison && { ...comparison, words: comparisonWords(comparison.count, lang) } });
  }
  const [portfolio, alert] = await Promise.all([valuePortfolio(rows), hasPortfolioAlert(found.db, found.userId).catch(() => false)]);
  const { currency, value, cost, profit, profitPercent, holdings } = portfolio, insight = portfolioInsight(portfolio, rows);
  return reply({ ok: true, portfolio: {
    currency, value, cost, profit, profitPercent, checkedAt: new Date().toISOString(),
    holdings: Object.fromEntries(holdings.map(item => [item.id, { value: item.value, cost: item.cost, live: item.live, doubtful: doubtful(item) }])),
    warning: concentrationWords(insight, currency, lang), notes: insight.notes.map(note => ({ kind: note.kind, ...noteWords(note, lang) })),
    alert: { on: alert, possible: alert || holdings.some(item => item.live && item.quoteSymbol !== null && item.quantity !== null), ...alertWords(lang) },
  } });
}

/** Turns the alert on a fall of the whole portfolio on or off. */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return reply({ ok: false, code: 'FORBIDDEN' }, 403);
  const found = await owned(request);
  if (found.stop) return found.stop;
  const body = await request.json().catch(() => null) as { alert?: unknown } | null;
  if (typeof body?.alert !== 'boolean') return reply({ ok: false, code: 'INVALID_REQUEST' }, 400);
  const saved = await setPortfolioAlert(found.db, found.userId, body.alert ? (await valuePortfolio(found.rows)).holdings : null, language(request.nextUrl.searchParams.get('lang')));
  return saved ? reply({ ok: true, on: body.alert }) : reply({ ok: false, code: 'SAVE_UNAVAILABLE' }, 503);
}
