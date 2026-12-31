import sharp from 'sharp';
import { APPROVED_LOGO_HOSTS, resolveAssetLogoUrl } from '@/lib/assetVisuals';
import { tvListingMark } from '@/lib/markets-tv/assetMarks';
import { rateLimitRequest } from '@/lib/server/rateLimiter';

export const runtime = 'nodejs';
const MAX_BYTES = 1_000_000;
const TRADINGVIEW = 's3-symbol-logo.tradingview.com';
const missing = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=86400' } });

/** Phones cannot draw SVG logos, so every verified logo is served as one small PNG. */
export async function GET(request: Request, context: { params: Promise<{ symbol: string }> }) {
  const limited = rateLimitRequest(request, { max: 240, prefix: 'mobile-logo' });
  if (limited) return limited;
  const symbol = (await context.params).symbol.toUpperCase();
  if (!/^[A-Z0-9.^=-]{1,24}$/.test(symbol)) return missing();
  const listing = symbol.endsWith('.KW') ? tvListingMark(symbol, 'XKUW') : /\.(DU|AE)$/.test(symbol) ? tvListingMark(symbol.slice(0, -3), 'DFM') : null;
  const source = listing?.urls[0] ?? resolveAssetLogoUrl({ symbol, providerSymbol: symbol });
  if (!source) return missing();
  const url = new URL(source, request.url), local = source.startsWith('/');
  if (!local && (url.protocol !== 'https:' || (!APPROVED_LOGO_HOSTS.has(url.hostname) && url.hostname !== TRADINGVIEW))) return missing();
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(6000), next: { revalidate: 604_800 } });
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) return missing();
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length === 0 || bytes.length > MAX_BYTES) return missing();
    const image = await sharp(bytes, { density: 192, limitInputPixels: 16_000_000 }).resize(160, 160, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
    return new Response(new Uint8Array(image), { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800', 'X-Content-Type-Options': 'nosniff' } });
  } catch { return missing(); }
}
