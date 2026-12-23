import crypto from 'crypto';
import { del, put } from '@vercel/blob';

// Photos (incidents, company visits, delivery notes) live in a private Vercel Blob store (glosiv-photos). The database
// only keeps a link like /api/photos/incidents/<siteId>/<kind>/<id>.jpg; that route
// checks the session and the user's access to the carwash before serving the file.
// Older records may still hold the photo itself as a data:image URL — both work.

export const PHOTO_ROUTE = '/api/photos/';
export const PHOTO_KINDS = ['defect', 'schade', 'ehbo', 'bezoek', 'zendnota', 'offerte'] as const;
export type PhotoKind = (typeof PHOTO_KINDS)[number];

const MAX_BYTES = 8 * 1024 * 1024;

const STORED = /^\/api\/photos\/incidents\/[a-f0-9]{24}\/(defect|schade|ehbo|bezoek|zendnota|offerte)\/[\w-]+\.(jpg|png|webp|gif|heic|heif|pdf)$/i;
export function isStoredPhoto(v: unknown): v is string {
  return typeof v === 'string' && STORED.test(v);
}

function parseDataUrl(v: string): { type: string; data: Buffer } | null {
  const m = /^data:(image\/(?:jpeg|jpg|png|webp|gif|heic|heif));base64,([A-Za-z0-9+/=\s]+)$/i.exec(v);
  if (!m) return null;
  const data = Buffer.from(m[2], 'base64');
  if (data.length === 0 || data.length > MAX_BYTES) return null;
  return { type: m[1].toLowerCase().replace('image/jpg', 'image/jpeg'), data };
}

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/heic': 'heic', 'image/heif': 'heif' };

// Next.js cuts off a request above 10 MB, and as base64 a file grows by a third
const MAX_PDF_BYTES = 7 * 1024 * 1024;

// A repair quote: a photo or a PDF. Returns the link to store, or null when it is neither.
export async function storeQuote(file: unknown, siteId: string): Promise<string | null> {
  if (typeof file !== 'string') return null;
  const pdf = /^data:application\/pdf;base64,([A-Za-z0-9+/=\s]+)$/i.exec(file);
  if (!pdf) return file.startsWith('data:') ? (await storePhotos([file], siteId, 'offerte'))[0] ?? null : null;
  const data = Buffer.from(pdf[1], 'base64');
  if (data.length > MAX_PDF_BYTES || data.subarray(0, 5).toString('latin1') !== '%PDF-') return null;
  const pathname = `incidents/${siteId}/offerte/${crypto.randomUUID()}.pdf`;
  await put(pathname, data, { access: 'private', contentType: 'application/pdf', addRandomSuffix: false });
  return `${PHOTO_ROUTE}${pathname}`;
}

// Upload new photos (data:image URLs) and return the links to store. Links that already
// point at the photo route are kept; anything else (foreign URLs, junk) is dropped.
export async function storePhotos(photos: unknown, siteId: string, kind: PhotoKind): Promise<string[]> {
  if (!Array.isArray(photos)) return [];
  const out: string[] = [];
  for (const p of photos) {
    if (isStoredPhoto(p)) { out.push(p); continue; }
    if (typeof p !== 'string') continue;
    const parsed = parseDataUrl(p);
    if (!parsed) continue;
    const pathname = `incidents/${siteId}/${kind}/${crypto.randomUUID()}.${EXT[parsed.type] ?? 'jpg'}`;
    await put(pathname, parsed.data, { access: 'private', contentType: parsed.type, addRandomSuffix: false });
    out.push(`${PHOTO_ROUTE}${pathname}`);
  }
  return out;
}

// Best effort: a failed delete only leaves an orphan file behind.
export async function deletePhotos(photos: unknown): Promise<void> {
  if (!Array.isArray(photos)) return;
  const pathnames = photos.filter(isStoredPhoto).map((p) => p.slice(PHOTO_ROUTE.length));
  if (pathnames.length === 0) return;
  try {
    await del(pathnames);
  } catch (err) {
    console.error('[photos] delete failed', err);
  }
}
