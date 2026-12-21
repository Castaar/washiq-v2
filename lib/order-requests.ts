import { OrderRequest, SupplierOrder, type OrderStatus } from '@/lib/models';
import { orderStatusOf, orderStepsOf, type OrderStatusStep } from '@/lib/order-status';
import { isSupplierOrderOpen, serializeSupplierOrder } from '@/lib/supplier-orders';

export interface OrderRequestData {
  id: string;
  item_name: string;
  details: string;
  supplier: string;
  requested_by_name: string;
  requested_at: string;
  is_handled: boolean;
  handled_by_name: string;
  status: OrderStatus;
  steps: OrderStatusStep[];
}

export interface OpenOrderLine {
  key: string;
  name: string;
  detail: string;
  supplier: string;
  status: 'aangevraagd' | 'besteld';
}

// Requests from before the status existed have none; orderStatusOf decides for those
const MAYBE_OPEN = { $or: [{ status: { $in: ['aangevraagd', 'besteld'] } }, { status: null }] };
const isOpen = (s: OrderStatus): s is 'aangevraagd' | 'besteld' => s === 'aangevraagd' || s === 'besteld';

export function serializeOrderRequest(d: Record<string, unknown>): OrderRequestData {
  return {
    id: String(d._id),
    item_name: (d.item_name as string) ?? '',
    details: (d.details as string) ?? '',
    supplier: (d.supplier as string) ?? '',
    requested_by_name: (d.requested_by_name as string) ?? '',
    requested_at: (d.requested_at as Date).toISOString(),
    is_handled: !!d.is_handled,
    handled_by_name: (d.handled_by_name as string) ?? '',
    status: orderStatusOf(d),
    steps: orderStepsOf(d),
  };
}

// Every open request of a carwash, however old, plus the latest others. Newest first.
export async function loadOrderRequests(siteId: string): Promise<OrderRequestData[]> {
  const [open, recent] = await Promise.all([
    OrderRequest.find({ site_id: siteId, ...MAYBE_OPEN }).lean(),
    OrderRequest.find({ site_id: siteId }).sort({ requested_at: -1 }).limit(50).lean(),
  ]);
  const byId = new Map([...open, ...recent].map((d) => [String(d._id), d]));
  return [...byId.values()].map((d) => serializeOrderRequest(d as Record<string, unknown>))
    .sort((a, b) => b.requested_at.localeCompare(a.requested_at));
}

// What is requested or on order per carwash: requests from the staff and orders with
// suppliers together
export async function openOrdersPerSite(siteIds: string[]): Promise<Record<string, OpenOrderLine[]>> {
  const [requests, orders] = await Promise.all([
    OrderRequest.find({ site_id: { $in: siteIds }, ...MAYBE_OPEN }).sort({ requested_at: -1 }).lean(),
    SupplierOrder.find({ site_id: { $in: siteIds }, closed_at: null }).sort({ ordered_at: -1 }).lean(),
  ]);
  const out: Record<string, OpenOrderLine[]> = Object.fromEntries(siteIds.map((id) => [id, []]));
  for (const r of requests) {
    const status = orderStatusOf(r);
    if (!isOpen(status)) continue;
    out[String(r.site_id)]?.push({ key: String(r._id), name: (r.item_name as string) ?? '', detail: (r.details as string) ?? '', supplier: (r.supplier as string) ?? '', status });
  }
  for (const o of orders.map((d) => serializeSupplierOrder(d as never)).filter(isSupplierOrderOpen)) {
    for (const l of o.lines.filter((x) => x.saldo > 0)) {
      out[o.siteId]?.push({ key: `${o.id}-${l.id}`, name: l.name, detail: `${l.saldo} ${l.unit}`.trim(), supplier: o.supplier, status: 'besteld' });
    }
  }
  return out;
}
