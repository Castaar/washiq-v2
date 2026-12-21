import { NextRequest, NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db/mongoose';
import { StockDelivery } from '@/lib/models';
import { getSessionFromRequest } from '@/lib/session';
import { canAccessSite } from '@/lib/permissions';
import { storePhotos } from '@/lib/photos';

// POST /api/stock/delivery-note — a delivery note (photos, supplier) and/or a "diverse"
// delivery as free text (e.g. "5 dozen doekjes geleverd"); neither changes the stock.
export async function POST(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json() as { siteId?: string; text?: string; supplier?: string; photos?: unknown };
  const text = (body.text ?? '').trim().slice(0, 500);
  const photos = (Array.isArray(body.photos) ? body.photos : []).filter((p): p is string => typeof p === 'string' && p.startsWith('data:')).slice(0, 5);
  if (!body.siteId || (!text && photos.length === 0)) {
    return NextResponse.json({ error: 'siteId and text or photos required' }, { status: 400 });
  }
  if (!canAccessSite(session, body.siteId)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  await dbConnect();
  const stored = await storePhotos(photos, body.siteId, 'zendnota');
  if (!text && stored.length === 0) return NextResponse.json({ error: 'Ongeldige foto' }, { status: 400 });

  const doc = await StockDelivery.create({
    site_id: body.siteId,
    chemical_id: null,
    quantity: 0,
    unit_price: 0,
    note: text,
    supplier: (body.supplier ?? '').trim().slice(0, 120),
    photos: stored,
    delivered_at: new Date(),
    logged_by: session.userId,
    logged_by_name: session.name,
  });

  return NextResponse.json({
    id: doc._id.toString(),
    note: doc.note,
    deliveredAt: (doc.delivered_at as Date).toISOString(),
    loggedByName: doc.logged_by_name,
  }, { status: 201 });
}
