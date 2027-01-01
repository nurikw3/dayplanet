import { addDays, daysBetween } from './dates';

export type Step = 'day' | 'week';
/** A stretch of the diary, both ends included. `date` is the state of things at its end. */
export interface Moment { readonly from: string; readonly date: string }

const LENGTH: Record<Step, number> = { day: 1, week: 7 };
const MOST: Record<Step, number> = { day: 14, week: 12 };
const LEAST: Record<Step, number> = { day: 7, week: 2 };

/** Snapshots for the strip, oldest first. A young diary gets a short strip instead of weeks of nothing. */
export function moments(first: string | null, today: string, step: Step): Moment[] {
  const size = LENGTH[step];
  const lived = first ? Math.ceil((daysBetween(first, today) + 1) / size) : 0;
  const count = Math.min(MOST[step], Math.max(LEAST[step], lived));
  return Array.from({ length: count }, (_, i) => {
    const date = addDays(today, -(count - 1 - i) * size);
    return { from: addDays(date, 1 - size), date };
  });
}
