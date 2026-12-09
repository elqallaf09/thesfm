import { describe, expect, it } from 'vitest';
import { emptyNewsMovers, newsMoversPath, parseNewsMovers, emptyNewsMoverText, rankNewsMovers } from '../../lib/markets-tv/newsMovers';
import { tvCompanyLogoFile } from '../../lib/markets-tv/assetMarks';
import { TV_NEWS_TOPICS } from '../../lib/markets-tv/newsReceiver';
import { tvPackagedOrigin } from '../../lib/markets-tv/cors';

import type { SpecialQuote } from '../../lib/market-news/specialQuotes';
import { sampleNewsDirectory } from '../../lib/server/markets-tv/newsMoverSample';
import { verifiedGulfMover } from '../../lib/server/markets-tv/gulfNewsMovers';

const row = (symbol: string, changePercent: number, volume: number | null) => ({symbol,name:symbol,currency:'USD',price:10,changePercent,volume});
describe('TV scoped news movers', () => {
  it('ranks signed changes and caps the results at five', () => {
    const items = Array.from({length:8},(_,i)=>row('UP'+i,i+1,i+100));
    const data = rankNewsMovers([...items,row('LOSS',-10,8),row('FLAT',0,2)]);
    expect(data.gainers.map(r=>r.symbol)).toEqual(['UP7','UP6','UP5','UP4','UP3']);
    expect(data.losers.map(r=>r.symbol)).toEqual(['LOSS']);
    expect(data.mostTraded).toHaveLength(5);
  });
  it('distinguishes reported zero from missing volume and drops suspended/invalid quotes', () => {
    const data=rankNewsMovers([row('ZERO',1,0),row('UNKNOWN',2,null),row('BUSY',-1,20),{...row('STOP',99,99),suspended:true},{...row('BAD',99,99),price:0}]);
    expect(data.leastTraded.map(r=>r.symbol)).toEqual(['ZERO','BUSY']);
    expect(data.mostTraded.map(r=>r.symbol)).toEqual(['BUSY','ZERO']);
    expect(data.gainers.map(r=>r.symbol)).toEqual(['UNKNOWN','ZERO']);
  });
  it('keeps every news page scoped and refuses mismatched payloads', () => {
    for (const channel of [...TV_NEWS_TOPICS,'kuwait' as const]) {
      expect(new URL(newsMoversPath(channel),'https://tv.invalid').searchParams.get('channel')).toBe(channel);
    }
    expect(parseNewsMovers({channel:'technology',lists:emptyNewsMovers()},'kuwait')).toBeNull();
    expect(parseNewsMovers({channel:'kuwait',lists:emptyNewsMovers()},'kuwait')?.lists).toEqual(emptyNewsMovers());
  });
  it('uses headline symbols only for event categories', () => {
    const ticker='/api/tv/snapshot?symbols=AAPL%2CMSFT';
    expect(new URL(newsMoversPath('earningsNews',ticker),'https://tv.invalid').searchParams.get('symbols')).toBe('AAPL,MSFT');
    expect(new URL(newsMoversPath('kuwait',ticker),'https://tv.invalid').searchParams.has('symbols')).toBe(false);
  });
  it('permits packaged read access without allowing writes', () => {
    const url='https://www.the-sfm.com/api/tv/news-movers?channel=kuwait';
    expect(tvPackagedOrigin(new Request(url,{headers:{origin:'null'}}))).toBe(true);
    expect(tvPackagedOrigin(new Request(url,{method:'POST',headers:{origin:'null'}}))).toBe(false);
  });
});

it('keeps Kuwait volume in shares and only converts a verified fils price', () => {
  const now = Date.parse('2026-11-26T12:00:00Z');
  const listing = { symbol: 'NBK.KW', name: 'National Bank of Kuwait', region: 'BOURSA_KUWAIT', currency: 'KWD' };
  const quote: SpecialQuote = { symbol: 'NBK.KW', available: true, price: 1005, assetType: 'EQUITY', currency: 'KWF',
    exchange: 'KUW', asOf: new Date(now).toISOString(), volume: 3500, change: 5, changePercent: 0.5, delayed: true, source: 'Yahoo Finance' };
  expect(verifiedGulfMover(listing, quote, now)).toMatchObject({ price: 1.005, currency: 'KWD', volume: 3500 });
  expect(verifiedGulfMover(listing, { ...quote, price: 1.005, currency: 'KWD' }, now)?.price).toBe(1.005);
  expect(verifiedGulfMover(listing, { ...quote, exchange: 'NMS' }, now)).toBeNull();
  expect(verifiedGulfMover(listing, { ...quote, symbol: 'KFH.KW' }, now)).toBeNull();
  expect(verifiedGulfMover(listing, quote, now + 5 * 86_400_000)).toBeNull();
});

it('uses the bundled company mark only for a matching listing in the web and native receivers', () => {
  expect(tvCompanyLogoFile('NVDA', 'NMS')).toBe('nvda.png');
  expect(tvCompanyLogoFile('ASML.AS', 'TD_XAMS')).toBe('asml.as.png');
  expect(tvCompanyLogoFile('NVDA', 'BOURSA_KUWAIT')).toBeNull();
  expect(tvCompanyLogoFile('ASML.AS', 'XNAS')).toBeNull();
  expect(tvCompanyLogoFile('NVDA', null)).toBeNull();
  expect(tvCompanyLogoFile('__proto__', 'XNAS')).toBeNull();
});

it('keeps a bounded world sample with verified venues, both ticker spellings and directory companies', () => {
  const anchor = sampleNewsDirectory([], 'world');
  expect(anchor).toHaveLength(6);
  const directory = Array.from({length: 20}, (_, i) => ({
    symbol: 'US' + i, name: 'US company ' + i, currency: 'USD', country: 'US', region: 'US', assetType: 'stock' as const,
  }));
  const dutch = anchor.find(asset => asset.symbol === 'ASML.AS')!;
  const world = sampleNewsDirectory([dutch, { ...dutch, symbol: 'ASML' }, ...directory], 'world');
  expect(world).toHaveLength(12);
  expect(world.slice(0, 6)).toEqual(anchor);
  expect(world.slice(6)).toEqual(directory.slice(0, 6));
  expect(sampleNewsDirectory([], 'asia')).toEqual([]);
});

it('distinguishes verified direction from missing changes, loading and fetch failures', () => {
  const ranked = (change: number | null) => ({ channel: 'healthcareNews' as const,
    lists: rankNewsMovers([{ ...row('PFE', 1, 100), changePercent: change }]), source: 'test', updatedAt: null });
  expect(emptyNewsMoverText('en', 'losers', ranked(1), false, false)).toBe('No declines recorded in the available sample');
  expect(emptyNewsMoverText('en', 'gainers', ranked(-1), false, false)).toBe('No gains recorded in the available sample');
  expect(emptyNewsMoverText('ar', 'losers', ranked(0), false, false)).toBe('لم يُرصد انخفاض ضمن العينة المتاحة');
  expect(emptyNewsMoverText('en', 'losers', ranked(null), false, false)).toBe('No verified data');
  expect(emptyNewsMoverText('en', 'losers', null, true, false)).toBe('Updating market movers');
  expect(emptyNewsMoverText('en', 'losers', ranked(1), false, true)).toBe('No verified data');
});
