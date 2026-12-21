import type { OrderStatus } from '@/lib/models';

export interface OrderStatusStep { status: OrderStatus; byName: string; at: string }

type OrderLike = {
  status?: string | null;
  status_history?: { status?: string; by_name?: string; at?: Date | string }[] | null;
  is_handled?: boolean;
  handled_by_name?: string;
  handled_at?: Date | string | null;
  requested_by_name?: string;
  requested_at?: Date | string;
};

// Requests from before the status existed: handled = besteld, otherwise aangevraagd
export function orderStatusOf(o: OrderLike): OrderStatus {
  if (o.status) return o.status as OrderStatus;
  return o.is_handled ? 'besteld' : 'aangevraagd';
}

// Who did what when, oldest first, starting with the request itself
export function orderStepsOf(o: OrderLike): OrderStatusStep[] {
  const steps: OrderStatusStep[] = [];
  if (o.requested_at) steps.push({ status: 'aangevraagd', byName: o.requested_by_name ?? '', at: new Date(o.requested_at).toISOString() });
  if (o.status_history && o.status_history.length > 0) {
    for (const h of o.status_history) {
      if (!h.status || !h.at) continue;
      steps.push({ status: h.status as OrderStatus, byName: h.by_name ?? '', at: new Date(h.at).toISOString() });
    }
  } else if (o.is_handled && o.handled_at) {
    steps.push({ status: 'besteld', byName: o.handled_by_name ?? '', at: new Date(o.handled_at).toISOString() });
  }
  return steps;
}

export const isOrderOpen = (s: OrderStatus) => s === 'aangevraagd' || s === 'besteld';

// Database filter for what may still be open. Requests from before the status existed have
// none; orderStatusOf decides for those.
export const MAYBE_OPEN = { $or: [{ status: { $in: ['aangevraagd', 'besteld'] } }, { status: null }] };
