import type { Types } from 'mongoose';
import { User } from '@/lib/models';

// Supplier address book (leveranciers). The text fields map one to one between the form
// (camelCase) and the database.
export const SUPPLIER_FIELDS = {
  name: 'name',
  products: 'products',
  contactName: 'contact_name',
  phone: 'phone',
  email: 'email',
  website: 'website',
  address: 'address',
  customerNumber: 'customer_number',
  vatNumber: 'vat_number',
  note: 'note',
} as const;

export type SupplierField = keyof typeof SUPPLIER_FIELDS;
export type SupplierData = { id: string } & Record<SupplierField, string>;

export function supplierFields(body: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(SUPPLIER_FIELDS).map(([key, column]) => [
      column,
      typeof body[key] === 'string' ? (body[key] as string).trim().slice(0, key === 'note' ? 2000 : 300) : '',
    ]),
  );
}

export function serializeSupplier(d: Record<string, unknown>): SupplierData {
  const out: Record<string, string> = { id: (d._id as Types.ObjectId).toString() };
  for (const [key, column] of Object.entries(SUPPLIER_FIELDS)) out[key] = (d[column] as string) ?? '';
  return out as SupplierData;
}

// A supplier is shared over all carwashes of the owner of `siteId`
export async function supplierSiteIds(session: { role: string; siteIds: string[] }, siteId: string): Promise<string[]> {
  if (session.role === 'owner') return session.siteIds;
  const owner = await User.findOne({ role: 'owner', site_ids: siteId, is_demo: { $ne: true } }).select('site_ids').lean();
  return ((owner?.site_ids as Types.ObjectId[] | undefined) ?? []).map(String).concat(owner ? [] : [siteId]);
}
