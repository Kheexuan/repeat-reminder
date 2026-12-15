// Day-level dates are local calendar days written as 'YYYY-MM-DD'.
// Times of day are 'HH:MM' in the device's local time zone.

export type Day = string;
export type Unit = 'day' | 'week' | 'month' | 'year';

const pad = (n: number) => String(n).padStart(2, '0');

export function toDay(d: Date): Day {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDay(day: Day): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function today(now: Date = new Date()): Day {
  return toDay(now);
}

export function daysInMonth(year: number, month0: number): number {
  return new Date(year, month0 + 1, 0).getDate();
}

/** Adds n units to a day. Months and years clamp to the end of the month (31 Jan + 1 month = 28/29 Feb). */
export function addToDay(day: Day, n: number, unit: Unit): Day {
  const d = parseDay(day);
  if (unit === 'day') return toDay(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
  if (unit === 'week') return toDay(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * n));
  const months = unit === 'month' ? n : 12 * n;
  const total = d.getMonth() + months;
  const y = d.getFullYear() + Math.floor(total / 12);
  const m = ((total % 12) + 12) % 12;
  return toDay(new Date(y, m, Math.min(d.getDate(), daysInMonth(y, m))));
}

/** Whole days from a to b (b - a). Safe across daylight-saving changes. */
export function diffDays(a: Day, b: Day): number {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}

export function maxDay(a: Day, b: Day): Day {
  return a > b ? a : b;
}

/** Local timestamp (ms) for a day at 'HH:MM'. */
export function at(day: Day, time: string): number {
  const d = parseDay(day);
  const [h, m] = time.split(':').map(Number);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTime();
}

export function minutesOf(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEKDAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function formatDay(day: Day, ref?: Day): string {
  const d = parseDay(day);
  const s = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return ref && ref.slice(0, 4) === day.slice(0, 4) ? s : `${s} ${d.getFullYear()}`;
}

export function formatLongToday(now: Date = new Date()): string {
  return `${WEEKDAYS[now.getDay()]}, ${now.getDate()} ${MONTH_NAMES[now.getMonth()]}`;
}

export function formatTime(ms: number): string {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
