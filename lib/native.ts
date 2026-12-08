// Client helpers for the Glosiv native app (iOS + Android, Capacitor shell in the
// glosiv-app repo that loads dashboard.glosiv.com). The shell adds "GlosivApp/" to
// the user agent and injects window.Capacitor with its native plugins, so the web
// app can use native push, the back button and the in-app browser without any npm
// dependency here.
'use client';

type Listener = { remove: () => Promise<void> };
type PermissionState = 'prompt' | 'prompt-with-rationale' | 'granted' | 'denied';

interface CapacitorPlugins {
  App?: {
    addListener(event: 'backButton', cb: (e: { canGoBack: boolean }) => void): Promise<Listener>;
    addListener(event: 'resume' | 'pause', cb: () => void): Promise<Listener>;
    minimizeApp?: () => Promise<void>;
    exitApp: () => Promise<void>;
  };
  Browser?: { open(options: { url: string; presentationStyle?: 'fullscreen' | 'popover' }): Promise<void> };
  PushNotifications?: {
    checkPermissions(): Promise<{ receive: PermissionState }>;
    requestPermissions(): Promise<{ receive: PermissionState }>;
    register(): Promise<void>;
    addListener(event: 'registration', cb: (t: { value: string }) => void): Promise<Listener>;
    addListener(event: 'registrationError', cb: (e: { error: string }) => void): Promise<Listener>;
    addListener(
      event: 'pushNotificationActionPerformed',
      cb: (a: { notification: { data?: Record<string, unknown> } }) => void,
    ): Promise<Listener>;
  };
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: CapacitorPlugins;
}

const TOKEN_KEY = 'glosiv_native_push_token';

function cap(): CapacitorGlobal | null {
  if (typeof window === 'undefined') return null;
  return ((window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor) ?? null;
}

/** Running inside the Glosiv store app (not a browser or the home-screen PWA). */
export function isNativeApp(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /GlosivApp\//.test(navigator.userAgent) || cap()?.isNativePlatform?.() === true;
}

export function nativePlatform(): 'ios' | 'android' | null {
  const p = cap()?.getPlatform?.();
  return p === 'ios' || p === 'android' ? p : null;
}

export function nativePlugins(): CapacitorPlugins {
  return cap()?.Plugins ?? {};
}

/** Notification permission in the app, in the same terms as the browser's Notification API. */
export async function nativePushPermission(): Promise<NotificationPermission | 'unsupported'> {
  const push = nativePlugins().PushNotifications;
  if (!push) return 'unsupported';
  const { receive } = await push.checkPermissions();
  return receive === 'granted' ? 'granted' : receive === 'denied' ? 'denied' : 'default';
}

// The token arrives asynchronously after register(); one listener sends it to the server
let registrationWired = false;
let tokenWaiters: ((token: string | null) => void)[] = [];

async function wireRegistration(): Promise<void> {
  const push = nativePlugins().PushNotifications;
  if (!push || registrationWired) return;
  registrationWired = true;
  await push.addListener('registration', async ({ value }) => {
    try {
      await fetch('/api/push/native', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: value, platform: nativePlatform() }),
      });
      localStorage.setItem(TOKEN_KEY, value);
    } catch {
      // next app start registers again
    }
    tokenWaiters.forEach((w) => w(value));
    tokenWaiters = [];
  });
  await push.addListener('registrationError', ({ error }) => {
    console.error('[native push] registration failed', error);
    tokenWaiters.forEach((w) => w(null));
    tokenWaiters = [];
  });
}

/** Ask for permission (if not decided yet) and register this device for push. */
export async function nativeRegisterPush(ask = true): Promise<NotificationPermission | 'unsupported'> {
  const push = nativePlugins().PushNotifications;
  if (!push) return 'unsupported';
  let { receive } = await push.checkPermissions();
  if ((receive === 'prompt' || receive === 'prompt-with-rationale') && ask) {
    receive = (await push.requestPermissions()).receive;
  }
  if (receive !== 'granted') return receive === 'denied' ? 'denied' : 'default';
  await wireRegistration();
  const done = new Promise<string | null>((resolve) => {
    tokenWaiters.push(resolve);
    setTimeout(() => resolve(null), 10000);
  });
  await push.register();
  await done;
  return 'granted';
}

/** After logging out: stop pushes for the previous user on this device. */
export async function nativeForgetPushToken(): Promise<void> {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) return;
  localStorage.removeItem(TOKEN_KEY);
  await fetch('/api/push/native', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  }).catch(() => {});
}
