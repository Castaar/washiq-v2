import { cookies } from 'next/headers';
import { NavBar } from '@/components/layout/NavBar/NavBar';
import { InstellingenForm } from '@/components/forms/InstellingenForm/InstellingenForm';
import { KoppelingenPanel } from '@/components/instellingen/KoppelingenPanel/KoppelingenPanel';
import { OpeningsurenPanel } from '@/components/instellingen/OpeningsurenPanel/OpeningsurenPanel';
import { openingHoursOf } from '@/lib/opening';
import { brusselsDay } from '@/lib/attendance-hours';
import { dbConnect } from '@/lib/db/mongoose';
import { Site, PriceConfig, ChemicalStock, EnergyBill, User, MaintenanceTask, WashProgram } from '@/lib/models';
import { getSession } from '@/lib/session';
import { supplierOptions } from '@/lib/suppliers';
import type { Types } from 'mongoose';
import { filterSitesForUser, resolveActiveSite, redirectIfSetupNeeded, redirectWithSiteParam } from '@/lib/getUserSites';
import styles from './page.module.scss';
import { currentTellerstand as liveCounter } from '@/lib/live-counter';

export default async function InstellingenPage({
  searchParams,
}: {
  searchParams: Promise<{ site?: string }>;
}) {
  const { site } = await searchParams;
  await dbConnect();

  const session = await getSession();

  const cookieStore = await cookies();
  const cookieSite = cookieStore.get('glosiv_active_site')?.value;

  const [siteDocs, userDoc] = await Promise.all([
    Site.find({}).select('_id name location start_car_count start_water_count site_type counter_resets opening_hours').lean(),
    session ? User.findById(session.userId).select('site_ids role').lean() : null,
  ]);

  const userRole = (userDoc?.role as string) ?? session?.role ?? 'employee';
  const userSiteIds = ((userDoc?.site_ids as Types.ObjectId[]) ?? []).map((id) => id.toString());
  const allowedSites = filterSitesForUser(siteDocs as Parameters<typeof filterSitesForUser>[0], userSiteIds, userRole);
  const siteId = resolveActiveSite(allowedSites, site ?? cookieSite) || null;
  await redirectIfSetupNeeded(siteId ?? '', userRole);
  redirectWithSiteParam('/instellingen', { site }, siteId ?? '');

  const siteDoc = siteDocs.find((s) => (s._id as Types.ObjectId).toString() === siteId);
  const siteName = (siteDoc?.name as string) ?? '';
  const siteType = ((siteDoc?.site_type as string) ?? 'wasstraat') as 'wasstraat' | 'selfcarwash';
  const startCarCount = (siteDoc?.start_car_count as number) ?? 0;
  const startWaterCount = (siteDoc?.start_water_count as number) ?? 0;
  const counterResets = ((siteDoc?.counter_resets as { date: string; end_value: number }[]) ?? []).map((r) => ({ date: r.date, end_value: r.end_value }));
  const filter = siteId ? { site_id: siteId } : {};

  const [priceConfigDoc, stockDocs, energyBillDocs, taskDocs, latestEntry, programDocs, allStockDocs] = await Promise.all([
    PriceConfig.findOne(filter).sort({ valid_from: -1 }).lean(),
    ChemicalStock.find(filter).sort({ name: 1 }).lean(),
    EnergyBill.find(filter).sort({ year: -1, month: -1 }).limit(12).lean(),
    MaintenanceTask.find(filter).sort({ description: 1 }).lean(),
    siteId ? liveCounter(siteId) : Promise.resolve(0),
    WashProgram.find(filter).sort({ tier: 1 }).lean(),
    ChemicalStock.find({}).select('name unit').sort({ name: 1 }).lean(),
  ]);

  const existingProductNames = Array.from(
    new Map(allStockDocs.map((s) => [s.name as string, { name: s.name as string, unit: (s.unit as string) ?? 'L' }])).values(),
  );

  const priceConfig = priceConfigDoc
    ? {
        id: (priceConfigDoc._id as Types.ObjectId).toString(),
        water_per_liter: priceConfigDoc.water_per_liter ?? 0,
        energy_per_kw: (priceConfigDoc.energy_per_kw as number) ?? 0,
        salt_per_kg: priceConfigDoc.salt_per_kg ?? 0,
        flock_per_kg: priceConfigDoc.flock_per_kg ?? 0,
        cloth_per_unit: (priceConfigDoc.cloth_per_unit as number) ?? 0,
        chemicals: ((priceConfigDoc.chemicals as { name: string; price_per_unit: number; price_unit?: string; liters_per_1000kg?: number }[]) ?? []).map(
          (c) => ({
            name: c.name as string,
            price_per_unit: (c.price_per_unit as number) ?? 0,
            price_unit: (c.price_unit === 'kg' ? 'kg' : 'stock') as 'kg' | 'stock',
            liters_per_1000kg: (c.liters_per_1000kg as number) ?? 0,
          }),
        ),
      }
    : null;

  const stocks = stockDocs.map((s) => ({
    id: (s._id as Types.ObjectId).toString(),
    name: s.name as string,
    current_stock: (s.current_stock as number) ?? 0,
    min_stock_alert: (s.min_stock_alert as number) ?? 0,
    unit: (s.unit as string) ?? '',
    supplier_id: s.supplier_id ? String(s.supplier_id) : '',
  }));
  const suppliers = siteId ? await supplierOptions(siteId) : [];

  const energyBills = energyBillDocs.map((b) => ({
    id: (b._id as Types.ObjectId).toString(),
    year: b.year as number,
    month: b.month as number,
    amount_euro: (b.amount_euro as number | undefined) ?? 0,
  }));

  const maintenanceTasks = taskDocs.map((t) => ({
    id: (t._id as Types.ObjectId).toString(),
    description: (t.description as string) ?? '',
    trigger_type: (t.trigger_type as string) as 'washes' | 'weeks' | 'months' | 'fixed_date' | 'fixed_months',
    trigger_value: (t.trigger_value as number) ?? 0,
    trigger_day: (t.trigger_day as number) ?? 0,
    trigger_month: (t.trigger_month as number) ?? 0,
    trigger_month_list: (t.trigger_month_list as number[]) ?? [],
    last_done_at: t.last_done_at ? (t.last_done_at as Date).toISOString() : null,
    washes_at_last_done: (t.washes_at_last_done as number) ?? 0,
  }));

  // Same continuous counter the onderhouden page uses: latest ingave, else the start count.
  const currentTotalWashes = latestEntry || startCarCount;

  const programs = programDocs.map((p) => ({
    id: (p._id as Types.ObjectId).toString(),
    siteId: (p.site_id as Types.ObjectId).toString(),
    name: (p.name as string) ?? '',
    tier: (p.tier as number) ?? 0,
    chemicals: (p.chemicals as string[]) ?? [],
  }));

  return (
    <div className={styles.root}>
      <NavBar sites={allowedSites} activeSiteId={siteId ?? ''} backHref="/" />
      <main className={styles.main}>
        <div className={styles.column}>
        <InstellingenForm
          key={siteId}
          siteId={siteId ?? ''}
          siteName={siteName}
          siteType={siteType}
          priceConfig={priceConfig}
          stocks={stocks}
            suppliers={suppliers}
          energyBills={energyBills}
          startCarCount={startCarCount}
          startWaterCount={startWaterCount}
          counterResets={counterResets}
          existingProductNames={existingProductNames}
          maintenanceTasks={maintenanceTasks}
          currentTotalWashes={currentTotalWashes}
          programs={programs}
        />
        {siteId && (userRole === 'owner' || userRole === 'developer') && (
          <OpeningsurenPanel key={`openingsuren-${siteId}`} siteId={siteId} siteName={siteName} hours={openingHoursOf(siteDoc)} today={brusselsDay(new Date())} />
        )}
        {siteId && (userRole === 'owner' || userRole === 'developer') && (
          <KoppelingenPanel
            key={`koppelingen-${siteId}`}
            siteId={siteId}
            siteName={siteName}
            siteType={siteType}
            programs={programs.map((p) => ({ id: p.id, name: p.name }))}
          />
        )}
        </div>
      </main>
    </div>
  );
}
