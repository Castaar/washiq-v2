// Sanity check of the water used in an ingave (m³ between two meter readings), to
// catch a reading typed with a digit too many or without its decimal comma before it
// is saved: a negative use, or one far above the previous period.
export function waterUsageWarning(usage: number, previousUsage: number | null | undefined): 'negatief' | 'hoog' | null {
  if (!Number.isFinite(usage)) return null;
  if (usage < 0) return 'negatief';
  const ref = previousUsage && previousUsage > 0 ? previousUsage : null;
  if (ref !== null && usage > 50 && usage > ref * 5) return 'hoog';
  return null;
}
