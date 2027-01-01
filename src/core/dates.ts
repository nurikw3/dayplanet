import { locale } from '../i18n';

const DAY_MS = 86_400_000;
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const pad = (n: number): string => String(n).padStart(2, '0');
const toUtc = (iso: string): number => Date.parse(`${iso}T00:00:00Z`);

/** The day a moment belongs to: before `dayStartHour` it is still "yesterday". */
export function lifeDay(now: Date, dayStartHour = 0): string {
  const shifted = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() - dayStartHour);
  return `${shifted.getFullYear()}-${pad(shifted.getMonth() + 1)}-${pad(shifted.getDate())}`;
}

export const addDays = (iso: string, days: number): string =>
  new Date(toUtc(iso) + days * DAY_MS).toISOString().slice(0, 10);

export const daysBetween = (from: string, to: string): number => Math.round((toUtc(to) - toUtc(from)) / DAY_MS);

/** Monday = 0. */
export const weekday = (iso: string): number => (new Date(toUtc(iso)).getUTCDay() + 6) % 7;

export const isDate = (iso: string): boolean =>
  DATE_RE.test(iso) && !Number.isNaN(toUtc(iso)) && addDays(iso, 0) === iso;

/** Finds the day in a note title: `2027-01-01`, `30.07.26`, `1.8.2026`, with any text around it. */
export function dateFromTitle(title: string): string | null {
  const iso = /(?<!\d)(\d{4})[-._](\d{1,2})[-._](\d{1,2})(?!\d)/.exec(title);
  const local = /(?<!\d)(\d{1,2})[-._](\d{1,2})[-._](\d{4}|\d{2})(?!\d)/.exec(title);
  const [year, month, day] = iso ? [iso[1], iso[2], iso[3]] : local ? [local[3], local[2], local[1]] : [];
  if (!year || !month || !day) return null;
  const date = `${year.length === 2 ? `20${year}` : year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  return isDate(date) ? date : null;
}

export const dayRange = (from: string, to: string): string[] =>
  Array.from({ length: Math.max(0, daysBetween(from, to) + 1) }, (_, i) => addDays(from, i));

export const formatDay = (iso: string): string =>
  new Date(toUtc(iso)).toLocaleDateString(locale(), { day: 'numeric', month: 'short', timeZone: 'UTC' }).replace('.', '');

/** A year, a month or a day, as far as it is known. */
export function whenText(when: string): string {
  if (when.length === 4) return when;
  const date = new Date(toUtc(`${when}-01`.slice(0, 10)));
  return date.toLocaleDateString(locale(), { ...(when.length > 7 && { day: 'numeric' }), month: 'long', year: 'numeric', timeZone: 'UTC' }).replace(/ г\.$/, '');
}
