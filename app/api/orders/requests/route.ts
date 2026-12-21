import { NextRequest, NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db/mongoose';
import { OrderItem, OrderRequest, Supplier, User, Site } from '@/lib/models';
import { getSessionFromRequest } from '@/lib/session';
import { sendPushToUser } from '@/lib/push';
import type { Types } from 'mongoose';
import { loadOrderRequests } from '@/lib/order-requests';

// GET /api/orders/requests?siteId=xxx — open + recent requests, for everyone
// working on that site (colleagues need to see what's already been ordered).
export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const siteId = req.nextUrl.searchParams.get('siteId');
  if (!siteId) return NextResponse.json({ error: 'siteId required' }, { status: 400 });
  if (session.role !== 'developer' && !session.siteIds.includes(siteId)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  await dbConnect();
  return NextResponse.json(await loadOrderRequests(siteId));
}

// POST /api/orders/requests — employee/owner/developer flags an item to (re)order
export async function POST(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json() as { siteId: string; itemId: string; details?: string };
  if (!body.siteId || !body.itemId) {
    return NextResponse.json({ error: 'siteId and itemId required' }, { status: 400 });
  }

  await dbConnect();
  const item = await OrderItem.findById(body.itemId);
  if (!item) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  // The product's usual supplier, can still be changed on the order
  const supplier = item.supplier_id ? await Supplier.findById(item.supplier_id).select('name').lean() : null;
  const doc = await OrderRequest.create({
    site_id: body.siteId,
    item_id: item._id,
    item_name: item.name,
    details: body.details?.trim() ?? '',
    supplier: (supplier?.name as string | undefined) ?? '',
    requested_by: session.userId,
    requested_by_name: session.name,
    status: 'aangevraagd',
  });

  const [siteDoc, notifyUsers] = await Promise.all([
    Site.findById(body.siteId).select('name').lean(),
    // Developers see every site regardless of their assigned site_ids —
    // owners stay scoped to their own sites.
    User.find({ is_active: true, _id: { $ne: session.userId }, $or: [{ role: 'developer' }, { site_ids: body.siteId, role: { $in: ['owner', 'technician', 'employee'] } }] }).select('_id').lean(),
  ]);
  const siteName = (siteDoc as { name?: string } | null)?.name ?? '';

  await Promise.allSettled(
    notifyUsers.map((u) =>
      sendPushToUser((u._id as Types.ObjectId).toString(), {
        title: 'Nieuwe bestelling',
        body: `${item.name}${body.details ? ` — ${body.details.trim()}` : ''}${siteName ? ` · ${siteName}` : ''}`,
        url: `/orders?site=${body.siteId}&request=${(doc._id as Types.ObjectId).toString()}`,
      }),
    ),
  );

  return NextResponse.json({ id: (doc._id as Types.ObjectId).toString() }, { status: 201 });
}
