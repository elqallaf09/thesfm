import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseAdmin, getCurrentUserFromRequest } from '@/lib/server/adminAccess';
import { HOLDING_COLUMNS, valuePortfolio, type HoldingRow } from '@/lib/server/portfolioValue';
import { checkRateLimitWithMetadata } from '@/lib/server/rateLimiter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'cache-control': 'private, no-store' } });

/** The signed-in owner's holdings at today's prices, as the phone apps show them. */
export async function GET(request: NextRequest) {
  const user = await getCurrentUserFromRequest(request).catch(() => null);
  if (!user) return reply({ ok: false, code: 'UNAUTHENTICATED' }, 401);
  if (!checkRateLimitWithMetadata(`user:${user.id}`, { max: 30, windowMs: 60_000, prefix: 'investment-value' }).allowed) return reply({ ok: false, code: 'RATE_LIMITED' }, 429);
  const db = createServerSupabaseAdmin();
  if (!db) return reply({ ok: false, code: 'LOAD_UNAVAILABLE' }, 503);
  const { data, error } = await db.from('investment_items').select(HOLDING_COLUMNS).eq('user_id', user.id).order('created_at', { ascending: false }).limit(300);
  if (error) return reply({ ok: false, code: 'LOAD_UNAVAILABLE' }, 503);
  const { currency, value, cost, profit, profitPercent, holdings } = await valuePortfolio((data ?? []) as unknown as HoldingRow[]);
  return reply({ ok: true, portfolio: { currency, value, cost, profit, profitPercent, checkedAt: new Date().toISOString(), holdings: Object.fromEntries(holdings.map(item => [item.id, { value: item.value, cost: item.cost, live: item.live }])) } });
}
