import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ access: null as unknown, count: 50 }));
vi.mock('@/lib/server/integrationAccess', () => ({ integrationAccess: async () => state.access }));
vi.mock('@/lib/server/portfolioValue', () => ({
  HOLDING_COLUMNS: 'id',
  valuePortfolio: async () => ({
    currency: 'KWD', value: 100, dayChange: 1, dayPercent: 1,
    holdings: [{ symbol: 'LAND', name: 'Land', value: 50, dayPercent: null }, ...Array.from({ length: state.count }, (_, index) => ({ symbol: `S${index}`, name: `Stock ${index}`, value: 1, dayPercent: index % 2 ? 1 : -1 }))],
  }),
}));

import { GET } from '@/app/api/mobile/widget/route';

const query = { select: () => query, eq: () => query, order: () => query, limit: async () => ({ data: [], error: null }) };
const holdings = async (search: string) => (await (await GET(new Request(`https://example.com/api/mobile/widget${search}`))).json()).holdings as Array<{ symbol: string }>;

describe('portfolio widget endpoint', () => {
  beforeEach(() => { state.access = { userId: 'u', db: { from: () => query } }; });

  it('gives the phone widget six moving holdings and the watch all of them, up to forty', async () => {
    expect(await holdings('?lang=ar')).toHaveLength(6);
    expect(await holdings('?lang=ar&holdings=9999')).toHaveLength(6);
    const all = await holdings('?lang=ar&holdings=all');
    expect(all).toHaveLength(40);
    expect(all.some(item => item.symbol === 'LAND')).toBe(false);
  });
  it('answers nothing without a key', async () => {
    state.access = null;
    expect((await GET(new Request('https://example.com/api/mobile/widget?holdings=all'))).status).toBe(401);
  });
});
