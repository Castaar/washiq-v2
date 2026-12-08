'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { isNativeApp, nativeForgetPushToken, nativePlugins, nativeRegisterPush } from '@/lib/native';

// Glue between the web app and the native store app (glosiv-app). Renders nothing;
// in a browser or the home-screen PWA it does nothing at all.
//  - Android back button: one page back, or leave the app on the first page
//  - links to other sites open in the in-app browser instead of replacing Glosiv
//  - native push (APNs / FCM) instead of web push, opened notifications go to their page
//  - coming back to the app refreshes the data
export function NativeBridge({ loggedIn, pushEnabled }: { loggedIn: boolean; pushEnabled: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const registered = useRef(false);

  // One-time wiring
  useEffect(() => {
    if (!isNativeApp()) return;
    document.documentElement.classList.add('native-app');
    const { App, Browser, PushNotifications } = nativePlugins();
    const removers: Promise<{ remove: () => Promise<void> }>[] = [];

    if (App) {
      removers.push(App.addListener('backButton', ({ canGoBack }) => {
        if (canGoBack && window.location.pathname !== '/') window.history.back();
        else (App.minimizeApp ?? App.exitApp)();
      }));
      removers.push(App.addListener('resume', () => router.refresh()));
    }

    if (PushNotifications) {
      removers.push(PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
        const url = notification.data?.url;
        if (typeof url === 'string' && url.startsWith('/')) window.location.href = url;
      }));
    }

    // Other sites (and target=_blank) in the in-app browser
    function onClick(e: MouseEvent) {
      if (e.defaultPrevented || !Browser) return;
      const a = (e.target as Element | null)?.closest?.('a');
      if (!a || !a.href || a.hasAttribute('download')) return;
      let url: URL;
      try { url = new URL(a.href, window.location.href); } catch { return; }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return; // tel:, mailto: → the system
      if (url.origin === window.location.origin && a.target !== '_blank') return;
      e.preventDefault();
      Browser.open({ url: url.href, presentationStyle: 'popover' }).catch(() => {});
    }
    document.addEventListener('click', onClick, true);

    const originalOpen = window.open;
    if (Browser) {
      window.open = ((target?: string | URL) => {
        if (target) {
          const url = new URL(String(target), window.location.href);
          if (url.origin === window.location.origin) window.location.href = url.href;
          else Browser.open({ url: url.href, presentationStyle: 'popover' }).catch(() => {});
        }
        return null;
      }) as typeof window.open;
    }

    return () => {
      document.removeEventListener('click', onClick, true);
      window.open = originalOpen;
      removers.forEach((p) => p.then((l) => l.remove()).catch(() => {}));
    };
  }, [router]);

  // Push: register once logged in (asks permission the first time), forget on logout
  useEffect(() => {
    if (!isNativeApp()) return;
    if (loggedIn && pushEnabled && pathname !== '/login') {
      if (registered.current) return;
      registered.current = true;
      nativeRegisterPush(true).catch(() => {});
    } else if (pathname === '/login') {
      registered.current = false;
      nativeForgetPushToken().catch(() => {});
    }
  }, [loggedIn, pushEnabled, pathname]);

  return null;
}
