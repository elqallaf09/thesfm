import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import symbols from '@/data/market-symbols/boursa-kuwait.json';
import { analyzeExpectedImpact } from '@/lib/market-news/processing';
import type { NormalizedNewsItem } from '@/lib/market-news/types';

it('leaves an official notice without a recognised event unrated', () => {
  const notice = { title: 'Daily NAV of the fund', summary: '', sentiment: 'unknown', isOfficial: true, importanceScore: 82 } as NormalizedNewsItem;
  expect(analyzeExpectedImpact({ ...notice, eventType: 'unknown' })).toMatchObject({ expectedImpact: 'unknown', impactReason: 'insufficient_evidence' });
  expect(analyzeExpectedImpact({ ...notice, eventType: 'earnings_results' }).expectedImpact).toBe('high');
});

it('never compares a price with the close before a two-day window', () => {
  for (const file of ['src/lib/market/fetchYahooQuote.ts', 'src/lib/markets/marketMovers.ts']) {
    expect(readFileSync(file, 'utf8')).not.toContain('range=2d');
  }
});

it('shows Boursa Kuwait companies by their Arabic names', () => {
  const missing = symbols.filter(row => !/[\u0600-\u06ff]/.test(row.company_name_ar ?? '')).map(row => row.symbol);
  // These three changed their names and have no confirmed Arabic one yet.
  expect(missing).toEqual(['DIGITUS', 'MADAR', 'VALMORE']);
});
