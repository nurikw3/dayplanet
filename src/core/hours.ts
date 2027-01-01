import { addDays, weekday } from './dates';
import type { Deed } from './deeds';
import { unreadDays } from './reading';
import type { LifeState } from './types';
import { t } from '../i18n';

/** A misread number («1000 минут») must not outweigh months of real entries. */
export const MAX_DEED_MINUTES = 16 * 60;
const DAY_MINUTES = 24 * 60;

export interface TimedDeed { readonly date: string; readonly skill: string; readonly minutes: number; readonly isCut: boolean }
export interface SkillMinutes { readonly skill: string; readonly minutes: number }
export interface HoursWeek { readonly from: string; readonly to: string; readonly total: number; readonly skills: readonly SkillMinutes[] }

export interface Hours {
  readonly from: string;
  readonly to: string;
  readonly total: number;
  /** Longest first, only skills with a named time. */
  readonly skills: readonly SkillMinutes[];
  /** Deeds with a named time, out of `count`. */
  readonly timed: number;
  readonly count: number;
  /** Some time was over the limit of a deed or a day and is counted in part. */
  readonly isCut: boolean;
  /** Calendar weeks up to today, starting with the first deed of the period. */
  readonly weeks: readonly HoursWeek[];
  /** The equal period before, null when there is nothing honest to compare with. */
  readonly before: { readonly total: number; readonly timed: number; readonly count: number } | null;
}

export interface HoursPeriod {
  readonly today: string;
  readonly days: number;
  /** Whether the diary covers the period before, see `isComparable`. */
  readonly hasBefore: boolean;
}

const hasTime = ({ gain: { minutes } }: Deed): boolean => minutes !== null && Number.isFinite(minutes) && minutes > 0;
const total = (rows: readonly { readonly minutes: number }[]): number => rows.reduce((sum, r) => sum + r.minutes, 0);

/** Deeds with a named time, held within 16 hours each and 24 hours a day. */
export function timesOf(deeds: readonly Deed[]): TimedDeed[] {
  const rows = deeds.filter(hasTime).map(({ date, gain }) => {
    const minutes = Math.min(gain.minutes!, MAX_DEED_MINUTES);
    return { date, skill: gain.skill, minutes, isCut: minutes < gain.minutes! };
  });
  const perDay = new Map<string, number>();
  for (const { date, minutes } of rows) perDay.set(date, (perDay.get(date) ?? 0) + minutes);
  return rows.map((row) => {
    const day = perDay.get(row.date)!;
    return day > DAY_MINUTES ? { ...row, minutes: Math.floor((row.minutes * DAY_MINUTES) / day), isCut: true } : row;
  });
}

function bySkill(times: readonly TimedDeed[]): SkillMinutes[] {
  const sums = new Map<string, number>();
  for (const { skill, minutes } of times) sums.set(skill, (sums.get(skill) ?? 0) + minutes);
  return [...sums].map(([skill, minutes]) => ({ skill, minutes })).sort((a, b) => b.minutes - a.minutes);
}

function weeksOf(times: readonly TimedDeed[], from: string, to: string): HoursWeek[] {
  const weeks: HoursWeek[] = [];
  for (let start = from; start <= to; ) {
    const next = addDays(start, 7 - weekday(start));
    const own = times.filter((t) => t.date >= start && t.date < next);
    const sunday = addDays(next, -1);
    weeks.push({ from: start, to: sunday < to ? sunday : to, total: total(own), skills: bySkill(own) });
    start = next;
  }
  return weeks;
}

/** What the diary says about time over the last `days` days. Hours never turn into XP. */
export function hoursOf(deeds: readonly Deed[], { today, days, hasBefore }: HoursPeriod): Hours {
  const from = addDays(today, 1 - days);
  const own = deeds.filter((d) => d.date >= from && d.date <= today);
  const times = timesOf(own);
  const earlier = hasBefore ? deeds.filter((d) => d.date >= addDays(from, -days) && d.date < from) : [];
  const earlierTimes = timesOf(earlier);
  const first = own.map((d) => d.date).sort()[0];
  const monday = first && addDays(first, -weekday(first));
  return {
    from, to: today, total: total(times), skills: bySkill(times), timed: times.length, count: own.length,
    isCut: times.some((t) => t.isCut),
    weeks: monday ? weeksOf(times, monday > from ? monday : from, today) : [],
    before: earlierTimes.length ? { total: total(earlierTimes), timed: earlierTimes.length, count: earlier.length } : null,
  };
}

/** The period before may be compared only when the diary covers all of it and Claude has read it. */
export function isComparable(state: Pick<LifeState, 'entries' | 'reviews' | 'today'>, days: number): boolean {
  const from = addDays(state.today, 1 - 2 * days);
  const to = addDays(state.today, -days);
  return state.reviews.some((r) => r.date <= from) && !unreadDays(state).some((e) => e.date >= from && e.date <= to);
}

const HOUR = 60;
/** What was typed into the fields «ч» and «мин». Null when both are empty or zero: the time is not named. */
export function minutesFrom(hours: string, minutes: string): number | null {
  const [h, m] = [hours, minutes].map((text) => {
    const typed = text.trim().replace(',', '.');
    if (typed && !/^\d+(\.\d+)?$/.test(typed)) throw new Error(t('Время нужно числом, например 1 ч 30 мин', 'Time has to be a number, like 1 h 30 min'));
    return Number(typed);
  }) as [number, number];
  const total = Math.round(h * HOUR + m);
  if (total > MAX_DEED_MINUTES) throw new Error(t(`На одно дело можно не больше ${MAX_DEED_MINUTES / HOUR} часов`, `One deed cannot be longer than ${MAX_DEED_MINUTES / HOUR} hours`));
  return total || null;
}

/** «14 ч», «45 мин», «1 ч 30 мин», with spaces that do not break. */
export function hoursText(minutes: number): string {
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
  return [hours > 0 && t(`${hours}\u00a0ч`, `${hours}\u00a0h`), (rest > 0 || hours === 0) && t(`${rest}\u00a0мин`, `${rest}\u00a0min`)].filter(Boolean).join('\u00a0');
}
