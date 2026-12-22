import { NextRequest, NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db/mongoose';
import { Brush } from '@/lib/models';
import { getSessionFromRequest } from '@/lib/session';
import type { Types } from 'mongoose';
import { brushCategoryInfo, parseTextileDay, sameBrushType } from '@/lib/brushes';
import { canManageSite } from '@/lib/permissions';

// GET /api/brushes?siteId=xxx — list all brushes for a site, all roles
export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const siteId = req.nextUrl.searchParams.get('siteId');
  if (!siteId) return NextResponse.json({ error: 'siteId required' }, { status: 400 });

  await dbConnect();
  const docs = await Brush.find({ site_id: siteId }).sort({ category: 1, order: 1 }).lean();

  return NextResponse.json(
    docs.map((d) => ({
      id: (d._id as Types.ObjectId).toString(),
      category: d.category,
      label: d.label,
      order: d.order,
      place: d.tunnel_place ?? null,
      washesAtLastReplacement: d.washes_at_last_replacement ?? 0,
      lifetime: d.lifetime_washes ?? null,
      lastReplacedAt: d.last_replaced_at ? (d.last_replaced_at as Date).toISOString() : null,
    })),
  );
}

// POST /api/brushes — add a new brush, owner/developer only
export async function POST(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session || (session.role !== 'owner' && session.role !== 'developer')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = await req.json() as {
    siteId: string;
    category: string;
    label: string;
    currentTellerstand?: number;
    alreadyUsed?: number;
    textileDate?: string;
  };
  if (!body.siteId || !body.category || !body.label?.trim()) {
    return NextResponse.json({ error: 'siteId, category and label required' }, { status: 400 });
  }

  if (!canManageSite(session, body.siteId)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const info = brushCategoryInfo(body.category);
  if (!info) return NextResponse.json({ error: 'Onbekende borstelsoort' }, { status: 400 });

  await dbConnect();

  const count = await Brush.countDocuments({ site_id: body.siteId, category: body.category });
  if (count >= info.max) {
    return NextResponse.json({ error: `Maximaal ${info.max} × ${info.label}` }, { status: 400 });
  }

  // A brand-new brush starts its wear count from today's tellerstand (0
  // washes done yet). If it's an already-used brush being registered for
  // the first time, "alreadyUsed" backdates that starting point so the
  // wear-since-replacement figure is correct from day one.
  const currentTellerstand = body.currentTellerstand ?? 0;
  const alreadyUsed = Math.max(0, body.alreadyUsed ?? 0);

  // Without a date a new brush got its textile today; for a used one we don't know
  const textileDate = body.textileDate ? parseTextileDay(body.textileDate) : alreadyUsed > 0 ? null : new Date();
  if (textileDate === undefined) return NextResponse.json({ error: 'Ongeldige datum' }, { status: 400 });

  const known = await Brush.findOne({ site_id: body.siteId, category: { $in: sameBrushType(body.category) }, lifetime_washes: { $gt: 0 } }).select('lifetime_washes').lean();
  const lifetime = (known?.lifetime_washes as number | undefined) ?? null;
  const doc = await Brush.create({
    site_id: body.siteId,
    category: body.category,
    label: body.label.trim(),
    order: count,
    washes_at_last_replacement: currentTellerstand - alreadyUsed,
    lifetime_washes: lifetime,
    last_replaced_at: textileDate,
  });

  return NextResponse.json({ id: (doc._id as Types.ObjectId).toString(), lifetime, lastReplacedAt: textileDate?.toISOString() ?? null }, { status: 201 });
}
