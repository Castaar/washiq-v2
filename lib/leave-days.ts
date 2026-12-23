// Counting leave days. No database code in here: also used in the browser.

export interface LeaveEntitlement {
  year: number;
  days: number;
}

interface LeaveLike {
  startDate: string;
  endDate: string;
  status: string;
  days: number | null; // set by the owner; null = counted automatically
  kind?: string; // sickness and other absence take no leave days
  startTime?: string; // leave of a few hours on one day (HH:MM); empty = whole days
  endTime?: string;
}

// Hours of one full leave day when the owner entered none for this person
export const DEFAULT_DAY_HOURS = 8;

export interface LeaveBalance {
  total: number | null; // null = no entitlement entered for that year
  taken: number; // approved and started
  planned: number; // approved, still to come
  requested: number; // waiting for a decision
  left: number | null; // total minus taken and planned
}

const DAY_MS = 864e5;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

// Easter Sunday (Gregorian calendar, anonymous algorithm), as a UTC timestamp
function easter(year: number): number {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return Date.UTC(year, Math.floor(n / 31) - 1, (n % 31) + 1);
}

// The ten Belgian public holidays
export function belgianHolidays(year: number): Set<string> {
  const e = easter(year);
  return new Set([
    ...['01-01', '05-01', '07-21', '08-15', '11-01', '11-11', '12-25'].map((d) => `${year}-${d}`),
    iso(e + DAY_MS), // Easter Monday
    iso(e + 39 * DAY_MS), // Ascension
    iso(e + 50 * DAY_MS), // Whit Monday
  ]);
}

// The carwashes are open 7 days a week, so Saturday and Sunday count as leave days.
// Public holidays don't. Both days inclusive.
export function defaultLeaveDays(startDate: string, endDate: string): number {
  let count = 0;
  let holidays = new Set<string>();
  let holidayYear = 0;
  for (let ms = Date.parse(`${startDate}T00:00:00Z`); ms <= Date.parse(`${endDate}T00:00:00Z`); ms += DAY_MS) {
    const year = new Date(ms).getUTCFullYear();
    if (year !== holidayYear) {
      holidayYear = year;
      holidays = belgianHolidays(holidayYear);
    }
    if (!holidays.has(iso(ms))) count++;
  }
  return count;
}

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

// The hours of leave of a few hours; null for whole days
export function leaveHours(v: Pick<LeaveLike, 'startTime' | 'endTime'>): number | null {
  return v.startTime && v.endTime ? (minutes(v.endTime) - minutes(v.startTime)) / 60 : null;
}

export function leaveDays(v: Pick<LeaveLike, 'startDate' | 'endDate' | 'days' | 'startTime' | 'endTime'>, dayHours = DEFAULT_DAY_HOURS): number {
  if (v.days !== null) return v.days;
  const whole = defaultLeaveDays(v.startDate, v.endDate);
  const hours = leaveHours(v);
  return hours === null ? whole : Math.min(whole, hours / dayHours);
}

type Period = Pick<LeaveLike, 'startDate' | 'endDate' | 'startTime' | 'endTime'>;

// Two leaves of a few hours on the same day only clash when the hours do
export function leavesOverlap(a: Period, b: Period): boolean {
  if (a.startDate > b.endDate || b.startDate > a.endDate) return false;
  if (!a.startTime || !a.endTime || !b.startTime || !b.endTime) return true;
  return a.startTime < b.endTime && b.startTime < a.endTime;
}

// The part of a leave that counts for one year (leave can run over New Year)
function leaveDaysInYear(v: LeaveLike, year: number, dayHours: number): number {
  const startYear = Number(v.startDate.slice(0, 4));
  const endYear = Number(v.endDate.slice(0, 4));
  if (year < startYear || year > endYear) return 0;
  if (startYear === endYear) return leaveDays(v, dayHours);
  const from = year === startYear ? v.startDate : `${year}-01-01`;
  const to = year === endYear ? v.endDate : `${year}-12-31`;
  if (v.days === null) return defaultLeaveDays(from, to);
  // A number set by the owner fills up the earlier years first
  const before = year === startYear ? 0 : defaultLeaveDays(v.startDate, `${year - 1}-12-31`);
  const rest = Math.max(0, v.days - before);
  return year === endYear ? rest : Math.min(rest, defaultLeaveDays(from, to));
}

export function leaveBalance(entitlements: LeaveEntitlement[], leaves: LeaveLike[], year: number, today: string, dayHours = DEFAULT_DAY_HOURS): LeaveBalance {
  const total = entitlements.find((e) => e.year === year)?.days ?? null;
  let taken = 0;
  let planned = 0;
  let requested = 0;
  for (const v of leaves) {
    if (v.kind && v.kind !== 'verlof') continue;
    const n = leaveDaysInYear(v, year, dayHours);
    if (v.status === 'aangevraagd') requested += n;
    else if (v.status === 'goedgekeurd') {
      if (v.startDate <= today) taken += n;
      else planned += n;
    }
  }
  // Hours turned into days can leave a rounding trace, which would show as -0 days left
  const round = (n: number) => Math.round(n * 1e6) / 1e6;
  return { total, taken: round(taken), planned: round(planned), requested: round(requested), left: total === null ? null : round(total - taken - planned) };
}

// Whole or half days within 0..max
export function validDays(v: unknown, max: number): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max && Number.isInteger(v * 2);
}
