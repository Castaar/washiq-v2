import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { dbConnect } from '@/lib/db/mongoose';
import { PushSubscription } from '@/lib/models';
import { nativeEndpoint } from '@/lib/native-push';

// POST /api/push/native { token, platform } — register the store app on this device
// for push (APNs token on iOS, FCM token on Android). Stored next to the web push
// subscriptions with endpoint "native:<platform>:<token>", so every sendPush* helper
// reaches the app too.
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { token, platform } = (await req.json()) as { token?: string; platform?: string };
  if (!token || typeof token !== 'string' || token.length > 4096 || (platform !== 'ios' && platform !== 'android')) {
    return NextResponse.json({ error: 'Invalid token' }, { status: 400 });
  }

  await dbConnect();
  const endpoint = nativeEndpoint(platform, token);
  // One app install per user per platform: a reinstall gets a new token, drop the old one
  await PushSubscription.deleteMany({
    user_id: session.userId,
    endpoint: { $ne: endpoint, $regex: `^native:${platform}:` },
  });
  await PushSubscription.findOneAndUpdate(
    { endpoint },
    { endpoint, keys: {}, user_id: session.userId, site_ids: session.siteIds, created_at: new Date() },
    { upsert: true, new: true },
  );
  return NextResponse.json({ ok: true });
}

// DELETE /api/push/native { token } — after logging out in the app. No session needed
// (the user just logged out); the token itself is the proof, it only exists on the device.
export async function DELETE(req: NextRequest) {
  const { token } = (await req.json().catch(() => ({}))) as { token?: string };
  if (!token || typeof token !== 'string') return NextResponse.json({ error: 'Missing token' }, { status: 400 });
  await dbConnect();
  await PushSubscription.deleteMany({ endpoint: { $in: [nativeEndpoint('ios', token), nativeEndpoint('android', token)] } });
  return NextResponse.json({ ok: true });
}
