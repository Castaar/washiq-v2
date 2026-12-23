import { handleCallback } from '@vercel/queue';
import { dbConnect } from '@/lib/db/mongoose';
import { checkOpening } from '@/lib/opening-alert';

// Called by Vercel Queues, 20 minutes before a carwash opens (see lib/opening-alert.ts and
// the trigger in vercel.json). Vercel gives this route no public address.
export const POST = handleCallback<{ siteId: string }>(async ({ siteId }) => {
  await dbConnect();
  console.log('[opening-alert]', siteId, await checkOpening(siteId, new Date()));
});
