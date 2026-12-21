import { cookies } from 'next/headers';
import { NavBar } from '@/components/layout/NavBar/NavBar';
import { PlanningPanel } from '@/components/planning/PlanningPanel/PlanningPanel';
import type { Shift, PlanningEmployee } from '@/components/planning/PlanningPanel/PlanningPanel';
import { dbConnect } from '@/lib/db/mongoose';
import { Site, Planning, User, AgendaEvent, Verlof } from '@/lib/models';
import { serializeAgendaEvent, type AgendaEventItem } from '@/lib/agenda';
import { APPROVED, colleagueIds, serializeVerlof, shiftsDuring, type VerlofItem } from '@/lib/verlof';
import type { LeaveEntitlement } from '@/lib/leave-days';
import { getSession } from '@/lib/session';
import { brusselsMonth, contractStatuses } from '@/lib/contract-hours';
import type { Types } from 'mongoose';
import { filterSitesForUser, resolveActiveSite, redirectIfSetupNeeded, redirectWithSiteParam } from '@/lib/getUserSites';
import styles from './page.module.scss';

export default async function PlanningPage({
  searchParams,
}: {
  searchParams: Promise<{ site?: string; week?: string }>;
}) {
  const { site, week } = await searchParams;
  const session = await getSession();
  await dbConnect();

  const cookieStore = await cookies();
  const cookieSite = cookieStore.get('glosiv_active_site')?.value;

  const [siteDocs, userDoc] = await Promise.all([
    Site.find({}).select('_id name location site_type').lean(),
    session ? User.findById(session.userId).select('site_ids role leave_days leave_day_hours').lean() : null,
  ]);

  const userRole = (userDoc?.role as string) ?? session?.role ?? 'employee';
  const userSiteIds = ((userDoc?.site_ids as Types.ObjectId[]) ?? []).map((id) => id.toString());
  const allowedSites = filterSitesForUser(siteDocs as Parameters<typeof filterSitesForUser>[0], userSiteIds, userRole);
  const siteId = resolveActiveSite(allowedSites, site ?? cookieSite);
  await redirectIfSetupNeeded(siteId ?? '', userRole);
  redirectWithSiteParam('/planning', { site }, siteId ?? '');

  const isOwner = userRole === 'owner' || userRole === 'developer';

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Wide enough window to cover the "per maand" uren-overzicht (the full
  // calendar month around today) plus a few weeks of navigation either
  // side of it — the week/day switchers only filter this already-fetched
  // set client-side, they don't refetch.
  const from = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const to = new Date(today.getFullYear(), today.getMonth() + 2, 0);

  // Leave from the start of the year on: the balances need what was already taken
  const leaveFrom = new Date(Math.min(from.getTime(), Date.UTC(today.getFullYear(), 0, 1)));

  const [shiftDocs, employeeDocs, agendaDocs, verlofDocs] = await Promise.all([
    // Scoped to the currently active carwash only — matches the site
    // selector in the top bar, same as every other page.
    Planning.find({
      site_id: siteId,
      date: { $gte: from, $lte: to },
      ...(!isOwner && session?.userId ? { user_id: session.userId } : {}),
    }).sort({ date: 1, start_time: 1 }).lean(),
    // Any employee account can be scheduled at any carwash, not just the
    // sites they're currently assigned to — so fetch every employee. Technicians are not
    // scheduled, but their leave is entered here too.
    isOwner
      ? User.find({ role: { $in: ['employee', 'technician'] }, is_demo: { $ne: true } }).select('_id name site_ids role leave_days leave_day_hours').lean()
      : Promise.resolve([]),
    // Day-notes (VIP-behandeling, groepsboeking, ...) — visible to everyone,
    // not tied to a specific employee's shift.
    AgendaEvent.find({ site_id: siteId, date: { $gte: from } })
      .sort({ date: 1, time: 1 }).lean(),
    // Verlof isn't site-scoped — an employee off work is off work everywhere. Managers get
    // all leave however far ahead (vakantieplanning), open requests included; others see their own requests and which
    // colleagues have approved leave.
    isOwner
      ? Verlof.find({ $or: [{ end_date: { $gte: leaveFrom } }, { status: 'aangevraagd' }] }).sort({ start_date: 1 }).lean()
      : Verlof.find({
          $or: [
            { ...APPROVED, end_date: { $gte: from }, user_id: { $in: await colleagueIds(userSiteIds) } },
            { end_date: { $gte: leaveFrom }, user_id: session?.userId },
          ],
        }).sort({ start_date: 1 }).lean(),
  ]);

  // Who else works here on the days of my own shifts
  const colleagueDocs = isOwner ? [] : await Planning.find({
    site_id: siteId,
    date: { $in: shiftDocs.map((d) => d.date) },
    user_id: { $ne: session?.userId },
  }).select('user_name date start_time end_time').sort({ start_time: 1 }).lean();

  const nowMonth = brusselsMonth();
  const contractStatus = isOwner ? await contractStatuses(nowMonth.year, nowMonth.month) : [];

  const shifts: Shift[] = shiftDocs.map((d) => ({
    id: (d._id as Types.ObjectId).toString(),
    userId: (d.user_id as Types.ObjectId).toString(),
    userName: (d.user_name as string) ?? '',
    date: (d.date as Date).toISOString().slice(0, 10),
    startTime: (d.start_time as string) ?? '',
    endTime: (d.end_time as string) ?? '',
    note: (d.note as string) ?? '',
    colleagues: colleagueDocs
      .filter((c) => (c.date as Date).getTime() === (d.date as Date).getTime())
      .map((c) => ({ name: (c.user_name as string) ?? '', startTime: (c.start_time as string) ?? '', endTime: (c.end_time as string) ?? '' })),
  }));

  const staff = employeeDocs as { _id: Types.ObjectId; name: string; site_ids: Types.ObjectId[]; role: string; leave_days?: LeaveEntitlement[]; leave_day_hours?: number | null }[];
  const entitlements = (list?: LeaveEntitlement[]) => (list ?? []).map((e) => ({ year: e.year, days: e.days }));
  const toPerson = (u: (typeof staff)[number]): PlanningEmployee => ({
    id: u._id.toString(),
    name: u.name,
    siteIds: (u.site_ids ?? []).map((sid) => sid.toString()),
  });
  const employees = staff.filter((u) => u.role === 'employee').map(toPerson);
  const leavePeople = staff.map((u) => ({ ...toPerson(u), leaveDays: entitlements(u.leave_days), dayHours: u.leave_day_hours ?? null })).sort((a, b) => a.name.localeCompare(b.name));

  const viewer = { userId: session?.userId ?? '', manager: isOwner };
  const verlofItems: VerlofItem[] = verlofDocs.map((d) => serializeVerlof(d as Record<string, unknown>, viewer));
  // Shifts (at any carwash) that approving a request would remove or shorten
  const leaveShiftCounts: Record<string, number> = isOwner
    ? Object.fromEntries(await Promise.all(verlofDocs.filter((d) => d.status === 'aangevraagd').map(async (d) => [
        String(d._id),
        (await shiftsDuring(d as Record<string, unknown>)).length,
      ])))
    : {};

  const agendaEvents: AgendaEventItem[] = agendaDocs.map((d) => serializeAgendaEvent(d as Record<string, unknown>));

  // Deep-link from a push notification/dashboard click: ?week=<date> jumps
  // straight to that date's week instead of always showing the current one.
  const weekParam = week && /^\d{4}-\d{2}-\d{2}$/.test(week) ? new Date(week) : null;
  const weekStart = (weekParam && !isNaN(weekParam.getTime()))
    ? weekParam.toISOString().slice(0, 10)
    : today.toISOString().slice(0, 10);

  return (
    <div className={styles.root}>
      <NavBar sites={allowedSites} activeSiteId={siteId} backHref="/" />
      <main className={styles.main}>
        <div className={styles.content}>
          <PlanningPanel
            key={siteId}
            siteId={siteId}
            userRole={userRole}
            currentUserId={session?.userId ?? ''}
            shifts={shifts}
            employees={employees}
            leavePeople={leavePeople}
            myLeaveDays={entitlements(userDoc?.leave_days as LeaveEntitlement[] | undefined)}
            myDayHours={(userDoc?.leave_day_hours as number | null | undefined) ?? null}
            leaveShiftCounts={leaveShiftCounts}
            agendaEvents={agendaEvents}
            verlofItems={verlofItems}
            weekStart={weekStart}
            allowedSites={allowedSites}
            contractStatus={contractStatus}
          />
        </div>
      </main>
    </div>
  );
}
