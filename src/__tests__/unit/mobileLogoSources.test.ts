import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { logoSources } from '@/lib/server/mobileLogoSources';

describe('logos for the phone apps', () => {
  it('keeps a second source for stocks whose first one refuses servers', () => {
    expect(logoSources('AMD').at(-1)).toBe('https://financialmodelingprep.com/image-stock/AMD.png');
    expect(logoSources('NVDA')[0]).toBe('/markets-tv/assets/nvda.png');
  });
  it('uses files on this site for coins', () => {
    for (const coin of ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE', 'ADA', 'TRX', 'LINK', 'AVAX', 'DOT', 'LTC', 'BCH', 'XLM', 'ATOM', 'UNI', 'ETC']) {
      const [file] = logoSources(`${coin}-USD`);
      expect(existsSync(resolve(process.cwd(), 'public', file.slice(1))), coin).toBe(true);
    }
  });
  it('looks up Saudi listings by their full symbol and never guesses from a bare number', () => {
    expect(logoSources('2222.SR')).toEqual(['https://financialmodelingprep.com/image-stock/2222.SR.png']);
    expect(logoSources('2222')).toEqual([]);
    expect(logoSources('EURUSD=X')).toEqual([]);
  });
});
