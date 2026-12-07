import mongoose, { Types } from 'mongoose';
import { ChemicalStock, StockDelivery, SupplierOrder } from '@/lib/models';
import { recomputeChemical } from '@/lib/stock-ledger';

export type SupplierOrderStatus = 'besteld' | 'deels' | 'geleverd' | 'afgesloten';

export interface SupplierOrderLineData {
  id: string;
  name: string;
  chemicalId: string | null;
  unit: string;
  quantity: number;
  delivered: number;
  saldo: number; // still to come (0 once fully delivered or the order is closed)
  deliveries: { id: string; quantity: number; at: string; byName: string }[];
}

export interface SupplierOrderData {
  id: string;
  siteId: string;
  supplier: string;
  reference: string;
  note: string;
  orderedByName: string;
  orderedAt: string;
  closedAt: string | null;
  closedByName: string;
  status: SupplierOrderStatus;
  lines: SupplierOrderLineData[];
}

type SessionLike = { role: string; siteIds: string[] };

export function onSite(session: SessionLike, siteId: string): boolean {
  return session.role === 'developer' || session.role === 'technician' || session.siteIds.includes(siteId);
}

// Owner, developer and technician place and manage orders; everyone on the site sees them
// and may log a delivery (they receive it)
export function canOrder(session: SessionLike, siteId: string): boolean {
  return ['owner', 'developer', 'technician'].includes(session.role) && onSite(session, siteId);
}

const round = (n: number) => Math.round(n * 1000) / 1000;

type DeliveryLike = { _id?: unknown; quantity?: number; at?: Date; by_name?: string };
type LineLike = { _id?: unknown; name?: string; chemical_id?: unknown; unit?: string; quantity?: number; deliveries?: DeliveryLike[] };
type OrderLike = {
  _id?: unknown; site_id?: unknown; supplier?: string; reference?: string; note?: string;
  ordered_by_name?: string; ordered_at?: Date; closed_at?: Date | null; closed_by_name?: string; lines?: LineLike[];
};

export function serializeSupplierOrder(o: OrderLike): SupplierOrderData {
  const closed = !!o.closed_at;
  const lines = (o.lines ?? []).map((l) => {
    const delivered = round((l.deliveries ?? []).reduce((s, d) => s + (d.quantity ?? 0), 0));
    const quantity = l.quantity ?? 0;
    return {
      id: String(l._id),
      name: l.name ?? '',
      chemicalId: l.chemical_id ? String(l.chemical_id) : null,
      unit: l.unit ?? '',
      quantity,
      delivered,
      saldo: closed ? 0 : Math.max(0, round(quantity - delivered)),
      deliveries: (l.deliveries ?? []).map((d) => ({
        id: String(d._id),
        quantity: d.quantity ?? 0,
        at: new Date(d.at ?? Date.now()).toISOString(),
        byName: d.by_name ?? '',
      })),
    };
  });
  const anyDelivered = lines.some((l) => l.delivered > 0);
  const allDelivered = lines.length > 0 && lines.every((l) => l.delivered >= l.quantity);
  const status: SupplierOrderStatus = allDelivered ? 'geleverd' : closed ? 'afgesloten' : anyDelivered ? 'deels' : 'besteld';
  return {
    id: String(o._id),
    siteId: String(o.site_id),
    supplier: o.supplier ?? '',
    reference: o.reference ?? '',
    note: o.note ?? '',
    orderedByName: o.ordered_by_name ?? '',
    orderedAt: new Date(o.ordered_at ?? Date.now()).toISOString(),
    closedAt: o.closed_at ? new Date(o.closed_at).toISOString() : null,
    closedByName: o.closed_by_name ?? '',
    status,
    lines,
  };
}

export const isSupplierOrderOpen = (o: SupplierOrderData) => o.status === 'besteld' || o.status === 'deels';

// Adds `quantity` to the stock of a voorraad product as a delivery; returns its id
export async function addStockDelivery(chemicalId: string, quantity: number, user: { userId?: string; name?: string }): Promise<Types.ObjectId | null> {
  const stock = await ChemicalStock.findById(chemicalId);
  if (!stock) return null;
  const d = await StockDelivery.create({
    site_id: stock.site_id,
    chemical_id: stock._id,
    quantity,
    unit_price: 0,
    delivered_at: new Date(),
    logged_by: user.userId ? new mongoose.Types.ObjectId(user.userId) : undefined,
    logged_by_name: user.name ?? '',
  });
  stock.current_stock = (stock.current_stock ?? 0) + quantity;
  stock.last_updated = new Date();
  await stock.save();
  return d._id as Types.ObjectId;
}

export async function removeStockDelivery(deliveryId: unknown): Promise<void> {
  if (!deliveryId) return;
  const d = await StockDelivery.findByIdAndDelete(deliveryId).lean();
  const chem = (d as { chemical_id?: Types.ObjectId } | null)?.chemical_id;
  if (chem) await recomputeChemical(chem);
}

// A delivery logged on the Leveringen list for a product that is on order: count it
// against the oldest open order line for that product, so the saldo follows.
export async function attachToOpenOrder(siteId: string, chemicalId: string, quantity: number, byName: string, stockDeliveryId: Types.ObjectId | null): Promise<void> {
  const orders = await SupplierOrder.find({ site_id: siteId, closed_at: null, 'lines.chemical_id': chemicalId }).sort({ ordered_at: 1 });
  for (const o of orders) {
    const line = (o.lines as LineLike[]).find((l) => String(l.chemical_id) === chemicalId
      && (l.deliveries ?? []).reduce((s, d) => s + (d.quantity ?? 0), 0) < (l.quantity ?? 0));
    if (!line) continue;
    (line.deliveries ??= []).push({ quantity, at: new Date(), by_name: byName, stock_delivery_id: stockDeliveryId } as DeliveryLike);
    o.markModified('lines');
    await o.save();
    return;
  }
}
