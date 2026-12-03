import { NextRequest, NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db/mongoose';
import { DailyChecklist, MaintenanceTask, MaintenanceLog, User } from '@/lib/models';
import { getSession } from '@/lib/session';
import { sendPushToUser, afterResponse, notifySiteManagersNow } from '@/lib/push';
import type { Types } from 'mongoose';

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 });

  await dbConnect();

  const body = await req.json() as {
    siteId: string;
    items: { label: string; checked: boolean; opmerking: string }[];
    dagrapport: string;
    maintenanceChecks?: { taskId: string; notes?: string }[];
    totalWagens?: number;
    tellerstand?: number | null;
  };
  const tellerstand = typeof body.tellerstand === 'number' && Number.isFinite(body.tellerstand) && body.tellerstand >= 0
    ? Math.round(body.tellerstand)
    : null;

  const doc = await DailyChecklist.create({
    site_id: body.siteId,
    user_id: session.userId,
    date: new Date(),
    items: body.items,
    defect_note: body.dagrapport,
    submitted_at: new Date(),
    tellerstand,
  });

  if (body.maintenanceChecks?.length) {
    const now = new Date();
    await Promise.all(
      body.maintenanceChecks.map((check) =>
        Promise.all([
          MaintenanceTask.findByIdAndUpdate(check.taskId, {
            $set: {
              last_done_at: now,
              washes_at_last_done: body.totalWagens ?? 0,
              is_overdue: false,
              overdue_notified_at: null,
            },
          }),
          MaintenanceLog.create({
            task_id: check.taskId,
            site_id: body.siteId,
            done_by: session.userId,
            done_at: now,
            notes: check.notes ?? '',
          }),
        ]),
      ),
    );
  }

  if (body.maintenanceChecks?.length) {
    const ids = body.maintenanceChecks.map((c) => c.taskId);
    afterResponse(MaintenanceTask.find({ _id: { $in: ids } }).select('description').lean().then((tasks) => {
      const names = tasks.map((t) => t.description as string).filter(Boolean);
      if (names.length === 0) return;
      return notifySiteManagersNow(body.siteId, {
        title: names.length === 1 ? 'Onderhoud uitgevoerd' : `${names.length} onderhoudstaken uitgevoerd`,
        body: `${session.name}: ${names.join(', ')}`,
        url: `/onderhouden?site=${body.siteId}`,
      }, session.userId);
    }));
  }

  const hasIssues =
    body.items.some((item) => !item.checked || item.opmerking) ||
    (body.dagrapport && body.dagrapport.trim().length > 0);

  if (hasIssues) {
    // Developers see every site regardless of their assigned site_ids —
    // owners stay scoped to their own sites.
    afterResponse(User.find({ is_active: true, _id: { $ne: session.userId }, $or: [{ role: 'developer' }, { site_ids: body.siteId, role: { $in: ['owner', 'technician', 'employee'] } }] })
      .select('_id')
      .lean()
      .then((notifyUsers) =>
        Promise.allSettled(
          notifyUsers.map((u) =>
            sendPushToUser((u._id as Types.ObjectId).toString(), {
              title: 'Dagfiche ingediend met opmerkingen',
              body: body.dagrapport?.trim() || 'Controleer de dagfiche voor details.',
              url: `/dagfiches?site=${body.siteId}&item=${(doc._id as Types.ObjectId).toString()}`,
            }),
          ),
        ),
      )
      .catch(() => {}));
  }

  return NextResponse.json({ id: (doc._id as Types.ObjectId).toString() }, { status: 201 });
}
