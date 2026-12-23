import { NextRequest, NextResponse } from 'next/server';
import { get } from '@vercel/blob';
import { readQuoteLink } from '@/lib/quote-link';

const TYPES: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', heif: 'image/heif' };

// GET /api/offerte/[token] — a repair quote, through a signed link (lib/quote-link.ts)
export async function GET(_req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const pathname = await readQuoteLink((await params).token);
  if (!pathname) return new NextResponse('Deze link is verlopen. Open de offerte opnieuw in Glosiv.', { status: 403, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

  const result = await get(pathname, { access: 'private' }).catch(() => null);
  if (!result || result.statusCode !== 200 || !result.stream) return new NextResponse('Not found', { status: 404 });
  return new NextResponse(result.stream, {
    headers: {
      'Content-Type': TYPES[pathname.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream',
      'Content-Disposition': 'inline',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'no-referrer',
    },
  });
}
