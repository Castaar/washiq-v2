import { NextRequest, NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db/mongoose';
import { Brush } from '@/lib/models';
import { parseTextileDay, sameBrushType } from '@/lib/brushes';
import { canManageSite } from '@/lib/permissions';
import { getSessionFromRequest } from '@/lib/session';

const MAX_LIFETIME = 5_000_000;

// PATCH /api/brushes/[id] — { label }, { lifetime } (washes until replacement, null to clear) and/or
// { textileDate } ("YYYY-MM-DD", null when unknown; leaves the wash count alone), owner/developer only. The lifetime goes for every brush of the same sort here.
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getSessionFromRequest(req);
  if (!session || (session.role !== 'owner' && session.role !== 'developer')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { id } = await params;
  const body = await req.json() as { label?: string; lifetime?: number | null; textileDate?: string | null };

  await dbConnect();
  const brush = await Brush.findById(id).select('site_id category').lean();
  if (!brush) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!canManageSite(session, String(brush.site_id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const textileDate = body.textileDate ? parseTextileDay(body.textileDate) : null;
  if (textileDate === undefined) return NextResponse.json({ error: 'Ongeldige datum' }, { status: 400 });

  if (body.lifetime !== undefined) {
    const { lifetime } = body;
    if (lifetime !== null && (!Number.isInteger(lifetime) || lifetime < 1 || lifetime > MAX_LIFETIME)) {
      return NextResponse.json({ error: 'Ongeldig aantal wasbeurten' }, { status: 400 });
    }
    await Brush.updateMany({ site_id: brush.site_id, category: { $in: sameBrushType(brush.category as string) } }, { $set: { lifetime_washes: lifetime } });
  }

  const update: Record<string, string | Date | null> = {};
  if (typeof body.label === 'string' && body.label.trim()) update.label = body.label.trim();
  if (body.textileDate !== undefined) update.last_replaced_at = textileDate;

  await Brush.findByIdAndUpdate(id, { $set: update });
  return NextResponse.json({ ok: true, ...(body.textileDate !== undefined && { lastReplacedAt: textileDate?.toISOString() ?? null }) });
}

// DELETE /api/brushes/[id] — owner/developer only
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getSessionFromRequest(req);
  if (!session || (session.role !== 'owner' && session.role !== 'developer')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { id } = await params;
  await dbConnect();
  const brush = await Brush.findById(id).select('site_id category').lean();
  if (!brush) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!canManageSite(session, String(brush.site_id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  await Brush.findByIdAndDelete(id);
  return NextResponse.json({ ok: true });
}
