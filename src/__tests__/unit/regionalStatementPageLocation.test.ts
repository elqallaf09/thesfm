import { describe, expect, it } from 'vitest';
import { statementPageSelection } from '@/lib/sharia-research/pdfFinancialEvidence';

// Synthetic page texts shaped like a long Gulf annual report: the cover carries
// the issuer's legal name, the auditor report and the consolidated statements
// sit far past the leading window, and the contents page names the same
// statement inline. Never production financial data.
const balanceSheet = 'Kuwait Finance House\nCONSOLIDATED STATEMENT OF FINANCIAL POSITION\nAs at 31 December 2025\n';
const income = 'CONSOLIDATED STATEMENT OF INCOME\nYear ended 31 December 2025\n';

describe('statement page location in a repaginated annual report', () => {
  it('keeps identity pages and every located statement with its neighbours', () => {
    const texts = new Map([[1, 'Kuwait Finance House Annual Report 2025'], [2, 'Chairman statement'],
      [140, 'INDEPENDENT AUDITORS REPORT'], [141, balanceSheet], [142, 'Total assets 1,000'], [143, income]]);
    expect(statementPageSelection(texts, [1, 2])).toEqual([1, 2, 140, 141, 142, 143]);
  });
  it('reports nothing for a contents row or a document without any statement heading', () => {
    expect(statementPageSelection(new Map([[3, 'CONSOLIDATED STATEMENT OF FINANCIAL POSITION .......... 141']]), [3])).toEqual([]);
    expect(statementPageSelection(new Map([[1, 'Kuwait Finance House'], [9, 'Notes to the consolidated financial statements']]), [1])).toEqual([]);
  });
});
