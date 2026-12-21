import { NextRequest, NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db/mongoose';
import { OrderItem } from '@/lib/models';
import { getSessionFromRequest } from '@/lib/session';
import { canManageSite } from '@/lib/permissions';
import { linkItemSupplier, supplierIdFor } from '@/lib/suppliers';

// PATCH /api/orders/items/[id] — edit catalog item, owner/developer only
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getSessionFromRequest(req);
  if (!session || (session.role !== 'owner' && session.role !== 'developer')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { id } = await params;
  const body = await req.json() as { name?: string; description?: string; category?: 'algemeen' | 'chemie'; supplierId?: string };

  await dbConnect();
  const item = await OrderItem.findById(id).select('site_id').lean();
  if (!item) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const siteId = String(item.site_id);
  if (!canManageSite(session, siteId)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const update: Record<string, unknown> = {};
  if (typeof body.name === 'string') update.name = body.name.trim();
  if (typeof body.description === 'string') update.description = body.description.trim();
  if (body.category === 'algemeen' || body.category === 'chemie') update.category = body.category;

  await OrderItem.findByIdAndUpdate(id, { $set: update });
  if (typeof body.supplierId === 'string') await linkItemSupplier(id, await supplierIdFor(siteId, body.supplierId));
  return NextResponse.json({ ok: true });
}

// DELETE /api/orders/items/[id] — remove catalog item, owner/developer only
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getSessionFromRequest(req);
  if (!session || (session.role !== 'owner' && session.role !== 'developer')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { id } = await params;
  await dbConnect();
  await OrderItem.findByIdAndDelete(id);
  return NextResponse.json({ ok: true });
}
