import http2 from 'node:http2';
import { SignJWT, importPKCS8 } from 'jose';

// Push to the Glosiv store app: APNs for iOS, Firebase Cloud Messaging (HTTP v1) for
// Android. No SDKs: a signed JWT per provider, cached until shortly before it expires.
// Without the env vars below the app gets no pushes (logged once); web push is unaffected.
//
//  iOS      APNS_KEY_P8 (contents of the .p8 key, \n allowed), APNS_KEY_ID, APNS_TEAM_ID,
//           APNS_BUNDLE_ID (default com.glosiv.app), APNS_SANDBOX=1 for Xcode debug builds
//  Android  FCM_SERVICE_ACCOUNT (the Firebase service-account JSON, as one line)

export type NativePlatform = 'ios' | 'android';

export interface NativeMessage {
  title: string;
  body: string;
  url: string;
}

/** 'gone' = the token is dead (app removed / reinstalled): delete the subscription. */
export type NativeResult = 'ok' | 'gone' | 'error' | 'unconfigured';

export function nativeEndpoint(platform: NativePlatform, token: string): string {
  return `native:${platform}:${token}`;
}

export function parseNativeEndpoint(endpoint: string): { platform: NativePlatform; token: string } | null {
  const m = /^native:(ios|android):(.+)$/.exec(endpoint);
  return m ? { platform: m[1] as NativePlatform, token: m[2] } : null;
}

const warned = new Set<string>();
function warnOnce(key: string, msg: string) {
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(`[native push] ${msg}`);
}

// ── APNs ─────────────────────────────────────────────────────────
let apnsJwt: { token: string; at: number } | null = null;

async function apnsAuth(): Promise<string | null> {
  const { APNS_KEY_P8, APNS_KEY_ID, APNS_TEAM_ID } = process.env;
  if (!APNS_KEY_P8 || !APNS_KEY_ID || !APNS_TEAM_ID) return null;
  // Apple accepts a token for an hour and refuses one renewed more than every 20 minutes
  if (apnsJwt && Date.now() - apnsJwt.at < 40 * 60 * 1000) return apnsJwt.token;
  const key = await importPKCS8(APNS_KEY_P8.replace(/\\n/g, '\n'), 'ES256');
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: APNS_KEY_ID })
    .setIssuer(APNS_TEAM_ID)
    .setIssuedAt()
    .sign(key);
  apnsJwt = { token, at: Date.now() };
  return token;
}

async function sendApns(deviceToken: string, msg: NativeMessage): Promise<NativeResult> {
  const auth = await apnsAuth();
  if (!auth) {
    warnOnce('apns', 'APNS_KEY_P8 / APNS_KEY_ID / APNS_TEAM_ID not set: no pushes to the iOS app');
    return 'unconfigured';
  }
  const host = process.env.APNS_SANDBOX === '1' ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com';
  const payload = JSON.stringify({ aps: { alert: { title: msg.title, body: msg.body }, sound: 'default' }, url: msg.url });

  return new Promise<NativeResult>((resolve) => {
    const client = http2.connect(host);
    client.on('error', (err) => {
      console.error('[native push] APNs connection failed', err.message);
      resolve('error');
    });
    const req = client.request({
      ':method': 'POST',
      ':path': `/3/device/${deviceToken}`,
      authorization: `bearer ${auth}`,
      'apns-topic': process.env.APNS_BUNDLE_ID || 'com.glosiv.app',
      'apns-push-type': 'alert',
      'apns-priority': '10',
      'apns-expiration': String(Math.floor(Date.now() / 1000) + 12 * 3600),
      'content-type': 'application/json',
    });
    let status = 0;
    let body = '';
    req.setEncoding('utf8');
    req.on('response', (headers) => { status = Number(headers[':status']); });
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      client.close();
      if (status === 200) return resolve('ok');
      const reason = (() => { try { return (JSON.parse(body) as { reason?: string }).reason ?? ''; } catch { return ''; } })();
      if (status === 410 || reason === 'BadDeviceToken' || reason === 'Unregistered') return resolve('gone');
      console.error('[native push] APNs refused', { status, reason });
      resolve('error');
    });
    req.on('error', (err) => {
      client.close();
      console.error('[native push] APNs request failed', err.message);
      resolve('error');
    });
    req.end(payload);
  });
}

// ── FCM (Android) ────────────────────────────────────────────────
interface ServiceAccount { project_id: string; client_email: string; private_key: string }
let fcmAccess: { token: string; until: number } | null = null;

function serviceAccount(): ServiceAccount | null {
  const raw = process.env.FCM_SERVICE_ACCOUNT;
  if (!raw) return null;
  try {
    const sa = JSON.parse(raw) as ServiceAccount;
    return sa.project_id && sa.client_email && sa.private_key ? sa : null;
  } catch {
    warnOnce('fcm-json', 'FCM_SERVICE_ACCOUNT is not valid JSON');
    return null;
  }
}

async function fcmAuth(sa: ServiceAccount): Promise<string | null> {
  if (fcmAccess && Date.now() < fcmAccess.until) return fcmAccess.token;
  const key = await importPKCS8(sa.private_key.replace(/\\n/g, '\n'), 'RS256');
  const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/firebase.messaging' })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(sa.client_email)
    .setAudience('https://oauth2.googleapis.com/token')
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(key);
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  if (!res.ok) {
    console.error('[native push] FCM auth failed', res.status, await res.text().catch(() => ''));
    return null;
  }
  const data = (await res.json()) as { access_token: string; expires_in: number };
  fcmAccess = { token: data.access_token, until: Date.now() + (data.expires_in - 300) * 1000 };
  return data.access_token;
}

async function sendFcm(deviceToken: string, msg: NativeMessage): Promise<NativeResult> {
  const sa = serviceAccount();
  if (!sa) {
    warnOnce('fcm', 'FCM_SERVICE_ACCOUNT not set: no pushes to the Android app');
    return 'unconfigured';
  }
  const auth = await fcmAuth(sa);
  if (!auth) return 'error';
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${auth}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: {
        token: deviceToken,
        notification: { title: msg.title, body: msg.body },
        data: { url: msg.url },
        android: {
          priority: 'high',
          ttl: '43200s',
          notification: { icon: 'ic_stat_glosiv', color: '#E7E231', sound: 'default' },
        },
      },
    }),
  });
  if (res.ok) return 'ok';
  const text = await res.text().catch(() => '');
  if (res.status === 404 || /UNREGISTERED|registration-token-not-registered/.test(text)) return 'gone';
  if (res.status === 400 && /INVALID_ARGUMENT/.test(text) && /token/i.test(text)) return 'gone';
  console.error('[native push] FCM refused', res.status, text.slice(0, 300));
  return 'error';
}

export async function sendNative(endpoint: string, msg: NativeMessage): Promise<NativeResult> {
  const parsed = parseNativeEndpoint(endpoint);
  if (!parsed) return 'error';
  try {
    return parsed.platform === 'ios' ? await sendApns(parsed.token, msg) : await sendFcm(parsed.token, msg);
  } catch (err) {
    console.error('[native push] send failed', err instanceof Error ? err.message : err);
    return 'error';
  }
}
