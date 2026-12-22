import { NextRequest, NextResponse } from 'next/server';
import type { Types } from 'mongoose';
import { dbConnect } from '@/lib/db/mongoose';
import { Brush } from '@/lib/models';
import { getSessionFromRequest } from '@/lib/session';
import { canManageSite } from '@/lib/permissions';

// PUT /api/brushes/order — the order of the brushes in the tunnel, from entrance to exit.
// steps: brush ids per step; left and right of a pair stand in the same step. Owner/developer only.
export async function PUT(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session || (session.role !== 'owner' && session.role !== 'developer')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = (await req.json().catch(() => null)) as { siteId?: unknown; steps?: unknown } | null;
  const siteId = body?.siteId;
  const steps = body?.steps;
  if (typeof siteId !== 'string' || !Array.isArray(steps) || !steps.every((s) => Array.isArray(s) && s.every((id) => typeof id === 'string'))) {
    return NextResponse.json({ error: 'siteId and steps required' }, { status: 400 });
  }
  if (!canManageSite(session, siteId)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  await dbConnect();
  const known = new Set((await Brush.find({ site_id: siteId }).select('_id').lean()).map((b) => (b._id as Types.ObjectId).toString()));
  const places = (steps as string[][]).flatMap((ids, place) => ids.map((id) => ({ id, place })));
  if (places.length === 0 || new Set(places.map((p) => p.id)).size !== places.length || places.some((p) => !known.has(p.id))) {
    return NextResponse.json({ error: 'Unknown brush' }, { status: 400 });
  }

  await Brush.bulkWrite(places.map(({ id, place }) => ({
    updateOne: { filter: { _id: id, site_id: siteId }, update: { $set: { tunnel_place: place } } },
  })));
  return NextResponse.json({ ok: true });
}
