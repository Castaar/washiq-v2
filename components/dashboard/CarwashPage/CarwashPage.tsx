import Link from 'next/link';
import { m } from '@/lib/demo';
import Image from 'next/image';
import { getLocale, getTranslations } from 'next-intl/server';
import { dbConnect } from '@/lib/db/mongoose';
import { getTranslationMap, translateContent } from '@/lib/contentTranslations';
import {
  WeeklyEntry,
  WashProgram,
  ChemicalStock,
  MaintenanceTask,
  MaintenanceLog,
  PriceConfig,
  Site,
  User,
  DailyChecklist,
  IncidentSchade,
  IncidentEhbo,
  Defect,
  StockDelivery,
  StockReading,
  EnergyBill,
  Verlof,
  AttendanceLog,
  OrderRequest,
  IntegrationDay,
  SiteIntegration,
} from '@/lib/models';
import { ProgrammaCard } from '@/components/dashboard/ProgrammaCard/ProgrammaCard';
import type { ProgramOption } from '@/components/dashboard/ProgrammaCard/ProgrammaCard';
import { OmzetCard, type OmzetRow } from '@/components/dashboard/OmzetCard/OmzetCard';
import { WaterCard, type WaterCardProps } from '@/components/dashboard/WaterCard/WaterCard';
import { LiveWaterTank } from '@/components/dashboard/LiveWaterTank/LiveWaterTank';
import { liveUsage } from '@/lib/live-usage';
import { hasWaterMeter, waterOverview, waterPerIngave } from '@/lib/water';
import { previousTellerstand } from '@/lib/tellerstand';
import { orderStatusOf, orderStepsOf } from '@/lib/order-status';
import { addDays as addDaysStr, brusselsDay as brusselsDayStr } from '@/lib/integrations';
import { AlertsPanel } from '@/components/dashboard/AlertsPanel/AlertsPanel';
import { VoorraadPanel } from '@/components/dashboard/VoorraadPanel/VoorraadPanel';
import { LogboekPanel } from '@/components/logboek/LogboekPanel/LogboekPanel';
import type { LogEntry } from '@/components/logboek/LogboekPanel/LogboekPanel';
import type { AlertItem, AlertsPanelData, VoorraadItem, ConsumptionData, DagfichePayload, IncidentSchadePayload, IncidentEhboPayload, DefectPayload, MaintenanceTaskPayload } from '@/lib/types/dashboard';
import { computeIsOverdue, computeIsApproaching, washesRemaining } from '@/lib/maintenance';
import { priceAt, pricePerStockUnit } from '@/lib/prices';
import { isBeforeStatsFrom, statsFromInstant, billBeforeStatsFrom } from '@/lib/statsFrom';
import { counterOffset } from '@/lib/counter';
import { buildSessions } from '@/lib/attendance-hours';
import styles from './CarwashPage.module.scss';
import type { Types } from 'mongoose';
import { currentTellerstand as liveCounter } from '@/lib/live-counter';
import { SupplierOrder } from '@/lib/models';
import { isSupplierOrderOpen, serializeSupplierOrder } from '@/lib/supplier-orders';

// Monday (00:00 UTC) of the ISO week containing the given date
function mondayOf(date: Date): Date {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayOfWeek = d.getUTCDay() || 7; // Sunday -> 7
  d.setUTCDate(d.getUTCDate() - (dayOfWeek - 1));
  return d;
}

const MAINTENANCE_LOG_TASK_FIELDS = 'description trigger_type trigger_value trigger_day trigger_month trigger_month_list washes_at_last_done last_done_at';

// Dashboard modal data for a done-maintenance log. The washes count is stored on the
// task, not the log, so it only describes this log when it is the task's latest completion.
function maintenanceLogPayload(
  l: { task_id?: unknown; done_at?: unknown; notes?: unknown; done_by_name?: unknown },
  fmtDate: (d: Date) => string,
): MaintenanceTaskPayload | undefined {
  const task = l.task_id as {
    _id: Types.ObjectId;
    description?: string;
    trigger_type?: MaintenanceTaskPayload['triggerType'];
    trigger_value?: number;
    trigger_day?: number;
    trigger_month?: number;
    trigger_month_list?: number[];
    washes_at_last_done?: number;
    last_done_at?: Date | null;
  } | null;
  if (!task) return undefined;
  const doneAt = new Date(l.done_at as Date);
  const isLatest = task.last_done_at != null && new Date(task.last_done_at).getTime() === doneAt.getTime();
  return {
    type: 'maintenance_task',
    description: task.description ?? '',
    triggerType: task.trigger_type ?? 'washes',
    triggerValue: task.trigger_value ?? 0,
    triggerDay: task.trigger_day,
    triggerMonth: task.trigger_month,
    triggerMonthList: task.trigger_month_list,
    lastDoneAt: fmtDate(doneAt),
    washesAtLastDone: isLatest ? task.washes_at_last_done : undefined,
    taskId: task._id.toString(),
    canUndo: true,
    notes: (l.notes as string) ?? '',
    doneByName: (l.done_by_name as string) || undefined,
  };
}

export async function CarwashPage({
  siteId: propSiteId,
  siteType = 'wasstraat',
  period = 'month',
  view = 'prijs',
  usage = 'totaal',
  refDate,
  sites,
  addHref,
  addLabel,
  userRole = 'employee',
  recentLogs = [],
  isDemo = false,
  userName = '',
  userId = '',
}: {
  siteId?: string;
  siteType?: 'wasstraat' | 'selfcarwash';
  period?: 'week' | 'month';
  view?: 'prijs' | 'liter';
  usage?: 'totaal' | 'wagen';
  refDate?: string;
  sites?: { id: string; name: string; location: string }[];
  addHref?: string;
  addLabel?: string;
  userRole?: string;
  recentLogs?: LogEntry[];
  isDemo?: boolean;
  userId?: string;
  userName?: string;
}) {
  const isSelfCarwash = siteType === 'selfcarwash';
  await dbConnect();
  const locale = await getLocale();
  const contentTranslations = await getTranslationMap(locale);
  const t = await getTranslations('dashboard');
  const tp = await getTranslations('carwashPage');
  const tm = await getTranslations('modals');
  const ti = await getTranslations('incidenten');
  const tCommon = await getTranslations('common');
  const tOrders = await getTranslations('orders');
  const tSupplier = await getTranslations('leveranciersBestellingen');
  const dateLocale = locale === 'fr' ? 'fr-BE' : 'nl-BE';

  // ── Resolve site ─────────────────────────────────────────────
  const resolvedSite = propSiteId
    ? await Site.findById(propSiteId).select('_id name owner_id start_car_count counter_resets stats_from').lean()
    : await Site.findOne({}).select('_id name owner_id start_car_count counter_resets stats_from').lean();
  const siteName = (resolvedSite as Record<string, unknown>)?.name as string ?? '';
  const siteId = resolvedSite ? (resolvedSite._id as Types.ObjectId).toString() : null;
  const filter = siteId ? { site_id: siteId } : {};

  // ── Reference date: which period the owner is currently viewing ──
  const viewedDate = refDate && /^\d{4}-\d{2}-\d{2}$/.test(refDate) ? new Date(`${refDate}T00:00:00Z`) : new Date();
  const logDateStr = viewedDate.toISOString().slice(0, 10);
  const dayStart = new Date(Date.UTC(viewedDate.getUTCFullYear(), viewedDate.getUTCMonth(), viewedDate.getUTCDate()));
  const dayEnd = new Date(dayStart); dayEnd.setUTCDate(dayEnd.getUTCDate() + 1);
  const prevDayStr = new Date(dayStart.getTime() - 86400000).toISOString().slice(0, 10);
  const nextDayStr = new Date(dayEnd).toISOString().slice(0, 10);
  const todayStr = new Date().toISOString().slice(0, 10);
  const curYear = viewedDate.getUTCFullYear();
  const curMonth = viewedDate.getUTCMonth() + 1;
  const prevMonth = curMonth === 1 ? 12 : curMonth - 1;
  const prevYear  = curMonth === 1 ? curYear - 1 : curYear;

  // Calendar-month boundaries for the viewed month and the one before it
  const curMonthStart  = new Date(Date.UTC(curYear, curMonth - 1, 1));
  const curMonthEnd    = new Date(Date.UTC(curYear, curMonth, 1));
  const prevMonthStart = new Date(Date.UTC(prevYear, prevMonth - 1, 1));
  const prevMonthEnd   = curMonthStart;

  // ISO-week boundaries for the viewed week and the one before it
  const curWeekStart  = mondayOf(viewedDate);
  const prevWeekStart = new Date(curWeekStart); prevWeekStart.setUTCDate(prevWeekStart.getUTCDate() - 7);

  // ── Fetch all data in parallel ───────────────────────────────
  const today = new Date();

  // Both batches are independent (day-log batch only needs dayStart/dayEnd,
  // not the results of the first) — fired together to save a Mongo round trip.
  const [
    entriesRaw, monthEntriesRaw, prevMonthEntriesRaw, lastTwoEntries, programs, priceConfigs, stocks, tasks, logs, checklists, openDefects, openSchades, energyBillCurRaw, energyBillPrevRaw, readingsRaw, openOrderRequests, allEntriesLiteRaw,
    dayAttendance, dayDeliveries, dayChecklists, dayMaintenanceLogs, daySchades, dayEhbos, dayDefects,
  ] = await Promise.all([
    period === 'week'
      ? WeeklyEntry.find({ ...filter, week_start: { $in: [curWeekStart, prevWeekStart] } }).lean()
      : Promise.resolve([]),
    // Fetched unconditionally (not just for period==='month') — chemistry cost is always monthly, regardless of the week/month toggle
    WeeklyEntry.find({ ...filter, week_start: { $gte: curMonthStart, $lt: curMonthEnd } }).lean(),
    WeeklyEntry.find({ ...filter, week_start: { $gte: prevMonthStart, $lt: prevMonthEnd } }).lean(),
    WeeklyEntry.find(filter).sort({ week_start: -1 }).limit(2).lean(),
    WashProgram.find(filter).sort({ tier: 1 }).lean(),
    PriceConfig.find(filter).sort({ valid_from: -1 }).lean(),
    ChemicalStock.find(filter).sort({ name: 1 }).lean(),
    MaintenanceTask.find(filter).lean(),
    MaintenanceLog.find(filter).sort({ done_at: -1 }).limit(10).populate('task_id', MAINTENANCE_LOG_TASK_FIELDS).lean(),
    DailyChecklist.find(filter).sort({ submitted_at: -1 }).limit(7).lean(),
    // Unresolved defects/pannes — stay visible on the dashboard until marked resolved,
    // regardless of which day they were originally reported.
    Defect.find({ ...filter, $or: [{ is_resolved: false }, { is_resolved: { $exists: false } }] }).sort({ created_at: -1 }).limit(8).lean(),
    // Unresolved schadegevallen — same "stays visible until resolved" rule as
    // defects, since an unhandled damage claim is just as actionable.
    IncidentSchade.find({ ...filter, $or: [{ is_resolved: false }, { is_resolved: { $exists: false } }] }).sort({ created_at: -1 }).limit(8).lean(),
    siteId ? EnergyBill.findOne({ site_id: siteId, year: curYear,  month: curMonth  }).lean() : null,
    siteId ? EnergyBill.findOne({ site_id: siteId, year: prevYear, month: prevMonth }).lean() : null,
    // All stock readings for this site, oldest first — used to derive monthly chemistry consumption
    StockReading.find({ ...filter, is_invalid: { $ne: true } }).select('name unit consumption recorded_at').sort({ recorded_at: 1 }).lean(),
    // Pending orders — stay visible until marked handled, regardless of the day/period toggle
    // Open = aangevraagd or besteld (older requests without a status: from is_handled)
    siteId ? OrderRequest.find({
      site_id: siteId,
      $or: [{ status: { $in: ['aangevraagd', 'besteld'] } }, { status: { $exists: false } }, { status: null }],
    }).sort({ requested_at: -1 }).lean() : [],
    // Every ingave's date + wagens — chemistry per wagen divides a count period's consumption by the wagens in that period
    WeeklyEntry.find(filter).select('week_start program_counts revenue water_liters').sort({ week_start: 1 }).lean(),
    // ── Day log (owner/developer "Meldingen" tab: only the selected day) ──
    AttendanceLog.find({ ...filter, timestamp: { $gte: dayStart, $lt: dayEnd } }).sort({ timestamp: -1 }).lean(),
    StockDelivery.find({ ...filter, delivered_at: { $gte: dayStart, $lt: dayEnd } }).sort({ delivered_at: -1 }).populate('chemical_id', 'name').populate('logged_by', 'name').lean(),
    DailyChecklist.find({ ...filter, submitted_at: { $gte: dayStart, $lt: dayEnd } }).sort({ submitted_at: -1 }).lean(),
    MaintenanceLog.find({ ...filter, done_at: { $gte: dayStart, $lt: dayEnd } }).sort({ done_at: -1 }).populate('task_id', MAINTENANCE_LOG_TASK_FIELDS).lean(),
    IncidentSchade.find({ ...filter, created_at: { $gte: dayStart, $lt: dayEnd } }).sort({ created_at: -1 }).lean(),
    IncidentEhbo.find({ ...filter, created_at: { $gte: dayStart, $lt: dayEnd } }).sort({ created_at: -1 }).lean(),
    // Reported that day, or resolved that day (a repair shows on the day it was done)
    Defect.find({ ...filter, $or: [{ created_at: { $gte: dayStart, $lt: dayEnd } }, { resolved_at: { $gte: dayStart, $lt: dayEnd } }] }).sort({ created_at: -1 }).lean(),
  ]);

  // Figures before stats_from belong to a previous owner (lib/statsFrom.ts): left out
  // of every statistic here. Maintenance keeps using the real latest tellerstand.
  const statsFrom = ((resolvedSite as Record<string, unknown> | null)?.stats_from as string | null | undefined) ?? null;
  const counterResets = ((resolvedSite as Record<string, unknown> | null)?.counter_resets as { date: string; end_value: number }[] | undefined) ?? [];
  const keepEntry = (e: { week_start?: unknown }) => !isBeforeStatsFrom(new Date(e.week_start as Date).toISOString().slice(0, 10), statsFrom);
  const statsFromAt = statsFromInstant(statsFrom);
  const entries = entriesRaw.filter(keepEntry);
  const monthEntries = monthEntriesRaw.filter(keepEntry);
  const prevMonthEntries = prevMonthEntriesRaw.filter(keepEntry);
  const allEntriesLite = allEntriesLiteRaw.filter(keepEntry);
  const readings = readingsRaw.filter((r) => !statsFromAt || (r.recorded_at as Date) >= statsFromAt);
  const energyBillCur = billBeforeStatsFrom(curYear, curMonth, statsFrom) ? null : energyBillCurRaw;
  const energyBillPrev = billBeforeStatsFrom(prevYear, prevMonth, statsFrom) ? null : energyBillPrevRaw;

  const latestAnyEntry = lastTwoEntries[0] ?? null;
  const statsEntries = lastTwoEntries.filter(keepEntry);
  const latestEntry = statsEntries[0] ?? null;
  const prevIngave  = statsEntries[1] ?? null;

  // ── Chemistry per wagen, derived from stock readings ──────────
  // Consumption between two counts (previous count + deliveries ± transfers − new
  // count, stored per reading) is divided by the wagens of the ingaven dated inside
  // that same period. A count is often entered a few days after the month's ingave,
  // so comparing calendar months would drop the chemistry entirely.
  // `base` is what the consumption is divided by: wagens, or omzet for the omzet card
  type ChemPeriod = { name: string; unit: string; amount: number; base: number; at: Date };
  const brusselsDay = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels' }).format(d);
  const entryWagenDays = (allEntriesLite as { week_start?: Date; program_counts?: { count?: number }[]; revenue?: number | null }[]).map((e) => ({
    day: new Date(e.week_start as Date).toISOString().slice(0, 10),
    wagens: (e.program_counts ?? []).reduce((sum, pc) => sum + (pc.count ?? 0), 0),
    revenue: e.revenue ?? 0,
  }));
  function wagensBetween(from: Date, to: Date): number {
    const f = brusselsDay(from);
    const t = brusselsDay(to);
    return entryWagenDays.filter((e) => e.day > f && e.day <= t).reduce((sum, e) => sum + e.wagens, 0);
  }
  function revenueBetween(from: Date, to: Date): number {
    const f = brusselsDay(from);
    const t = brusselsDay(to);
    return entryWagenDays.filter((e) => e.day > f && e.day <= t).reduce((sum, e) => sum + e.revenue, 0);
  }
  function chemPeriods(baseBetween: (from: Date, to: Date) => number): { cur: ChemPeriod[]; prev: ChemPeriod[] } {
    const byName = new Map<string, { unit: string; list: { at: Date; consumption: number }[] }>();
    for (const r of readings) {
      const at = r.recorded_at as Date;
      if (at >= curMonthEnd) continue;
      const name = r.name as string;
      if (!byName.has(name)) byName.set(name, { unit: r.unit as string, list: [] });
      byName.get(name)!.list.push({ at, consumption: r.consumption as number });
    }
    const cur: ChemPeriod[] = [];
    const prev: ChemPeriod[] = [];
    for (const [name, { unit, list }] of byName) {
      // All count periods of this product that contain wagens (a count without an
      // ingave in its period can't give a cost per wagen — skip it, don't blank the card)
      const periods: ChemPeriod[] = [];
      for (let i = 1; i < list.length; i++) {
        const base = baseBetween(list[i - 1].at, list[i].at);
        if (base <= 0) continue;
        const amount = list[i].consumption;
        // Negative consumption = stock rose without a logged delivery, so the count in
        // between was off. Merge with the previous period, as if that count was skipped,
        // instead of clamping to 0 (which hid the product from the cards).
        const last = periods[periods.length - 1];
        if (amount < 0 && last) {
          last.amount += amount;
          last.base += base;
          last.at = list[i].at;
        } else {
          periods.push({ name, unit, amount, base, at: list[i].at });
        }
      }
      for (const p of periods) p.amount = Math.max(0, p.amount);
      if (periods.length >= 1) cur.push(periods[periods.length - 1]);
      if (periods.length >= 2) prev.push(periods[periods.length - 2]);
    }
    return { cur, prev };
  }
  const { cur: curChemPeriods, prev: prevChemPeriods } = chemPeriods(wagensBetween);

  // ── Per-wagen cost helper ─────────────────────────────────────
  type CostRow = { label: string; euroPerWagen: number; rawPerWagen?: number; unit?: string; isChemical?: boolean };
  // Euro value of a count period's consumption, priced with the version valid at the end of the period
  function chemPeriodCost(c: ChemPeriod): number {
    const p = priceAt(priceConfigs, c.at);
    const chemPrice = (p?.chemicals as { name: string; price_per_unit: number; price_unit?: string; liters_per_1000kg?: number }[] | undefined)?.find((x) => x.name === c.name);
    return c.amount * pricePerStockUnit(chemPrice);
  }
  function chemistryCostRows(periods: ChemPeriod[]): CostRow[] {
    const r2 = (v: number) => Math.round(v * 100) / 100;
    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    return periods.filter((c) => c.base > 0).map((c) => {
      return {
        label: translateContent(contentTranslations, 'product', c.name),
        euroPerWagen: r2(chemPeriodCost(c) / c.base),
        rawPerWagen: r3(c.amount / c.base),
        unit: c.unit,
        isChemical: true,
      };
    });
  }
  const curChemistryRows = chemistryCostRows(curChemPeriods);
  const prevChemistryRows = chemistryCostRows(prevChemPeriods);

  function costPerWagen(entry: typeof latestEntry, energyBill: number, chemRows: CostRow[]): CostRow[] {
    if (!entry) return [];
    const p = priceAt(priceConfigs, new Date(entry.week_start as Date));
    const wagens = (entry.program_counts ?? []).reduce((s: number, pc: { count?: number }) => s + (pc.count ?? 0), 0);
    if (wagens === 0) return [];
    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    const r2 = (v: number) => Math.round(v * 100) / 100;
    const rows: CostRow[] = [
      { label: tp('kostWater'), euroPerWagen: r2((entry.water_liters ?? 0) * (p?.water_per_liter ?? 0) / wagens), rawPerWagen: r3((entry.water_liters ?? 0) / wagens), unit: 'm³' },
      { label: tp('kostEnergie'), euroPerWagen: r2(energyBill / wagens) },
    ];
    return [...rows, ...chemRows];
  }

  // ── Aggregate helper for month view ──────────────────────────
  type EntryLike = {
    water_liters?: number; energy_kw?: number; salt_kg?: number; flock_kg?: number; cloth_units?: number;
    program_counts?: { program_id?: { toString(): string }; name?: string; count?: number }[];
    chemical_usages?: { chemical_id?: { toString(): string }; name?: string; amount?: number; unit?: string }[];
  };

  function aggregateEntries(bucket: typeof entries): EntryLike | null {
    if (bucket.length === 0) return null;
    const r: Required<EntryLike> = {
      water_liters: 0, energy_kw: 0, salt_kg: 0, flock_kg: 0, cloth_units: 0,
      program_counts: [], chemical_usages: [],
    };
    for (const e of bucket) {
      r.water_liters += e.water_liters ?? 0;
      r.energy_kw    += e.energy_kw    ?? 0;
      r.salt_kg      += e.salt_kg      ?? 0;
      r.flock_kg     += e.flock_kg     ?? 0;
      r.cloth_units  += (e as Record<string, unknown>).cloth_units as number ?? 0;
      for (const pc of e.program_counts ?? []) {
        const pid = pc.program_id?.toString() ?? '';
        const ex = r.program_counts.find((x) => x.program_id?.toString() === pid);
        if (ex) { ex.count = (ex.count ?? 0) + (pc.count ?? 0); }
        else r.program_counts.push({ program_id: pc.program_id, name: pc.name ?? '', count: pc.count ?? 0 });
      }
      for (const cu of e.chemical_usages ?? []) {
        const cid = cu.chemical_id?.toString() ?? '';
        const ex = r.chemical_usages.find((x) => x.chemical_id?.toString() === cid);
        if (ex) { ex.amount = (ex.amount ?? 0) + (cu.amount ?? 0); }
        else r.chemical_usages.push({ chemical_id: cu.chemical_id, name: cu.name ?? '', amount: cu.amount ?? 0, unit: cu.unit ?? '' });
      }
    }
    return r;
  }

  // ── Divide aggregate by N (for per-week averaging) ───────────
  function divideAggregate(entry: EntryLike, n: number): EntryLike {
    if (n <= 1) return entry;
    return {
      water_liters: (entry.water_liters ?? 0) / n,
      energy_kw:    (entry.energy_kw    ?? 0) / n,
      salt_kg:      (entry.salt_kg      ?? 0) / n,
      flock_kg:     (entry.flock_kg     ?? 0) / n,
      cloth_units:  (entry.cloth_units  ?? 0) / n,
      program_counts: (entry.program_counts ?? []).map((pc) => ({
        ...pc, count: (pc.count ?? 0) / n,
      })),
      chemical_usages: (entry.chemical_usages ?? []).map((cu) => ({
        ...cu, amount: (cu.amount ?? 0) / n,
      })),
    };
  }

  // ── Build current / previous aggregates ──────────────────────
  // Week:  the viewed week's entry vs the week before it
  // Month: sum of all weeks within the viewed calendar month vs the month before it
  const curWeekStartMs = curWeekStart.getTime();
  const prevWeekStartMs = prevWeekStart.getTime();
  const monthAggregate = period === 'month' ? aggregateEntries(monthEntries) : null;
  // If the current period has no entries, fall back to the latest entry so cards show real data
  const noCurrentData = period === 'month' ? monthEntries.length === 0 : !entries.find((e) => new Date(e.week_start as Date).getTime() === curWeekStartMs);
  const current  = period === 'month'
    ? (monthAggregate ?? latestEntry ?? null)
    : (entries.find((e) => new Date(e.week_start as Date).getTime() === curWeekStartMs) ?? latestEntry ?? null);
  // When falling back to latestEntry, suppress deltas (previous = null)
  const previous = noCurrentData ? null : (period === 'month'
    ? aggregateEntries(prevMonthEntries)
    : (entries.find((e) => new Date(e.week_start as Date).getTime() === prevWeekStartMs) ?? null));
  const price = priceAt(priceConfigs, current && 'week_start' in current && current.week_start ? new Date(current.week_start as Date) : (period === 'month' ? new Date(curMonthEnd.getTime() - 1) : curWeekStart));

  // ── Wagens (needed before consumption cards for per-car division) ─
  const wagensCount = current?.program_counts?.reduce((s: number, p: { count?: number }) => s + (p.count ?? 0), 0) ?? 0;
  const wagensPrev  = previous?.program_counts?.reduce((s: number, p: { count?: number }) => s + (p.count ?? 0), 0) ?? 0;
  const divisor     = usage === 'wagen' && wagensCount > 0 ? wagensCount : 1;
  const prevDivisor = usage === 'wagen' && wagensPrev  > 0 ? wagensPrev  : 1;

  // ── Helper: cost & delta ────────────────────────────────────
  const calcCost = (val: number, rate: number) =>
    price ? Math.round(val * rate * 100) / 100 : val;
  const calcDelta = (curr: number, prev: number) =>
    Math.round((curr - prev) * 100) / 100;

  // ── View helpers ─────────────────────────────────────────────
  const getVal = (raw: number, rate: number, div = divisor) =>
    view === 'prijs' ? calcCost(raw / div, rate) : Math.round((raw / div) * 1000) / 1000;
  const getPrev = (raw: number, rate: number) => getVal(raw, rate, prevDivisor);
  const cardPrefix = view === 'prijs' ? '€' : undefined;
  const perCar     = usage === 'wagen' ? '/wagen' : undefined;

  // ── Consumption cards ────────────────────────────────────────
  const saltRaw  = current?.salt_kg      ?? 0;
  const waterRaw = current?.water_liters ?? 0;
  const blobRaw  = (current as Record<string, unknown>)?.blob_liters as number ?? 0;

  const saltPrevRaw  = previous?.salt_kg      ?? 0;
  const waterPrevRaw = previous?.water_liters ?? 0;
  const blobPrevRaw  = (previous as Record<string, unknown>)?.blob_liters as number ?? 0;

  const saltVal  = getVal(saltRaw,  price?.salt_per_kg     ?? 0);
  const waterVal = getVal(waterRaw, price?.water_per_liter ?? 0);
  const blobVal  = getVal(blobRaw,  0);
  const curBillAmount  = (energyBillCur?.amount_euro  as number | undefined) ?? 0;
  const prevBillAmount = (energyBillPrev?.amount_euro as number | undefined) ?? 0;
  // In fallback mode the displayed data is from the previous period, so use its energy bill
  const effectiveBillAmount = noCurrentData ? prevBillAmount : curBillAmount;
  const energyVal  = wagensCount > 0 ? Math.round((effectiveBillAmount / wagensCount) * 100) / 100 : effectiveBillAmount;

  const saltPrev  = getPrev(saltPrevRaw,  price?.salt_per_kg     ?? 0);
  const waterPrev = getPrev(waterPrevRaw, price?.water_per_liter ?? 0);
  const blobPrev  = getPrev(blobPrevRaw,  0);
  const energyPrev = wagensPrev > 0 && usage === 'wagen' ? Math.round((prevBillAmount / wagensPrev) * 100) / 100 : prevBillAmount;

  const zoutData: ConsumptionData    = { label: 'Zout',    value: saltVal,  delta: calcDelta(saltVal, saltPrev),   prefix: cardPrefix, suffix: view === 'liter' ? 'kg' : undefined, lowerIsBetter: true };
  const blobData: ConsumptionData    = { label: 'Blob',    value: blobVal,  delta: calcDelta(blobVal, blobPrev),   prefix: cardPrefix, suffix: view === 'liter' ? 'L'  : undefined, lowerIsBetter: true };
  const waterData: ConsumptionData   = { label: 'Water',   value: waterVal, delta: calcDelta(waterVal, waterPrev), prefix: cardPrefix, suffix: view === 'liter' ? 'm³' : undefined, lowerIsBetter: true };
  const energieData: ConsumptionData = { label: 'Energie', value: energyVal, delta: calcDelta(energyVal, energyPrev), prefix: '€', lowerIsBetter: true };

  // ── Wagens is already calculated above ───────────────────────

  // ── ProgrammaCard: programOptions ────────────────────────────────
  // Wasbeurten this month so far from MyCarwash (fetched every few hours), per Glosiv program
  const liveMonth = await (async () => {
    if (!siteId) return null;
    const link = await SiteIntegration.findOne({ site_id: siteId, provider: 'mycarwash', enabled: true, external_id: { $ne: '' } }).select('program_map').lean();
    if (!link) return null;
    const today = brusselsDayStr(new Date());
    const days = await IntegrationDay.find({ site_id: siteId, provider: 'mycarwash', date: { $gte: `${today.slice(0, 7)}-01`, $lte: today } }).select('counters fetched_at').lean();
    if (days.length === 0) return null;
    const map = new Map(((link.program_map as { number: number; program_id?: unknown }[] | undefined) ?? [])
      .filter((m) => m.program_id).map((m) => [m.number, String(m.program_id)]));
    const perProgram = new Map<string, number>();
    let updated = 0;
    for (const d of days) {
      updated = Math.max(updated, d.fetched_at ? new Date(d.fetched_at as Date).getTime() : 0);
      for (const c of (d.counters as { number: number; controller?: number; pos?: number }[] | undefined) ?? []) {
        const pid = map.get(c.number);
        if (pid) perProgram.set(pid, (perProgram.get(pid) ?? 0) + (c.controller || c.pos || 0));
      }
    }
    return {
      perProgram,
      total: [...perProgram.values()].reduce((a, b) => a + b, 0),
      updated: updated ? new Date(updated).toLocaleString(dateLocale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' }) : '',
    };
  })();

  const programOptions: ProgramOption[] = programs.map((p) => {
    const pid = (p._id as Types.ObjectId).toString();
    const curr = (latestEntry?.program_counts ?? []).find(
      (c: { program_id?: { toString(): string }; count: number }) => c.program_id?.toString() === pid,
    );
    const prev = (prevIngave?.program_counts ?? []).find(
      (c: { program_id?: { toString(): string }; count: number }) => c.program_id?.toString() === pid,
    );
    return {
      id: pid,
      name: translateContent(contentTranslations, 'program', p.name as string),
      count: curr?.count ?? 0,
      prevCount: prev?.count ?? 0,
      liveCount: liveMonth ? (liveMonth.perProgram.get(pid) ?? 0) : undefined,
      chemicals: ((p.chemicals as string[]) ?? []).map((n) => translateContent(contentTranslations, 'product', n)),
    };
  });

  // ── Water card (Shayp meter koppeling), owners only ──────────
  let waterCard: WaterCardProps | null = null;
  if ((userRole === 'owner' || userRole === 'developer') && siteId && (await hasWaterMeter(siteId))) {
    const todayStr = brusselsDayStr(new Date());
    const yesterdayStr = addDaysStr(todayStr, -1);
    const monthStart = `${todayStr.slice(0, 7)}-01`;
    const recentFrom = addDaysStr(yesterdayStr, -13);
    const [recent, month] = await Promise.all([
      waterOverview(siteId, recentFrom < monthStart ? recentFrom : monthStart, yesterdayStr),
      waterOverview(siteId, monthStart, yesterdayStr),
    ]);
    // Same days of the previous month, only when the meter already measured all of them
    const [py, pm] = [Number(monthStart.slice(0, 4)), Number(monthStart.slice(5, 7))];
    const prevStart = new Date(Date.UTC(py, pm - 2, 1)).toISOString().slice(0, 10);
    const prevEnd = addDaysStr(prevStart, Number(yesterdayStr.slice(8, 10)) - 1);
    const prev = yesterdayStr >= monthStart ? await waterOverview(siteId, prevStart, prevEnd) : null;
    const prevComplete = prev && prev.firstMeasured && prev.firstMeasured <= prevStart;
    const last14 = recent.days.filter((d) => d.date >= recentFrom);
    // Latest measured day: Shayp only serves a day 12h after it ended, so this is often the day before yesterday
    const y = recent.days[recent.days.length - 1] ?? null;
    // 3+ days in a row at 0 L up to the latest day: no city water flows (well/recycled
    // water, main valve closed or meter offline) — say so instead of a bare "0 L"
    let zeroRun = 0;
    for (let i = recent.days.length - 1; i >= 0 && recent.days[i].total === 0; i--) zeroRun++;
    const noFlowSince = zeroRun >= 3 ? recent.days[recent.days.length - zeroRun].date : null;
    const flowing14 = last14.filter((d) => d.total > 0);
    if (recent.measuredDays > 0) {
      waterCard = {
        siteId,
        yesterday: y ? { date: y.date, total: y.total, closed: y.closed, leak: y.leak } : null,
        // Average over the days water actually ran, so a stretch at 0 L does not drag it down
        avgPerDay: flowing14.length ? Math.round(flowing14.reduce((s, d) => s + d.total, 0) / flowing14.length) : 0,
        noFlowSince,
        today: await (async () => {
          const d = await IntegrationDay.findOne({ site_id: siteId, provider: 'shayp', date: todayStr }).select('water_liters water_hours_known').lean();
          const known = (d?.water_hours_known as number | null | undefined) ?? null;
          return d && known ? { liters: (d.water_liters as number) ?? 0, untilHour: known } : null;
        })(),
        monthTotal: yesterdayStr >= monthStart ? month.total : 0,
        monthCost: yesterdayStr >= monthStart ? month.cost : 0,
        monthClosed: yesterdayStr >= monthStart ? month.closed : 0,
        prevMonthSamePeriod: prevComplete ? prev.total : null,
        bars: last14.map((d) => ({ date: d.date, open: d.open, closed: d.closed })),
        litersPerWash: null,
        perWashSource: '',
      };
      // Per wasbeurt: daily MyCarwash counts this month, else the latest fully measured ingave period
      if (month.litersPerWash !== null) {
        waterCard.litersPerWash = month.litersPerWash;
        waterCard.perWashSource = tp('dezeMaandKort');
      } else {
        const period = (await waterPerIngave(siteId)).find((p) => p.litersPerWash !== null);
        if (period) {
          waterCard.litersPerWash = period.litersPerWash;
          waterCard.perWashSource = `${period.from.split('-').reverse().slice(0, 2).join('/')}–${period.to.split('-').reverse().slice(0, 2).join('/')}`;
        }
      }
    }
  }

  // ── Alerts panel ─────────────────────────────────────────────
  // This runs server-side (Vercel = UTC), so plain getHours()/getDate()
  // would show UTC time instead of Belgian local time — always pin the
  // timezone explicitly.
  function fmtDate(d: Date) {
    const parts = d.toLocaleDateString('nl-BE', { day: '2-digit', month: '2-digit', timeZone: 'Europe/Brussels' }).split('/');
    return `${parts[0]}/${parts[1]}`;
  }

  function fmtTime(d: Date) {
    return d.toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' });
  }

  function fmtDuration(ms: number) {
    const totalMin = Math.round(ms / 60000);
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return h > 0 ? (m > 0 ? tp('duurUurMin', { h, m }) : tp('duurUur', { h })) : tp('duurMin', { m });
  }

  // Current tellerstand from the latest weekly entry, or fall back to start_car_count
  const startCarCount = (resolvedSite as Record<string, unknown>)?.start_car_count as number ?? 0;
  const currentTellerstand = (latestAnyEntry as Record<string, unknown>)?.tellerstand as number ?? startCarCount;

  // Previous period's tellerstand for WagensCard delta (after a takeover: the counter on stats_from)
  const prevTellerstand = (prevIngave as Record<string, unknown> | null)?.tellerstand as number
    ?? (statsFrom ? counterOffset(counterResets, statsFrom) : startCarCount);
  const tellerstandDelta = latestEntry ? currentTellerstand - prevTellerstand : 0;

  // Maintenance runs on the live counter: last ingave + MyCarwash washes since
  const liveTeller = siteId ? await liveCounter(siteId) : currentTellerstand;

  // Energy bills for the two most recent ingave months
  const latestMonth = latestEntry ? new Date(latestEntry.week_start as Date).getUTCMonth() + 1 : curMonth;
  const latestYear  = latestEntry ? new Date(latestEntry.week_start as Date).getUTCFullYear() : curYear;
  const prevMonth2  = prevIngave  ? new Date(prevIngave.week_start  as Date).getUTCMonth() + 1 : prevMonth;
  const prevYear2   = prevIngave  ? new Date(prevIngave.week_start  as Date).getUTCFullYear() : prevYear;
  const [latestBillDoc, prevBillDoc] = siteId
    ? await Promise.all([
        EnergyBill.findOne({ site_id: siteId, year: latestYear, month: latestMonth }).lean(),
        EnergyBill.findOne({ site_id: siteId, year: prevYear2,  month: prevMonth2  }).lean(),
      ])
    : [null, null];
  const latestBillAmount = billBeforeStatsFrom(latestYear, latestMonth, statsFrom) ? 0 : (latestBillDoc as Record<string,unknown> | null)?.amount_euro as number ?? 0;
  const prevBillAmount2  = billBeforeStatsFrom(prevYear2, prevMonth2, statsFrom) ? 0 : (prevBillDoc  as Record<string,unknown> | null)?.amount_euro as number ?? effectiveBillAmount;

  // Cost breakdown per wagen for latest and previous ingave
  const latestCostRows = costPerWagen(latestEntry, latestBillAmount, curChemistryRows);
  const prevCostRows   = costPerWagen(prevIngave,  prevBillAmount2, prevChemistryRows);

  // ── Costs as a share of omzet ─────────────────────────────────
  // Water and electricity come from the ingave that carries the omzet (its water usage,
  // its month's bill); chemistry from the latest count period whose ingaven have omzet.
  const revenueEntries = (allEntriesLite as { week_start?: Date; revenue?: number | null; water_liters?: number }[])
    .filter((e) => (e.revenue ?? 0) > 0);
  const latestRevEntry = revenueEntries[revenueEntries.length - 1] ?? null;
  const prevRevEntry = revenueEntries[revenueEntries.length - 2] ?? null;
  type Bill = { electricity: number; gas: number };
  async function revenueBill(entry: typeof latestRevEntry): Promise<Bill> {
    if (!entry || !siteId) return { electricity: 0, gas: 0 };
    const d = new Date(entry.week_start as Date);
    const y = d.getUTCFullYear();
    const mo = d.getUTCMonth() + 1;
    if (billBeforeStatsFrom(y, mo, statsFrom)) return { electricity: 0, gas: 0 };
    const bill = await EnergyBill.findOne({ site_id: siteId, year: y, month: mo }).select('amount_euro gas_euro').lean();
    return { electricity: (bill?.amount_euro as number | undefined) ?? 0, gas: (bill?.gas_euro as number | undefined) ?? 0 };
  }
  const { cur: curRevChem, prev: prevRevChem } = latestRevEntry ? chemPeriods(revenueBetween) : { cur: [], prev: [] };
  function revenueShareRows(entry: typeof latestRevEntry, bill: Bill, chem: ChemPeriod[]): OmzetRow[] {
    if (!entry) return [];
    const revenue = entry.revenue ?? 0;
    const p = priceAt(priceConfigs, new Date(entry.week_start as Date));
    const water = (entry.water_liters ?? 0) * (p?.water_per_liter ?? 0);
    const r2 = (v: number) => Math.round(v * 100) / 100;
    return [
      { label: tp('kostWater'), euro: r2(water), pct: r2(water / revenue * 100) },
      { label: tp('kostEnergie'), euro: r2(bill.electricity), pct: r2(bill.electricity / revenue * 100) },
      { label: tp('kostGas'), euro: r2(bill.gas), pct: r2(bill.gas / revenue * 100) },
      ...chem.map((c) => {
        const cost = chemPeriodCost(c);
        return { label: translateContent(contentTranslations, 'product', c.name), euro: r2(cost), pct: r2(cost / c.base * 100) };
      }),
    ].filter((row) => row.euro > 0);
  }
  const [latestRevBill, prevRevBill] = await Promise.all([revenueBill(latestRevEntry), revenueBill(prevRevEntry)]);
  const omzetCard = latestRevEntry ? {
    revenue: latestRevEntry.revenue ?? 0,
    date: new Date(latestRevEntry.week_start as Date).toISOString().slice(0, 10),
    rows: revenueShareRows(latestRevEntry, latestRevBill, curRevChem),
    prevRows: revenueShareRows(prevRevEntry, prevRevBill, prevRevChem),
  } : null;

  const now = new Date();
  const alertItems: AlertItem[] = tasks
    // A washes-based task can't be "overdue" before any wagens have ever been recorded —
    // without that guard it falls back to a stale is_overdue flag and fires on day one.
    .filter((t) => !(t.trigger_type === 'washes' && liveTeller <= 0))
    .filter((t) => computeIsOverdue(t, now, liveTeller > 0 ? liveTeller : undefined))
    .map((t) => {
      const remaining = liveTeller > 0 ? washesRemaining(t, liveTeller) : null;
      const payload: MaintenanceTaskPayload = {
        type: 'maintenance_task',
        description: t.description,
        triggerType: t.trigger_type,
        triggerValue: t.trigger_value,
        triggerDay: t.trigger_day,
        triggerMonth: t.trigger_month,
        triggerMonthList: t.trigger_month_list,
        lastDoneAt: t.last_done_at ? fmtDate(new Date(t.last_done_at)) : undefined,
        washesAtLastDone: t.washes_at_last_done,
        washesRemaining: remaining ?? undefined,
        currentTellerstand: liveTeller > 0 ? liveTeller : undefined,
        doneByName: t.last_done_by_name || undefined,
      };
      return {
        id:       t._id.toString(),
        refId:    t._id.toString(),
        refType:  'maintenance_task' as const,
        siteId:   siteId ?? '',
        title:    t.description,
        severity: 'high' as const,
        iconName: 'wrench',
        payload,
      };
    });

  // Approaching maintenance (within warning window, not yet overdue)
  const approachingItems: AlertItem[] = liveTeller > 0
    ? tasks
        .filter((t) => !computeIsOverdue(t, now, liveTeller) && computeIsApproaching(t, liveTeller))
        .map((t) => {
          const remaining = washesRemaining(t, liveTeller);
          const payload: MaintenanceTaskPayload = {
            type: 'maintenance_task',
            description: t.description,
            triggerType: t.trigger_type,
            triggerValue: t.trigger_value,
            triggerDay: t.trigger_day,
            triggerMonth: t.trigger_month,
            triggerMonthList: t.trigger_month_list,
            lastDoneAt: t.last_done_at ? fmtDate(new Date(t.last_done_at)) : undefined,
            washesAtLastDone: t.washes_at_last_done,
            washesRemaining: remaining ?? undefined,
            currentTellerstand: liveTeller,
            doneByName: t.last_done_by_name || undefined,
          };
          return {
            id:       `approaching-${t._id.toString()}`,
            refId:    t._id.toString(),
            refType:  'maintenance_task' as const,
            siteId:   siteId ?? '',
            title:    t.description,
            subtitle: remaining !== null ? tp('nogWagens', { count: remaining.toLocaleString(dateLocale) }) : undefined,
            severity: 'medium' as const,
            iconName: 'wrench',
            payload,
          };
        })
    : [];

  // Resolve user names for checklists
  const checklistUserIds = [...new Set([...checklists, ...dayChecklists].map((cl) => cl.user_id?.toString()).filter(Boolean))];
  const checklistUsers = checklistUserIds.length
    ? await User.find({ _id: { $in: checklistUserIds } }).select('_id name').lean()
    : [];
  const userNameMap = Object.fromEntries(checklistUsers.map((u) => [(u._id as Types.ObjectId).toString(), u.name as string]));

  // Dagfiche alerts: unchecked items, items with remarks, and defect notes
  const dagficheAlerts: AlertItem[] = [];
  for (const cl of checklists) {
    const clDate = fmtDate(new Date(cl.submitted_at as Date ?? cl.date as Date));
    const clItems = (cl.items as { label: string; checked: boolean; opmerking?: string }[]) ?? [];
    for (const it of clItems) {
      const hasOpmerking = it.opmerking && String(it.opmerking).trim();
      if (!it.checked || hasOpmerking) {
        dagficheAlerts.push({
          id:      `${(cl._id as Types.ObjectId).toString()}-${it.label}`,
          refId:   (cl._id as Types.ObjectId).toString(),
          refType: 'daily_checklist' as const,
          siteId:  siteId ?? '',
          title: it.label,
          subtitle: [
            hasOpmerking ? String(it.opmerking).trim() : tp('nietAfgevinkt'),
            userNameMap[cl.user_id?.toString() ?? ''] ? tp('gemeldDoor', { name: userNameMap[cl.user_id?.toString() ?? ''] }) : '',
          ].filter(Boolean).join(' · '),
          date: clDate,
          severity: (!it.checked ? 'high' : 'medium') as 'high' | 'medium',
          iconName: 'clipboard',
        });
      }
    }
  }

  const onderhoudItems: AlertItem[] = [
    ...logs.map((l) => {
      const task = l.task_id as unknown as { _id: Types.ObjectId; description?: string } | null;
      const taskDesc = task?.description ?? '';
      const doneByName = (l.done_by_name as string) || '';
      const title = taskDesc
        ? `${tp('onderhoudPrefix')} ${taskDesc}${l.notes ? ` — ${l.notes}` : ''}${doneByName ? ` (${doneByName})` : ''}`
        : l.notes ? `${tp('onderhoudPrefix')} ${l.notes}` : tp('onderhoudUitgevoerd');
      const payload = maintenanceLogPayload(l, fmtDate);
      return {
        id:      l._id.toString(),
        refId:   task ? task._id.toString() : l._id.toString(),
        refType: 'maintenance_task' as const,
        siteId:  siteId ?? '',
        title,
        severity: 'low' as const,
        iconName: 'check',
        payload,
      };
    }),
  ];

  // Incidenten-tab op het hoofdblad toont pannes (defecten) én onopgeloste
  // schadegevallen — beide blijven staan tot opgelost. EHBO heeft geen
  // opgelost-status en blijft dus enkel zichtbaar in de Meldingen-tab op de
  // dag zelf, en nadien terug te vinden via Historiek.
  const incidentItems: AlertItem[] = [
    ...openDefects.map((d) => {
      const id = (d._id as Types.ObjectId).toString();
      const payload: DefectPayload = {
        type: 'defect',
        isResolved: Boolean(d.is_resolved),
        resolvedByName: (d.resolved_by_name as string) || '',
        reportedBy: (d.reported_by_name as string) || '',
        date: fmtDate(new Date(d.created_at as Date)),
        omschrijving: (d.omschrijving as string) || '',
        ernst: (d.ernst as string) || 'medium',
        photos: (d.photos as string[]) ?? [],
      };
      return {
        id, refId: id, refType: 'defect' as const, siteId: siteId ?? '',
        title: (d.omschrijving as string)?.slice(0, 40) || tm('defect'),
        date: fmtDate(new Date(d.created_at as Date)),
        severity: (d.ernst === 'hoog' ? 'high' : d.ernst === 'laag' ? 'low' : 'medium') as 'high' | 'medium' | 'low',
        iconName: 'warning',
        payload,
      };
    }),
    ...openSchades.map((s) => {
      const id = (s._id as Types.ObjectId).toString();
      const payload: IncidentSchadePayload = {
        type: 'schade',
        isResolved: Boolean(s.is_resolved),
        resolvedByName: (s.resolved_by_name as string) || '',
        reportedBy: (s.reported_by_name as string) || '',
        date: fmtDate(new Date(s.created_at as Date)),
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
      };
      return {
        id, refId: id, refType: 'incident_schade' as const, siteId: siteId ?? '',
        title: (s.merk_model as string) || ti('typeSchade'),
        subtitle: [(s.omschrijving as string) || '', (s.reported_by_name as string) ? tp('gemeldDoor', { name: s.reported_by_name as string }) : ''].filter(Boolean).join(' · '),
        date: fmtDate(new Date(s.created_at as Date)),
        severity: 'high' as const,
        iconName: 'warning',
        payload,
      };
    }),
  ];

  // Consumption-per-car anomaly alerts: flags water/energy spikes and wax/chemical
  // drops vs. the previous period, since these usually surface as a surprise water
  // bill, motor wear, or cars coming out of the tunnel too wet.
  function pctChange(curr: number, prev: number): number | null {
    if (prev <= 0) return null;
    return ((curr - prev) / prev) * 100;
  }

  const waterCostPerCarCur  = wagensCount > 0 ? calcCost(waterRaw,  price?.water_per_liter ?? 0) / wagensCount : 0;
  const waterCostPerCarPrev = wagensPrev  > 0 ? calcCost(waterPrevRaw, price?.water_per_liter ?? 0) / wagensPrev  : 0;
  const flockCostPerCarCur  = 0;
  const flockCostPerCarPrev = 0;
  const energyPerCarCur     = wagensCount > 0 ? curBillAmount  / wagensCount : 0;
  const energyPerCarPrev    = wagensPrev  > 0 ? prevBillAmount / wagensPrev  : 0;

  const ANOMALY_THRESHOLD_PCT = 20;
  const consumptionAlertItems: AlertItem[] = [];

  const waterPct = pctChange(waterCostPerCarCur, waterCostPerCarPrev);
  if (waterPct !== null && waterPct >= ANOMALY_THRESHOLD_PCT) {
    consumptionAlertItems.push({
      id: 'consumption-water', siteId: siteId ?? '',
      title: tp('waterAnomalieTitel', { pct: Math.round(waterPct) }),
      subtitle: tp('waterAnomalieUitleg'),
      severity: 'high', iconName: 'warning',
    });
  }

  const energyPct = pctChange(energyPerCarCur, energyPerCarPrev);
  if (energyPct !== null && energyPct >= ANOMALY_THRESHOLD_PCT) {
    consumptionAlertItems.push({
      id: 'consumption-energy', siteId: siteId ?? '',
      title: tp('energieAnomalieTitel', { pct: Math.round(energyPct) }),
      subtitle: tp('energieAnomalieUitleg'),
      severity: 'high', iconName: 'warning',
    });
  }

  const flockPct = pctChange(flockCostPerCarCur, flockCostPerCarPrev);
  if (flockPct !== null && flockPct <= -ANOMALY_THRESHOLD_PCT) {
    consumptionAlertItems.push({
      id: 'consumption-flock', siteId: siteId ?? '',
      title: tp('waxAnomalieTitel', { pct: Math.round(flockPct) }),
      subtitle: tp('waxAnomalieUitleg'),
      severity: 'medium', iconName: 'warning',
    });
  }

  // Defect severity is stored as 'laag'/'medium'/'hoog' — show it in the UI language
  function ernstLabel(ernst: string | undefined): string | undefined {
    if (ernst === 'laag') return tp('ernstLaag');
    if (ernst === 'medium') return tp('ernstMedium');
    if (ernst === 'hoog') return tp('ernstHoog');
    return ernst;
  }

  // ── Day log (owner/developer "Meldingen" tab): only the selected day's
  // events — check-in/out, deliveries, dagfiche, onderhoud done, incidents.
  const dayLogEntries: { ts: number; item: AlertItem }[] = [];


  for (const l of dayAttendance) {
    const ts = new Date(l.timestamp as Date);
    const isExtern = (l.person_type as string) === 'technician_extern';
    const isDeparture = l.type === 'sluiting';
    let workedHours: string | undefined;
    if (isDeparture) {
      // The shift this departure closes, breaks excluded
      const shift = buildSessions(dayAttendance.filter(
        (a) => (a.user_name as string) === (l.user_name as string) && new Date(a.timestamp as Date).getTime() <= ts.getTime(),
      )).find((x) => x.end?.getTime() === ts.getTime());
      if (shift) {
        workedHours = [
          `${fmtTime(shift.start)} → ${fmtTime(ts)}`,
          tp('gewerkt', { duur: fmtDuration(shift.hours * 36e5) }),
          shift.pauseHours > 0 ? tp('pauzeDuur', { duur: fmtDuration(shift.pauseHours * 36e5) }) : undefined,
        ].filter(Boolean).join(' · ');
      }
    }
    const attendanceName = (l.user_name as string | undefined) ?? tCommon('onbekend');
    const attendanceTitle = {
      opening: tp('isAangekomen', { name: attendanceName }),
      sluiting: tp('isVertrokken', { name: attendanceName }),
      pauze_start: tp('neemtPauze', { name: attendanceName }),
      pauze_einde: tp('terugVanPauze', { name: attendanceName }),
    }[l.type as string] ?? tp('isAangekomen', { name: attendanceName });
    // External visitor: who registered them and why (the note is typed at arrival;
    // a departure without note shows the arrival's note)
    const externNote = isExtern
      ? ((l.note as string) || (isDeparture
        ? ((dayAttendance.find((a) => a.type === 'opening' && (a.user_name as string) === (l.user_name as string)
          && new Date(a.timestamp as Date).getTime() < ts.getTime() && (a.note as string))?.note as string) || '')
        : ''))
      : '';
    const subtitleParts = [
      isExtern ? tp('externeTechnieker') : undefined,
      isExtern && externNote ? externNote : undefined,
      !isDeparture ? fmtTime(ts) : undefined,
      isDeparture && workedHours ? workedHours : undefined,
      isExtern && (l.registered_by_name as string) ? tp('geregistreerdDoor', { name: l.registered_by_name as string }) : undefined,
    ].filter(Boolean);
    const attendanceDate = ts.toISOString().slice(0, 10);
    dayLogEntries.push({
      ts: ts.getTime(),
      item: {
        id: `attendance-${(l._id as Types.ObjectId).toString()}`,
        siteId: siteId ?? '',
        title: attendanceTitle,
        subtitle: subtitleParts.length > 0 ? subtitleParts.join(' · ') : undefined,
        date: fmtTime(ts),
        severity: 'low' as const,
        iconName: 'check',
        // Opens what this person did that day (jobstudents without account: their planning week)
        // (a jobstudent log carries the id of whoever registered it, so not for them)
        href: isExtern || (l.user_id && !['jobstudent', 'extern_werknemer'].includes(l.person_type as string))
          ? `/dagoverzicht?site=${siteId}&date=${brusselsDay(ts)}&person=${encodeURIComponent(isExtern ? `x:${(l.user_name as string) ?? ''}` : String(l.user_id))}`
          : `/planning?site=${siteId}&week=${attendanceDate}`,
      },
    });
  }

  for (const d of dayDeliveries) {
    const ts = new Date(d.delivered_at as Date);
    const chemName = ((d.chemical_id as unknown as { name?: string } | null)?.name) ?? '';
    const note = (d.note as string) || '';
    const loggedByName = ((d.logged_by as unknown as { name?: string } | null)?.name) || (d.logged_by_name as string) || '';
    dayLogEntries.push({
      ts: ts.getTime(),
      item: {
        id: `delivery-${(d._id as Types.ObjectId).toString()}`,
        siteId: siteId ?? '',
        title: tp('leveringTitel', { name: chemName || note || tp('product') }),
        subtitle: [chemName ? `${d.quantity ?? 0}` : undefined, loggedByName ? tp('door', { name: loggedByName }) : undefined].filter(Boolean).join(' · '),
        date: fmtTime(ts),
        severity: 'low' as const,
        iconName: 'package',
        // Opens the delivery history, where the full note (often long, e.g. "Besoin de …") is shown
        href: `/leveringen?site=${siteId}`,
      },
    });
  }

  for (const cl of dayChecklists) {
    const ts = new Date(cl.submitted_at as Date ?? cl.date as Date);
    const clItems = (cl.items as { label: string; checked: boolean; opmerking?: string }[]) ?? [];
    const uncheckedCount = clItems.filter((it) => !it.checked).length;
    const payload: DagfichePayload = {
      type: 'dagfiche',
      submittedBy: userNameMap[cl.user_id?.toString() ?? ''] ?? tCommon('onbekend'),
      submittedAt: ts.toLocaleDateString(dateLocale, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
      items: clItems.map(({ label, checked, opmerking }) => ({ label, checked, opmerking })),
      defectNote: cl.defect_note ? String(cl.defect_note) : undefined,
    };
    const teller = (cl.tellerstand as number | null | undefined) ?? null;
    if (teller !== null && siteId) {
      const prev = await previousTellerstand(siteId, ts);
      payload.tellerstand = teller;
      payload.tellerVerschil = prev ? teller - prev.value : null;
    }
    const tellerText = teller !== null
      ? tp('tellerKort', { waarde: teller.toLocaleString(dateLocale) }) + (payload.tellerVerschil != null ? ` (${payload.tellerVerschil >= 0 ? '+' : ''}${payload.tellerVerschil.toLocaleString(dateLocale)})` : '')
      : undefined;
    dayLogEntries.push({
      ts: ts.getTime(),
      item: {
        id: (cl._id as Types.ObjectId).toString(),
        refType: 'daily_checklist' as const,
        siteId: siteId ?? '',
        title: tp('dagficheIngediend'),
        subtitle: [userNameMap[cl.user_id?.toString() ?? ''], tellerText].filter(Boolean).join(' · ') || undefined,
        date: fmtTime(ts),
        severity: (uncheckedCount > 0 ? 'medium' : 'low') as 'medium' | 'low',
        iconName: 'clipboard',
        payload,
      },
    });
  }

  for (const l of dayMaintenanceLogs) {
    const ts = new Date(l.done_at as Date);
    const task = l.task_id as unknown as { _id: Types.ObjectId; description?: string } | null;
    const taskDesc = task?.description ?? '';
    const doneByName = (l.done_by_name as string) || '';
    const title = taskDesc
      ? `${tp('onderhoudPrefix')} ${taskDesc}${l.notes ? ` — ${l.notes}` : ''}${doneByName ? ` (${doneByName})` : ''}`
      : l.notes ? `${tp('onderhoudPrefix')} ${l.notes}` : tp('onderhoudUitgevoerd');
    const payload = maintenanceLogPayload(l, fmtDate);
    dayLogEntries.push({
      ts: ts.getTime(),
      item: {
        id: `daylog-${l._id.toString()}`,
        refId: task ? task._id.toString() : l._id.toString(),
        refType: 'maintenance_task' as const,
        siteId: siteId ?? '',
        title,
        date: fmtTime(ts),
        severity: 'low' as const,
        iconName: 'check',
        payload,
      },
    });
  }

  for (const s of daySchades) {
    const ts = new Date(s.created_at as Date);
    const id = (s._id as Types.ObjectId).toString();
    const payload: IncidentSchadePayload = {
      type: 'schade',
      isResolved: Boolean(s.is_resolved),
      resolvedByName: (s.resolved_by_name as string) || '',
      reportedBy: (s.reported_by_name as string) || '',
      date: fmtDate(ts),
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
    };
    dayLogEntries.push({
      ts: ts.getTime(),
      item: {
        id, refId: id, refType: 'incident_schade' as const, siteId: siteId ?? '',
        title: (s.merk_model as string) || ti('typeSchade'),
        subtitle: [(s.omschrijving as string) || '', (s.reported_by_name as string) ? tp('gemeldDoor', { name: s.reported_by_name as string }) : ''].filter(Boolean).join(' · '),
        date: fmtTime(ts),
        severity: 'high' as const,
        iconName: 'warning',
        payload,
      },
    });
  }

  for (const e of dayEhbos) {
    const ts = new Date(e.created_at as Date);
    const payload: IncidentEhboPayload = {
      type: 'ehbo',
      isResolved: Boolean(e.is_resolved),
      resolvedByName: (e.resolved_by_name as string) || '',
      reportedBy: (e.reported_by_name as string) || '',
      date: fmtDate(ts),
      uur: (e.uur as string) || '',
      naamSlachtoffer: m(isDemo, (e.naam_slachtoffer as string)) || '',
      afdelingLocatie: (e.afdeling_locatie as string) || '',
      verwonding: (e.verwonding as string) || '',
      ehboHandeling: (e.ehbo_handeling as string) || '',
      ehboVerlener: (e.ehbo_verlener as string) || '',
      beschrijving: (e.beschrijving as string) || '',
      dokterNodig: Boolean(e.dokter_nodig),
      photos: (e.photos as string[]) ?? [],
    };
    dayLogEntries.push({
      ts: ts.getTime(),
      item: {
        id: (e._id as Types.ObjectId).toString(),
        refType: 'incident_ehbo' as const, siteId: siteId ?? '',
        title: m(isDemo, (e.naam_slachtoffer as string)) || ti('typeEhbo'),
        subtitle: [(e.verwonding as string) || '', (e.reported_by_name as string) ? tp('gemeldDoor', { name: e.reported_by_name as string }) : ''].filter(Boolean).join(' · '),
        date: fmtTime(ts),
        severity: 'medium' as const,
        iconName: 'warning',
        payload,
      },
    });
  }

  for (const d of dayDefects) {
    const ts = new Date(d.created_at as Date);
    const id = (d._id as Types.ObjectId).toString();
    const resolvedAt = d.resolved_at ? new Date(d.resolved_at as Date) : null;
    if (d.is_resolved && resolvedAt && resolvedAt >= dayStart && resolvedAt < dayEnd) {
      dayLogEntries.push({
        ts: resolvedAt.getTime(),
        item: {
          id: `${id}-resolved`, refId: id, refType: 'defect' as const, siteId: siteId ?? '',
          title: tp('defectOpgelost', { name: (d.omschrijving as string)?.slice(0, 40) || tm('defect') }),
          subtitle: (d.resolved_by_name as string) ? tp('door', { name: d.resolved_by_name as string }) : undefined,
          date: fmtTime(resolvedAt),
          severity: 'low' as const,
          iconName: 'check',
          payload: {
            type: 'defect',
            isResolved: true,
            resolvedByName: (d.resolved_by_name as string) || '',
            reportedBy: (d.reported_by_name as string) || '',
            date: fmtDate(ts),
            omschrijving: (d.omschrijving as string) || '',
            ernst: (d.ernst as string) || 'medium',
            photos: (d.photos as string[]) ?? [],
          } satisfies DefectPayload,
        },
      });
    }
    if (ts < dayStart || ts >= dayEnd) continue;
    const payload: DefectPayload = {
      type: 'defect',
      isResolved: Boolean(d.is_resolved),
      resolvedByName: (d.resolved_by_name as string) || '',
      reportedBy: (d.reported_by_name as string) || '',
      date: fmtDate(ts),
      omschrijving: (d.omschrijving as string) || '',
      ernst: (d.ernst as string) || 'medium',
      photos: (d.photos as string[]) ?? [],
    };
    dayLogEntries.push({
      ts: ts.getTime(),
      item: {
        id, refId: id, refType: 'defect' as const, siteId: siteId ?? '',
        title: (d.omschrijving as string)?.slice(0, 40) || tm('defect'),
        subtitle: [ernstLabel(d.ernst as string), (d.reported_by_name as string) ? tp('gemeldDoor', { name: d.reported_by_name as string }) : ''].filter(Boolean).join(' · '),
        date: fmtTime(ts),
        severity: d.ernst === 'hoog' ? 'high' as const : 'medium' as const,
        iconName: 'wrench',
        payload,
      },
    });
  }

  const dayLogItems: AlertItem[] = dayLogEntries.sort((a, b) => b.ts - a.ts).map((e) => e.item);

  // Onderhoud/Incidenten tabs, scoped to the same selected day as Meldingen
  const dayOnderhoudItems: AlertItem[] = dayMaintenanceLogs.map((l) => {
    const task = l.task_id as unknown as { _id: Types.ObjectId; description?: string } | null;
    const taskDesc = task?.description ?? '';
    const doneByName = (l.done_by_name as string) || '';
    const title = taskDesc
      ? `${tp('onderhoudPrefix')} ${taskDesc}${l.notes ? ` — ${l.notes}` : ''}${doneByName ? ` (${doneByName})` : ''}`
      : l.notes ? `${tp('onderhoudPrefix')} ${l.notes}` : tp('onderhoudUitgevoerd');
    const payload = maintenanceLogPayload(l, fmtDate);
    return {
      id:      l._id.toString(),
      refId:   task ? task._id.toString() : l._id.toString(),
      refType: 'maintenance_task' as const,
      siteId:  siteId ?? '',
      title,
      date:    fmtTime(new Date(l.done_at as Date)),
      severity: 'low' as const,
      iconName: 'check',
      payload,
    };
  });


  const weekdayNames = tp.raw('weekdagen') as string[];
  const monthNamesShort = tm.raw('maandenKort') as string[];
  const dayLogLabel = `${weekdayNames[viewedDate.getUTCDay()]} ${viewedDate.getUTCDate()} ${monthNamesShort[viewedDate.getUTCMonth()]}`;
  const dayLogIsToday = logDateStr === todayStr;
  const dayLogSiteQuery = siteId ? `&site=${siteId}` : '';
  const dayLogPrevHref = `/?date=${prevDayStr}${dayLogSiteQuery}`;
  const dayLogNextHref = `/?date=${nextDayStr}${dayLogSiteQuery}`;
  const dayLogTodayHref = `/?date=${todayStr}${dayLogSiteQuery}`;

  // Technicians need to see proactive "this is due" maintenance warnings to act on them.
  // The owner only needs to know once something is actually done, an incident happened,
  // or who came/went — proactive maintenance nagging belongs in the Onderhoud tab only.
  const isTechnician = userRole === 'technician';

  // Bestellingen: open orders stay visible until marked handled, so the
  // owner doesn't have to go into Orders to see what's pending.
  const bestellingenItems: (AlertItem & { open: boolean })[] = openOrderRequests.map((r) => {
    const status = orderStatusOf(r);
    const steps = orderStepsOf(r);
    const last = steps[steps.length - 1];
    const fmt = (iso: string) => new Date(iso).toLocaleDateString(dateLocale, { day: 'numeric', month: 'short' });
    return {
      id: r._id.toString(),
      open: status === 'aangevraagd',
      group: tOrders(status === 'aangevraagd' ? 'groepNogTeBestellen' : 'groepAlBesteld'),
      title: translateContent(contentTranslations, 'order', r.item_name as string),
      severity: status === 'aangevraagd' ? 'medium' as const : 'low' as const,
      iconName: 'shopping-cart',
      date: fmt(last?.at ?? new Date(r.requested_at as Date).toISOString()),
      lines: [
        r.details as string,
        `${tOrders('stap.aangevraagd', { name: (r.requested_by_name as string) || '—' })} · ${fmt(new Date(r.requested_at as Date).toISOString())}`,
        status !== 'aangevraagd' && last ? `${tOrders(`stap.${last.status}`, { name: last.byName || '—' })} · ${fmt(last.at)}` : '',
      ].filter(Boolean),
      href: `/orders?site=${siteId}&request=${r._id.toString()}`,
    };
  });

  // Orders with suppliers that still have something to come (saldo per product)
  const openSupplierOrders = siteId
    ? (await SupplierOrder.find({ site_id: siteId, closed_at: null }).sort({ ordered_at: -1 }).lean())
        .map((d) => serializeSupplierOrder(d as never)).filter(isSupplierOrderOpen)
    : [];
  const supplierOrderItems: AlertItem[] = openSupplierOrders.map((o) => {
    const num = (n: number) => n.toLocaleString(dateLocale, { maximumFractionDigits: 3 });
    return {
      id: `so-${o.id}`,
      group: tOrders('groepAlBesteld'),
      title: `${o.supplier || tSupplier('geenLeverancier')} — ${tSupplier(`status.${o.status}`)}`,
      severity: 'low' as const,
      iconName: 'shopping-cart',
      date: new Date(o.orderedAt).toLocaleDateString(dateLocale, { day: 'numeric', month: 'short' }),
      lines: o.lines.map((l) => {
        const unit = l.unit ? ` ${l.unit}` : '';
        const saldo = l.saldo > 0 ? tSupplier('nogTeLeveren', { aantal: `${num(l.saldo)}${unit}` }) : tOrders('status.geleverd');
        return `${num(l.quantity)}${unit} ${l.name} · ${saldo}`;
      }),
      href: `/leveringen?site=${siteId}`,
    };
  });

  // Leave requests waiting for a decision (also sent as a notification)
  const leaveRequests = userRole === 'owner' || userRole === 'developer'
    ? await Verlof.find({ status: 'aangevraagd' }).sort({ start_date: 1 }).lean()
    : [];
  const leaveItems: AlertItem[] = leaveRequests.map((v) => {
    const fmt = (d: Date) => d.toLocaleDateString(dateLocale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
    const [start, end] = [v.start_date as Date, v.end_date as Date];
    return {
      id: `verlof-${v._id}`,
      title: tp('verlofAanvraag', { name: (v.user_name as string) || '—' }),
      severity: 'medium' as const,
      iconName: 'bell',
      subtitle: start.getTime() === end.getTime() ? fmt(start) : `${fmt(start)} – ${fmt(end)}`,
      href: `/planning?site=${siteId}`,
    };
  });

  const alertsPanelData: AlertsPanelData = {
    alerts: isTechnician
      ? [...consumptionAlertItems, ...alertItems, ...approachingItems, ...dagficheAlerts]
      : [...leaveItems, ...dayLogItems],
    // Owner/developer also need to see overdue/due-soon maintenance on the
    // dashboard (not just the technician's Meldingen tab) — combined with
    // today's completed-log entries so both "still to do" and "done today"
    // are visible in one place, staying until actually resolved.
    onderhoud: isTechnician ? onderhoudItems : [...alertItems, ...approachingItems, ...dayOnderhoudItems],
    // Unresolved incidents (schade/EHBO/defect) stay visible for everyone
    // regardless of which day they were reported, until marked resolved.
    incident: incidentItems,
    // first what still has to be ordered, then everything that is on order
    bestellingen: isTechnician ? supplierOrderItems : [
      ...bestellingenItems.filter((b) => b.open),
      ...supplierOrderItems,
      ...bestellingenItems.filter((b) => !b.open),
    ],
  };

  // ── Voorraad ─────────────────────────────────────────────────
  const voorraad: VoorraadItem[] = stocks.map((s) => ({
    id: s._id.toString(),
    name: translateContent(contentTranslations, 'product', s.name),
    current: s.current_stock,
    max: s.min_stock_alert > 0 ? s.min_stock_alert * 3 : 100,
    unit: s.unit,
  }));

  const isOwner = userRole === 'owner' || userRole === 'developer';

  // Glosiv Water Control: water per wasbeurt on the viewed day (Shayp account API +
  // MyCarwash), owners only
  const liveWater = isOwner && siteId ? await liveUsage(siteId, refDate ? logDateStr : undefined) : null;

  // Wasbeurten of the viewed day from MyCarwash (fetched every few hours, so today is
  // the count so far). Only programs linked to a Glosiv program count.
  const washesDay = await (async () => {
    if (!siteId || !isOwner) return null;
    const link = await SiteIntegration.findOne({ site_id: siteId, provider: 'mycarwash', enabled: true, external_id: { $ne: '' } }).select('program_map').lean();
    if (!link) return null;
    const day = await IntegrationDay.findOne({ site_id: siteId, provider: 'mycarwash', date: logDateStr }).select('counters fetched_at').lean();
    if (!day) return null;
    const map = ((link.program_map as { number: number; program_id?: unknown }[] | undefined) ?? []).filter((m) => m.program_id);
    const names = new Map(programs.map((p) => [String(p._id), translateContent(contentTranslations, 'program', p.name as string)]));
    const rows = map.map((m) => {
      const c = ((day.counters as { number: number; controller?: number; pos?: number }[] | undefined) ?? []).find((x) => x.number === m.number);
      return { name: names.get(String(m.program_id)) ?? '', count: c ? (c.controller || c.pos || 0) : 0 };
    }).filter((r) => r.name);
    const fetchedAt = day.fetched_at ? new Date(day.fetched_at as Date) : null;
    return { total: rows.reduce((s, r) => s + r.count, 0), rows: rows.filter((r) => r.count > 0), fetchedAt };
  })();
  const isEmployee = userRole === 'employee';

  // ── Greeting hero ─────────────────────────────────────────────
  // Runs server-side (Vercel = UTC) — pin the timezone, else "Goedemorgen"
  // shows during the Belgian afternoon.
  const hour = Number(new Date().toLocaleString('nl-BE', { hour: '2-digit', hour12: false, timeZone: 'Europe/Brussels' }).split(':')[0]);
  const daypart = hour < 12 ? t('goedemorgen') : hour < 18 ? t('goedemiddag') : t('goedenavond');
  const firstName = userName.trim().split(' ')[0] || '';
  const heroGreeting = firstName ? `${daypart}, ${firstName}` : daypart;
  const heroSubline = isEmployee
    ? (siteName ? t('klaarVoorShiftSite', { site: siteName }) : t('klaarVoorShift'))
    : isTechnician
      ? t('openstaandeWerklijst')
      : (siteName ? t('overzichtVoorSite', { site: siteName }) : t('overzichtVanVandaag'));

  // Top consumption anomaly (owner/developer only — technicians already see these merged into their alerts tab)
  const topAnomaly = !isTechnician ? consumptionAlertItems[0] : undefined;

  return (
    <div className={styles.stack}>

      {/* ── Setup banner (shown when no price config exists) ─── */}
      {!price && (userRole === 'owner' || userRole === 'developer') && (
        <Link
          href={siteId ? `/instellingen?site=${siteId}` : '/instellingen'}
          className={styles.setupBanner}
        >
          <span>{tp('prijzenNietIngesteld')}</span>
          <span className={styles.setupArrow}>→</span>
        </Link>
      )}

      {/* ── Employee: simple single-column flow (no desktop split) ── */}
      {isEmployee && (
        <>
          <div className={styles.hero}>
            <div className={styles.heroGreeting}>{heroGreeting}</div>
            <div className={styles.heroSubline}>{heroSubline}</div>
          </div>
          <LogboekPanel
            siteId={siteId ?? ''}
            userRole={userRole}
            userName={userName}
            currentUserId={userId}
            recentLogs={recentLogs}
          />
          {/* Open maintenance and unresolved pannes/incidents, so employees see at a glance what's pending */}
          <AlertsPanel
            data={{ alerts: [], onderhoud: [...alertItems, ...approachingItems], incident: incidentItems, bestellingen: [] }}
            visibleTabs={['onderhoud', 'incident']}
          />
          <div className={styles.heroImageWrap}>
            <Image
              src="/carwash-illustration.webp"
              alt=""
              width={1600}
              height={1066}
              sizes="(min-width: 1024px) 700px, 100vw"
              className={styles.heroImage}
            />
          </div>
        </>
      )}

      {/* ── Owner/developer/technician: 3-col desktop dashboard;
          mobile/tablet: plain stack (wrappers become transparent) ── */}
      {!isEmployee && (
        <div className={[styles.desktopGrid, isOwner ? styles.threeCol : styles.twoCol].join(' ')}>
          {/* ── Center column: hero + illustration/worklist ──────── */}
          {/* Rendered first in DOM so mobile/tablet (where the grid
              wrappers are transparent) shows the hero before the side
              cards; desktop reorders visually via grid-column. ──── */}
          <div className={styles.gridCenter}>
            <div className={styles.hero}>
              <div className={styles.heroGreeting}>{heroGreeting}</div>
              <div className={styles.heroSubline}>{heroSubline}</div>
            </div>

            {isTechnician && (
              <Link href="/technieker" className={styles.techWorklistLink}>
                <span>{tp('bekijkWerklijst')}</span>
                <span className={styles.setupArrow}>→</span>
              </Link>
            )}

            <div className={styles.heroImageWrap}>
              <Image
                src="/carwash-illustration.webp"
                alt=""
                width={1600}
                height={1066}
                sizes="(min-width: 1024px) 700px, 100vw"
                className={styles.heroImage}
              />
              {liveWater && siteId && (
                <div className={styles.liveTankSlot}>
                  <LiveWaterTank key={`${siteId}-${liveWater.day}`} siteId={siteId} initial={liveWater} />
                </div>
              )}
            </div>

            {waterCard && <WaterCard {...waterCard} />}

            {isOwner && topAnomaly && (
              <div className={styles.anomalyBanner}>
                <span className={styles.anomalyTitle}>{topAnomaly.title}</span>
                {topAnomaly.subtitle && <span className={styles.anomalySubtitle}>{topAnomaly.subtitle}</span>}
              </div>
            )}

            {washesDay && (
              <div className={styles.washesDay}>
                <span className={styles.washesDayTitle}>
                  {tp(dayLogIsToday ? 'wasbeurtenVandaag' : 'wasbeurtenDag', { count: washesDay.total.toLocaleString(dateLocale) })}
                </span>
                {washesDay.rows.length > 0 && (
                  <span className={styles.washesDaySub}>{washesDay.rows.map((r) => `${r.name} ${r.count}`).join(' · ')}</span>
                )}
                {washesDay.fetchedAt && (
                  <span className={styles.washesDayMeta}>
                    {tp('mycarwashBijgewerkt', { tijd: washesDay.fetchedAt.toLocaleString(dateLocale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' }) })}
                  </span>
                )}
              </div>
            )}

            {noCurrentData && latestEntry && (
              <div className={styles.fallbackNote}>
                {tp('geenIngavePeriode')}
              </div>
            )}
          </div>

          {/* ── Right column: alerts + stock ─────────────────────── */}
          <div className={styles.gridRight}>
            <AlertsPanel
              data={alertsPanelData}
              ordersHref={isTechnician ? `/leveringen?site=${siteId}` : `/orders?site=${siteId}`}
              dayLog={!isTechnician ? {
                label: dayLogLabel,
                isToday: dayLogIsToday,
                prevHref: dayLogPrevHref,
                nextHref: dayLogNextHref,
                todayHref: dayLogTodayHref,
                dateStr: logDateStr,
                siteQuery: dayLogSiteQuery,
              } : undefined}
            />
            <VoorraadPanel items={voorraad} />
          </div>

          {/* ── Left column: wash-program cost breakdown (owner only, wasstraat only — selfcarwash has no per-program wagen counts) ── */}
          {/* Costs as a share of omzet: both site types, once an ingave has omzet */}
          {isOwner && (!isSelfCarwash || omzetCard) && (
            <div className={styles.gridLeft}>
              {!isSelfCarwash && (
                <ProgrammaCard
                  programs={programOptions}
                  totalWagens={programOptions.reduce((s, p) => s + p.count, 0)}
                  view={view}
                  costBreakdown={latestCostRows}
                  prevCostBreakdown={prevCostRows}
                  live={liveMonth ? { total: liveMonth.total, updated: liveMonth.updated } : null}
                  ingaveDate={latestEntry ? new Date(latestEntry.week_start as Date).toLocaleDateString(dateLocale, { day: '2-digit', month: '2-digit', timeZone: 'UTC' }) : ''}
                />
              )}
              {omzetCard && <OmzetCard {...omzetCard} />}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
