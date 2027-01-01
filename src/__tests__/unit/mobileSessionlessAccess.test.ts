import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { middleware } from '@/middleware';

const key = `sfm_${'a'.repeat(43)}`;
const status = async (path: string, method = 'GET', authorization?: string) =>
  (await middleware(new NextRequest(`https://www.the-sfm.com${path}`, { method, headers: authorization ? { authorization } : {} }))).status;

describe('phone addresses that carry no account session', () => {
  it('lets logos and a widget key through to their own checks', async () => {
    expect(await status('/api/mobile/logo/KFH.KW')).toBe(200);
    expect(await status('/api/mobile/widget', 'GET', `Bearer ${key}`)).toBe(200);
    expect(await status('/api/mobile/widget', 'DELETE', `Bearer ${key}`)).toBe(200);
  });

  it('still stops everything else', async () => {
    expect(await status('/api/mobile/widget')).toBe(401);
    expect(await status('/api/mobile/widget', 'POST')).toBe(401);
    expect(await status('/api/mobile/pages/portfolio')).toBe(401);
    expect(await status('/api/mobile/logo/KFH.KW', 'POST')).toBe(401);
    expect(await status('/api/mobile/logos')).toBe(401);
  });
});
