import { NextRequest, NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db/mongoose';
import { ChemicalStock, Site, PriceConfig, MaintenanceTask, Supplier, User, WashProgram } from '@/lib/models';
import { getSessionFromRequest } from '@/lib/session';
import { supplierSiteIds } from '@/lib/suppliers';

const text = (v: unknown, max = 120) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
// "1.234,5" or "1234.5"; empty or not a number = null
const number = (v: unknown): number | null => {
  const raw = String(v ?? '').trim();
  const n = Number(raw.includes(',') ? raw.replace(/\./g, '').replace(',', '.') : raw);
  return raw !== '' && Number.isFinite(n) && n >= 0 ? n : null;
};
const same = (a: unknown, b: unknown) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

interface ProductInput { name?: string; unit?: string; price?: string; supplier?: string; stock?: string; minStock?: string }

// Products with their supplier and stock. What already exists under the same name is
// updated, so running the setup again never makes doubles. Returns the prices.
async function saveProducts(session: { role: string; siteIds: string[]; name: string }, siteId: string, input: ProductInput[]) {
  const [stocks, sharedWith] = await Promise.all([
    ChemicalStock.find({ site_id: siteId }),
    supplierSiteIds(session, siteId),
  ]);
  const siteIds = [...new Set([...sharedWith, siteId])];
  const suppliers = await Supplier.find({ site_ids: { $in: siteIds } });
  const prices: { name: string; price_per_unit: number }[] = [];
  for (const p of input.slice(0, 300)) {
    const name = text(p?.name);
    if (!name) continue;
    const supplierName = text(p.supplier);
    let supplier = supplierName ? suppliers.find((s) => same(s.name, supplierName)) : null;
    if (supplierName && !supplier) {
      supplier = await Supplier.create({ name: supplierName, site_ids: siteIds, created_by_name: session.name });
      suppliers.push(supplier);
    } else if (supplier && !(supplier.site_ids as unknown[]).some((id) => String(id) === siteId)) {
      await Supplier.updateOne({ _id: supplier._id }, { $addToSet: { site_ids: siteId } });
    }
    let stock = stocks.find((s) => same(s.name, name));
    if (!stock) {
      stock = new ChemicalStock({ site_id: siteId, name, current_stock: 0, min_stock_alert: 0 });
      stocks.push(stock);
    }
    stock.unit = text(p.unit, 10) || 'L';
    if (supplier) stock.supplier_id = supplier._id;
    const current = number(p.stock);
    const minimum = number(p.minStock);
    if (current !== null) stock.current_stock = current;
    if (minimum !== null) stock.min_stock_alert = minimum;
    stock.last_updated = new Date();
    await stock.save();
    const price = number(p.price);
    if (price !== null) prices.push({ name: stock.name, price_per_unit: price });
  }
  return prices;
}

async function savePrograms(siteId: string, input: { name?: string; products?: string[] }[]) {
  const [programs, stocks] = await Promise.all([
    WashProgram.find({ site_id: siteId }),
    ChemicalStock.find({ site_id: siteId }).select('name').lean(),
  ]);
  for (const [i, p] of input.slice(0, 50).entries()) {
    const name = text(p?.name, 80);
    if (!name) continue;
    // The names as they are in the stock: prices and consumption are matched on them
    const chemicals = stocks.map((s) => s.name as string).filter((n) => (p.products ?? []).some((x) => same(x, n)));
    const existing = programs.find((x) => same(x.name, name));
    if (existing) {
      existing.chemicals = chemicals;
      await existing.save();
    } else {
      programs.push(await WashProgram.create({ site_id: siteId, name, tier: i + 1, chemicals, chemical_ids: [], includes_cloth: false, cloth_cost: 0 }));
    }
  }
}

// POST /api/setup — save initial setup for a site and mark it done
export async function POST(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session || (session.role !== 'owner' && session.role !== 'developer')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = await req.json() as {
    siteId: string;
    siteType?: 'wasstraat' | 'selfcarwash';
    tellerstand: number;
    tellerstandDate?: string;
    waterTellerstand?: number;
    products?: ProductInput[];
    programs?: { name?: string; products?: string[] }[];
    prices?: {
      water_per_liter: number;
      energy_per_kw: number;
      salt_per_kg: number;
      flock_per_kg: number;
      cloth_per_unit: number;
    };
    maintenanceTasks?: {
      description: string;
      trigger_type: 'washes' | 'weeks' | 'months' | 'fixed_date' | 'fixed_months';
      trigger_value: number;
      trigger_day?: number;
      trigger_month?: number;
      trigger_month_list?: number[];
      last_done_at?: string;
      washes_at_last_done?: number;
    }[];
  };

  if (!body.siteId) return NextResponse.json({ error: 'siteId required' }, { status: 400 });

  await dbConnect();

  // From the account itself: a carwash added after logging in isn't in the session yet
  if (session.role === 'owner') {
    const user = await User.findById(session.userId).select('site_ids').lean();
    session.siteIds = ((user?.site_ids as unknown[] | undefined) ?? []).map(String);
    if (!session.siteIds.includes(body.siteId)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const newPrices = await saveProducts(session, body.siteId, Array.isArray(body.products) ? body.products : []);
  await savePrograms(body.siteId, Array.isArray(body.programs) ? body.programs : []);

  const ops: Promise<unknown>[] = [];

  // Update initial tellerstand on site
  ops.push(
    Site.findByIdAndUpdate(body.siteId, {
      site_type: body.siteType ?? 'wasstraat',
      start_car_count: body.tellerstand ?? 0,
      start_car_count_date: body.tellerstandDate ? new Date(body.tellerstandDate) : new Date(),
      start_water_count: body.waterTellerstand ?? 0,
      setup_done: true,
    }),
  );

  // Upsert price config
  if (body.prices) {
    const current = await PriceConfig.findOne({ site_id: body.siteId }).select('chemicals').lean();
    const chemicals = [...((current?.chemicals as { name: string; price_per_unit: number }[] | undefined) ?? [])];
    for (const p of newPrices) {
      const at = chemicals.findIndex((c) => same(c.name, p.name));
      if (at >= 0) chemicals[at] = { ...chemicals[at], price_per_unit: p.price_per_unit };
      else chemicals.push(p);
    }
    ops.push(
      PriceConfig.findOneAndUpdate(
        { site_id: body.siteId },
        { ...body.prices, chemicals, site_id: body.siteId, valid_from: new Date() },
        { upsert: true, new: true },
      ),
    );
  }

  // Create maintenance tasks (skip duplicates by checking description)
  if (body.maintenanceTasks?.length) {
    const existing = await MaintenanceTask.find({ site_id: body.siteId }).select('description').lean();
    const existingDescs = new Set(existing.map((t) => t.description));

    const newTasks = body.maintenanceTasks.filter((t) => t.description?.trim() && !existingDescs.has(t.description));
    if (newTasks.length) {
      ops.push(
        MaintenanceTask.insertMany(
          newTasks.map((t) => ({
            site_id: body.siteId,
            description: t.description,
            trigger_type: t.trigger_type,
            trigger_value: t.trigger_value ?? 0,
            trigger_day: t.trigger_day ?? 0,
            trigger_month: t.trigger_month ?? 0,
            trigger_month_list: t.trigger_month_list ?? [],
            last_done_at: t.last_done_at ? new Date(t.last_done_at) : undefined,
            washes_at_last_done: t.washes_at_last_done ?? 0,
            is_overdue: false,
          })),
        ),
      );
    }
  }

  await Promise.all(ops);

  return NextResponse.json({ ok: true });
}
