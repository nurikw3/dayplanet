import { compareDays, type SkillShift } from '../core/compare';
import { addDays, formatDay } from '../core/dates';
import type { LifeState } from '../core/types';
import { depthLabels } from '../core/xp';
import { el } from './dom';
import { t } from '../i18n';

const depthName = (depth: number): string => depthLabels()[depth - 1] ?? t('отдых', 'rest');

function shiftRow({ skill, before, now }: SkillShift, state: LifeState, colorOf: (id: string) => string): HTMLElement {
  const kind = now > before ? 'is-up' : now === before ? 'is-same' : 'is-down';
  const name = state.skills.find((s) => s.id === skill)?.name ?? skill;
  return el('li', { class: `lx-shift ${kind}` },
    el('i', { style: `background:${colorOf(skill)}` }),
    el('span', { class: 'lx-shift-name' }, name),
    el('span', { class: 'lx-shift-depth' },
      ...(now === before
        ? [el('b', {}, depthName(now)), t(' как и было', ' as before')]
        : [`${depthName(before)} → `, el('b', {}, depthName(now)), now > before && el('em', { 'aria-label': t('глубже', 'deeper') }, '↑')])));
}

/** Answers one question: is the latest day better than the one before it, and where exactly. */
export function versusCard(state: LifeState, colorOf: (id: string) => string): HTMLElement {
  const result = compareDays(state.reviews, state.skills);
  if (!result) {
    return el('section', { class: 'lx-card lx-versus' }, el('h3', {}, t('Сегодня против вчера', 'Today vs yesterday')),
      el('p', { class: 'lx-empty' }, t('Появится, когда будут прочитаны две записи с делами.', 'Appears once two entries with deeds have been read.')));
  }
  const { date, against, shifts, deeper } = result;
  const isPlain = date === state.today && against === addDays(state.today, -1);
  return el('section', { class: 'lx-card lx-versus' },
    el('header', { class: 'lx-card-head' },
      el('h3', {}, isPlain ? t('Сегодня против вчера', 'Today vs yesterday') : t(`${formatDay(date)} против ${formatDay(against)}`, `${formatDay(date)} vs ${formatDay(against)}`)),
      el('span', { class: 'lx-hint' }, t('глубина усилия, а не сумма очков', 'depth of effort, not a sum of points'))),
    el('ul', { class: 'lx-shifts' }, ...shifts.map((s) => shiftRow(s, state, colorOf))),
    deeper && el('p', { class: 'lx-deeper' }, el('b', {}, t('Глубже, чем в прошлый раз: ', 'Deeper than last time: ')), deeper.what));
}
