import type { Types } from 'mongoose';
import { OrderItem, OrderRequest, Supplier, User } from '@/lib/models';
import { MAYBE_OPEN } from '@/lib/order-status';

// Supplier address book (leveranciers). The text fields map one to one between the form
// (camelCase) and the database.
export const SUPPLIER_FIELDS = {
  name: 'name',
  products: 'products',
  website: 'website',
  address: 'address',
  customerNumber: 'customer_number',
  vatNumber: 'vat_number',
  note: 'note',
} as const;

export interface SupplierContact {
  name: string;
  role: string; // what this person is for, e.g. bestellingen or techniek
  phone: string;
  email: string;
}

export type SupplierField = keyof typeof SUPPLIER_FIELDS;
export type SupplierData = { id: string; contacts: SupplierContact[] } & Record<SupplierField, string>;
export interface SupplierOption { id: string; name: string }

const MAX_CONTACTS = 20;
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function contactsFrom(v: unknown): SupplierContact[] {
  return (Array.isArray(v) ? v : [])
    .map((c: Record<string, unknown> | null) => ({ name: text(c?.name, 120), role: text(c?.role, 120), phone: text(c?.phone, 60), email: text(c?.email, 200) }))
    .filter((c) => c.name || c.role || c.phone || c.email)
    .slice(0, MAX_CONTACTS);
}

export function supplierFields(body: Record<string, unknown>): Record<string, unknown> {
  const fields = Object.fromEntries(
    Object.entries(SUPPLIER_FIELDS).map(([key, column]) => [column, text(body[key], key === 'note' ? 2000 : 300)]),
  );
  // An app that was still open from before the update sends the single contact it knows
  // and no list: leave the contacts alone then
  if (!Array.isArray(body.contacts)) return fields;
  const contacts = contactsFrom(body.contacts);
  const [first] = contacts;
  return { ...fields, contacts, contact_name: first?.name ?? '', phone: first?.phone ?? '', email: first?.email ?? '' };
}

export function serializeSupplier(d: Record<string, unknown>): SupplierData {
  const fields = Object.fromEntries(Object.entries(SUPPLIER_FIELDS).map(([key, column]) => [key, (d[column] as string) ?? '']));
  const contacts = contactsFrom(d.contacts);
  return {
    ...(fields as Record<SupplierField, string>),
    id: String(d._id),
    contacts: contacts.length > 0 ? contacts : contactsFrom([{ name: d.contact_name, phone: d.phone, email: d.email }]),
  };
}

// The names to choose from, for everyone on the site
export async function supplierOptions(siteId: string): Promise<SupplierOption[]> {
  const docs = await Supplier.find({ site_ids: siteId }).select('name').collation({ locale: 'nl' }).sort({ name: 1 }).lean();
  return docs.map((d) => ({ id: String(d._id), name: d.name as string }));
}

// A supplier id from a form, only when that supplier belongs to the site; null otherwise
export async function supplierIdFor(siteId: string, id: unknown): Promise<Types.ObjectId | null> {
  if (typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id)) return null;
  const doc = await Supplier.findOne({ _id: id, site_ids: siteId }).select('_id').lean();
  return (doc?._id as Types.ObjectId | undefined) ?? null;
}

// A supplier is shared over all carwashes of the owner of `siteId`
export async function supplierSiteIds(session: { role: string; siteIds: string[] }, siteId: string): Promise<string[]> {
  if (session.role === 'owner') return session.siteIds;
  const owner = await User.findOne({ role: 'owner', site_ids: siteId, is_demo: { $ne: true } }).select('site_ids').lean();
  return ((owner?.site_ids as Types.ObjectId[] | undefined) ?? []).map(String).concat(owner ? [] : [siteId]);
}

const SAME_NAME = { locale: 'nl', strength: 2 } as const; // ignores capitals

// The supplier of an order product, chosen once: the same product in the owner's other
// carwashes follows (unless it has a different supplier there), and so do the open
// requests that have no supplier yet.
export async function linkItemSupplier(itemId: string, supplierId: Types.ObjectId | null): Promise<void> {
  const item = await OrderItem.findByIdAndUpdate(itemId, { $set: { supplier_id: supplierId } }).lean(); // as it was before
  if (!item || !supplierId) return;
  const supplier = await Supplier.findById(supplierId).select('name site_ids').lean();
  if (!supplier) return;
  const same = await OrderItem.find({ name: item.name, site_id: { $in: supplier.site_ids }, supplier_id: { $in: [null, item.supplier_id ?? null] } })
    .collation(SAME_NAME).select('_id').lean();
  const ids = [item._id, ...same.map((d) => d._id)];
  await Promise.all([
    OrderItem.updateMany({ _id: { $in: ids } }, { $set: { supplier_id: supplierId } }),
    OrderRequest.updateMany({ item_id: { $in: ids }, supplier: { $in: ['', null] }, ...MAYBE_OPEN }, { $set: { supplier: supplier.name } }),
  ]);
}

// The supplier the same product already has in another carwash of the owner
export async function knownItemSupplier(siteIds: string[], siteId: string, name: string): Promise<Types.ObjectId | null> {
  const known = await OrderItem.findOne({ name, site_id: { $in: siteIds }, supplier_id: { $ne: null } }).collation(SAME_NAME).select('supplier_id').lean();
  return known ? supplierIdFor(siteId, String(known.supplier_id)) : null;
}
