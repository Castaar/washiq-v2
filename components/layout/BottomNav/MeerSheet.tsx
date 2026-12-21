'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { BottomSheet } from '@/components/ui/BottomSheet/BottomSheet';
import {
  IconBarChart, IconClipboard, IconCalendar, IconGrid, IconUser,
  IconSettings, IconMessageSquare, IconCheck, IconWrench, IconCart, IconBox, IconDownload, IconGlobe, IconFileText, IconPackage, IconTruck, IconUsers,
} from '@/components/ui/icons';
import type { UserRole } from './BottomNav';
import styles from './MeerSheet.module.scss';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface MeerLink {
  href: string;
  labelKey: string;
  icon: typeof IconBarChart;
}

const OWNER_LINKS: MeerLink[] = [
  { href: '/historiek', labelKey: 'historiek', icon: IconBarChart },
  { href: '/opdrachten', labelKey: 'opdrachten', icon: IconClipboard },
  { href: '/planning', labelKey: 'planning', icon: IconCalendar },
  { href: '/logboek', labelKey: 'logboek', icon: IconCheck },
  { href: '/dagfiches', labelKey: 'dagfiches', icon: IconFileText },
  { href: '/onderhouden', labelKey: 'onderhoud', icon: IconWrench },
  { href: '/leveringen', labelKey: 'leveringen', icon: IconCart },
  { href: '/orders', labelKey: 'orders', icon: IconPackage },
  { href: '/bezoeken', labelKey: 'bezoeken', icon: IconUsers },
  { href: '/leveranciers', labelKey: 'leveranciers', icon: IconTruck },
  { href: '/diversen', labelKey: 'diversen', icon: IconGrid },
  { href: '/vertalingen', labelKey: 'vertalingen', icon: IconGlobe },
  { href: '/instellingen', labelKey: 'instellingen', icon: IconSettings },
  { href: '/account', labelKey: 'account', icon: IconUser },
  { href: '/handleiding', labelKey: 'handleiding', icon: IconMessageSquare },
];

const DEVELOPER_LINKS: MeerLink[] = [
  ...OWNER_LINKS,
  { href: '/developer', labelKey: 'developerPaneel', icon: IconBox },
];

// The technician's tab bar holds the daily pages; the rest sits here
const TECHNICIAN_LINKS: MeerLink[] = [
  { href: '/bezoeken', labelKey: 'bezoeken', icon: IconUsers },
  { href: '/leveringen', labelKey: 'leveringen', icon: IconCart },
  { href: '/planning', labelKey: 'planning', icon: IconCalendar },
  { href: '/account', labelKey: 'account', icon: IconUser },
  { href: '/handleiding', labelKey: 'handleiding', icon: IconMessageSquare },
];

const EMPLOYEE_LINKS: MeerLink[] = [
  { href: '/logboek', labelKey: 'logboek', icon: IconCheck },
  { href: '/opdrachten', labelKey: 'opdrachten', icon: IconClipboard },
  { href: '/planning', labelKey: 'planning', icon: IconCalendar },
  { href: '/leveringen', labelKey: 'leveringen', icon: IconCart },
  { href: '/onderhouden', labelKey: 'onderhoud', icon: IconWrench },
  { href: '/orders', labelKey: 'orders', icon: IconPackage },
  { href: '/bezoeken', labelKey: 'bezoeken', icon: IconUsers },
  { href: '/diversen', labelKey: 'diversen', icon: IconGrid },
  { href: '/account', labelKey: 'account', icon: IconUser },
  { href: '/handleiding', labelKey: 'handleiding', icon: IconMessageSquare },
];

// Store app: icon tiles in the house colours (accent on its dim tint, like the dashboard cards)
type Tone = 'blue' | 'purple' | 'teal' | 'amber' | 'red';
const TILE_TONE: Record<string, Tone> = {
  '/historiek': 'blue',
  '/opdrachten': 'amber',
  '/planning': 'purple',
  '/logboek': 'teal',
  '/dagfiches': 'blue',
  '/onderhouden': 'amber',
  '/leveringen': 'purple',
  '/orders': 'teal',
  '/bezoeken': 'red',
  '/leveranciers': 'amber',
  '/diversen': 'blue',
  '/vertalingen': 'purple',
  '/instellingen': 'blue',
  '/account': 'teal',
  '/handleiding': 'amber',
  '/developer': 'red',
};

function linksForRole(role: UserRole, siteType: 'wasstraat' | 'selfcarwash'): MeerLink[] {
  return role === 'developer' ? DEVELOPER_LINKS : role === 'owner' ? OWNER_LINKS : role === 'technician' ? TECHNICIAN_LINKS : EMPLOYEE_LINKS;
}

export function MeerSheet({ role, siteType = 'wasstraat', open, onClose, native = false }: { role: UserRole; siteType?: 'wasstraat' | 'selfcarwash'; open: boolean; onClose: () => void; native?: boolean }) {
  const t = useTranslations('nav');
  const links = linksForRole(role, siteType);

  const [installPrompt, setInstallPrompt] = useState<Event | null>(null);
  const [isStandalone, setIsStandalone] = useState(true);
  const [isSafari, setIsSafari] = useState(false);
  const [showSafariTip, setShowSafariTip] = useState(false);

  useEffect(() => {
    setIsStandalone(window.matchMedia('(display-mode: standalone)').matches);
    setIsSafari(/^((?!chrome|android).)*safari/i.test(navigator.userAgent));

    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  async function handleInstall() {
    if (installPrompt) {
      (installPrompt as BeforeInstallPromptEvent).prompt();
      const { outcome } = await (installPrompt as BeforeInstallPromptEvent).userChoice;
      if (outcome === 'accepted') setInstallPrompt(null);
    } else if (isSafari) {
      setShowSafariTip((v) => !v);
    }
  }

  const canInstall = !isStandalone && (installPrompt || isSafari);
  const tLogin = useTranslations('login');

  return (
    <BottomSheet open={open} onClose={onClose} title={t('meer')}>
      {native ? (
        // Store app: grouped list like iOS Settings
        <ul className={styles.list}>
          {links.map((link) => (
            <li key={link.href}>
              <Link href={link.href} className={styles.row} onClick={onClose}>
                <span
                  className={styles.tile}
                  style={{
                    background: `var(--color-accent-${TILE_TONE[link.href] ?? 'blue'}-dim)`,
                    color: `var(--color-accent-${TILE_TONE[link.href] ?? 'blue'})`,
                  }}
                >
                  <link.icon size={17} />
                </span>
                <span className={styles.rowLabel}>{t(link.labelKey)}</span>
                <svg className={styles.chevron} width="8" height="13" viewBox="0 0 8 13" aria-hidden="true">
                  <path d="M1.5 1.5 6.5 6.5l-5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
      <div className={styles.grid}>
        {links.map((link) => (
          <Link key={link.href} href={link.href} className={styles.item} onClick={onClose}>
            <span className={styles.iconCircle}><link.icon size={19} /></span>
            <span className={styles.label}>{t(link.labelKey)}</span>
          </Link>
        ))}
        {canInstall && (
          <button type="button" className={styles.item} onClick={handleInstall}>
            <span className={styles.iconCircle}><IconDownload size={19} /></span>
            <span className={styles.label}>{tLogin('appInstalleren')}</span>
          </button>
        )}
      </div>
      )}
      {showSafariTip && (
        <p className={styles.safariTip}>
          {tLogin.rich('safariTip', { b: (chunks) => <strong>{chunks}</strong> })}
        </p>
      )}
    </BottomSheet>
  );
}
