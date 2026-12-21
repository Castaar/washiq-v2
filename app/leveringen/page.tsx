import { cookies } from 'next/headers';
import type { Types } from 'mongoose';
import { getLocale, getTranslations } from 'next-intl/server';
import { NavBar } from '@/components/layout/NavBar/NavBar';
import { LeveringenPanel } from '@/components/leveringen/LeveringenPanel/LeveringenPanel';
import type { StockItem } from '@/components/leveringen/LeveringenPanel/LeveringenPanel';
import { dbConnect } from '@/lib/db/mongoose';
import Link from 'next/link';
import { HistoryDeleteButton } from '@/components/leveringen/HistoryDeleteButton/HistoryDeleteButton';
import { canModify } from '@/lib/permissions';
import { Site, ChemicalStock, User, StockDelivery, StockTransfer, StockAdjustment, SupplierOrder } from '@/lib/models';
import { SupplierOrders } from '@/components/leveringen/SupplierOrders/SupplierOrders';
import { OpenAanvragen } from '@/components/leveringen/OpenAanvragen/OpenAanvragen';
import { Zendnota } from '@/components/leveringen/Zendnota/Zendnota';
import { isSupplierOrderOpen, serializeSupplierOrder } from '@/lib/supplier-orders';
import { loadOrderRequests } from '@/lib/order-requests';
import { isOrderOpen } from '@/lib/order-status';
import { supplierOptions } from '@/lib/suppliers';
import { getTranslationMap, translateContent } from '@/lib/contentTranslations';
import { getSession } from '@/lib/session';
import { filterSitesForUser, resolveActiveSite, redirectIfSetupNeeded, redirectWithSiteParam } from '@/lib/getUserSites';
import styles from './page.module.scss';

export default async function LeveringenPage({
  searchParams,
}: {
  searchParams: Promise<{ site?: string }>;
}) {
  const { site } = await searchParams;
  await dbConnect();

  const session = await getSession();
  const tr = await getTranslations('leveringenPagina');
  const locale = await getLocale();
  const numLocale = locale === 'fr' ? 'fr-BE' : 'nl-BE';
  const cookieStore = await cookies();
  const cookieSite = cookieStore.get('glosiv_active_site')?.value;

  const [siteDocs, userDoc] = await Promise.all([
    Site.find({}).select('_id name location site_type').lean(),
    session ? User.findById(session.userId).select('site_ids role').lean() : null,
  ]);

  const userRole = (userDoc?.role as string) ?? session?.role ?? 'employee';
  const userSiteIds = ((userDoc?.site_ids as Types.ObjectId[]) ?? []).map((id) => id.toString());
  const allowedSites = filterSitesForUser(siteDocs as Parameters<typeof filterSitesForUser>[0], userSiteIds, userRole);
  const siteId = resolveActiveSite(allowedSites, site ?? cookieSite) || null;
  await redirectIfSetupNeeded(siteId ?? '', userRole);
  redirectWithSiteParam('/leveringen', { site }, siteId ?? '');
  const siteName = allowedSites.find((s) => s.id === siteId)?.name ?? '';

  const stockDocs = siteId
    ? await ChemicalStock.find({ site_id: siteId }).sort({ name: 1 }).lean()
    : [];

  // Everything asked for or on order for this carwash (what is still to come)
  const [orderDocs, suppliers, requestData, contentTranslations] = await Promise.all([
    siteId ? SupplierOrder.find({ site_id: siteId }).sort({ ordered_at: -1 }).limit(60).lean() : [],
    siteId ? supplierOptions(siteId) : [],
    siteId ? loadOrderRequests(siteId) : [],
    getTranslationMap(locale),
  ]);
  const supplierById = new Map(suppliers.map((x) => [x.id, x.name]));
  const supplierOrders = orderDocs.map((d) => serializeSupplierOrder(d as never));
  const openRequests = requestData.filter((r) => isOrderOpen(r.status))
    .map((r) => ({ ...r, item_name: translateContent(contentTranslations, 'order', r.item_name) }));
  const onOrder = new Map<string, number>();
  for (const l of supplierOrders.filter(isSupplierOrderOpen).flatMap((o) => o.lines)) {
    if (l.chemicalId && l.saldo > 0) onOrder.set(l.chemicalId, Math.round(((onOrder.get(l.chemicalId) ?? 0) + l.saldo) * 1000) / 1000);
  }

  const stocks: StockItem[] = stockDocs.map((s) => ({
    id: (s._id as Types.ObjectId).toString(),
    name: s.name as string,
    current_stock: (s.current_stock as number) ?? 0,
    min_stock_alert: (s.min_stock_alert as number) ?? 0,
    unit: (s.unit as string) ?? '',
    supplier: supplierById.get(String(s.supplier_id)) ?? '',
    onOrder: onOrder.get(String(s._id)) ?? 0,
  }));

  const [deliveryDocs, transferDocs, adjustmentDocs] = siteId
    ? await Promise.all([
        StockDelivery.find({ site_id: siteId }).sort({ delivered_at: -1 }).limit(60).populate('chemical_id', 'name unit').lean(),
        StockTransfer.find({ $or: [{ from_site_id: siteId }, { to_site_id: siteId }] })
          .sort({ transferred_at: -1 }).limit(60).populate('from_site_id', 'name').populate('to_site_id', 'name').lean(),
        StockAdjustment.find({ site_id: siteId }).sort({ adjusted_at: -1 }).limit(60).populate('chemical_id', 'name unit').lean(),
      ])
    : [[], [], []];

  const canSeeHistoriek = userRole === 'owner' || userRole === 'developer';
  const fmtWhen = (d: Date) => d.toLocaleString(numLocale, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' });
  const history = [
    ...deliveryDocs.map((d) => {
      const chem = d.chemical_id as unknown as { name?: string; unit?: string } | null;
      return {
        key: `d-${(d._id as Types.ObjectId).toString()}`,
        at: d.delivered_at as Date,
        title: tr('leveringTitel', { name: chem?.name ? chem.name : ((d.note as string) || ((d.photos as string[] | undefined)?.length ? tr('zendnota') : tr('diverse'))) }),
        detail: chem?.name ? `+${((d.quantity as number) ?? 0).toLocaleString(numLocale)} ${chem.unit ?? ''}` : ((d.supplier as string) ?? ''),
        photos: (d.photos as string[] | undefined) ?? [],
        by: (d.logged_by_name as string) || '',
        deleteUrl: canModify(session, d.logged_by) ? `/api/stock/delivery/${(d._id as Types.ObjectId).toString()}` : '',
      };
    }),
    ...transferDocs.map((t) => {
      const from = t.from_site_id as unknown as { _id?: Types.ObjectId; name?: string } | null;
      const to = t.to_site_id as unknown as { name?: string } | null;
      const outgoing = from?._id?.toString() === siteId;
      return {
        key: `t-${(t._id as Types.ObjectId).toString()}`,
        at: t.transferred_at as Date,
        title: outgoing ? tr('verplaatstNaar', { site: to?.name ?? '?', name: t.name as string }) : tr('ontvangenVan', { site: from?.name ?? '?', name: t.name as string }),
        photos: [] as string[],
        detail: `${outgoing ? '−' : '+'}${((t.quantity as number) ?? 0).toLocaleString(numLocale)} ${t.unit ?? ''}`,
        by: (t.logged_by_name as string) || '',
        deleteUrl: canSeeHistoriek ? `/api/stock/transfer/${(t._id as Types.ObjectId).toString()}` : '',
      };
    }),
    ...adjustmentDocs.map((a) => {
      const chem = a.chemical_id as unknown as { name?: string; unit?: string } | null;
      const q = (a.quantity as number) ?? 0;
      return {
        key: `a-${(a._id as Types.ObjectId).toString()}`,
        at: a.adjusted_at as Date,
        title: tr('correctieTitel', { name: chem?.name ?? tr('product') }),
        photos: [] as string[],
        detail: `${q >= 0 ? '+' : '−'}${Math.abs(q).toLocaleString(numLocale)} ${chem?.unit ?? ''} ${tr('teltNietAlsVerbruik')}`,
        by: (a.logged_by_name as string) || '',
        deleteUrl: canSeeHistoriek ? `/api/stock/adjustment/${(a._id as Types.ObjectId).toString()}` : '',
      };
    }),
  ].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 60);

  const otherSites = allowedSites.filter((s) => s.id !== siteId).map((s) => ({ id: s.id, name: s.name }));

  return (
    <div className={styles.root}>
      <NavBar sites={allowedSites} activeSiteId={siteId ?? ''} backHref="/" />
      <main className={styles.main}>
        {siteId && (
          <div className={styles.card}>
            <SupplierOrders
              key={`${siteId}-${supplierOrders.map((o) => `${o.id}:${o.status}:${o.lines.map((l) => l.delivered).join('/')}`).join(',')}`}
              siteId={siteId}
              initialOrders={supplierOrders}
              products={stocks.map((s) => ({ id: s.id, name: s.name, unit: s.unit, supplier: s.supplier }))}
              suppliers={suppliers.map((x) => x.name)}
              canRemove={userRole !== 'employee'}
              hasRequests={openRequests.length > 0}
            />
            <OpenAanvragen key={openRequests.map((r) => `${r.id}:${r.status}`).join(',')} siteId={siteId} initial={openRequests} />
          </div>
        )}

        <div className={styles.card}>
          <div className={styles.header}>
            <h1 className={styles.title}>{tr('titel', { site: siteName })}</h1>
            <p className={styles.subtitle}>{tr('subtitel')}</p>
          </div>
          <LeveringenPanel key={`${siteId ?? ''}-${stocks.map((s) => s.current_stock).join(',')}`} stocks={stocks} siteId={siteId ?? ''} otherSites={otherSites} />
        </div>

        {siteId && (
          <div className={styles.card}>
            <Zendnota siteId={siteId} suppliers={suppliers.map((x) => x.name)} />
          </div>
        )}

        <div className={styles.card}>
          <div className={styles.header}>
            <h2 className={styles.title}>{tr('historiekTitel', { site: siteName })}</h2>
            <p className={styles.subtitle}>
              {tr('historiekUitleg')}
              {canSeeHistoriek && siteId && (
                <> {tr.rich('corrigerenVia', { link: (chunks) => <Link href={`/historiek?site=${siteId}`}>{chunks}</Link> })}</>
              )}
            </p>
          </div>
          {history.length === 0 ? (
            <p className={styles.subtitle}>{tr('nogGeenLeveringen')}</p>
          ) : (
            <div className={styles.histList}>
              {history.map((h) => (
                <div key={h.key} className={styles.histRow}>
                  <span className={styles.histTitle}>{h.title}</span>
                  {h.detail && <span className={styles.histDetail}>{h.detail}</span>}
                  {h.photos.length > 0 && (
                    <span className={styles.histPhotos}>
                      {h.photos.map((src) => (
                        <a key={src} href={src} target="_blank" rel="noopener">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={src} alt={tr('zendnota')} loading="lazy" />
                        </a>
                      ))}
                    </span>
                  )}
                  <span className={styles.histMeta}>{h.by ? `${h.by} · ` : ''}{fmtWhen(h.at)}</span>
                  {h.deleteUrl && <HistoryDeleteButton url={h.deleteUrl} label={h.title} />}
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
