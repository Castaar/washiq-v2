import type { Types } from 'mongoose';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { NavBar } from '@/components/layout/NavBar/NavBar';
import { BezoekenPanel } from '@/components/bezoeken/BezoekenPanel/BezoekenPanel';
import { dbConnect } from '@/lib/db/mongoose';
import { Site, User } from '@/lib/models';
import { getSession } from '@/lib/session';
import { filterSitesForUser, resolveActiveSite, redirectIfSetupNeeded, redirectWithSiteParam } from '@/lib/getUserSites';
import { supplierOptions } from '@/lib/suppliers';
import { loadVisits } from '@/lib/visits';
import styles from './page.module.scss';

// External companies: register who comes and goes, and look up earlier visits
export default async function BezoekenPage({ searchParams }: { searchParams: Promise<{ site?: string; item?: string }> }) {
  const { site, item } = await searchParams;
  const session = await getSession();
  if (!session) redirect('/login');
  await dbConnect();

  const cookieSite = (await cookies()).get('glosiv_active_site')?.value;
  const [siteDocs, userDoc] = await Promise.all([
    Site.find({}).select('_id name location site_type').lean(),
    User.findById(session.userId).select('site_ids role').lean(),
  ]);
  const userRole = (userDoc?.role as string) ?? session.role;
  const userSiteIds = ((userDoc?.site_ids as Types.ObjectId[]) ?? []).map(String);
  const allowedSites = filterSitesForUser(siteDocs as Parameters<typeof filterSitesForUser>[0], userSiteIds, userRole);
  const siteId = resolveActiveSite(allowedSites, site ?? cookieSite);
  await redirectIfSetupNeeded(siteId, userRole);
  redirectWithSiteParam('/bezoeken', { site, item }, siteId);

  const [visits, suppliers] = siteId ? await Promise.all([loadVisits(siteId), supplierOptions(siteId)]) : [[], []];

  return (
    <div className={styles.root}>
      <NavBar sites={allowedSites} activeSiteId={siteId} backHref="/" />
      <main className={styles.main}>
        <div className={styles.content}>
          <BezoekenPanel
            key={siteId}
            siteId={siteId}
            initial={visits}
            suppliers={suppliers}
            canManage={userRole === 'owner' || userRole === 'developer'}
            openId={item}
          />
        </div>
      </main>
    </div>
  );
}
