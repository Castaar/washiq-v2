import { NextRequest, NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db/mongoose';
import { OrderRequest } from '@/lib/models';
import { getSessionFromRequest } from '@/lib/session';
import { canModify } from '@/lib/permissions';
import { ORDER_STATUSES, type OrderStatus } from '@/lib/models';
import { orderStatusOf, orderStepsOf } from '@/lib/order-status';
import { sendPushToUser, afterResponse } from '@/lib/push';

// PATCH /api/orders/requests/[id] — change the status: { status } (or the older
// { is_handled }). Owners, developers and technicians may set any status; every
// employee of the site may mark an order as geleverd (they receive the delivery).
// The requester gets a push when it is besteld or geleverd.
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getSessionFromRequest(req);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await params;
  const body = await req.json() as { status?: string; is_handled?: boolean };
  const status: OrderStatus | null = body.status && (ORDER_STATUSES as string[]).includes(body.status)
    ? body.status as OrderStatus
    : typeof body.is_handled === 'boolean' ? (body.is_handled ? 'besteld' : 'aangevraagd') : null;
  if (!status) return NextResponse.json({ error: 'Ongeldige status' }, { status: 400 });

  await dbConnect();
  const doc = await OrderRequest.findById(id);
  if (!doc) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const isManager = ['owner', 'developer', 'technician'].includes(session.role);
  const onSite = session.role === 'developer' || session.role === 'technician' || session.siteIds.includes(String(doc.site_id));
  if (!onSite || (!isManager && status !== 'geleverd')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const previous = orderStatusOf(doc);
  if (previous === status) return NextResponse.json({ ok: true, status, steps: orderStepsOf(doc) });

  // Older requests have no history yet: keep their "besteld" step before adding this one
  if ((!doc.status_history || doc.status_history.length === 0) && doc.is_handled && doc.handled_at) {
    doc.status_history = [{ status: 'besteld', by_name: doc.handled_by_name ?? '', at: doc.handled_at }];
  }
  const now = new Date();
  doc.status = status;
  doc.status_history = [...(doc.status_history ?? []), { status, by_name: session.name ?? '', at: now }];
  doc.is_handled = status !== 'aangevraagd';
  doc.handled_by_name = status === 'aangevraagd' ? '' : (session.name ?? '');
  doc.handled_at = status === 'aangevraagd' ? undefined : now;
  await doc.save();

  const requester = doc.requested_by ? String(doc.requested_by) : '';
  if ((status === 'besteld' || status === 'geleverd') && requester && requester !== session.userId) {
    afterResponse(sendPushToUser(requester, {
      title: status === 'besteld' ? 'Bestelling besteld' : 'Bestelling geleverd',
      body: `${doc.item_name}${doc.details ? ` — ${doc.details}` : ''}`,
      url: `/orders?site=${String(doc.site_id)}&request=${id}`,
    }));
  }

  return NextResponse.json({ ok: true, status, steps: orderStepsOf(doc) });
}

// DELETE /api/orders/requests/[id] — remove a wrong request (manager or requester)
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getSessionFromRequest(req);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await params;
  await dbConnect();

  const doc = await OrderRequest.findById(id).select('requested_by').lean();
  if (!doc) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!canModify(session, (doc as { requested_by?: unknown }).requested_by)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  await OrderRequest.findByIdAndDelete(id);
  return NextResponse.json({ ok: true });
}
