import { NextRequest, NextResponse } from 'next/server';
import { isValidObjectId, type Types } from 'mongoose';
import { dbConnect } from '@/lib/db/mongoose';
import { User } from '@/lib/models';
import { getSessionFromRequest, signSession, sessionCookieOptions } from '@/lib/session';

// POST /api/demo/switch { role } — demo sessions only: continue as the demo
// account of another role (eigenaar / technieker / werknemer), or { userId }: see the app
// exactly as that employee or technician does. It stays a read-only demo session.
export async function POST(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session?.demo) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const { role, userId } = (await req.json()) as { role?: string; userId?: string };
  if (userId ? !isValidObjectId(userId) : role !== 'owner' && role !== 'technician' && role !== 'employee') {
    return NextResponse.json({ error: 'Ongeldige keuze' }, { status: 400 });
  }

  await dbConnect();
  const user = await User.findOne(userId
    ? { _id: userId, is_demo: { $ne: true }, role: { $in: ['employee', 'technician'] }, is_active: { $ne: false } }
    : { is_demo: true, role, is_active: { $ne: false } });
  if (!user) return NextResponse.json({ error: 'Demo-account niet gevonden' }, { status: 404 });

  const token = await signSession({
    userId: (user._id as Types.ObjectId).toString(),
    name: user.name as string,
    email: userId ? '' : (user.email as string),
    role: user.role as 'owner' | 'technician' | 'employee',
    siteIds: ((user.site_ids as Types.ObjectId[]) ?? []).map((id) => id.toString()),
    demo: true,
  });

  const res = NextResponse.json({ ok: true, role: user.role });
  res.cookies.set(sessionCookieOptions(token));
  return res;
}
