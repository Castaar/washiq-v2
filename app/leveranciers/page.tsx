import type { Types } from 'mongoose';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { NavBar } from '@/components/layout/NavBar/NavBar';
import { LeveranciersPanel } from '@/components/leveranciers/LeveranciersPanel/LeveranciersPanel';
import { dbConnect } from '@/lib/db/mongoose';
import { Site, Supplier, User } from '@/lib/models';
import { getSession } from '@/lib/session';
import { filterSitesForUser, resolveActiveSite, redirectIfSetupNeeded, redirectWithSiteParam } from '@/lib/getUserSites';
import { serializeSupplier } from '@/lib/suppliers';
import styles from './page.module.scss';

export default async function LeveranciersPage({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  const { site } = await searchParams;
  const session = await getSession();
  if (!session || (session.role !== 'owner' && session.role !== 'developer')) redirect('/');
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
  redirectWithSiteParam('/leveranciers', { site }, siteId);

  const docs = siteId ? await Supplier.find({ site_ids: siteId }).collation({ locale: 'nl' }).sort({ name: 1 }).lean() : [];

  return (
    <div className={styles.root}>
      <NavBar sites={allowedSites} activeSiteId={siteId} backHref="/" />
      <main className={styles.main}>
        <div className={styles.content}>
          <LeveranciersPanel key={siteId} siteId={siteId} initial={docs.map((d) => serializeSupplier(d as Record<string, unknown>))} />
        </div>
      </main>
    </div>
  );
}
