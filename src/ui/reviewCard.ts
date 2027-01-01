import { hoursText } from '../core/hours';
import type { Gain, Review, Skill, Suggestion } from '../core/types';
import { depthLabels, gainXp } from '../core/xp';
import { el } from './dom';
import { correctionNote } from './gainEditor';
import { colorAt } from './palette';
import { t } from '../i18n';

export interface ReviewCardOptions {
  readonly review: Review;
  readonly skills: readonly Skill[];
  /** Without it the suggestions are plain text. */
  readonly onTake?: (suggestion: Suggestion) => void;
  /** Makes every deed a way to its words in the diary. */
  readonly onOpen?: (gain: Gain) => void;
  /** Controls to correct a deed. */
  readonly editor?: (gain: Gain) => HTMLElement | null;
  /** The line of a struck out deed. Without it the line only names the deed. */
  readonly struck?: (gain: Gain) => HTMLElement;
  readonly isTaken?: (suggestion: Suggestion) => boolean;
}

/** Used both on the dashboard and inside review notes. */
export function reviewCard({ review, skills, onTake, onOpen, editor, struck, isTaken }: ReviewCardOptions): HTMLElement {
  const nameOf = (id: string): string => skills.find((s) => s.id === id)?.name ?? id;
  const colorOf = (id: string): string => colorAt(Math.max(0, skills.findIndex((s) => s.id === id)));
  return el('div', { class: 'lx-review' },
    el('p', { class: 'lx-review-head' }, review.headline),
    review.versusSelf && el('p', { class: 'lx-review-self' }, review.versusSelf),
    review.gains.length > 0
      ? el('ul', { class: 'lx-gains' }, ...review.gains.map((g) =>
        el('li', onOpen ? { class: 'is-link', title: t('Открыть запись', 'Open entry'), onclick: () => onOpen(g) } : {},
          el('i', { style: `background:${colorOf(g.skill)}` }),
          el('div', {},
            el('div', { class: 'lx-gain-what' }, onOpen ? el('button', { type: 'button' }, g.what) : g.what),
            el('div', { class: 'lx-gain-meta' }, [nameOf(g.skill), depthLabels()[g.depth - 1], g.minutes && hoursText(g.minutes)].filter(Boolean).join(' · ')),
            el('q', { class: 'lx-quote' }, g.quote),
            editor ? editor(g) : correctionNote(g, skills)),
          el('b', { class: 'lx-gain-xp' }, `+${gainXp(g)}`))))
      : el('p', { class: 'lx-empty' }, t('Дел для прокачки в записи нет. Такие дни тоже бывают.', 'Nothing to level up in this entry. Such days happen.')),
    ...(review.rejected ?? []).map((g) => struck?.(g) ?? el('p', { class: 'lx-struck' }, t(`Убрано: ${g.what}`, `Removed: ${g.what}`))),
    review.suggestions.length > 0 && el('div', { class: 'lx-suggest' },
      el('h4', {}, t('На завтра', 'For tomorrow')),
      ...review.suggestions.map((s) => el('div', { class: 'lx-suggest-row' }, el('span', {}, s.text),
        onTake && (isTaken?.(s)
          ? el('span', { class: 'lx-taken' }, t('в квестах', 'in quests'))
          : el('button', { type: 'button', class: 'lx-small', onclick: () => onTake(s) }, t('В квесты', 'Add to quests')))))));
}
