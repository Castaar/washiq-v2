// Names typed for someone without an app account (external technician, jobstudent).
// "Technieker" or "." says nothing about who was there — the owner must be able to
// see which technician (or which firm) came by.
const VAGUE = new Set([
  'technieker', 'technicker', 'techniecker', 'technicus', 'technician', 'technicien', 'tech',
  'externe technieker', 'technieker extern', 'extern', 'externe', 'onderhoud', 'herstelling',
  'jobstudent', 'student', 'onbekend', 'inconnu', 'nvt', 'n.v.t', 'x', 'xx', 'xxx', 'test',
]);

export function isVaguePersonName(name: string): boolean {
  const n = name.trim().toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim();
  if ((n.match(/\p{L}/gu) ?? []).length < 2) return true;
  return VAGUE.has(n);
}
