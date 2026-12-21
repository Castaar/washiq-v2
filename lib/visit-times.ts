import { brusselsInstant } from '@/lib/dates';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

// A Brussels day and HH:MM as an instant, or null when either is not valid
export function visitInstant(day: unknown, time: unknown): Date | null {
  if (typeof day !== 'string' || typeof time !== 'string' || !DAY.test(day) || !TIME.test(time)) return null;
  const at = brusselsInstant(day, `${time}:00`);
  return Number.isNaN(at.getTime()) ? null : at;
}

// What is wrong with a visit's times: not valid, in the future, or leaving before arriving
export function visitTimesError(arrivedAt: Date | null, departedAt: Date | null, hasDeparture: boolean): 'uur' | 'toekomst' | 'volgorde' | null {
  if (!arrivedAt || (hasDeparture && !departedAt)) return 'uur';
  if (Math.max(arrivedAt.getTime(), departedAt?.getTime() ?? 0) > Date.now()) return 'toekomst';
  if (departedAt && departedAt <= arrivedAt) return 'volgorde';
  return null;
}
