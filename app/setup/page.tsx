import type { Types } from 'mongoose';
import { redirect } from 'next/navigation';
import { dbConnect } from '@/lib/db/mongoose';
import { ChemicalStock, Site, PriceConfig, MaintenanceTask, Supplier, User, WashProgram } from '@/lib/models';
import { getSession } from '@/lib/session';
import { SetupWizard } from '@/components/setup/SetupWizard/SetupWizard';
import styles from './page.module.scss';

export default async function SetupPage({
  searchParams,
}: {
  searchParams: Promise<{ site?: string }>;
}) {
  const session = await getSession();
  if (!session || session.role === 'employee') redirect('/');

  const { site } = await searchParams;
  await dbConnect();

  const siteDocs = await Site.find({}).select('_id name setup_done').lean();
  const siteId = site && siteDocs.find((s) => (s._id as Types.ObjectId).toString() === site)
    ? site
    : (siteDocs[0]?._id as Types.ObjectId)?.toString() ?? '';

  const siteDoc = siteDocs.find((s) => (s._id as Types.ObjectId).toString() === siteId);
  const siteName = (siteDoc?.name as string) ?? '';

  const sites = siteDocs.map((s) => ({
    id: (s._id as Types.ObjectId).toString(),
    name: (s.name as string) ?? '',
    setup_done: (s.setup_done as boolean) ?? false,
  }));

  const user = await User.findById(session.userId).select('site_ids').lean();
  const userSiteIds = session.role === 'developer' ? siteDocs.map((s) => String(s._id)) : ((user?.site_ids as Types.ObjectId[]) ?? []).map(String);

  const [existingPrice, existingTasks, stockDocs, programDocs, supplierDocs] = await Promise.all([
    PriceConfig.findOne({ site_id: siteId }).select('-__v').lean(),
    MaintenanceTask.find({ site_id: siteId }).select('description trigger_type trigger_value trigger_day trigger_month trigger_month_list last_done_at washes_at_last_done').lean(),
    ChemicalStock.find({ site_id: siteId }).select('name unit current_stock min_stock_alert supplier_id').sort({ name: 1 }).lean(),
    WashProgram.find({ site_id: siteId }).select('name chemicals').sort({ tier: 1 }).lean(),
    Supplier.find({ site_ids: { $in: userSiteIds } }).select('name').sort({ name: 1 }).lean(),
  ]);

  const initialPrices = existingPrice
    ? {
        water_per_liter: existingPrice.water_per_liter ?? 0,
        energy_per_kw: existingPrice.energy_per_kw ?? 0,
        salt_per_kg: existingPrice.salt_per_kg ?? 0,
        flock_per_kg: existingPrice.flock_per_kg ?? 0,
        cloth_per_unit: existingPrice.cloth_per_unit ?? 0,
      }
    : { water_per_liter: 0, energy_per_kw: 0, salt_per_kg: 0, flock_per_kg: 0, cloth_per_unit: 0 };

  const initialTasks = existingTasks.map((t) => ({
    description: t.description as string,
    trigger_type: t.trigger_type as 'washes' | 'weeks' | 'months' | 'fixed_date',
    trigger_value: t.trigger_value as number,
    last_done_at: t.last_done_at ? (t.last_done_at as Date).toISOString().slice(0, 10) : '',
    washes_at_last_done: t.washes_at_last_done as number,
  }));

  const chemPrices = (existingPrice?.chemicals as { name: string; price_per_unit: number }[] | undefined) ?? [];
  const field = (n: unknown) => (typeof n === 'number' && n > 0 ? String(n).replace('.', ',') : '');
  const initialProducts = stockDocs.map((s) => ({
    name: s.name as string,
    unit: (s.unit as string) || 'L',
    price: field(chemPrices.find((c) => c.name === s.name)?.price_per_unit),
    supplier: (supplierDocs.find((x) => String(x._id) === String(s.supplier_id))?.name as string | undefined) ?? '',
    stock: field(s.current_stock),
    minStock: field(s.min_stock_alert),
  }));
  const initialPrograms = programDocs.map((x) => ({ name: x.name as string, products: (x.chemicals as string[]) ?? [] }));

  return (
    <div className={styles.root}>
      <main className={styles.main}>
        <SetupWizard
          siteId={siteId}
          siteName={siteName}
          sites={sites}
          initialPrices={initialPrices}
          initialTasks={initialTasks}
          initialProducts={initialProducts}
          initialPrograms={initialPrograms}
          suppliers={supplierDocs.map((x) => x.name as string)}
        />
      </main>
    </div>
  );
}
