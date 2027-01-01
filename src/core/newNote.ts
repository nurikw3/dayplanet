import { dateFromTitle, lifeDay } from './dates';

/** The names Obsidian itself gives to a new note. */
const UNTITLED_RE = /^(Untitled|Без названия)( \d+)?$/;
const DEFAULT_FORMAT = 'YYYY-MM-DD';

export interface FreshNote { readonly name: string; readonly size: number; readonly created: Date }

/** The day a new note should be named after, or null when the note is better left alone. */
export function dayForNote(note: FreshNote, now: Date, dayStartHour: number, hasEntry: (day: string) => boolean): string | null {
  if (note.size > 0 || !UNTITLED_RE.test(note.name)) return null;
  const day = lifeDay(now, dayStartHour);
  if (lifeDay(note.created, dayStartHour) !== day) return null;
  // Late at night the evening may be written already: then this is the entry of the new date.
  return [day, lifeDay(now)].find((d) => !hasEntry(d)) ?? null;
}

/** The title in the format of the user's daily notes, if the plugin can read such a date back. */
export function titleForDay(day: string, format: string | undefined, write: (day: string, format: string) => string): string {
  const title = write(day, format || DEFAULT_FORMAT).split('/').pop()!;
  return dateFromTitle(title) === day ? title : day;
}
