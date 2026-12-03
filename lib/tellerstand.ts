import type { Types } from 'mongoose';
import { DailyChecklist } from '@/lib/models';

// The tunnel's total counter as typed in on the last dagfiche before `before`
export async function previousTellerstand(siteId: string | Types.ObjectId, before: Date): Promise<{ value: number; at: Date; userId: string } | null> {
  const doc = await DailyChecklist.findOne({ site_id: siteId, submitted_at: { $lt: before }, tellerstand: { $ne: null } })
    .sort({ submitted_at: -1 }).select('tellerstand submitted_at user_id').lean();
  if (!doc || doc.tellerstand == null) return null;
  return { value: doc.tellerstand as number, at: doc.submitted_at as Date, userId: String(doc.user_id ?? '') };
}
