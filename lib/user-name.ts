// A person's name is stored as first and last name; `name` stays the full name that
// is shown everywhere (and copied into logs at the time something happens).
export function fullName(first: string, last: string): string {
  return [first, last].map((s) => (s ?? '').trim()).filter(Boolean).join(' ');
}

// First/last name of a user. Accounts from before the split only have `name`:
// that counts as the first name, with the last name still to be filled in.
export function nameParts(u: { name?: string | null; first_name?: string | null; last_name?: string | null }): { first: string; last: string } {
  if (u.first_name || u.last_name) return { first: (u.first_name ?? '').trim(), last: (u.last_name ?? '').trim() };
  return { first: (u.name ?? '').trim(), last: '' };
}
