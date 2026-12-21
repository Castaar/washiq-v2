import { cookies } from 'next/headers';
import type { AttendanceType } from '@/lib/attendance-hours';
import { NavBar } from '@/components/layout/NavBar/NavBar';
import { LogboekPanel } from '@/components/logboek/LogboekPanel/LogboekPanel';
import type { LogEntry } from '@/components/logboek/LogboekPanel/LogboekPanel';
import { CheckoutMelding } from '@/components/logboek/CheckoutMelding/CheckoutMelding';
import { dbConnect } from '@/lib/db/mongoose';
import { Site, AttendanceLog, User } from '@/lib/models';
import { getSession } from '@/lib/session';
import { brusselsMonth, contractStatuses } from '@/lib/contract-hours';
import type { Types } from 'mongoose';
import { filterSitesForUser, resolveActiveSite, redirectIfSetupNeeded, redirectWithSiteParam } from '@/lib/getUserSites';
import styles from './page.module.scss';

export default async function LogboekPage({
  searchParams,
}: {
  searchParams: Promise<{ site?: string }>;
}) {
  const { site } = await searchParams;
  const session = await getSession();
  await dbConnect();

  const cookieStore = await cookies();
  const cookieSite = cookieStore.get('glosiv_active_site')?.value;

  const [siteDocs, userDoc] = await Promise.all([
    Site.find({}).select('_id name location site_type').lean(),
    session ? User.findById(session.userId).select('site_ids role name').lean() : null,
  ]);

  const userRole = (userDoc?.role as string) ?? session?.role ?? 'employee';
  const userSiteIds = ((userDoc?.site_ids as Types.ObjectId[]) ?? []).map((id) => id.toString());
  const allowedSites = filterSitesForUser(siteDocs as Parameters<typeof filterSitesForUser>[0], userSiteIds, userRole);
  const siteId = resolveActiveSite(allowedSites, site ?? cookieSite);
  await redirectIfSetupNeeded(siteId ?? '', userRole);
  redirectWithSiteParam('/logboek', { site }, siteId ?? '');

  const isOwner = userRole === 'owner' || userRole === 'developer';

  const employeeDocs = isOwner
    ? await User.find({ site_ids: siteId, role: { $in: ['employee', 'technician'] }, is_active: true, is_demo: { $ne: true } }).select('_id name').sort({ name: 1 }).lean()
    : [];
  const employees = employeeDocs.map((u) => ({ id: (u._id as Types.ObjectId).toString(), name: u.name as string }));

  // Names used before, so the owner picks the same spelling again
  const externNames = isOwner
    ? ((await AttendanceLog.distinct('user_name', { site_id: siteId, person_type: 'extern_werknemer' })) as string[]).sort()
    : [];
  const jobstudentNames = isOwner
    ? ((await AttendanceLog.distinct('user_name', { site_id: siteId, person_type: 'jobstudent' })) as string[])
      .map((n) => n.trim()).filter(Boolean).sort((a, b) => a.localeCompare(b))
    : [];

  const nowMonth = brusselsMonth();
  const contractAlerts = isOwner ? await contractStatuses(nowMonth.year, nowMonth.month) : [];

  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const filter: Record<string, unknown> = { site_id: siteId, timestamp: { $gte: thirtyDaysAgo } };
  if (!isOwner) {
    filter.user_id = session?.userId;
  }

  const logDocs = await AttendanceLog.find(filter).sort({ timestamp: -1 }).limit(200).lean();

  const recentLogs: LogEntry[] = logDocs.map((l) => ({
    id: (l._id as Types.ObjectId).toString(),
    userId: (l.user_id as Types.ObjectId).toString(),
    userName: (l.user_name as string) ?? '',
    type: l.type as AttendanceType,
    personType: (l.person_type as 'employee' | 'technician_extern' | 'jobstudent' | 'extern_werknemer') ?? 'employee',
    registeredByName: (l.registered_by_name as string) ?? '',
    timestamp: (l.timestamp as Date).toISOString(),
    note: (l.note as string) ?? '',
  }));

  return (
    <div className={styles.root}>
      <NavBar sites={allowedSites} activeSiteId={siteId} backHref="/" />
      <main className={styles.main}>
        <div className={styles.content}>
          {!isOwner && session && <CheckoutMelding userId={session.userId} />}
          <LogboekPanel
            key={siteId}
            siteId={siteId}
            userRole={userRole}
            userName={(userDoc?.name as string) ?? session?.name ?? ''}
            currentUserId={session?.userId ?? ''}
            recentLogs={recentLogs}
            employees={employees}
            jobstudentNames={jobstudentNames}
            externNames={externNames}
            contractAlerts={contractAlerts}
          />
        </div>
      </main>
    </div>
  );
}
