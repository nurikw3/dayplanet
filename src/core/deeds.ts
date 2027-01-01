import type { Gain, Review, Skill } from './types';

/** One thing done, with the day it happened. On the planet it is a light. */
export interface Deed { readonly id: string; readonly date: string; readonly gain: Gain }

/** Newest first, deepest first within a day. */
export function deedsOf(reviews: readonly Review[], skills: readonly Skill[]): Deed[] {
  const known = new Set(skills.map((s) => s.id));
  return reviews
    .flatMap((r) => r.gains.filter((g) => known.has(g.skill)).map((gain) => ({ id: `${r.date}|${gain.skill}|${gain.what}`, date: r.date, gain })))
    .sort((a, b) => b.date.localeCompare(a.date) || b.gain.depth - a.gain.depth);
}

/** The deed to show when a skill is touched: the latest one, then one older with every further touch. */
export function nextDeed(deeds: readonly Deed[], skill: string, current: string | null): Deed | null {
  const own = deeds.filter((d) => d.gain.skill === skill);
  return own[(own.findIndex((d) => d.id === current) + 1) % Math.max(1, own.length)] ?? null;
}

/** Struck out deeds under the ids they had, so the planet can offer the one just removed back. */
export const struckDeeds = (reviews: readonly Review[], skills: readonly Skill[]): Deed[] =>
  deedsOf(reviews.map((r) => ({ ...r, gains: r.rejected ?? [] })), skills);

/** The same deed after a change of data. Its id holds the skill, so a corrected skill gives it a new id. */
export function followDeed(id: string | null, before: readonly Deed[], after: readonly Deed[]): Deed | null {
  const old = before.find((d) => d.id === id);
  if (!old) return null;
  return after.find((d) => d.id === id)
    ?? after.find((d) => d.date === old.date && d.gain.what === old.gain.what && d.gain.quote === old.gain.quote) ?? null;
}
