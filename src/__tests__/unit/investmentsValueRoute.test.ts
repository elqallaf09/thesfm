import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ user: null as { id: string } | null, filters: [] as Array<[string, unknown]>, error: null as unknown, allowed: true }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/rateLimiter', () => ({ checkRateLimitWithMetadata: () => ({ allowed: state.allowed }) }));
vi.mock('@/lib/server/adminAccess', () => ({
  getCurrentUserFromRequest: async () => state.user,
  createServerSupabaseAdmin: () => ({ from: () => {
    const query: Record<string, unknown> = {};
    for (const name of ['select', 'order']) query[name] = () => query;
    query.eq = (key: string, value: unknown) => { state.filters.push([key, value]); return query; };
    query.limit = async () => ({ data: state.error ? null : [{ id: 'a' }], error: state.error });
    return query;
  } }),
}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('@/lib/server/portfolioValue', () => ({ holdingQuoteSymbol: () => null, HOLDING_COLUMNS: 'id', valuePortfolio: async () => ({ currency: 'KWD', value: 60, cost: 54, profit: 6, profitPercent: 11.1, holdings: [{ id: 'a', value: 60, cost: 54, live: true, name: 'AMD', notes: 'private' }] }) }));

import { GET, POST } from '@/app/api/investments/value/route';

const call = async () => { const response = await GET(new NextRequest('https://sfm.example/api/investments/value')); return { status: response.status, cache: response.headers.get('cache-control'), body: await response.json() }; };

describe('live portfolio value for the website', () => {
  beforeEach(() => { state.user = { id: 'owner' }; state.filters = []; state.error = null; state.allowed = true; });
  it('answers only a signed-in reader, and reads only their holdings', async () => {
    expect(await call()).toMatchObject({ status: 200, cache: 'private, no-store', body: { portfolio: { currency: 'KWD', value: 60, holdings: { a: { value: 60, cost: 54, live: true } } } } });
    // Once for the holdings and once for the alert.
    expect(state.filters.filter(([key]) => key === 'user_id')).toEqual([['user_id', 'owner'], ['user_id', 'owner']]);
    state.user = null; state.filters = [];
    expect((await call()).status).toBe(401);
    expect(state.filters).toEqual([]);
  });
  it('says when it cannot answer instead of sending a zero', async () => {
    state.error = { code: 'X' };
    expect(await call()).toMatchObject({ status: 503, body: { ok: false } });
    state.allowed = false;
    expect((await call()).status).toBe(429);
  });
  it('takes an alert change only from this website', async () => {
    const send = (origin: string | null, body: unknown) => POST(new NextRequest('https://sfm.example/api/investments/value', { method: 'POST', headers: origin ? { origin } : {}, body: JSON.stringify(body) }));
    expect((await send('https://other.example', { alert: true })).status).toBe(403);
    expect((await send(null, { alert: true })).status).toBe(403);
    expect((await send('https://sfm.example', { alert: 'yes' })).status).toBe(400);
    state.user = null;
    expect((await send('https://sfm.example', { alert: true })).status).toBe(401);
  });
});
