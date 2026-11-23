import { NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { dbConnect } from '@/lib/db/mongoose';
import { PushSubscription } from '@/lib/models';
import { sendPushToUser } from '@/lib/push';

// POST /api/push/test — send a test notification to the logged-in user's own devices,
// so anyone can check that notifications actually arrive on their phone.
export async function POST() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  await dbConnect();
  const devices = await PushSubscription.countDocuments({ user_id: session.userId });
  if (devices > 0) {
    await sendPushToUser(session.userId, {
      title: 'Testmelding Glosiv',
      body: 'Meldingen werken op dit toestel. / Les notifications fonctionnent sur cet appareil.',
      url: '/account',
    });
  }
  return NextResponse.json({ devices });
}
