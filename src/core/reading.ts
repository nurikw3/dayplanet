import type { LifeState } from './types';

/** Days whose text is newer than their review, oldest first, so each review can compare with the previous ones. */
export function unreadDays({ entries, reviews, today }: Pick<LifeState, 'entries' | 'reviews' | 'today'>): LifeState['entries'] {
  const read = new Map(reviews.map((r) => [r.date, r.entryHash]));
  return entries
    .filter((e) => e.date <= today && read.get(e.date) !== e.hash)
    .sort((a, b) => a.date.localeCompare(b.date));
}
