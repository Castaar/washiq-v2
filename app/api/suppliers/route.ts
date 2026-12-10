import { NextRequest, NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db/mongoose';
import { Supplier } from '@/lib/models';
import { getSessionFromRequest } from '@/lib/session';
import { canManageSite } from '@/lib/permissions';
import { serializeSupplier, supplierFields, supplierSiteIds } from '@/lib/suppliers';

// POST /api/suppliers { siteId, name, ... } — add a supplier (owner/developer)
export async function POST(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  const body = (await req.json()) as Record<string, unknown>;
  const siteId = String(body.siteId ?? '');
  if (!session || !canManageSite(session, siteId)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const fields = supplierFields(body);
  if (!fields.name) return NextResponse.json({ error: 'Naam is verplicht' }, { status: 400 });

  await dbConnect();
  const doc = await Supplier.create({
    ...fields,
    site_ids: await supplierSiteIds(session, siteId),
    created_by_name: session.name,
  });
  return NextResponse.json(serializeSupplier(doc.toObject()), { status: 201 });
}
