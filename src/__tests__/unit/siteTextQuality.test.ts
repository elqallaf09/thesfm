import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseAppDate } from '@/lib/locale';

const files = execSync("git ls-files 'src/**/*.ts' 'src/**/*.tsx' 'src/**/*.html' 'src/**/*.js'", { encoding: 'utf8' })
  .split('\n')
  .filter(file => file && !file.includes('__tests__'));

function offenders(pattern: RegExp) {
  return files.filter(file => pattern.test(readFileSync(file, 'utf8')));
}

describe('interface text quality', () => {
  it('has no text saved in the wrong encoding', () => {
    // `_text.ts` holds the runtime repair for old imported rows.
    expect(offenders(/Ã[©¨ªà§¢´»]|â€[™œ“”]|Ø[§©ª]|Ù[‡Š]/).filter(file => !file.endsWith('/_text.ts'))).toEqual([]);
  });

  it('spells savings and the product name one way', () => {
    expect(offenders(/إدخار/)).toEqual([]);
    expect(offenders(/اس اف ام/)).toEqual([]);
  });

  it('treats the epoch as a missing timestamp', () => {
    expect(parseAppDate(new Date(0).toISOString())).toBeNull();
    expect(parseAppDate('2026-12-30T00:00:00Z')).not.toBeNull();
  });
});
