import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reviewFundEvidence } from '@/lib/market/shariahFundReview';
import { extractPdfText } from '@/lib/sharia-research/contentExtraction';
import { secureFetch } from '@/lib/sharia-research/secureFetch';

vi.mock('@/lib/sharia-research/secureFetch', () => ({ secureFetch: vi.fn() }));
vi.mock('@/lib/sharia-research/contentExtraction', () => ({ extractPdfText: vi.fn() }));

const voo = 'https://fund-docs.vanguard.com/F0968.pdf';
const vti = 'https://fund-docs.vanguard.com/F0970.pdf';
const retrievedAt = '2026-12-30T12:00:00.000Z';
const padding = 'Fund details. '.repeat(50);
const review = (symbol: string, signal = new AbortController().signal) => reviewFundEvidence(
  { symbol, name: symbol, exchange: 'NYSE Arca', country: 'US' }, {} as SupabaseClient, signal,
);

function documentResponse(url: string, content = '%PDF-1.7 synthetic') {
  const body = new TextEncoder().encode(content);
  vi.mocked(secureFetch).mockResolvedValue({
    requestedUrl: url, finalUrl: url, status: 200, retrievedAt, redirects: [], headers: {},
    body, contentType: 'application/pdf', contentLength: body.byteLength, fromCache: false,
  });
  return body;
}

describe('Vanguard official fund fact sheets', () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it.each([
    ['VOO', voo, 'Vanguard S&P 500 ETF | VOO 922908363'],
    ['VTI', vti, 'Vanguard Morningstar Total Stock Market ETF | VTI 922908769'],
    ['VTI', vti, 'Vanguard Total Stock Market ETF | VTI 922908769'],
  ])('verifies %s identity and hashes original bytes without making a holdings decision', async (symbol, url, title) => {
    const body = documentResponse(url);
    const sourceHash = createHash('sha256').update(body).digest('hex');
    vi.mocked(extractPdfText).mockImplementation(async bytes => {
      bytes.fill(0);
      return { text: title + ' ' + padding, pages: 2, title: null };
    });
    const result = await review(symbol);
    expect(secureFetch).toHaveBeenCalledWith(url, expect.objectContaining({
      acceptedContentTypes: ['application/pdf'], respectRobots: true, maxRedirects: 0, maxBytes: 4_000_000,
    }));
    expect(extractPdfText).toHaveBeenCalledWith(expect.any(Uint8Array), 4);
    expect(result.shariah_status).toBe('needs_review');
    expect(result.shariah_screening_data.sources).toEqual([
      expect.objectContaining({ url, retrievedAt, sourceHash, type: 'fund_profile', reportingPeriod: null }),
    ]);
    expect(result.shariah_screening_data.fundReview).toMatchObject({
      coverage: 'official_profile', reason: 'official_profile_verified_holdings_pending', officialUrl: url,
    });
    expect(result.shariah_screening_data.screeningRules.financial).toEqual([]);
  });

  it.each([
    [voo, 'Vanguard S&P 500 ETF | VTI 922908363'],
    [voo, 'Vanguard Total Stock Market ETF | VOO 922908363'],
    [voo, 'Vanguard S&P 500 ETF | VOO 922908769'],
    [vti, 'Vanguard S&P 500 ETF | VOO 922908363'],
    ['https://example.org/F0968.pdf', 'Vanguard S&P 500 ETF | VOO 922908363'],
  ])('rejects incorrect document or identity at %s with %s', async (url, title) => {
    documentResponse(url);
    vi.mocked(extractPdfText).mockResolvedValue({ text: title + ' ' + padding, pages: 2, title: null });
    const result = await review('VOO');
    expect(result.shariah_screening_data.sources).toEqual([]);
    expect(result.shariah_screening_data.fundReview.coverage).toBe('unavailable');
  });

  it('rejects HTML posing as a sheet before parsing', async () => {
    documentResponse(voo, '<html>Vanguard S&P 500 ETF | VOO 922908363</html>' + padding);
    const result = await review('VOO');
    expect(extractPdfText).not.toHaveBeenCalled();
    expect(result.shariah_screening_data.sources).toEqual([]);
    expect(result.shariah_screening_data.fundReview.profileError).toBe('fund_official_profile_invalid_pdf');
  });

  it('records no source after a parser failure', async () => {
    documentResponse(vti);
    vi.mocked(extractPdfText).mockRejectedValue(new Error('PDF_PAGE_LIMIT_EXCEEDED'));
    const result = await review('VTI');
    expect(result.shariah_screening_data.sources).toEqual([]);
    expect(result.shariah_screening_data.fundReview.reason).toBe('official_fund_profile_unavailable');
  });

  it('propagates cancellation during extraction', async () => {
    const controller = new AbortController();
    documentResponse(voo);
    vi.mocked(extractPdfText).mockImplementation(async () => {
      controller.abort();
      return { text: 'Vanguard S&P 500 ETF | VOO 922908363 ' + padding, pages: 2, title: null };
    });
    await expect(review('VOO', controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });
});
