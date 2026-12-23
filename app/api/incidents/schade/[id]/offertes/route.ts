import { NextRequest, NextResponse } from 'next/server';
import { isValidObjectId } from 'mongoose';
import { dbConnect } from '@/lib/db/mongoose';
import { IncidentSchade } from '@/lib/models';
import { canAccessSite, canModify } from '@/lib/permissions';
import { PHOTO_ROUTE, deletePhotos, storeQuote } from '@/lib/photos';
import { quoteLink } from '@/lib/quote-link';
import { notifySiteManagers } from '@/lib/push';
import { getSessionFromRequest, type SessionPayload } from '@/lib/session';

const MAX_QUOTES = 10;
type Quote = { url: string; name: string; added_by?: unknown; added_by_name?: string; added_at: Date };
type Context = { params: Promise<{ id: string }> };

async function open(req: NextRequest, { params }: Context) {
  const session = await getSessionFromRequest(req);
  if (!session) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  const { id } = await params;
  await dbConnect();
  const doc = isValidObjectId(id) ? await IncidentSchade.findById(id).select('site_id merk_model reported_by offertes').lean() : null;
  if (!doc) return { error: NextResponse.json({ error: 'Not found' }, { status: 404 }) };
  if (!canAccessSite(session, String(doc.site_id))) return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  return { session, id, doc };
}

const serialize = (quotes: Quote[], session: SessionPayload) => Promise.all(quotes.map(async (q) => ({
  id: q.url,
  name: q.name,
  link: await quoteLink(q.url.slice(PHOTO_ROUTE.length)),
  addedBy: q.added_by_name ?? '',
  addedAt: q.added_at,
  canDelete: canModify(session, q.added_by),
})));

// GET /api/incidents/schade/[id]/offertes — the repair quotes in a damage file. A quote names
// the customer, so the demo doesn't get them.
export async function GET(req: NextRequest, context: Context) {
  const r = await open(req, context);
  if (r.error) return r.error;
  return NextResponse.json(r.session.demo ? [] : await serialize((r.doc.offertes ?? []) as Quote[], r.session));
}

// POST /api/incidents/schade/[id]/offertes { name, file } — add one (PDF or photo as data URL)
export async function POST(req: NextRequest, context: Context) {
  const r = await open(req, context);
  if (r.error) return r.error;
  const { session, id, doc } = r;
  const { name, file } = (await req.json()) as { name?: unknown; file?: unknown };
  if (((doc.offertes ?? []) as Quote[]).length >= MAX_QUOTES) return NextResponse.json({ error: 'Maximum bereikt', code: 'max' }, { status: 400 });

  const siteId = String(doc.site_id);
  const url = await storeQuote(file, siteId);
  if (!url) return NextResponse.json({ error: 'Enkel een PDF of foto tot 7 MB', code: 'bestand' }, { status: 400 });

  const quote = { url, name: (typeof name === 'string' ? name.trim().slice(0, 120) : '') || 'Offerte', added_by: session.userId, added_by_name: session.name, added_at: new Date() };
  // The limit is checked again here: two people can add one at the same moment
  const saved = await IncidentSchade.findOneAndUpdate(
    { _id: id, [`offertes.${MAX_QUOTES - 1}`]: { $exists: false } }, { $push: { offertes: quote } }, { new: true },
  ).select('offertes').lean();
  if (!saved) {
    await deletePhotos([url]);
    return NextResponse.json({ error: 'Maximum bereikt', code: 'max' }, { status: 400 });
  }
  notifySiteManagers(siteId, {
    title: 'Offerte bij schadegeval',
    body: `${session.name}: ${String(doc.merk_model ?? '').slice(0, 80) || 'schade'}`,
    url: `/incidenten?site=${siteId}&item=${id}`,
  }, session.userId);
  return NextResponse.json(await serialize(saved.offertes as Quote[], session), { status: 201 });
}

// DELETE /api/incidents/schade/[id]/offertes { id } — a manager, or whoever added it
export async function DELETE(req: NextRequest, context: Context) {
  const r = await open(req, context);
  if (r.error) return r.error;
  const { id: url } = (await req.json()) as { id?: unknown };
  const quote = ((r.doc.offertes ?? []) as Quote[]).find((q) => q.url === url);
  if (!quote) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!canModify(r.session, quote.added_by)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const saved = await IncidentSchade.findByIdAndUpdate(r.id, { $pull: { offertes: { url: quote.url } } }, { new: true }).select('offertes').lean();
  await deletePhotos([quote.url]);
  return NextResponse.json(await serialize((saved?.offertes ?? []) as Quote[], r.session));
}
