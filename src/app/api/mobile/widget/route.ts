import { createHash } from 'node:crypto';
import { NextRequest } from 'next/server';
import { POST as changeKeys } from '@/app/api/integrations/keys/route';
import { integrationAccess } from '@/lib/server/integrationAccess';
import { mobileAccess, mobileResponse } from '@/lib/server/mobileAccess';
import { change, money, toneOf, type PageLang } from '@/lib/server/mobilePages/context';
import { HOLDING_COLUMNS, valuePortfolio, type HoldingRow } from '@/lib/server/portfolioValue';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const unauthorized = () => mobileResponse({ ok: false, code: 'UNAUTHORIZED' }, 401);

/** The signed-in app asks for a key that can only read the portfolio, for the home screen widget. */
export async function POST(request: Request) {
  const access = await mobileAccess(request);
  if (access.response) return access.response;
  const response = await changeKeys(new NextRequest(new URL('/api/integrations/keys', request.url), {
    method: 'POST', headers: { authorization: request.headers.get('authorization') ?? '', 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'create', label: 'ودجت الآيفون', scopes: ['portfolio:read'], days: 90 }),
  }));
  const body = await response.json().catch(() => null) as { token?: string } | null;
  return response.ok && body?.token ? mobileResponse({ ok: true, key: body.token, days: 90 }) : mobileResponse({ ok: false, code: 'KEY_UNAVAILABLE' }, response.ok ? 503 : response.status);
}

export async function GET(request: Request) {
  const access = await integrationAccess(request, 'portfolio:read');
  if (!access) return unauthorized();
  const { searchParams } = new URL(request.url), requested = searchParams.get('lang'), lang: PageLang = requested === 'en' || requested === 'fr' ? requested : 'ar';
  const { data, error } = await access.db.from('investment_items').select(HOLDING_COLUMNS).eq('user_id', access.userId).order('created_at', { ascending: false }).limit(300);
  if (error) return mobileResponse({ ok: false, code: 'LOAD_UNAVAILABLE' }, 503);
  const portfolio = await valuePortfolio((data ?? []) as unknown as HoldingRow[]), { currency } = portfolio;
  const direction = (value: number | null) => value === null ? null : toneOf(value) === 'rise' ? 'up' : toneOf(value) === 'fall' ? 'down' : 'flat';
  // Only holdings with a price move belong in a widget about movement. The watch app scrolls, so it asks for all of them.
  const moving = portfolio.holdings.filter(item => item.dayPercent !== null && item.value !== null).slice(0, searchParams.get('holdings') === 'all' ? 40 : 6);
  return mobileResponse({
    ok: true, value: money(portfolio.value, currency, lang), direction: direction(portfolio.dayChange),
    change: portfolio.dayChange === null ? null : `${portfolio.dayChange > 0 ? '+' : ''}${money(portfolio.dayChange, currency, lang)}`,
    changePercent: portfolio.dayPercent === null ? null : change(portfolio.dayPercent, lang, 2),
    holdings: moving.map(item => ({ symbol: item.symbol ?? item.name, name: item.name, value: money(item.value!, currency, lang), percent: change(item.dayPercent!, lang, 2), direction: direction(item.dayPercent) })),
    updatedAt: new Date().toISOString(),
  });
}

/** Signing out of the app ends its widget key as well. */
export async function DELETE(request: Request) {
  const access = await integrationAccess(request, 'portfolio:read');
  if (!access) return unauthorized();
  const hash = createHash('sha256').update(request.headers.get('authorization')!.replace(/^Bearer\s+/i, '')).digest('hex');
  const { error } = await access.db.from('sfm_integration_keys').update({ revoked_at: new Date().toISOString() }).eq('token_hash', hash).eq('user_id', access.userId);
  return mobileResponse({ ok: !error }, error ? 503 : 200);
}
