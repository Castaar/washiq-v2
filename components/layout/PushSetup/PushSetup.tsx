'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { registerPushSubscription, requestAndRegisterPush } from '@/lib/pushClient';
import { isNativeApp } from '@/lib/native';
import styles from './PushSetup.module.scss';

const DISMISSED_KEY = 'glosiv_push_dismissed';

export default function PushSetup() {
  const tr = useTranslations('layout');
  const tCommon = useTranslations('common');
  const pathname = usePathname();
  const [state, setState] = useState<'hidden' | 'prompt'>('hidden');
  // Refs prevent duplicate banner shows / subscription calls across navigations
  const shownBanner = useRef(false);
  const registeredSub = useRef(false);

  useEffect(() => {
    // Skip on login page — user isn't authenticated yet, subscribe API will reject
    if (pathname === '/login') return;
    // The store app asks for push natively (components/layout/NativeBridge)
    if (isNativeApp()) return;

    if (!('serviceWorker' in navigator)) return;
    if (!('Notification' in window)) return;

    // On iOS, push only works in standalone (home screen) mode — don't bother in Safari
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true;
    if (isIos && !isStandalone) return;

    // Already granted — re-register silently once per session (keeps subscription current)
    if (Notification.permission === 'granted') {
      if (!registeredSub.current) {
        registeredSub.current = true;
        navigator.serviceWorker.ready.then((reg) => {
          if (reg.pushManager) registerPushSubscription().catch(() => {});
        });
      }
      return;
    }

    // Already denied at OS level — nothing we can do
    if (Notification.permission === 'denied') return;

    // Show the banner once per app session
    if (shownBanner.current) return;
    shownBanner.current = true;

    // Check if dismissed recently (30-day cooldown)
    const dismissed = localStorage.getItem(DISMISSED_KEY);
    if (dismissed && Number(dismissed) > Date.now()) return;
    localStorage.removeItem(DISMISSED_KEY);

    const t = setTimeout(() => setState('prompt'), 2000);
    return () => clearTimeout(t);
  }, [pathname]);

  if (state === 'hidden') return null;

  async function handleEnable() {
    setState('hidden');
    try {
      // requestPermission MUST be called here — inside a click/tap handler
      await requestAndRegisterPush();
    } catch {
      // silently ignore
    }
  }

  function handleDismiss() {
    setState('hidden');
    // Remember for 30 days, then ask again
    const expires = Date.now() + 30 * 24 * 60 * 60 * 1000;
    localStorage.setItem(DISMISSED_KEY, String(expires));
  }

  return (
    <div className={styles.banner} role="alertdialog" aria-label={tr('meldingenInschakelen')}>
      <span className={styles.icon}>🔔</span>
      <div className={styles.text}>
        <p>
          <strong>{tr('meldingenInschakelen')}</strong>
          {tr('ontvangMelding')}
        </p>
      </div>
      <div className={styles.actions}>
        <button className={styles.enableBtn} onClick={handleEnable}>
          {tr('inschakelen')}
        </button>
        <button className={styles.dismissBtn} onClick={handleDismiss} aria-label={tCommon('sluiten')}>
          ✕
        </button>
      </div>
    </div>
  );
}
