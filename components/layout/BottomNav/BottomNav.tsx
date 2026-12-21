'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  IconHome, IconFileText, IconWarning, IconMoreHorizontal, IconCheck, IconPackage,
} from '@/components/ui/icons';
import { MeerSheet } from './MeerSheet';
import { NativeTabIcon, type NativeTabIconName } from './NativeTabIcons';
import styles from './BottomNav.module.scss';

export type UserRole = 'developer' | 'owner' | 'employee' | 'technician';

interface BottomNavProps {
  role: UserRole;
  siteType?: 'wasstraat' | 'selfcarwash';
  /** Store app: iOS-style tab bar (translucent, SF Symbols-like outline/filled icons) */
  native?: boolean;
}

function isActive(pathname: string, href: string) {
  if (href === '/') return pathname === '/';
  return pathname.startsWith(href);
}

export function BottomNav({ role, siteType = 'wasstraat', native = false }: BottomNavProps) {
  const pathname = usePathname();
  const t = useTranslations('nav');
  const [meerOpen, setMeerOpen] = useState(false);
  const navClass = [styles.nav, native ? styles.native : ''].filter(Boolean).join(' ');
  // Web: the regular stroke icon; store app: iOS-style outline, filled when active
  const icon = (Web: typeof IconHome, nativeName: NativeTabIconName, active: boolean) =>
    native ? <NativeTabIcon name={nativeName} active={active} /> : <Web size={22} />;

  if (role === 'technician') {
    const tabs = [
      { href: '/technieker', label: t('werklijst'), icon: IconHome, nativeIcon: 'list' as const },
      { href: '/logboek', label: t('logboek'), icon: IconCheck, nativeIcon: 'clock' as const },
      { href: '/orders', label: t('orders'), icon: IconPackage, nativeIcon: 'box' as const },
    ];
    return (
      <>
      <nav className={navClass} aria-label={t('hoofdnavigatie')}>
        {tabs.map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            className={[styles.tab, isActive(pathname, tab.href) ? styles.active : ''].filter(Boolean).join(' ')}
          >
            {icon(tab.icon, tab.nativeIcon, isActive(pathname, tab.href))}
            <span className={styles.tabLabel}>{tab.label}</span>
          </Link>
        ))}
        <button
          type="button"
          className={[styles.tab, meerOpen ? styles.active : ''].filter(Boolean).join(' ')}
          onClick={() => setMeerOpen(true)}
          aria-haspopup="dialog"
        >
          {icon(IconMoreHorizontal, 'more', meerOpen)}
          <span className={styles.tabLabel}>{t('meer')}</span>
        </button>
      </nav>
      <MeerSheet role={role} siteType={siteType} open={meerOpen} onClose={() => setMeerOpen(false)} native={native} />
      </>
    );
  }

  // One Ingave route for every site type: the page itself shows the wagen ingave
  // or, for a selfcarwash, the dated stock count. (The nav's siteType comes from the
  // root layout and can be stale after switching carwash, so it must not decide the link.)
  const ingaveHref = role === 'employee' ? '/dagfiche' : '/wekelijkse-ingave';
  const ingaveLabelKey = 'ingave';

  return (
    <>
      <nav className={navClass} aria-label={t('hoofdnavigatie')}>
        <Link href="/" className={[styles.tab, isActive(pathname, '/') ? styles.active : ''].filter(Boolean).join(' ')}>
          {icon(IconHome, 'home', isActive(pathname, '/'))}
          <span className={styles.tabLabel}>{t('dashboard')}</span>
        </Link>
        <Link
          href={ingaveHref}
          className={[styles.tab, isActive(pathname, ingaveHref) ? styles.active : ''].filter(Boolean).join(' ')}
        >
          {icon(IconFileText, 'doc', isActive(pathname, ingaveHref))}
          <span className={styles.tabLabel}>{t(ingaveLabelKey)}</span>
        </Link>
        <Link
          href="/incidenten"
          className={[styles.tab, isActive(pathname, '/incidenten') ? styles.active : ''].filter(Boolean).join(' ')}
        >
          {icon(IconWarning, 'warning', isActive(pathname, '/incidenten'))}
          <span className={styles.tabLabel}>{t('melden')}</span>
        </Link>
        <button
          type="button"
          className={[styles.tab, meerOpen ? styles.active : ''].filter(Boolean).join(' ')}
          onClick={() => setMeerOpen(true)}
          aria-haspopup="dialog"
        >
          {icon(IconMoreHorizontal, 'more', meerOpen)}
          <span className={styles.tabLabel}>{t('meer')}</span>
        </button>
      </nav>
      <MeerSheet role={role} siteType={siteType} open={meerOpen} onClose={() => setMeerOpen(false)} native={native} />
    </>
  );
}
