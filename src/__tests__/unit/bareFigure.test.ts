import { describe, expect, it } from 'vitest';
import { isBareFigure } from '@/lib/bareFigure';

describe('bare figures keep their own reading direction', () => {
  it.each(['-1.30%', '+12.5%', '\u22120.4%', '$3,556.20', '-$12', '$-12.50', 'KWD 12.500', '12.500 KWD', '24,850', '1.2M', ' +3 '])(
    'marks %s',
    (value) => expect(isBareFigure(value)).toBe(true),
  );

  it.each(['', null, undefined, 'غير متوفر', '5 دقائق', '12.500 د.ك', '10 - 20', '2026-12-30', '4:56', 'AAPL', 'S&P 500', '1'.repeat(60)])(
    'leaves %s alone',
    (value) => expect(isBareFigure(value)).toBe(false),
  );
});
