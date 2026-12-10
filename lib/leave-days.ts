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
}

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

// Monday to Friday, public holidays not counted, both days inclusive
export function defaultLeaveDays(startDate: string, endDate: string): number {
  let count = 0;
  let holidays = new Set<string>();
  let holidayYear = 0;
  for (let ms = Date.parse(`${startDate}T00:00:00Z`); ms <= Date.parse(`${endDate}T00:00:00Z`); ms += DAY_MS) {
    const d = new Date(ms);
    if (d.getUTCFullYear() !== holidayYear) {
      holidayYear = d.getUTCFullYear();
      holidays = belgianHolidays(holidayYear);
    }
    const weekday = d.getUTCDay();
    if (weekday !== 0 && weekday !== 6 && !holidays.has(iso(ms))) count++;
  }
  return count;
}

export function leaveDays(v: Pick<LeaveLike, 'startDate' | 'endDate' | 'days'>): number {
  return v.days ?? defaultLeaveDays(v.startDate, v.endDate);
}

// The part of a leave that counts for one year (leave can run over New Year)
function leaveDaysInYear(v: LeaveLike, year: number): number {
  const startYear = Number(v.startDate.slice(0, 4));
  const endYear = Number(v.endDate.slice(0, 4));
  if (year < startYear || year > endYear) return 0;
  if (startYear === endYear) return leaveDays(v);
  const from = year === startYear ? v.startDate : `${year}-01-01`;
  const to = year === endYear ? v.endDate : `${year}-12-31`;
  if (v.days === null) return defaultLeaveDays(from, to);
  // A number set by the owner fills up the earlier years first
  const before = year === startYear ? 0 : defaultLeaveDays(v.startDate, `${year - 1}-12-31`);
  const rest = Math.max(0, v.days - before);
  return year === endYear ? rest : Math.min(rest, defaultLeaveDays(from, to));
}

export function leaveBalance(entitlements: LeaveEntitlement[], leaves: LeaveLike[], year: number, today: string): LeaveBalance {
  const total = entitlements.find((e) => e.year === year)?.days ?? null;
  let taken = 0;
  let planned = 0;
  let requested = 0;
  for (const v of leaves) {
    const n = leaveDaysInYear(v, year);
    if (v.status === 'aangevraagd') requested += n;
    else if (v.status === 'goedgekeurd') {
      if (v.startDate <= today) taken += n;
      else planned += n;
    }
  }
  return { total, taken, planned, requested, left: total === null ? null : total - taken - planned };
}

// Whole or half days within 0..max
export function validDays(v: unknown, max: number): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max && Number.isInteger(v * 2);
}
