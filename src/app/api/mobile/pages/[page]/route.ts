import { handleMobilePage } from '@/lib/server/mobilePages';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function handle(request: Request, context: { params: Promise<{ page: string }> }) {
  return handleMobilePage(request, (await context.params).page);
}
export const GET = handle;
export const POST = handle;
