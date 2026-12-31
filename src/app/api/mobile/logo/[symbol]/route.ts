import sharp from 'sharp';
import { APPROVED_LOGO_HOSTS } from '@/lib/assetVisuals';
import { logoSources } from '@/lib/server/mobileLogoSources';
import { rateLimitRequest } from '@/lib/server/rateLimiter';

export const runtime = 'nodejs';
const MAX_BYTES = 1_000_000;
const TRADINGVIEW = 's3-symbol-logo.tradingview.com';
const missing = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=86400' } });

async function picture(url: URL, local: boolean): Promise<Buffer | null> {
  if (!local && (url.protocol !== 'https:' || (!APPROVED_LOGO_HOSTS.has(url.hostname) && url.hostname !== TRADINGVIEW))) return null;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(6000), next: { revalidate: 604_800 } });
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length === 0 || bytes.length > MAX_BYTES) return null;
    return await sharp(bytes, { density: 192, limitInputPixels: 16_000_000 }).resize(160, 160, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  } catch { return null; }
}

/** Phones cannot draw SVG logos, so every verified logo is served as one small PNG. */
export async function GET(request: Request, context: { params: Promise<{ symbol: string }> }) {
  const limited = rateLimitRequest(request, { max: 240, prefix: 'mobile-logo' });
  if (limited) return limited;
  const symbol = (await context.params).symbol.toUpperCase();
  if (!/^[A-Z0-9.^=-]{1,24}$/.test(symbol)) return missing();
  for (const source of logoSources(symbol)) {
    const image = await picture(new URL(source, request.url), source.startsWith('/'));
    if (image) return new Response(new Uint8Array(image), { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800', 'X-Content-Type-Options': 'nosniff' } });
  }
  return missing();
}
