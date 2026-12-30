import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reviewFundEvidence } from '@/lib/market/shariahFundReview';
import { secureFetch } from '@/lib/sharia-research/secureFetch';

vi.mock('@/lib/sharia-research/secureFetch', () => ({ secureFetch: vi.fn() }));

const voo = 'https://www.sec.gov/Archives/edgar/data/36405/000003640526000183/f44783d1.htm';
const vti = 'https://www.sec.gov/Archives/edgar/data/36405/000003640526000197/f44849d1.htm';
const retrievedAt = '2026-12-30T12:00:00.000Z';
const vooTitle = 'Vanguard S&amp;P 500 ETF';
const vooClass = 'Vanguard 500 Index Fund ETF Shares (VOO)';
const vtiClass = 'Vanguard Total Stock Market Index Fund ETF Shares (VTI)';
const review = (symbol: string) => reviewFundEvidence(
  { symbol, name: symbol, exchange: 'NYSE Arca', country: 'US' }, {} as SupabaseClient, new AbortController().signal,
);

function prospectus(url: string, title: string, shareClass: string, heading = 'Summary Prospectus') {
  const html = `<h1>${heading}</h1><p>${title}</p><b>${shareClass}</b><p>${'Fund details. '.repeat(50)}</p>`;
  const body = new TextEncoder().encode(html);
  vi.mocked(secureFetch).mockResolvedValue({
    requestedUrl: url, finalUrl: url, status: 200, retrievedAt, redirects: [], headers: {},
    body, contentType: 'text/html', contentLength: body.byteLength, fromCache: false,
  });
  return createHash('sha256').update(body).digest('hex');
}

describe('Vanguard issuer prospectuses on EDGAR', () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it.each([
    ['VOO', voo, vooTitle, vooClass],
    ['VOO', voo, 'Vanguard S&#38;P&nbsp;500 ETF', 'Vanguard 500 Index Fund <span>ETF Shares</span> (VOO)'],
    ['VTI', vti, 'Vanguard Total Stock Market ETF', vtiClass],
    ['VTI', vti, 'Vanguard Morningstar Total Stock Market ETF', vtiClass],
  ])('records %s identity with the original source hash and no holdings decision', async (symbol, url, title, shareClass) => {
    const sourceHash = prospectus(url, title, shareClass);
    const result = await review(symbol);
    expect(secureFetch).toHaveBeenCalledWith(url, expect.objectContaining({
      headers: { 'user-agent': expect.any(String) }, acceptedContentTypes: ['text/html'],
      respectRobots: true, maxRedirects: 0, maxBytes: 4_000_000,
    }));
    expect(result.shariah_status).toBe('needs_review');
    expect(result.shariah_screening_data.sources).toEqual([
      expect.objectContaining({ url, retrievedAt, sourceHash, type: 'fund_profile', reportingPeriod: null,
        title: expect.stringContaining('2026-04-28') }),
    ]);
    expect(result.shariah_screening_data.fundReview).toMatchObject({
      coverage: 'official_profile', reason: 'official_profile_verified_holdings_pending', officialUrl: url,
    });
    expect(result.shariah_screening_data.screeningRules.financial).toEqual([]);
  });

  it.each([
    [voo, vooTitle, 'Vanguard 500 Index Fund ETF Shares (VTI) see also VOO', 'Summary Prospectus'],
    [voo, vooTitle, vtiClass, 'Summary Prospectus'],
    [voo, 'Vanguard Value ETF', vooClass, 'Summary Prospectus'],
    [voo, vooTitle, vooClass, 'Unrelated document'],
    [voo, vooTitle, `<script>${vooClass}</script>`, 'Summary Prospectus'],
    [vti, vooTitle, vooClass, 'Summary Prospectus'],
    ['https://example.org/F.htm', vooTitle, vooClass, 'Summary Prospectus'],
  ])('rejects an incorrect filing or share class at %s with %s, %s, %s', async (url, title, shareClass, heading) => {
    prospectus(url, title, shareClass, heading);
    const result = await review('VOO');
    expect(result.shariah_screening_data.sources).toEqual([]);
    expect(result.shariah_screening_data.fundReview.coverage).toBe('unavailable');
    expect(result.shariah_status).toBe('needs_review');
  });

  it('records no evidence if the source is unavailable', async () => {
    vi.mocked(secureFetch).mockRejectedValue(new Error('Source returned HTTP 403.'));
    const result = await review('VTI');
    expect(result.shariah_screening_data.sources).toEqual([]);
    expect(result.shariah_screening_data.fundReview.reason).toBe('official_fund_profile_unavailable');
  });
});
