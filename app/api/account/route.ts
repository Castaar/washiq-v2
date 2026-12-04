import { NextRequest, NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db/mongoose';
import { User } from '@/lib/models';
import bcrypt from 'bcryptjs';
import { sendPasswordChangedEmail } from '@/lib/email';
import { getSessionFromRequest, signSession, sessionCookieOptions } from '@/lib/session';
import { fullName } from '@/lib/user-name';

// PATCH /api/account — update the logged-in user's own e-mail, password or
// birthday. Always acts on the session's user, never on an id from the body.
export async function PATCH(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  await dbConnect();

  const body = await req.json() as {
    email?: string;
    newPassword?: string;
    birthday?: string;
    firstName?: string;
    lastName?: string;
  };
  const { email, newPassword, birthday } = body;

  const updates: Record<string, string> = {};
  if (email) {
    const normalized = email.trim().toLowerCase();
    const taken = await User.findOne({ email: normalized, _id: { $ne: session.userId } }).select('_id').lean();
    if (taken) return NextResponse.json({ error: 'Dit e-mailadres is al in gebruik' }, { status: 409 });
    updates.email = normalized;
  }
  if (newPassword) updates.password_hash = await bcrypt.hash(newPassword, 12);
  if (typeof birthday === 'string') updates.birthday = birthday.trim();
  if (body.firstName !== undefined || body.lastName !== undefined) {
    const first = (body.firstName ?? '').trim();
    const last = (body.lastName ?? '').trim();
    if (!first || !last) return NextResponse.json({ error: 'Voornaam en achternaam zijn verplicht' }, { status: 400 });
    updates.first_name = first;
    updates.last_name = last;
    updates.name = fullName(first, last);
  }

  if (Object.keys(updates).length > 0) {
    const updatedUser = await User.findByIdAndUpdate(session.userId, { $set: updates }, { new: true });
    if (newPassword && updatedUser) {
      const notifyEmail = updates.email ?? updatedUser.email;
      sendPasswordChangedEmail(notifyEmail, updatedUser.name as string).catch(() => null);
    }
    // A new name (or e-mail) goes into the session right away: what this user logs
    // from now on carries the new name, without having to log in again.
    if (updatedUser && (updates.name || updates.email)) {
      const res = NextResponse.json({ ok: true });
      res.cookies.set(sessionCookieOptions(await signSession({
        ...session,
        name: updatedUser.name as string,
        email: updatedUser.email as string,
      })));
      return res;
    }
  }

  return NextResponse.json({ ok: true });
}
