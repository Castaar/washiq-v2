import { cookies } from 'next/headers';
import { getLocale, getTranslations } from 'next-intl/server';
import type { Types } from 'mongoose';
import { NavBar } from '@/components/layout/NavBar/NavBar';
import { OnderhoudPanel } from '@/components/onderhouden/OnderhoudPanel/OnderhoudPanel';
import type { OnderhoudTask } from '@/components/onderhouden/OnderhoudPanel/OnderhoudPanel';
import { BrushesPanel } from '@/components/onderhouden/BrushesPanel/BrushesPanel';
import type { BrushItem } from '@/components/onderhouden/BrushesPanel/BrushesPanel';
import { dbConnect } from '@/lib/db/mongoose';
import { Site, User, MaintenanceTask, Brush } from '@/lib/models';
import { getSession } from '@/lib/session';
import { getTranslationMap, translateContent } from '@/lib/contentTranslations';
import { filterSitesForUser, resolveActiveSite, redirectIfSetupNeeded, redirectWithSiteParam } from '@/lib/getUserSites';
import { computeIsOverdue, computeIsApproaching, washesRemaining } from '@/lib/maintenance';
import styles from './page.module.scss';
import { currentTellerstand as liveCounter } from '@/lib/live-counter';

export default async function OnderhoudPage({
  searchParams,
}: {
  searchParams: Promise<{ site?: string }>;
}) {
  const { site } = await searchParams;
  await dbConnect();

  const session = await getSession();
  const locale = await getLocale();
  const tPagina = await getTranslations('onderhoudPagina');
  const contentTranslations = await getTranslationMap(locale);
  const cookieStore = await cookies();
  const cookieSite = cookieStore.get('glosiv_active_site')?.value;

  const [siteDocs, userDoc] = await Promise.all([
    Site.find({}).select('_id name location start_car_count site_type').lean(),
    session ? User.findById(session.userId).select('site_ids role').lean() : null,
  ]);

  const userRole = (userDoc?.role as string) ?? session?.role ?? 'employee';
  const userSiteIds = ((userDoc?.site_ids as Types.ObjectId[]) ?? []).map((id) => id.toString());
  const allowedSites = filterSitesForUser(siteDocs as Parameters<typeof filterSitesForUser>[0], userSiteIds, userRole);
  const siteId = resolveActiveSite(allowedSites, site ?? cookieSite) || null;
  await redirectIfSetupNeeded(siteId ?? '', userRole);
  redirectWithSiteParam('/onderhouden', { site }, siteId ?? '');
  const siteName = allowedSites.find((s) => s.id === siteId)?.name ?? '';

  const siteDoc = siteDocs.find((s) => (s._id as Types.ObjectId).toString() === siteId);
  const startCarCount = (siteDoc as Record<string, unknown>)?.start_car_count as number ?? 0;

  const [taskDocs, latestEntry, brushDocs] = siteId
    ? await Promise.all([
        MaintenanceTask.find({ site_id: siteId }).lean(),
        liveCounter(siteId),
        Brush.find({ site_id: siteId }).sort({ category: 1, order: 1 }).lean(),
      ])
    : [[], startCarCount, []];

  // Live: last ingave + MyCarwash washes since
  const currentTellerstand = latestEntry as number;
  const now = new Date();

  const tasks: OnderhoudTask[] = taskDocs.map((t) => {
    const overdue = computeIsOverdue(t, now, currentTellerstand > 0 ? currentTellerstand : undefined);
    const approaching = !overdue && computeIsApproaching(t, currentTellerstand);
    const remaining = currentTellerstand > 0 ? washesRemaining(t, currentTellerstand) : null;
    return {
      id: (t._id as Types.ObjectId).toString(),
      description: translateContent(contentTranslations, 'task', t.description as string),
      triggerType: t.trigger_type as OnderhoudTask['triggerType'],
      triggerValue: t.trigger_value as number ?? 0,
      lastDoneAt: t.last_done_at ? new Date(t.last_done_at as Date).toLocaleDateString(locale === 'fr' ? 'fr-BE' : 'nl-BE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : undefined,
      lastDoneByName: (t.last_done_by_name as string) || undefined,
      washesAtLastDone: t.washes_at_last_done as number ?? 0,
      isOverdue: overdue,
      isApproaching: approaching,
      washesRemaining: remaining,
    };
  }).sort((a, b) => (b.isOverdue ? 1 : 0) - (a.isOverdue ? 1 : 0) || (b.isApproaching ? 1 : 0) - (a.isApproaching ? 1 : 0));

  const siteType = ((siteDoc as Record<string, unknown>)?.site_type as string) ?? 'wasstraat';
  const isOwner = userRole === 'owner' || userRole === 'developer';

  const brushes: BrushItem[] = brushDocs.map((b) => ({
    id: (b._id as Types.ObjectId).toString(),
    category: b.category as BrushItem['category'],
    label: b.label as string,
    order: (b.order as number) ?? 0,
    place: (b.tunnel_place as number | null) ?? null,
    washesAtLastReplacement: (b.washes_at_last_replacement as number) ?? 0,
    lifetime: (b.lifetime_washes as number | null) ?? null,
    lastReplacedAt: b.last_replaced_at ? (b.last_replaced_at as Date).toISOString() : null,
  }));

  return (
    <div className={styles.root}>
      <NavBar sites={allowedSites} activeSiteId={siteId ?? ''} backHref="/" />
      <main className={styles.main}>
        <div className={styles.content}>
          <div className={styles.header}>
            <h1 className={styles.title}>{tPagina('titel', { site: siteName })}</h1>
          </div>
          <OnderhoudPanel key={`onderhoud-${siteId ?? ''}`} tasks={tasks} siteId={siteId ?? ''} />

          {siteType !== 'selfcarwash' && (
            <div className={styles.header} style={{ marginTop: 'var(--space-6)' }}>
              <h1 className={styles.title}>{tPagina('slijtageTitel')}</h1>
            </div>
          )}
          {siteType !== 'selfcarwash' && (
            <BrushesPanel key={`brushes-${siteId ?? ''}`} siteId={siteId ?? ''} currentTellerstand={currentTellerstand} isOwner={isOwner} initialBrushes={brushes} />
          )}
        </div>
      </main>
    </div>
  );
}
