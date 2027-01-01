import { NextRequest, NextResponse } from 'next/server';

/**
 * Hands a Google sign-in started in a phone app back to that app. The code is
 * useless without the verifier, which never leaves the phone. Anything else,
 * including a token in the address fragment, is not forwarded: the `#` below
 * stops the browser from carrying a fragment along.
 */
export function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code');
  const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
  if (code && /^[A-Za-z0-9_-]{8,128}$/.test(code)) {
    return new NextResponse(null, { status: 302, headers: { ...headers, Location: `thesfm://auth/callback?code=${code}#` } });
  }
  if (request.nextUrl.searchParams.has('error')) {
    return new NextResponse(null, { status: 302, headers: { ...headers, Location: 'thesfm://auth/callback?error=provider#' } });
  }
  return new NextResponse(null, { status: 302, headers: { ...headers, Location: `${new URL('/login', request.url).toString()}#` } });
}
