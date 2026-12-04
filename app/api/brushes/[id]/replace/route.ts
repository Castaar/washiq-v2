import { NextRequest, NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db/mongoose';
import { Brush } from '@/lib/models';
import { getSessionFromRequest } from '@/lib/session';
import { currentTellerstand as liveCounter } from '@/lib/live-counter';

// POST /api/brushes/[id]/replace — log that new textile was mounted on this
// brush today. Any logged-in user (e.g. a technician doing the physical
// work), not owner-only.
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getSessionFromRequest(req);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await params;
  await dbConnect();

  const brush = await Brush.findById(id).lean();
  if (!brush) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const currentTellerstand = await liveCounter(String(brush.site_id));

  const now = new Date();
  await Brush.findByIdAndUpdate(id, {
    $set: { washes_at_last_replacement: currentTellerstand, last_replaced_at: now },
  });

  return NextResponse.json({
    ok: true,
    washesAtLastReplacement: currentTellerstand,
    lastReplacedAt: now.toISOString(),
  });
}
