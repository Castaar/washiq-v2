import { after } from 'next/server';
import webpush from 'web-push';
import { dbConnect } from './db/mongoose';
import { PushSubscription, User } from './models';
import { sendNative } from './native-push';

webpush.setVapidDetails(
  process.env.VAPID_SUBJECT!,
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
  process.env.VAPID_PRIVATE_KEY!,
);

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  icon?: string;
}

// Keep a fire-and-forget job (typically: look up recipients, then push) alive until it
// finishes. On serverless the instance may freeze right after the response is sent,
// which silently dropped notifications; after() holds it open.
export function afterResponse(work: PromiseLike<unknown>): void {
  const safe = Promise.resolve(work).catch((err) => console.error('[push] background job failed', err));
  try {
    after(safe);
  } catch {
    // not inside a request scope (e.g. a script) — the promise still runs
  }
}

const PUSH_OPTIONS = { TTL: 60 * 60 * 12, urgency: 'high' as const };

async function sendToSubscriptions(
  subscriptions: Awaited<ReturnType<typeof PushSubscription.find>>,
  data: string,
) {
  await Promise.allSettled(
    subscriptions.map(async (sub) => {
      // Store app (iOS / Android): APNs or FCM instead of web push
      if (sub.endpoint.startsWith('native:')) {
        const p = JSON.parse(data) as { title: string; body: string; url?: string };
        const result = await sendNative(sub.endpoint, { title: p.title, body: p.body, url: p.url ?? '/' });
        if (result === 'gone') await PushSubscription.deleteOne({ _id: sub._id });
        return;
      }
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: sub.keys as { p256dh: string; auth: string } },
          data,
          PUSH_OPTIONS,
        );
      } catch (err: unknown) {
        if (err && typeof err === 'object' && 'statusCode' in err) {
          const status = (err as { statusCode: number }).statusCode;
          if (status === 404 || status === 410) {
            await PushSubscription.deleteOne({ _id: sub._id });
            return;
          }
        }
        // Anything else (bad VAPID keys, malformed payload, provider outage, ...)
        // was previously swallowed with zero trace — log it so a real delivery
        // failure shows up in the server logs instead of looking like "nothing
        // happened".
        console.error('[push] sendNotification failed', {
          endpoint: sub.endpoint,
          statusCode: (err as { statusCode?: number } | null)?.statusCode,
          body: (err as { body?: string } | null)?.body,
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }),
  );
}

/**
 * Send a push notification to a specific user across all their devices.
 */
export async function sendPushToUser(
  userId: string,
  payload: PushPayload,
): Promise<void> {
  await dbConnect();
  const subscriptions = await PushSubscription.find({ user_id: userId });
  if (!subscriptions.length) return;
  const data = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url ?? '/',
    icon: payload.icon ?? '/icons/icon-192.png',
  });
  await sendToSubscriptions(subscriptions, data);
}

/**
 * Send a push notification to every subscriber across all sites.
 * Used for problems that everyone in the company should know about instantly.
 */
export async function sendPushToAll(payload: PushPayload): Promise<void> {
  await dbConnect();

  const subscriptions = await PushSubscription.find({});
  if (!subscriptions.length) return;

  const data = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url ?? '/',
    icon: payload.icon ?? '/icons/icon-192.png',
  });

  await sendToSubscriptions(subscriptions, data);
}

export async function sendPushToSite(
  siteId: string,
  payload: PushPayload,
): Promise<void> {
  await dbConnect();

  const subscriptions = await PushSubscription.find({ site_ids: siteId });
  if (!subscriptions.length) return;

  const data = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url ?? '/',
    icon: payload.icon ?? '/icons/icon-192.png',
  });

  await sendToSubscriptions(subscriptions, data);
}

/**
 * Notify the people who follow up on a site: its owners, all developers, plus any
 * extra users (e.g. whoever reported the issue) — never the person who did it.
 * Runs after the response (afterResponse) so it can't be dropped.
 */
export async function notifySiteManagersNow(
  siteId: string,
  payload: PushPayload,
  excludeUserId?: string,
  extraUserIds: (string | undefined | null)[] = [],
): Promise<void> {
  await dbConnect();
  const users = await User.find({
    is_active: true,
    $or: [{ role: 'developer' }, { role: 'owner', site_ids: siteId }],
  }).select('_id').lean();
  const ids = new Set<string>(users.map((u) => String(u._id)));
  for (const x of extraUserIds) if (x) ids.add(String(x));
  if (excludeUserId) ids.delete(String(excludeUserId));
  await Promise.allSettled([...ids].map((id) => sendPushToUser(id, payload)));
}

export function notifySiteManagers(
  siteId: string,
  payload: PushPayload,
  excludeUserId?: string,
  extraUserIds: (string | undefined | null)[] = [],
): void {
  afterResponse(notifySiteManagersNow(siteId, payload, excludeUserId, extraUserIds));
}
