import type { Types } from 'mongoose';
import { cookies } from 'next/headers';
import { getLocale } from 'next-intl/server';
import { NavBar } from '@/components/layout/NavBar/NavBar';
import { OrdersPanel } from '@/components/orders/OrdersPanel/OrdersPanel';
import type { OrderItemData } from '@/components/orders/OrdersPanel/OrdersPanel';
import { dbConnect } from '@/lib/db/mongoose';
import { ChemicalStock, Site, User, OrderItem, SupplierOrder } from '@/lib/models';
import { getSession } from '@/lib/session';
import { getTranslationMap, translateContent } from '@/lib/contentTranslations';
import { filterSitesForUser, resolveActiveSite, redirectWithSiteParam } from '@/lib/getUserSites';
import { loadOrderRequests, openOrdersPerSite } from '@/lib/order-requests';
import { isOrderOpen } from '@/lib/order-status';
import { serializeSupplierOrder } from '@/lib/supplier-orders';
import { supplierOptions } from '@/lib/suppliers';
import { BestelOverzicht } from '@/components/orders/BestelOverzicht/BestelOverzicht';
import { SupplierOrders } from '@/components/leveringen/SupplierOrders/SupplierOrders';
import styles from './page.module.scss';

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ site?: string }>;
}) {
  const { site } = await searchParams;
  const session = await getSession();
  const locale = await getLocale();

  await dbConnect();
  const contentTranslations = await getTranslationMap(locale);

  const cookieStore = await cookies();
  const cookieSite = cookieStore.get('glosiv_active_site')?.value;

  const [siteDocs, userDoc] = await Promise.all([
    Site.find({}).select('_id name location site_type').lean(),
    session ? User.findById(session.userId).select('site_ids role').lean() : null,
  ]);

  const userRole = (userDoc?.role as string) ?? session?.role ?? 'employee';
  const userSiteIds = ((userDoc?.site_ids as Types.ObjectId[]) ?? []).map((id) => id.toString());
  const allowedSites = filterSitesForUser(siteDocs as Parameters<typeof filterSitesForUser>[0], userSiteIds, userRole);
  const siteId = resolveActiveSite(allowedSites, site ?? cookieSite);
  redirectWithSiteParam('/orders', { site }, siteId ?? '');

  const canManage = userRole === 'owner' || userRole === 'developer';

  const siteIds = allowedSites.map((x) => x.id);
  const [itemDocs, requestData, orderDocs, stockDocs, suppliers, openPerSite] = await Promise.all([
    OrderItem.find({ site_id: siteId, is_active: true }).sort({ name: 1 }).lean(),
    // Everyone on the site sees the requests, so colleagues know what's already ordered
    siteId ? loadOrderRequests(siteId) : [],
    siteId ? SupplierOrder.find({ site_id: siteId }).sort({ ordered_at: -1 }).limit(60).lean() : [],
    siteId ? ChemicalStock.find({ site_id: siteId }).select('name unit supplier_id').sort({ name: 1 }).lean() : [],
    siteId ? supplierOptions(siteId) : [],
    openOrdersPerSite(siteIds),
  ]);
  const supplierById = new Map(suppliers.map((x) => [x.id, x.name]));
  const supplierOrders = orderDocs.map((d) => serializeSupplierOrder(d as never));
  const products = stockDocs.map((d) => ({ id: String(d._id), name: d.name as string, unit: (d.unit as string) ?? '', supplier: supplierById.get(String(d.supplier_id)) ?? '' }));

  // Owner/developer see the canonical Dutch name (they edit it — the edit form
  // must round-trip the real value, not a translated one); employees, who can
  // only order by id, get the translated display name.
  const items: OrderItemData[] = itemDocs.map((d) => ({
    id: (d._id as Types.ObjectId).toString(),
    name: canManage ? (d.name as string) : translateContent(contentTranslations, 'order', d.name as string),
    description: (d.description as string) ?? '',
    category: ((d.category as string) ?? 'algemeen') as 'algemeen' | 'chemie',
    supplierId: d.supplier_id ? String(d.supplier_id) : '',
  }));

  const requests = requestData.map((r) => ({ ...r, item_name: translateContent(contentTranslations, 'order', r.item_name) }));

  const otherSites = allowedSites.filter((s) => s.id !== siteId).map((s) => ({ id: s.id, name: s.name }));

  return (
    <div className={styles.root}>
      <NavBar sites={allowedSites} activeSiteId={siteId} backHref="/" />
      <main className={styles.main}>
        <div className={styles.content}>
          {allowedSites.length > 1 && (
            <BestelOverzicht
              activeSiteId={siteId}
              sites={allowedSites.map((x) => ({
                id: x.id,
                name: x.name,
                lines: (openPerSite[x.id] ?? []).map((l) => ({ ...l, name: translateContent(contentTranslations, 'order', l.name) })),
              }))}
            />
          )}
          {siteId && (
            <section className={styles.card}>
              <SupplierOrders
                key={`${siteId}-${supplierOrders.map((o) => `${o.id}:${o.status}`).join(',')}`}
                siteId={siteId}
                initialOrders={supplierOrders}
                products={products}
                suppliers={suppliers.map((x) => x.name)}
                canRemove={userRole !== 'employee'}
                hasRequests={requests.some((x) => isOrderOpen(x.status))}
              />
            </section>
          )}
          <OrdersPanel key={siteId} siteId={siteId} initialItems={items} initialRequests={requests} canManage={canManage} otherSites={otherSites} suppliers={suppliers} />
        </div>
      </main>
    </div>
  );
}
