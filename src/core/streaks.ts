import { addDays, daysBetween } from './dates';
import type { DayEntry, Quest } from './types';

/** One missed day is forgiven when the one before it lies at least this far back. */
const FORGIVE_EVERY = 7;
/** A full circle on the planet. */
export const MARKS = 30;

export interface Streak {
  /** Days it was done. A forgiven day is not counted. */
  readonly days: number;
  readonly best: number;
  /** From the first day of the streak, at most the latest `MARKS`. A forgiven day is false, today appears once it is done. */
  readonly marks: readonly boolean[];
  /** Yesterday was missed and today is still open: it holds for now. */
  readonly isPaused: boolean;
}
export interface Habit extends Streak { readonly key: string; readonly text: string; readonly skill: string | null }
export interface Streaks { readonly diary: Streak; readonly habits: readonly Habit[] }

/** The days back from `last` until two missed ones come too close, newest first, without the missed tail. */
function runBack(done: ReadonlySet<string>, last: string): boolean[] {
  const marks: boolean[] = [];
  let missed: string | null = null;
  for (let day = last; ; day = addDays(day, -1)) {
    const isDone = done.has(day);
    if (!isDone) {
      if (missed && daysBetween(day, missed) < FORGIVE_EVERY) break;
      missed = day;
    }
    marks.push(isDone);
  }
  return marks.slice(0, marks.lastIndexOf(true) + 1);
}
const count = (marks: readonly boolean[]): number => marks.filter(Boolean).length;

export function streakOf(dates: readonly string[], today: string): Streak {
  const done = new Set(dates.filter((d) => d <= today));
  const current = runBack(done, done.has(today) ? today : addDays(today, -1));
  // The longest one ends on a day after which nothing was done, or is the current one.
  const ends = [...done].filter((d) => !done.has(addDays(d, 1)));
  const best = Math.max(count(current), ...ends.map((d) => count(runBack(done, d))));
  return { days: count(current), best, marks: current.slice(0, MARKS).reverse(), isPaused: current[0] === false };
}

/** Copies of a repeating quest share the words and the skill. */
export const habitKey = ({ text, skill }: Pick<Quest, 'text' | 'skill'>): string => `${skill ?? ''}|${text}`;

/** Streaks as they stood on `today`. Only a daily quest that is still open has one. */
export function streaksOf(entries: readonly Pick<DayEntry, 'date'>[], quests: readonly Quest[], today: string): Streaks {
  const open = new Map(quests.filter((q) => !q.done && q.repeat === 'day').map((q) => [habitKey(q), q]));
  return {
    diary: streakOf(entries.map((e) => e.date), today),
    habits: [...open].map(([key, { text, skill }]) => ({
      key, text, skill,
      ...streakOf(quests.flatMap((q) => (q.done && q.doneOn && habitKey(q) === key ? [q.doneOn] : [])), today),
    })),
  };
}
