import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { GET } from '@/app/auth/app/route';

const open = (query: string) => GET(new NextRequest(`https://www.the-sfm.com/auth/app${query}`)).headers.get('location');

describe('phone sign-in return', () => {
  it('forwards only a one-time code to the app', () => {
    expect(open('?code=9aa3fc90-8787-4799-979c-d7812428df5f&next=https://evil.example')).toBe('thesfm://auth/callback?code=9aa3fc90-8787-4799-979c-d7812428df5f#');
    expect(open('?error=access_denied&error_description=x')).toBe('thesfm://auth/callback?error=provider#');
  });
  it('never forwards tokens or malformed codes', () => {
    expect(open('?access_token=secret')).toBe('https://www.the-sfm.com/login#');
    expect(open('?code=a%0d%0ab')).toBe('https://www.the-sfm.com/login#');
    expect(open('')).toBe('https://www.the-sfm.com/login#');
  });
});
