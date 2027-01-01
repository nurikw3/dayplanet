import { addDays, daysBetween, weekday } from './dates';
import { deedsOf } from './deeds';
import { unreadDays } from './reading';
import type { LifeState } from './types';
import { gainXp, questXp } from './xp';

/** One thing of a day: a deed from the diary or a finished quest. */
export interface CalendarItem { readonly kind: 'deed' | 'quest'; readonly skill: string | null; readonly text: string; readonly quote: string; readonly xp: number }
export interface CalendarDay {
  readonly date: string;
  /** There is a note to open, even if nothing is written in it yet. */
  readonly hasEntry: boolean;
  readonly isBlank: boolean;
  readonly isUnread: boolean;
  /** Deeds first, the biggest on top. */
  readonly items: readonly CalendarItem[];
}
type Source = Pick<LifeState, 'entries' | 'reviews' | 'quests' | 'skills' | 'today'>;

export const monthOf = (date: string): string => date.slice(0, 7);

/** `2027-01` and -1 give `2026-12`. */
export function shiftMonth(month: string, by: number): string {
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1 + by;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** The weeks of a month from Monday, with nulls before the first day and after the last one. */
export function monthCells(month: string): (string | null)[] {
  const first = `${month}-01`;
  const length = daysBetween(first, `${shiftMonth(month, 1)}-01`);
  const before = weekday(first);
  return Array.from({ length: Math.ceil((before + length) / 7) * 7 }, (_, i) => (i < before || i >= before + length ? null : addDays(first, i - before)));
}

/** Every day with something in it. `noteDays` are the days that have a note, written or still empty. */
export function calendarDays(state: Source, noteDays: readonly string[] = []): ReadonlyMap<string, CalendarDay> {
  const known = new Set(state.skills.map((s) => s.id));
  const written = new Set(state.entries.map((e) => e.date));
  const noted = new Set([...written, ...noteDays]);
  const unread = new Set(unreadDays(state).map((e) => e.date));
  const deeds = deedsOf(state.reviews, state.skills).map(({ date, gain }) => ({ date, item: { kind: 'deed', skill: gain.skill, text: gain.what, quote: gain.quote, xp: gainXp(gain) } as const }));
  const done = new Map(state.quests.filter((q) => q.done && q.doneOn).map((q) => {
    const skill = q.skill && known.has(q.skill) ? q.skill : null;
    return [`${q.doneOn}|${skill}|${q.text}`, { date: q.doneOn!, item: { kind: 'quest', skill, text: q.text, quote: '', xp: questXp({ ...q, skill }) } as const }] as const;
  }));
  const items = new Map<string, CalendarItem[]>();
  for (const { date, item } of [...deeds, ...done.values()]) items.set(date, [...(items.get(date) ?? []), item]);
  return new Map([...new Set([...noted, ...items.keys()])].map((date) => [date, { date, hasEntry: noted.has(date), isBlank: noted.has(date) && !written.has(date), isUnread: unread.has(date), items: items.get(date) ?? [] }]));
}

/** On how many days of the month each skill was touched. */
export function skillDays(days: ReadonlyMap<string, CalendarDay>, month: string): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const day of days.values()) {
    if (monthOf(day.date) !== month) continue;
    for (const skill of new Set(day.items.map((i) => i.skill))) if (skill) counts.set(skill, (counts.get(skill) ?? 0) + 1);
  }
  return counts;
}
