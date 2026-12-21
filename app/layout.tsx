import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { cookies, headers } from 'next/headers';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages } from 'next-intl/server';
import { DemoBar } from '@/components/layout/DemoBar/DemoBar';
import { PullToRefresh } from '@/components/layout/PullToRefresh/PullToRefresh';
import { PwaRegister } from '@/components/layout/PwaRegister';
import PushSetup from '@/components/layout/PushSetup/PushSetup';
import { NativeBridge } from '@/components/layout/NativeBridge';
import { ToastProvider } from '@/components/ui/Toast/ToastProvider';
import { BottomNav } from '@/components/layout/BottomNav/BottomNav';
import { DesktopNav } from '@/components/layout/DesktopNav/DesktopNav';
import { SyncActiveSiteCookie } from '@/components/layout/SyncActiveSiteCookie';
import { getSession } from '@/lib/session';
import { dbConnect } from '@/lib/db/mongoose';
import { Site, User } from '@/lib/models';
import '../styles/globals.scss';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Glosiv',
  description: 'Carwash dashboard voor stock en verbruiksbeheer.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Glosiv',
  },
  icons: {
    icon: [{ url: '/icons/favicon-64.png', sizes: '64x64', type: 'image/png' }, { url: '/icons/icon.svg', type: 'image/svg+xml' }],
    apple: '/icons/apple-touch-icon.png',
  },
  robots: {
    index: false,
    follow: false,
  },
};

export const viewport: Viewport = {
  themeColor: '#1d1c1a',
  width: 'device-width',
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  const locale = await getLocale();
  const messages = await getMessages();

  // Active site's type for nav display only (can be stale after a client-side
  // site switch, since the root layout doesn't re-render) — pages decide behaviour.
  let siteType: 'wasstraat' | 'selfcarwash' = 'wasstraat';
  if (session) {
    const cookieStore = await cookies();
    const activeSiteId = cookieStore.get('glosiv_active_site')?.value;
    if (activeSiteId) {
      await dbConnect();
      const siteDoc = await Site.findById(activeSiteId).select('site_type').lean();
      if (siteDoc?.site_type === 'selfcarwash') siteType = 'selfcarwash';
    }
  }

  // A demo session can look at the app as one of the real employees or technicians
  let demoPeople: { id: string; name: string }[] = [];
  if (session?.demo) {
    await dbConnect();
    const people = await User.find({ is_demo: { $ne: true }, role: { $in: ['employee', 'technician'] }, is_active: { $ne: false } }).select('_id name').sort({ name: 1 }).lean();
    demoPeople = people.map((p) => ({ id: String(p._id), name: (p.name as string) ?? '' }));
  }

  // The store app (glosiv-app) adds "GlosivApp/" to its user agent: decided on the
  // server so the iOS-style navigation is there from the first paint
  const nativeApp = /GlosivApp\//.test((await headers()).get('user-agent') ?? '');

  return (
    <html lang={locale} className={[inter.variable, nativeApp ? 'native-app' : ''].filter(Boolean).join(' ')}>
      <body className={session ? 'has-bottom-nav' : ''}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <ToastProvider>
            <PwaRegister />
            <NativeBridge loggedIn={!!session} pushEnabled={!!session && !session.demo} />
            {session && <PullToRefresh />}
            {session?.demo && <DemoBar role={session.role} userId={session.userId} people={demoPeople} />}
            {!session?.demo && <PushSetup />}
            {children}
            {session && <SyncActiveSiteCookie />}
            {session && <BottomNav role={session.role} siteType={siteType} native={nativeApp} />}
            {session && <DesktopNav role={session.role} siteType={siteType} />}
          </ToastProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
