// Opening hours of a carwash. No database code in here: also used in the browser.

export interface OpeningHours {
  open: string; // HH:MM
  close: string;
  closedWeekdays: number[]; // 0 = Monday .. 6 = Sunday
  closedDates: string[]; // YYYY-MM-DD
}

// How long before opening someone has to be checked in
export const ALERT_MINUTES = 20;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const isDay = (d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));

export function parseOpeningHours(v: unknown): OpeningHours | null {
  const h = v as Partial<OpeningHours> | null;
  if (!h || typeof h !== 'object' || !TIME.test(h.open ?? '') || !TIME.test(h.close ?? '') || h.close! <= h.open!) return null;
  const weekdays = h.closedWeekdays ?? [];
  const dates = h.closedDates ?? [];
  if (!Array.isArray(weekdays) || !weekdays.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) return null;
  if (!Array.isArray(dates) || dates.length > 200 || !dates.every(isDay)) return null;
  return { open: h.open!, close: h.close!, closedWeekdays: [...new Set(weekdays)].sort(), closedDates: [...new Set(dates)].sort() };
}

// As stored on the Site document
export function openingHoursOf(site: { opening_hours?: unknown } | null | undefined): OpeningHours | null {
  const d = site?.opening_hours as { open?: string; close?: string; closed_weekdays?: number[]; closed_dates?: string[] } | null | undefined;
  return d ? parseOpeningHours({ open: d.open, close: d.close, closedWeekdays: [...(d.closed_weekdays ?? [])], closedDates: [...(d.closed_dates ?? [])] }) : null;
}

export function isOpenOn(h: OpeningHours, day: string): boolean {
  const weekday = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
  return !h.closedWeekdays.includes(weekday) && !h.closedDates.includes(day);
}
