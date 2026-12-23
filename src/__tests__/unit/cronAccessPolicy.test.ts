import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isCronApiPath, isCronAuthorized } from '@/lib/auth/accessPolicy';

describe('cron API allowlist', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('keeps each configured Vercel job on an exact allowed GET route', () => {
    const config = JSON.parse(readFileSync(resolve('vercel.json'), 'utf8')) as {
      crons: Array<{ path: string; schedule: string }>;
    };
    expect(config.crons.length).toBeGreaterThan(0);
    expect(new Set(config.crons.map(job => job.path)).size).toBe(config.crons.length);
    for (const job of config.crons) {
      expect(isCronApiPath(job.path), job.path).toBe(true);
      expect(isCronApiPath(`${job.path}/unexpected`), job.path).toBe(false);
      const route = readFileSync(resolve('src/app', `.${job.path}/route.ts`), 'utf8');
      expect(route, job.path).toMatch(/export\s+async\s+function\s+GET\s*\(/);
    }
  });

  it('requires the configured secret in an authorization header, not repeated query parameters', () => {
    vi.stubEnv('CRON_SECRET', 'unit-test-secret');
    const url = 'https://www.the-sfm.com/api/tv/collect?secret=wrong&secret=unit-test-secret';
    expect(isCronAuthorized(new Request(url))).toBe(false);
    expect(isCronAuthorized(new Request(url, { headers: { Authorization: 'Bearer wrong' } }))).toBe(false);
    expect(isCronAuthorized(new Request(url, { headers: { Authorization: 'Bearer unit-test-secret' } }))).toBe(true);
    vi.stubEnv('CRON_SECRET', '');
    expect(isCronAuthorized(new Request(url, { headers: { Authorization: 'Bearer unit-test-secret' } }))).toBe(false);
  });

  it('allows only exact state-changing cron routes', () => {
    expect(isCronApiPath('/api/debts/generate-monthly-expenses')).toBe(true);
    expect(isCronApiPath('/api/market/signals/refresh')).toBe(true);
    expect(isCronApiPath('/api/intelligence/outcomes/evaluate')).toBe(true);
    expect(isCronApiPath('/api/thesfm-trader/scanner/run')).toBe(true);
    expect(isCronApiPath('/api/thesfm-trader/status')).toBe(false);
    expect(isCronApiPath('/api/admin')).toBe(false);
  });
});
