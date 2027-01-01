import { daysBetween, isDate } from './dates';
import type { Misdated } from './types';

/** A diary note is written on its day or shortly after. */
const NEAR_DAYS = 2;

export interface DatedNote { readonly name: string; readonly date: string; /** Day the file appeared. */ readonly created: string }

const shiftYear = (iso: string, by: number): string => `${Number(iso.slice(0, 4)) + by}${iso.slice(4)}`;
const isNear = (date: string, created: string): boolean => {
  const late = daysBetween(date, created);
  return late >= 0 && late <= NEAR_DAYS;
};

/** In January the old year slips into titles. Only a hint: the note itself is never touched. */
export function findMisdated(notes: readonly DatedNote[]): Misdated[] {
  const taken = new Set(notes.map((n) => n.date));
  return notes.flatMap(({ name, date, created }) => {
    if (isNear(date, created)) return [];
    const likely = [1, -1].map((by) => shiftYear(date, by)).find((d) => isDate(d) && isNear(d, created));
    return likely && !taken.has(likely) ? [{ name, date, likely }] : [];
  });
}
