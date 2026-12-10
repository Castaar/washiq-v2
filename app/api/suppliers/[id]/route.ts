import { NextRequest, NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db/mongoose';
import { Supplier } from '@/lib/models';
import { getSessionFromRequest } from '@/lib/session';
import { canManageSite } from '@/lib/permissions';
import { serializeSupplier, supplierFields } from '@/lib/suppliers';

async function findManageable(req: NextRequest, id: string) {
  const session = await getSessionFromRequest(req);
  if (!session) return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  await dbConnect();
  const doc = await Supplier.findById(id);
  if (!doc) return { error: NextResponse.json({ error: 'Not found' }, { status: 404 }) };
  if (!(doc.site_ids as unknown[]).some((s) => canManageSite(session, String(s)))) {
    return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  }
  return { doc };
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { doc, error } = await findManageable(req, (await params).id);
  if (error) return error;
  const fields = supplierFields((await req.json()) as Record<string, unknown>);
  if (!fields.name) return NextResponse.json({ error: 'Naam is verplicht' }, { status: 400 });
  doc.set(fields);
  await doc.save();
  return NextResponse.json(serializeSupplier(doc.toObject()));
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { doc, error } = await findManageable(req, (await params).id);
  if (error) return error;
  await doc.deleteOne();
  return NextResponse.json({ ok: true });
}
