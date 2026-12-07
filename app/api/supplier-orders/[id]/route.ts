import { NextRequest, NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db/mongoose';
import { SupplierOrder } from '@/lib/models';
import { getSessionFromRequest } from '@/lib/session';
import { sendPushToUser, afterResponse } from '@/lib/push';
import {
  addStockDelivery, canOrder, onSite, removeStockDelivery, serializeSupplierOrder,
} from '@/lib/supplier-orders';

type DeliveryDoc = { _id: unknown; quantity: number; at: Date; by_name: string; stock_delivery_id?: unknown };
type LineDoc = { _id: unknown; name: string; chemical_id?: unknown; unit: string; quantity: number; deliveries: DeliveryDoc[] };

// PATCH /api/supplier-orders/[id]
//   { action: 'deliver', lineId, quantity }   — log a (partial) delivery of one line
//   { action: 'deliverAll' }                  — everything still open arrived
//   { action: 'undoDelivery', lineId, deliveryId }
//   { action: 'close' } / { action: 'reopen' } — drop / restore the remaining saldo
// Anyone on the site may log deliveries (they receive the goods); the rest is for
// owner, developer and technician. Voorraad lines also update the stock.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSessionFromRequest(req);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;
  const body = await req.json().catch(() => ({})) as { action?: string; lineId?: string; deliveryId?: string; quantity?: number };
  await dbConnect();
  const doc = await SupplierOrder.findById(id);
  if (!doc) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const siteId = String(doc.site_id);
  if (!onSite(session, siteId)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const manager = canOrder(session, siteId);
  const lines = doc.lines as unknown as LineDoc[];
  const user = { userId: session.userId, name: session.name ?? '' };
  const delivered = (l: LineDoc) => l.deliveries.reduce((s, d) => s + (d.quantity ?? 0), 0);

  const deliver = async (line: LineDoc, quantity: number) => {
    const stockId = line.chemical_id ? await addStockDelivery(String(line.chemical_id), quantity, user) : null;
    line.deliveries.push({ quantity, at: new Date(), by_name: user.name, stock_delivery_id: stockId } as DeliveryDoc);
  };

  const arrived: string[] = [];
  switch (body.action) {
    case 'deliver': {
      const line = lines.find((l) => String(l._id) === body.lineId);
      const quantity = Number(body.quantity);
      if (!line || !Number.isFinite(quantity) || quantity <= 0) return NextResponse.json({ error: 'Ongeldige hoeveelheid' }, { status: 400 });
      if (doc.closed_at) return NextResponse.json({ error: 'Deze bestelling is afgesloten' }, { status: 400 });
      await deliver(line, quantity);
      arrived.push(`${quantity} ${line.unit} ${line.name}`.replace(/\s+/g, ' '));
      break;
    }
    case 'deliverAll': {
      if (doc.closed_at) return NextResponse.json({ error: 'Deze bestelling is afgesloten' }, { status: 400 });
      for (const line of lines) {
        const rest = Math.round((line.quantity - delivered(line)) * 1000) / 1000;
        if (rest > 0) {
          await deliver(line, rest);
          arrived.push(`${rest} ${line.unit} ${line.name}`.replace(/\s+/g, ' '));
        }
      }
      break;
    }
    case 'undoDelivery': {
      const line = lines.find((l) => String(l._id) === body.lineId);
      const d = line?.deliveries.find((x) => String(x._id) === body.deliveryId);
      if (!line || !d) return NextResponse.json({ error: 'Not found' }, { status: 404 });
      if (!manager && d.by_name !== user.name) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      await removeStockDelivery(d.stock_delivery_id);
      line.deliveries = line.deliveries.filter((x) => x !== d);
      break;
    }
    case 'close':
    case 'reopen': {
      if (!manager) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      doc.closed_at = body.action === 'close' ? new Date() : null;
      doc.closed_by_name = body.action === 'close' ? user.name : '';
      break;
    }
    default:
      return NextResponse.json({ error: 'Onbekende actie' }, { status: 400 });
  }
  doc.markModified('lines');
  await doc.save();
  const data = serializeSupplierOrder(doc.toObject() as never);

  // Let whoever placed the order know when goods arrive (unless they logged it)
  const orderer = doc.ordered_by ? String(doc.ordered_by) : '';
  if (arrived.length > 0 && orderer && orderer !== session.userId) {
    const saldo = data.lines.filter((l) => l.saldo > 0).map((l) => `${l.saldo} ${l.unit} ${l.name}`.replace(/\s+/g, ' '));
    afterResponse(sendPushToUser(orderer, {
      title: saldo.length ? 'Deellevering ontvangen' : 'Bestelling volledig geleverd',
      body: `${arrived.join(', ')}${doc.supplier ? ` (${doc.supplier})` : ''}${saldo.length ? ` · nog te leveren: ${saldo.join(', ')}` : ''}`,
      url: `/leveringen?site=${siteId}`,
    }));
  }
  return NextResponse.json(data);
}

// DELETE /api/supplier-orders/[id] — remove a wrong order (owner/developer/technician).
// Deliveries already logged stay in the voorraad.
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSessionFromRequest(req);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;
  await dbConnect();
  const doc = await SupplierOrder.findById(id).select('site_id').lean();
  if (!doc) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!canOrder(session, String((doc as { site_id: unknown }).site_id))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  await SupplierOrder.findByIdAndDelete(id);
  return NextResponse.json({ ok: true });
}
