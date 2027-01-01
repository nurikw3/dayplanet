import type { Gain, Review, Skill } from './types';

/** Deepest effort in a skill on both days, 0 when there was none. */
export interface SkillShift { readonly skill: string; readonly before: number; readonly now: number }

export interface DayComparison {
  readonly date: string;
  readonly against: string;
  readonly shifts: readonly SkillShift[];
  /** The best deed that went deeper than the same skill did last time. */
  readonly deeper: Gain | null;
}

const deepest = (review: Review, skill: string): number =>
  Math.max(0, ...review.gains.filter((g) => g.skill === skill).map((g) => g.depth));

/**
 * The latest day against the one before it. Depth, not XP: two days may earn the same while one of them
 * was harder. Days without deeds are skipped as opponents, so beating them does not count as progress.
 */
export function compareDays(reviews: readonly Review[], skills: readonly Skill[]): DayComparison | null {
  const [latest, ...earlier] = [...reviews].sort((a, b) => b.date.localeCompare(a.date));
  const known = new Set(skills.map((s) => s.id));
  const opponent = earlier.find((r) => r.gains.some((g) => known.has(g.skill)));
  if (!latest || !opponent) return null;
  const shifts = skills
    .map(({ id }) => ({ skill: id, before: deepest(opponent, id), now: deepest(latest, id) }))
    .filter((s) => s.before > 0 || s.now > 0);
  const grown = new Map(shifts.filter((s) => s.before > 0 && s.now > s.before).map((s) => [s.skill, s.before]));
  const deeper = latest.gains
    .filter((g) => g.depth > (grown.get(g.skill) ?? Infinity))
    .sort((a, b) => b.depth - a.depth)[0] ?? null;
  return { date: latest.date, against: opponent.date, shifts, deeper };
}
