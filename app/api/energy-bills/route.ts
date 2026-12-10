import { NextRequest, NextResponse } from 'next/server';
import { dbConnect } from '@/lib/db/mongoose';
import { EnergyBill } from '@/lib/models';
import { getSessionFromRequest } from '@/lib/session';
import { canManageSite } from '@/lib/permissions';

// Energy bills are cost data: only owners (for their own sites) and developers.

export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  const siteId = req.nextUrl.searchParams.get('siteId');
  if (!siteId) return NextResponse.json({ error: 'siteId required' }, { status: 400 });
  if (!canManageSite(session, siteId)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  await dbConnect();
  const bills = await EnergyBill.find({ site_id: siteId }).sort({ year: -1, month: -1 }).lean();
  return NextResponse.json(bills.map((b) => ({
    id: b._id.toString(),
    year: b.year,
    month: b.month,
    amount_euro: b.amount_euro ?? 0,
    gas_euro: b.gas_euro ?? null,
  })));
}

export async function POST(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  const body = await req.json();
  const { siteId, year, month, amount_euro, gas_euro } = body;

  if (!siteId || !year || !month || (amount_euro === undefined && gas_euro === undefined)) {
    return NextResponse.json({ error: 'siteId, year, month and amount_euro or gas_euro are required' }, { status: 400 });
  }
  if (!canManageSite(session, String(siteId))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  await dbConnect();

  // Upsert: one bill per site/year/month; electricity and gas can be saved separately
  const bill = await EnergyBill.findOneAndUpdate(
    { site_id: siteId, year, month },
    {
      ...(amount_euro !== undefined ? { amount_euro: Number(amount_euro) } : {}),
      ...(gas_euro !== undefined ? { gas_euro: Number(gas_euro) } : {}),
      created_at: new Date(),
    },
    { upsert: true, new: true },
  );

  return NextResponse.json({ id: bill._id.toString(), year: bill.year, month: bill.month, amount_euro: bill.amount_euro ?? 0, gas_euro: bill.gas_euro ?? null }, { status: 201 });
}
