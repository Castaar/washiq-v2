import { cookies } from 'next/headers';
import { getLocale, getTranslations } from 'next-intl/server';
import { m } from '@/lib/demo';
import { NavBar } from '@/components/layout/NavBar/NavBar';
import { HistoryList } from '@/components/forms/HistoryList/HistoryList';
import type { HistoryEntry, HistoryProgram } from '@/components/forms/HistoryList/HistoryList';
import { ChemieChart } from '@/components/historiek/ChemieChart/ChemieChart';
import { VerbruikTable } from '@/components/historiek/VerbruikTable/VerbruikTable';
import type { VerbruikProduct } from '@/components/historiek/VerbruikTable/VerbruikTable';
import type { ChemieDataPoint } from '@/components/historiek/ChemieChart/ChemieChart';
import { EventHistoryPanel } from '@/components/historiek/EventHistoryPanel/EventHistoryPanel';
import type { DefectHistoryItem, SchadeHistoryItem, OrderHistoryItem, MaintenanceHistoryItem, StockLedgerItem } from '@/components/historiek/EventHistoryPanel/EventHistoryPanel';
import { dbConnect } from '@/lib/db/mongoose';
import { Site, WashProgram, WeeklyEntry, ChemicalStock, StockReading, User, EnergyBill, PriceConfig, Defect, IncidentSchade, IncidentEhbo, OrderRequest, MaintenanceLog, StockDelivery, StockTransfer, StockAdjustment } from '@/lib/models';
import { getSession } from '@/lib/session';
import type { Types } from 'mongoose';
import { entryDateFilter, statsFromInstant, billBeforeStatsFrom } from '@/lib/statsFrom';
import { counterOffset } from '@/lib/counter';
import { priceAt, pricePerStockUnit } from '@/lib/prices';
import { orderStatusOf, orderStepsOf } from '@/lib/order-status';
import { filterSitesForUser, resolveActiveSite, redirectIfSetupNeeded, redirectWithSiteParam } from '@/lib/getUserSites';
import styles from './page.module.scss';

export default async function HistoriekPage({
  searchParams,
}: {
  searchParams: Promise<{ site?: string }>;
}) {
  const { site } = await searchParams;
  await dbConnect();

  const session = await getSession();
  const th = await getTranslations('historiek');
  const loc = (await getLocale()) === 'fr' ? 'fr-BE' : 'nl-BE';
  const isDemo = session?.demo === true;

  const cookieStore = await cookies();
  const cookieSite = cookieStore.get('glosiv_active_site')?.value;

  const [siteDocs, userDoc] = await Promise.all([
    Site.find({}).select('_id name location start_car_count start_water_count site_type counter_resets stats_from').lean(),
    session ? User.findById(session.userId).select('site_ids role').lean() : null,
  ]);

  const userRole = (userDoc?.role as string) ?? session?.role ?? 'employee';
  const userSiteIds = ((userDoc?.site_ids as Types.ObjectId[]) ?? []).map((id) => id.toString());
  const allowedSites = filterSitesForUser(siteDocs as Parameters<typeof filterSitesForUser>[0], userSiteIds, userRole);
  const siteId = resolveActiveSite(allowedSites, site ?? cookieSite) || null;
  await redirectIfSetupNeeded(siteId ?? '', userRole);
  redirectWithSiteParam('/historiek', { site }, siteId ?? '');
  const siteName = allowedSites.find((s) => s.id === siteId)?.name ?? '';
  const siteDoc = siteDocs.find((s) => (s._id as Types.ObjectId).toString() === siteId);
  // Selfcarwash sites don't track per-program wagen counts, so the
  // wagen/chemie graphs and weekly-ingave list don't apply to them — but
  // the pannes/schade/bestellingen/onderhouden history below is still
  // fully relevant, so only skip the wagen-specific sections, not the page.
  const isSelfcarwash = siteDoc?.site_type === 'selfcarwash';
  const counterResets = ((siteDoc?.counter_resets as { date: string; end_value: number }[] | undefined) ?? []).map((r) => ({ date: r.date, end_value: r.end_value }));
  // Figures before stats_from belong to a previous owner (lib/statsFrom.ts)
  const statsFrom = (siteDoc?.stats_from as string | null | undefined) ?? null;
  const filter = siteId ? { site_id: siteId } : {};
  // The water meter isn't reset: the first ingave after a takeover continues from
  // the previous owner's last reading.
  const lastEntryBeforeStats = statsFrom && siteId
    ? await WeeklyEntry.findOne({ site_id: siteId, week_start: { $lt: new Date(`${statsFrom}T00:00:00Z`) } }).sort({ week_start: -1 }).select('water_tellerstand').lean()
    : null;
  const startCarCount = statsFrom ? counterOffset(counterResets, statsFrom) : ((siteDoc?.start_car_count as number) ?? 0);
  const startWaterCount = lastEntryBeforeStats
    ? ((lastEntryBeforeStats.water_tellerstand as number) ?? 0)
    : ((siteDoc?.start_water_count as number) ?? 0);

  const [programDocs, entryDocs, stockDocs, energyBillDocs, readingDocs, defectDocs, schadeDocs, ehboDocs, orderDocs, maintenanceLogDocs, deliveryDocs, transferDocs, adjustmentDocs] = await Promise.all([
    WashProgram.find(filter).select('_id name tier chemicals').sort({ tier: 1 }).lean(),
    WeeklyEntry.find({ ...filter, ...entryDateFilter(statsFrom) }).sort({ week_start: 1 }).lean(),
    ChemicalStock.find(filter).select('name unit').sort({ name: 1 }).lean(),
    EnergyBill.find(filter).select('year month amount_euro gas_euro').lean(),
    StockReading.find(filter).select('name unit quantity consumption recorded_at recorded_by chemical_id is_invalid').sort({ recorded_at: 1 }).lean(),
    Defect.find(filter).sort({ created_at: -1 }).limit(200).lean(),
    IncidentSchade.find(filter).sort({ created_at: -1 }).limit(200).lean(),
    IncidentEhbo.find(filter).sort({ created_at: -1 }).limit(200).lean(),
    OrderRequest.find(filter).sort({ requested_at: -1 }).limit(200).lean(),
    MaintenanceLog.find(filter).sort({ done_at: -1 }).limit(200).populate('task_id', 'description').populate('done_by', 'name').lean(),
    StockDelivery.find(filter).sort({ delivered_at: -1 }).limit(200).populate('chemical_id', 'name unit').lean(),
    siteId ? StockTransfer.find({ $or: [{ from_site_id: siteId }, { to_site_id: siteId }] }).sort({ transferred_at: -1 }).limit(200).populate('from_site_id', 'name').populate('to_site_id', 'name').lean() : Promise.resolve([]),
    StockAdjustment.find(filter).sort({ adjusted_at: -1 }).limit(200).populate('chemical_id', 'name unit').lean(),
  ]);

  const energyBillsByMonth: Record<string, number> = {};
  const gasBillsByMonth: Record<string, number> = {};
  for (const b of energyBillDocs) {
    if (billBeforeStatsFrom(b.year as number, b.month as number, statsFrom)) continue;
    if (b.amount_euro != null) energyBillsByMonth[`${b.year}-${b.month}`] = b.amount_euro as number;
    if (b.gas_euro != null) gasBillsByMonth[`${b.year}-${b.month}`] = b.gas_euro as number;
  }

  const programs: HistoryProgram[] = programDocs.map((p) => ({
    id: (p._id as Types.ObjectId).toString(),
    name: (p.name as string) ?? '',
    chemicals: ((p.chemicals as string[]) ?? []).map((name: string) => ({ id: name, name, unit: 'L' })),
  }));

  const entries: HistoryEntry[] = [...entryDocs].reverse().map((e) => ({
    id: (e._id as Types.ObjectId).toString(),
    weekStart: (e.week_start as Date).toISOString(),
    createdAt: e.created_at ? (e.created_at as Date).toISOString() : undefined,
    tellerstand: (e as Record<string, unknown>).tellerstand as number ?? 0,
    waterLiters: e.water_liters ?? 0,
    waterTellerstand: (e as Record<string, unknown>).water_tellerstand as number ?? 0,
    energyKw: e.energy_kw ?? 0,
    saltKg: e.salt_kg ?? 0,
    blobLiters: (e as Record<string, unknown>).blob_liters as number ?? 0,
    totalCost: (e as Record<string, unknown>).total_cost as number ?? 0,
    revenue: ((e as Record<string, unknown>).revenue as number | null | undefined) ?? null,
    programCounts: (e.program_counts ?? []).map(
      (pc: { program_id?: { toString(): string }; name?: string; count?: number }) => ({
        programId: pc.program_id?.toString() ?? '',
        name: pc.name ?? '',
        count: pc.count ?? 0,
      }),
    ),
    chemicalUsages: (e.chemical_usages ?? []).map(
      (cu: { chemical_id?: { toString(): string }; name?: string; amount?: number; unit?: string }) => ({
        chemicalId: cu.chemical_id?.toString() ?? cu.name ?? '',
        name: cu.name ?? '',
        amount: cu.amount ?? 0,
        unit: cu.unit ?? 'L',
      }),
    ),
  }));

  // Counts marked "ongeldig" are skipped in every calculation (their neighbours merge).
  // Counts before stats_from are left out, so the first count after it is the baseline.
  const statsFromAt = statsFromInstant(statsFrom);
  const validReadings = readingDocs.filter((r) => !r.is_invalid && (!statsFromAt || (r.recorded_at as Date) >= statsFromAt));
  // Per-product views only show products that still exist: readings of a deleted product
  // (e.g. "Flock" in L, replaced by "Flockmiddel" in kg) would show up as a stray row.
  // Costs per wash keep using every reading, so past months stay complete.
  const existingChem = new Set(stockDocs.map((s) => String(s._id)));
  const productReadings = validReadings.filter((r) => existingChem.has(String(r.chemical_id)));

  // ── Build monthly chart data: chemie-verbruik per product, uit voorraadtellingen ──
  const productReadingNames = [...new Set(productReadings.map((r) => r.name as string))];
  const chemieProducts = productReadingNames.length > 0
    ? productReadingNames.map((name) => ({
        name,
        unit: (productReadings.find((r) => r.name === name)?.unit as string) ?? 'L',
      }))
    : stockDocs.map((s) => ({ name: s.name as string, unit: (s.unit as string) ?? 'L' }));

  const brusselsDay = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels' }).format(d);
  const entryWagens = entryDocs.map((e) => ({
    day: (e.week_start as Date).toISOString().slice(0, 10),
    wagens: ((e.program_counts ?? []) as { count?: number }[]).reduce((sum, pc) => sum + (pc.count ?? 0), 0),
  }));

  // A count period rarely matches a calendar month (a September count is often typed
  // in early October). Spread each period's consumption over the months it covers:
  // by wagens per month, or by days when there are no wagen counts (selfcarwash).
  // Months that received a share of a multi-month period are marked "*" (geschat).
  const chemieChartData: ChemieDataPoint[] = (() => {
    const byMonth = new Map<string, Record<string, number>>();
    const estimated = new Set<string>();
    const addDay = (day: string) => {
      const d = new Date(`${day}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + 1);
      return d.toISOString().slice(0, 10);
    };
    const prevByProduct = new Map<string, Date>();
    for (const r of productReadings) {
      const name = r.name as string;
      const at = r.recorded_at as Date;
      const prev = prevByProduct.get(name);
      prevByProduct.set(name, at);
      if (!prev) continue;
      const consumption = Math.max(0, r.consumption as number);
      const from = brusselsDay(prev);
      const to = brusselsDay(at);
      const weights = new Map<string, number>();
      const periodEntries = entryWagens.filter((e) => e.day > from && e.day <= to && e.wagens > 0);
      if (periodEntries.length > 0) {
        for (const e of periodEntries) weights.set(e.day.slice(0, 7), (weights.get(e.day.slice(0, 7)) ?? 0) + e.wagens);
      } else {
        for (let d = addDay(from); d <= to; d = addDay(d)) weights.set(d.slice(0, 7), (weights.get(d.slice(0, 7)) ?? 0) + 1);
        if (weights.size === 0) weights.set(to.slice(0, 7), 1);
      }
      const total = [...weights.values()].reduce((a, b) => a + b, 0);
      for (const [month, w] of weights) {
        if (!byMonth.has(month)) byMonth.set(month, {});
        const row = byMonth.get(month)!;
        row[name] = Math.round(((row[name] ?? 0) + consumption * (w / total)) * 100) / 100;
        if (weights.size > 1) estimated.add(month);
      }
    }
    return [...byMonth.keys()].sort().map((month) => {
      const label = new Date(`${month}-15T12:00:00Z`).toLocaleDateString(loc, { month: 'short', year: '2-digit', timeZone: 'Europe/Brussels' });
      return { week: estimated.has(month) ? `${label} *` : label, ...byMonth.get(month)! } as ChemieDataPoint;
    });
  })();
  const chemieEstimated = chemieChartData.some((row) => String(row.week).endsWith('*'));

  // ── Chemieverbruik per wagen: verbruik tussen twee tellingen ÷ wagens in die periode ──
  const chemiePerWagenData: ChemieDataPoint[] = (() => {
    const byLabel = new Map<string, ChemieDataPoint>();
    const prevByProduct = new Map<string, Date>();
    for (const r of productReadings) {
      const name = r.name as string;
      const at = r.recorded_at as Date;
      const prev = prevByProduct.get(name);
      prevByProduct.set(name, at);
      if (!prev) continue;
      const from = brusselsDay(prev);
      const to = brusselsDay(at);
      const wagens = entryWagens.filter((e) => e.day > from && e.day <= to).reduce((sum, e) => sum + e.wagens, 0);
      if (wagens <= 0) continue;
      const label = new Date(at).toLocaleDateString(loc, { day: '2-digit', month: '2-digit', timeZone: 'Europe/Brussels' });
      if (!byLabel.has(label)) byLabel.set(label, { week: label });
      byLabel.get(label)![name] = Math.round((Math.max(0, r.consumption as number) / wagens) * 1000) / 1000;
    }
    return [...byLabel.values()];
  })();
  const chemiePerWagenProducts = chemieProducts.map((p) => ({ name: p.name, unit: th('chart.perWagenUnit', { unit: p.unit }) }));

  // ── Per wasbeurt, per maandelijkse ingave: kost in € en verbruik in liter ──
  // Each ingave closes a period (day after the previous ingave → its own date). Water
  // and wagens come from the ingave, energy from the month's bill, chemistry and
  // cloths from the stock counts in that period (counts are made on the ingave date),
  // priced with the price version valid at the ingave date.
  const priceDocs = siteId ? await PriceConfig.find({ site_id: siteId }).select('valid_from water_per_liter chemicals').lean() : [];
  const isCloth = (name: string, unit: string) => /doek/i.test(name) || /^(st|stuks?)$/i.test(unit);
  const isWaterTreatment = (name: string) => /zout|flock/i.test(name);
  const serie = {
    water: th('chart.water'),
    energie: th('chart.energie'),
    chemie: th('chart.chemie'),
    doekjes: th('chart.doekjes'),
  };
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  const costRows: ChemieDataPoint[] = [];
  const literRows: ChemieDataPoint[] = [];
  entryWagens.forEach((e, i) => {
    if (e.wagens <= 0) return;
    const entry = entryDocs[i];
    const at = new Date(entry.week_start as Date);
    const label = at.toLocaleDateString(loc, { month: 'short', year: '2-digit', timeZone: 'UTC' });
    const price = priceAt(priceDocs as { valid_from?: Date; water_per_liter?: number; chemicals?: { name: string; price_per_unit?: number; price_unit?: string; liters_per_1000kg?: number }[] }[], at);
    const waterM3 = (entry.water_liters as number) ?? 0;
    const bill = energyBillsByMonth[`${at.getUTCFullYear()}-${at.getUTCMonth() + 1}`];
    const cost: ChemieDataPoint = { week: label };
    const liters: ChemieDataPoint = { week: label };
    if (waterM3 > 0) {
      cost[serie.water] = r2((waterM3 * (price?.water_per_liter ?? 0)) / e.wagens);
      liters[serie.water] = r2((waterM3 * 1000) / e.wagens);
    }
    if (bill) cost[serie.energie] = r2(bill / e.wagens);
    // Stock counts in this period (none before the first ingave: no start point)
    const prevDay = i > 0 ? entryWagens[i - 1].day : null;
    if (prevDay) {
      let chemEuro = 0, clothEuro = 0, chemLiters = 0, hasChem = false, hasCloth = false;
      const perProduct = new Map<string, { unit: string; amount: number }>();
      for (const r of validReadings) {
        const day = brusselsDay(r.recorded_at as Date);
        if (day <= prevDay || day > e.day || r.consumption == null) continue;
        const name = r.name as string;
        const cur = perProduct.get(name) ?? { unit: (r.unit as string) ?? '', amount: 0 };
        cur.amount += r.consumption as number;
        perProduct.set(name, cur);
      }
      for (const [name, { unit, amount }] of perProduct) {
        // A product whose stock rose without a logged delivery has no usable figure
        const used = Math.max(0, amount);
        const euro = used * pricePerStockUnit(price?.chemicals?.find((c) => c.name === name));
        if (isCloth(name, unit)) { clothEuro += euro; hasCloth = true; continue; }
        chemEuro += euro; hasChem = true;
        if (/^l$/i.test(unit) && !isWaterTreatment(name)) chemLiters += used;
      }
      if (hasChem) {
        cost[serie.chemie] = r2(chemEuro / e.wagens);
        liters[serie.chemie] = r3(chemLiters / e.wagens);
      }
      if (hasCloth) cost[serie.doekjes] = r2(clothEuro / e.wagens);
    }
    if (Object.keys(cost).length > 1) costRows.push(cost);
    if (Object.keys(liters).length > 1) literRows.push(liters);
  });
  const costProducts = [serie.water, serie.energie, serie.chemie, serie.doekjes].map((name) => ({ name, unit: th('chart.euroPerWasbeurt') }));
  // Total cost per wasbeurt over time: the sum of the parts above. Only periods with a
  // chemistry figure (it needs a previous stock count), else the total looks too low.
  const totalSerie = th('chart.totaal');
  const totalRows: ChemieDataPoint[] = costRows
    .filter((row) => typeof row[serie.chemie] === 'number')
    .map((row) => ({
      week: row.week,
      [totalSerie]: r2([serie.water, serie.energie, serie.chemie, serie.doekjes].reduce((sum, k) => sum + (typeof row[k] === 'number' ? (row[k] as number) : 0), 0)),
    }));
  const totalProducts = [{ name: totalSerie, unit: th('chart.euroPerWasbeurt') }];
  const literProducts = [serie.water, serie.chemie].map((name) => ({ name, unit: th('chart.literPerWasbeurt') }));

  // ── Verbruik in liters per periode tussen twee tellingen ──────
  const [ledgerDeliveries, ledgerTransfers, ledgerAdjustments] = siteId
    ? await Promise.all([
        StockDelivery.find({ site_id: siteId, chemical_id: { $ne: null } }).select('chemical_id quantity delivered_at').lean(),
        StockTransfer.find({ $or: [{ from_site_id: siteId }, { to_site_id: siteId }] }).select('from_chemical_id to_chemical_id quantity transferred_at').lean(),
        StockAdjustment.find({ site_id: siteId }).select('chemical_id quantity adjusted_at').lean(),
      ])
    : [[], [], []];
  const fmtShort = (d: Date) => d.toLocaleDateString(loc, { day: '2-digit', month: '2-digit', year: '2-digit', timeZone: 'Europe/Brussels' });
  const idStr = (v: unknown) => (v as { toString(): string } | null | undefined)?.toString() ?? '';
  const sumIn = <T,>(rows: T[], pick: (r: T) => { id: string; at: Date; q: number }, cid: string, from: Date, to: Date) =>
    rows.map(pick).filter((r) => r.id === cid && r.at > from && r.at <= to).reduce((sum, r) => sum + r.q, 0);
  const verbruikProducts: VerbruikProduct[] = (() => {
    const byChem = new Map<string, { name: string; unit: string; list: typeof readingDocs }>();
    for (const r of productReadings) {
      const cid = idStr(r.chemical_id);
      if (!byChem.has(cid)) byChem.set(cid, { name: r.name as string, unit: (r.unit as string) ?? '', list: [] });
      byChem.get(cid)!.list.push(r);
    }
    const out: VerbruikProduct[] = [];
    for (const [cid, { name, unit, list }] of byChem) {
      const periods = [];
      for (let i = 1; i < list.length; i++) {
        const prev = list[i - 1];
        const cur = list[i];
        const from = prev.recorded_at as Date;
        const to = cur.recorded_at as Date;
        const delivered = sumIn(ledgerDeliveries, (d) => ({ id: idStr(d.chemical_id), at: d.delivered_at as Date, q: (d.quantity as number) ?? 0 }), cid, from, to);
        const tIn = sumIn(ledgerTransfers, (t) => ({ id: idStr(t.to_chemical_id), at: t.transferred_at as Date, q: (t.quantity as number) ?? 0 }), cid, from, to);
        const tOut = sumIn(ledgerTransfers, (t) => ({ id: idStr(t.from_chemical_id), at: t.transferred_at as Date, q: (t.quantity as number) ?? 0 }), cid, from, to);
        const adjusted = sumIn(ledgerAdjustments, (a) => ({ id: idStr(a.chemical_id), at: a.adjusted_at as Date, q: (a.quantity as number) ?? 0 }), cid, from, to);
        const f = brusselsDay(from);
        const t = brusselsDay(to);
        // A count at the end of a day (month-end ingave: 23:59) closes that day, so the
        // next period starts the day after: 31/10 23:59 -> "01/11".
        const endOfDay = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Brussels', hour: '2-digit', minute: '2-digit' }).format(from) === '23:59';
        periods.push({
          from: fmtShort(endOfDay ? new Date(from.getTime() + 61_000) : from),
          to: fmtShort(to),
          start: (prev.quantity as number) ?? 0,
          delivered,
          transferred: tIn - tOut,
          adjusted,
          end: (cur.quantity as number) ?? 0,
          consumption: (cur.consumption as number) ?? 0,
          wagens: entryWagens.filter((e) => e.day > f && e.day <= t).reduce((sum, e) => sum + e.wagens, 0),
          skipped: readingDocs
            .filter((x) => x.is_invalid && idStr(x.chemical_id) === cid && (x.recorded_at as Date) > from && (x.recorded_at as Date) < to)
            .map((x) => fmtShort(x.recorded_at as Date)),
        });
      }
      out.push({ name, unit, periods: periods.reverse() });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  })();

  // ── Historiek van pannes/schade/bestellingen/onderhouden ────────
  const defectHistory: DefectHistoryItem[] = defectDocs.map((d) => ({
    id: (d._id as Types.ObjectId).toString(),
    omschrijving: (d.omschrijving as string) || '',
    ernst: (d.ernst as string) || 'medium',
    isResolved: Boolean(d.is_resolved),
    reportedByName: (d.reported_by_name as string) || '',
    resolvedByName: (d.resolved_by_name as string) || '',
    resolvedAt: d.is_resolved && d.resolved_at ? (d.resolved_at as Date).toISOString() : null,
    createdAt: (d.created_at as Date).toISOString(),
    siteId: siteId ?? '',
    payload: {
      type: 'defect' as const,
      isResolved: Boolean(d.is_resolved),
      resolvedByName: (d.resolved_by_name as string) || '',
      reportedBy: (d.reported_by_name as string) || '',
      date: new Date(d.created_at as Date).toLocaleDateString(loc, { day: '2-digit', month: '2-digit', year: 'numeric' }),
      omschrijving: (d.omschrijving as string) || '',
      ernst: (d.ernst as string) || 'medium',
      photos: (d.photos as string[]) ?? [],
    },
  }));
  // Latest activity first: a repair today moves the defect to the top
  defectHistory.sort((a, b) => (b.resolvedAt ?? b.createdAt).localeCompare(a.resolvedAt ?? a.createdAt));

  const schadeHistory: SchadeHistoryItem[] = [
    ...schadeDocs.map((s) => ({
      id: (s._id as Types.ObjectId).toString(),
      kind: 'schade' as const,
      title: (s.merk_model as string) || th('fallback.schade'),
      subtitle: (s.omschrijving as string) || '',
      reportedByName: (s.reported_by_name as string) || '',
      createdAt: (s.created_at as Date).toISOString(),
      siteId: siteId ?? '',
      payload: {
        type: 'schade' as const,
        isResolved: Boolean(s.is_resolved),
        resolvedByName: (s.resolved_by_name as string) || '',
        reportedBy: (s.reported_by_name as string) || '',
        date: new Date(s.created_at as Date).toLocaleDateString(loc, { day: '2-digit', month: '2-digit', year: 'numeric' }),
        typeVoertuig: (s.type_voertuig as string) || '',
        merkModel: (s.merk_model as string) || '',
        nummerplaat: m(isDemo, (s.nummerplaat as string)) || '',
        naamEigenaar: m(isDemo, (s.naam_eigenaar as string)) || '',
        telGsm: m(isDemo, (s.tel_gsm as string)) || '',
        email: m(isDemo, (s.email as string)) || '',
        omschrijving: (s.omschrijving as string) || '',
        onbetwist: Boolean(s.onbetwist),
        installatiefout: Boolean(s.installatiefout),
        klantVerantwoordelijk: Boolean(s.klant_verantwoordelijk),
        verzekeringsdocumenten: Boolean(s.verzekeringsdocumenten),
        photos: isDemo ? [] : ((s.photos as string[]) ?? []),
      },
    })),
    ...ehboDocs.map((e) => ({
      id: (e._id as Types.ObjectId).toString(),
      kind: 'ehbo' as const,
      title: m(isDemo, (e.naam_slachtoffer as string)) || th('fallback.ehbo'),
      subtitle: (e.verwonding as string) || '',
      reportedByName: (e.reported_by_name as string) || '',
      createdAt: (e.created_at as Date).toISOString(),
      siteId: siteId ?? '',
      payload: {
        type: 'ehbo' as const,
        isResolved: Boolean(e.is_resolved),
        resolvedByName: (e.resolved_by_name as string) || '',
        reportedBy: (e.reported_by_name as string) || '',
        date: new Date(e.created_at as Date).toLocaleDateString(loc, { day: '2-digit', month: '2-digit', year: 'numeric' }),
        uur: (e.uur as string) || '',
        naamSlachtoffer: m(isDemo, (e.naam_slachtoffer as string)) || '',
        afdelingLocatie: (e.afdeling_locatie as string) || '',
        verwonding: (e.verwonding as string) || '',
        ehboHandeling: (e.ehbo_handeling as string) || '',
        ehboVerlener: (e.ehbo_verlener as string) || '',
        beschrijving: (e.beschrijving as string) || '',
        dokterNodig: Boolean(e.dokter_nodig),
        photos: (e.photos as string[]) ?? [],
      },
    })),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const orderHistory: OrderHistoryItem[] = orderDocs.map((o) => ({
    id: (o._id as Types.ObjectId).toString(),
    itemName: (o.item_name as string) || '',
    details: (o.details as string) || '',
    isHandled: Boolean(o.is_handled),
    requestedByName: (o.requested_by_name as string) || '',
    requestedAt: (o.requested_at as Date).toISOString(),
    status: orderStatusOf(o),
    lastStep: (() => { const st = orderStepsOf(o); return st.length > 1 ? st[st.length - 1] : null; })(),
  }));

  // Undo only applies to the most recent completion of a task.
  const latestLogPerTask = new Map<string, string>();
  for (const l of maintenanceLogDocs) {
    const tid = ((l.task_id as unknown as { _id?: Types.ObjectId } | null)?._id)?.toString();
    if (tid && !latestLogPerTask.has(tid)) latestLogPerTask.set(tid, (l._id as Types.ObjectId).toString());
  }

  const maintenanceHistory: MaintenanceHistoryItem[] = maintenanceLogDocs.map((l) => ({
    id: (l._id as Types.ObjectId).toString(),
    taskId: ((l.task_id as unknown as { _id?: Types.ObjectId } | null)?._id)?.toString() ?? '',
    canUndo: latestLogPerTask.get(((l.task_id as unknown as { _id?: Types.ObjectId } | null)?._id)?.toString() ?? '') === (l._id as Types.ObjectId).toString(),
    description: (l.task_id as unknown as { description?: string } | null)?.description ?? '',
    notes: (l.notes as string) || '',
    doneByName: (l.done_by as unknown as { name?: string } | null)?.name ?? '',
    doneAt: (l.done_at as Date).toISOString(),
  }));

  const readerIds = [...new Set(readingDocs.map((r) => (r.recorded_by as Types.ObjectId | undefined)?.toString()).filter(Boolean))] as string[];
  const readerDocs = readerIds.length > 0 ? await User.find({ _id: { $in: readerIds } }).select('name').lean() : [];
  const readerName = new Map(readerDocs.map((u) => [(u._id as Types.ObjectId).toString(), (u.name as string) ?? '']));
  // The earliest count per product is a baseline (no consumption derivable).
  const firstReadingIds = new Set<string>();
  const seenChem = new Set<string>();
  for (const r of validReadings) {
    const cid = (r.chemical_id as Types.ObjectId | undefined)?.toString() ?? (r.name as string);
    if (!seenChem.has(cid)) { seenChem.add(cid); firstReadingIds.add((r._id as Types.ObjectId).toString()); }
  }

  const stockLedger: StockLedgerItem[] = [
    ...deliveryDocs.map((d): StockLedgerItem => {
      const chem = d.chemical_id as unknown as { name?: string; unit?: string } | null;
      return {
        id: (d._id as Types.ObjectId).toString(),
        kind: 'delivery',
        title: th('ledger.levering', { name: chem?.name ? chem.name : ((d.note as string) || th('fallback.diverse')) }),
        detail: chem?.name ? `+${((d.quantity as number) ?? 0).toLocaleString(loc)} ${chem.unit ?? ''}${d.note ? ` — ${d.note}` : ''}` : '',
        quantity: chem?.name ? ((d.quantity as number) ?? 0) : undefined,
        byName: (d.logged_by_name as string) || '',
        at: (d.delivered_at as Date).toISOString(),
      };
    }),
    ...transferDocs.map((t): StockLedgerItem => {
      const from = (t.from_site_id as unknown as { _id?: Types.ObjectId; name?: string } | null);
      const to = (t.to_site_id as unknown as { _id?: Types.ObjectId; name?: string } | null);
      const outgoing = from?._id?.toString() === siteId;
      const qty = ((t.quantity as number) ?? 0).toLocaleString(loc);
      return {
        id: (t._id as Types.ObjectId).toString(),
        kind: outgoing ? 'transfer-out' : 'transfer-in',
        title: outgoing ? th('ledger.verplaatstNaar', { site: to?.name ?? '?', name: String(t.name) }) : th('ledger.ontvangenVan', { site: from?.name ?? '?', name: String(t.name) }),
        detail: `${outgoing ? '−' : '+'}${qty} ${t.unit ?? ''}`,
        byName: (t.logged_by_name as string) || '',
        at: (t.transferred_at as Date).toISOString(),
      };
    }),
    ...adjustmentDocs.map((a): StockLedgerItem => {
      const chem = a.chemical_id as unknown as { name?: string; unit?: string } | null;
      const q = (a.quantity as number) ?? 0;
      return {
        id: (a._id as Types.ObjectId).toString(),
        kind: 'adjustment',
        title: th('ledger.correctie', { name: chem?.name ?? th('fallback.product') }),
        detail: th('ledger.correctieDetail', { from: ((a.from_value as number) ?? 0).toLocaleString(loc), to: ((a.to_value as number) ?? 0).toLocaleString(loc), unit: chem?.unit ?? '', delta: `${q >= 0 ? '+' : '−'}${Math.abs(q).toLocaleString(loc)}` }),
        byName: (a.logged_by_name as string) || '',
        at: (a.adjusted_at as Date).toISOString(),
      };
    }),
    ...readingDocs.map((r): StockLedgerItem => {
      const isFirst = firstReadingIds.has((r._id as Types.ObjectId).toString());
      const q = ((r.quantity as number) ?? 0).toLocaleString(loc);
      const c = Math.round(((r.consumption as number) ?? 0) * 100) / 100;
      return {
        id: (r._id as Types.ObjectId).toString(),
        kind: 'reading',
        title: th(r.is_invalid ? 'ledger.tellingOngeldig' : 'ledger.telling', { name: String(r.name) }),
        detail: r.is_invalid
          ? th('ledger.voorraadOngeldig', { qty: q, unit: String(r.unit ?? '') })
          : isFirst
          ? th('ledger.voorraadBegin', { qty: q, unit: String(r.unit ?? '') })
          : th('ledger.voorraadVerbruik', { qty: q, unit: String(r.unit ?? ''), consumption: c.toLocaleString(loc) }),
        quantity: (r.quantity as number) ?? 0,
        invalid: Boolean(r.is_invalid),
        byName: readerName.get((r.recorded_by as Types.ObjectId | undefined)?.toString() ?? '') ?? '',
        at: (r.recorded_at as Date).toISOString(),
      };
    }),
  ].sort((a, b) => b.at.localeCompare(a.at));

  const backHref = siteId ? `/wekelijkse-ingave?site=${siteId}` : '/wekelijkse-ingave';

  return (
    <div className={styles.root}>
      <NavBar sites={allowedSites} activeSiteId={siteId ?? ''} backHref={backHref} />
      <main className={styles.main}>

        {/* ── Kost en verbruik per wasbeurt ───────────────────── */}
        {!isSelfcarwash && (
          <div className={styles.card}>
            <div className={styles.header}>
              <h2 className={styles.title}>{th('totaalPerWasbeurtTitle', { site: siteName })}</h2>
              <p className={styles.subtitle}>{th('totaalPerWasbeurtSub')}</p>
            </div>
            <ChemieChart data={totalRows} products={totalProducts} />
          </div>
        )}
        {!isSelfcarwash && (
          <div className={styles.card}>
            <div className={styles.header}>
              <h2 className={styles.title}>{th('kostPerWasbeurtTitle', { site: siteName })}</h2>
              <p className={styles.subtitle}>{th('kostPerWasbeurtSub')}</p>
            </div>
            <ChemieChart data={costRows} products={costProducts} />
          </div>
        )}
        {!isSelfcarwash && (
          <div className={styles.card}>
            <div className={styles.header}>
              <h2 className={styles.title}>{th('literPerWasbeurtTitle', { site: siteName })}</h2>
              <p className={styles.subtitle}>{th('literPerWasbeurtSub')}</p>
            </div>
            <ChemieChart data={literRows} products={literProducts} rightAxis={[serie.chemie]} />
          </div>
        )}

        {/* ── Chemieverbruik uit voorraadtellingen ───────────────── */}
        <div className={styles.card}>
          <div className={styles.header}>
            <h2 className={styles.title}>{th('chemieMaandTitle', { site: siteName })}</h2>
            <p className={styles.subtitle}>{th('chemieMaandSub')}{chemieEstimated ? ` ${th('chemieMaandGeschat')}` : ''}</p>
          </div>
          <ChemieChart data={chemieChartData} products={chemieProducts} />
        </div>

        {/* ── Verbruik in liters tussen tellingen ─────────────────── */}
        <div className={styles.card}>
          <div className={styles.header}>
            <h2 className={styles.title}>{th('tussenTellingenTitle', { site: siteName })}</h2>
            <p className={styles.subtitle}>{th('tussenTellingenSub')}</p>
          </div>
          <VerbruikTable products={verbruikProducts} />
        </div>

        {/* ── Chemieverbruik per wagen ───────────────────────────── */}
        {!isSelfcarwash && (
          <div className={styles.card}>
            <div className={styles.header}>
              <h2 className={styles.title}>{th('chemiePerWagenTitle', { site: siteName })}</h2>
              <p className={styles.subtitle}>{th('chemiePerWagenSub')}</p>
            </div>
            <ChemieChart data={chemiePerWagenData} products={chemiePerWagenProducts} />
          </div>
        )}

        {/* ── Historiek pannes/schade/bestellingen/onderhouden ────── */}
        <div className={styles.card}>
          <div className={styles.header}>
            <h2 className={styles.title}>{th('historiekTitle', { site: siteName })}</h2>
            <p className={styles.subtitle}>{th('historiekSub')}</p>
          </div>
          <EventHistoryPanel
            defects={defectHistory}
            schades={schadeHistory}
            orders={orderHistory}
            maintenance={maintenanceHistory}
            stockLedger={stockLedger}
          />
        </div>

        {/* ── Maandelijkse ingaves lijst ─────────────────────────── */}
        <div className={styles.card}>
          <div className={styles.header}>
            <h1 className={styles.title}>{th('ingavesTitle', { site: siteName })}</h1>
          </div>
          <HistoryList entries={entries} programs={programs} startCarCount={startCarCount} startWaterCount={startWaterCount} siteId={siteId ?? ''} energyBillsByMonth={energyBillsByMonth} gasBillsByMonth={gasBillsByMonth} isSelfcarwash={isSelfcarwash} counterResets={counterResets} startDay={statsFrom ?? undefined} />
        </div>
      </main>
    </div>
  );
}
