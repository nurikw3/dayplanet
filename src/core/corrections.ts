import type { Gain, Review } from './types';
import { t } from '../i18n';

export interface Grade { readonly skill: string; readonly depth: number }
/** The goal and the time are not a grade: changing them is no disagreement with Claude. */
export type Fix = Partial<Grade & Pick<Gain, 'goal' | 'minutes'>>;
/** One disagreement with Claude, shown to it as an example. `to` is null when the user said it was no deed. */
export interface CorrectionExample { readonly what: string; readonly quote: string; readonly from: Grade; readonly to: Grade | null }

/** Objects are read anew from the note every time, so a gain is recognised by what it says. */
const indexIn = (gains: readonly Gain[], { skill, what, quote }: Gain): number => {
  const at = gains.findIndex((g) => g.skill === skill && g.what === what && g.quote === quote);
  if (at < 0) throw new Error(t('Этого дела в разборе уже нет', 'This deed is no longer in the review'));
  return at;
};
const without = (gains: readonly Gain[], at: number): Gain[] => gains.filter((_, i) => i !== at);
/** An empty list is left out of the note. */
const withRejected = ({ rejected: _, ...review }: Review, rejected: readonly Gain[]): Review => (rejected.length ? { ...review, rejected } : review);

function regrade({ was, ...gain }: Gain, fix: Fix): Gain {
  const next = { ...gain, ...fix };
  const first = was ?? { skill: gain.skill, depth: gain.depth };
  return first.skill === next.skill && first.depth === next.depth ? next : { ...next, was: first };
}

export function correctGain(review: Review, gain: Gain, fix: Fix): Review {
  const at = indexIn(review.gains, gain);
  return { ...review, gains: review.gains.map((g, i) => (i === at ? regrade(g, fix) : g)) };
}

export function rejectGain(review: Review, gain: Gain): Review {
  const at = indexIn(review.gains, gain);
  return withRejected({ ...review, gains: without(review.gains, at) }, [...(review.rejected ?? []), review.gains[at]!]);
}

export function restoreGain(review: Review, gain: Gain): Review {
  const rejected = review.rejected ?? [];
  const at = indexIn(rejected, gain);
  return withRejected({ ...review, gains: [...review.gains, rejected[at]!] }, without(rejected, at));
}

/** Newest days first: the scale of the user may shift with time. */
export function correctionExamples(reviews: readonly Review[], limit: number): CorrectionExample[] {
  const example = ({ what, quote, skill, depth, was }: Gain, isDeed: boolean): CorrectionExample =>
    ({ what, quote, from: was ?? { skill, depth }, to: isDeed ? { skill, depth } : null });
  return [...reviews]
    .sort((a, b) => b.date.localeCompare(a.date))
    .flatMap((r) => [...r.gains.filter((g) => g.was).map((g) => example(g, true)), ...(r.rejected ?? []).map((g) => example(g, false))])
    .slice(0, limit);
}
