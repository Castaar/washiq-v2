import { NextRequest, NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db/mongoose';
import { ChemicalStock, SupplierOrder } from '@/lib/models';
import { getSessionFromRequest } from '@/lib/session';
import { canOrder, onSite, serializeSupplierOrder } from '@/lib/supplier-orders';

// GET /api/supplier-orders?siteId= — open orders plus the last closed/delivered ones
export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  const siteId = req.nextUrl.searchParams.get('siteId') ?? '';
  if (!session || !siteId || !onSite(session, siteId)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  await dbConnect();
  const docs = await SupplierOrder.find({ site_id: siteId }).sort({ ordered_at: -1 }).limit(60).lean();
  return NextResponse.json(docs.map((d) => serializeSupplierOrder(d as never)));
}

// POST /api/supplier-orders — { siteId, supplier, reference?, note?, lines: [{ name, chemicalId?, unit?, quantity }] }
export async function POST(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  const body = await req.json().catch(() => null) as {
    siteId?: string; supplier?: string; reference?: string; note?: string;
    lines?: { name?: string; chemicalId?: string | null; unit?: string; quantity?: number }[];
  } | null;
  const siteId = body?.siteId ?? '';
  if (!session || !siteId || !canOrder(session, siteId)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  await dbConnect();

  const chemIds = (body?.lines ?? []).map((l) => l.chemicalId).filter((x): x is string => !!x);
  const chems = await ChemicalStock.find({ _id: { $in: chemIds }, site_id: siteId }).select('_id name unit').lean();
  const chemById = new Map(chems.map((c) => [String(c._id), c]));

  const lines = (body?.lines ?? []).map((l) => {
    const chem = l.chemicalId ? chemById.get(l.chemicalId) : undefined;
    const quantity = Number(l.quantity);
    return {
      name: (chem?.name as string | undefined) ?? (l.name ?? '').trim(),
      chemical_id: chem ? chem._id : null,
      unit: (chem?.unit as string | undefined) ?? (l.unit ?? '').trim(),
      quantity: Number.isFinite(quantity) ? quantity : 0,
      deliveries: [],
    };
  }).filter((l) => l.name && l.quantity > 0);
  if (lines.length === 0) return NextResponse.json({ error: 'Voeg minstens één product met een hoeveelheid toe.' }, { status: 400 });

  const doc = await SupplierOrder.create({
    site_id: siteId,
    supplier: (body?.supplier ?? '').trim().slice(0, 120),
    reference: (body?.reference ?? '').trim().slice(0, 120),
    note: (body?.note ?? '').trim().slice(0, 500),
    ordered_by: session.userId,
    ordered_by_name: session.name ?? '',
    ordered_at: new Date(),
    lines,
  });
  return NextResponse.json(serializeSupplierOrder(doc.toObject() as never), { status: 201 });
}
