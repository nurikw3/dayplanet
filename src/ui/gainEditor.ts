import { correctGain, rejectGain, restoreGain, type Fix } from '../core/corrections';
import type { Gain, Review, Skill } from '../core/types';
import type { GoalProgress } from '../core/goals';
import { minutesFrom } from '../core/hours';
import { depthLabels, DEPTH_XP } from '../core/xp';
import type { DashContext } from './context';
import { el } from './dom';
import { t } from '../i18n';

/** The same deed may be on the page twice, and only the touched one should open. */
export type EditorPlace = 'review' | 'planet';

/** Without the skill, so the focus finds the deed again after its skill has changed. */
const keyOf = (place: EditorPlace, date: string, gain: Gain): string => `fix-${place}|${date}|${gain.what}|${gain.quote}`;

/** Says that the grade is the user's own, and what it was. */
export function correctionNote({ skill, was }: Gain, skills: readonly Skill[]): HTMLElement | null {
  if (!was) return null;
  const name = was.skill !== skill && (skills.find((s) => s.id === was.skill)?.name ?? was.skill);
  return el('p', { class: 'lx-fix-note' }, t(`исправлено тобой, было: ${[name, depthLabels()[was.depth - 1]].filter(Boolean).join(', ')}`, `corrected by you, was: ${[name, depthLabels()[was.depth - 1]].filter(Boolean).join(', ')}`));
}

/** Names the long goal a deed works for. */
function goalNote({ goal }: Gain, goals: readonly GoalProgress[]): HTMLElement | null {
  const found = goal && goals.find((g) => g.goal.id === goal)?.goal;
  return found ? el('p', { class: 'lx-fix-note' }, t(`к цели «${found.text}»`, `towards "${found.text}"`)) : null;
}

const save = (ctx: DashContext, date: string, change: (review: Review) => Review): void => {
  ctx.actions.editReview(date, change).catch((error: Error) => ctx.notify(t(`Не получилось: ${error.message}`, `That did not work: ${error.message}`)));
};

interface TimeForm {
  readonly key: string;
  readonly minutes: number | null;
  readonly onSave: (minutes: number | null, from: HTMLElement) => void;
}

/** The only choice here that is typed, so it has its own button. Empty fields mean that the time is not named. */
function timeForm({ key, minutes, onSave }: TimeForm): HTMLElement {
  const field = (name: string, label: string, value: number): HTMLInputElement => el('input', {
    type: 'text', inputmode: 'decimal', autocomplete: 'off', maxlength: '5', 'aria-label': label, 'data-key': `${key}|${name}`, 'data-draft': '', value: value ? String(value) : '',
  });
  const hours = field('hours', t('Часы', 'Hours'), Math.floor((minutes ?? 0) / 60));
  const rest = field('minutes', t('Минуты', 'Minutes'), (minutes ?? 0) % 60);
  const error = el('p', { class: 'lx-fix-error', role: 'alert' });
  const submit = (e: Event): void => {
    e.preventDefault();
    try {
      // Saved by Enter or by the button: whichever had the focus gives it back.
      const touched = (e.currentTarget as HTMLElement).contains(document.activeElement) ? document.activeElement as HTMLElement : hours;
      onSave(minutesFrom(hours.value, rest.value), touched);
    } catch (problem) { error.textContent = (problem as Error).message; }
  };
  return el('form', { class: 'lx-fix-time', onsubmit: submit },
    hours, el('span', {}, t('ч', 'h')), rest, el('span', {}, t('мин', 'min')),
    el('button', { type: 'submit', class: 'lx-small', 'data-key': `${key}|time` }, t('Сохранить', 'Save')),
    minutes !== null && el('button', { type: 'button', class: 'lx-link', 'data-key': `${key}|no-time`, onclick: (e: Event) => onSave(null, e.currentTarget as HTMLElement) }, t('Убрать время', 'Remove time')),
    error);
}

/** Lets the user correct the grade of one deed or strike it out. One choice is one click: it is saved at once and can be changed again. */
export function gainEditor(ctx: DashContext, date: string, gain: Gain, place: EditorPlace): HTMLElement {
  const key = keyOf(place, date, gain);
  const id = `${key}|${gain.skill}`;
  const isOpen = ctx.ui.editing === id;
  // In the review the whole row opens the diary, and these controls lie inside it.
  const box = (...children: (HTMLElement | null | false)[]): HTMLElement =>
    el('div', { class: isOpen ? 'lx-fix is-open' : 'lx-fix', title: '', onclick: (e: Event) => e.stopPropagation() }, ...children);
  const notes = [goalNote(gain, ctx.goals), correctionNote(gain, ctx.state.skills)];
  if (!isOpen) {
    return box(...notes, el('button', {
      type: 'button', class: 'lx-link', 'data-key': key, 'aria-expanded': 'false', 'aria-label': t(`Не согласен: ${gain.what}`, `Disagree: ${gain.what}`), onclick: () => ctx.set({ editing: id }),
    }, t('Не согласен', 'Disagree')));
  }

  /** The pressed button is about to vanish: it hands the focus to the link that opened the editor. */
  const close = (button: HTMLElement): void => { button.dataset.key = key; ctx.set({ editing: null }); };
  const choose = (change: ((review: Review) => Review) | null) => (e: Event): void => {
    close(e.currentTarget as HTMLElement);
    if (change) save(ctx, date, change);
  };
  const option = (fix: Fix, name: string, isCurrent: boolean, attrs: Record<string, string>, ...children: (HTMLElement | string)[]): HTMLElement =>
    el('button', {
      type: 'button', 'data-key': `${key}|${name}`, 'aria-pressed': String(isCurrent),
      onclick: choose(isCurrent ? null : (review) => correctGain(review, gain, fix)), ...attrs,
    }, ...children);

  // A reached goal is offered only where it is already set, otherwise the choice would look empty.
  const goals = ctx.goals.map((g) => g.goal).filter((g) => !g.done || g.id === gain.goal);
  const current = goals.find((g) => g.id === gain.goal)?.id ?? null;
  const editor = box(...notes,
    el('h4', {}, t('Глубина', 'Depth')),
    el('div', { class: 'lx-fix-depths', role: 'group', 'aria-label': t('Глубина', 'Depth') }, ...depthLabels().map((label, i) =>
      option({ depth: i + 1 }, `depth-${i + 1}`, gain.depth === i + 1, gain.depth === i + 1 ? { 'data-key': key } : {}, el('span', {}, label), el('b', {}, `+${DEPTH_XP[i]} XP`)))),
    el('h4', {}, t('Навык', 'Skill')),
    el('div', { class: 'lx-fix-skills', role: 'group', 'aria-label': t('Навык', 'Skill') }, ...ctx.skills.map((s) =>
      option({ skill: s.id }, `skill-${s.id}`, gain.skill === s.id, { style: `--skill:${s.color}` }, s.name))),
    el('h4', {}, t('Время', 'Time')),
    timeForm({ key, minutes: gain.minutes, onSave: (minutes, from) => {
      close(from);
      if (minutes !== gain.minutes) save(ctx, date, (review) => correctGain(review, gain, { minutes }));
    } }),
    goals.length > 0 && el('h4', {}, t('Цель', 'Goal')),
    goals.length > 0 && el('div', { class: 'lx-fix-goals', role: 'group', 'aria-label': t('Цель', 'Goal') },
      ...goals.map((g) => option({ goal: g.id }, `goal-${g.id}`, g.id === current, {}, g.text)),
      option({ goal: null }, 'goal-', current === null, {}, t('без цели', 'no goal'))),
    el('div', { class: 'lx-fix-foot' },
      el('button', { type: 'button', class: 'lx-link', 'data-key': `${key}|reject`, onclick: choose((review) => rejectGain(review, gain)) }, t('Это не дело, убрать', 'Not a deed, remove')),
      el('button', { type: 'button', class: 'lx-link', 'data-key': `${key}|cancel`, onclick: choose(null) }, t('Отмена', 'Cancel'))));
  editor.setAttribute('role', 'group');
  editor.setAttribute('aria-label', t(`Исправить оценку: ${gain.what}`, `Correct the grade: ${gain.what}`));
  editor.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation(); // the first Escape closes the editor, not the whole card
    close(e.target as HTMLElement);
  });
  return editor;
}

/** A struck out deed with the way back. Shares its key with the link «Не согласен», so the focus stays in place. */
export function struckLine(ctx: DashContext, date: string, gain: Gain, place: EditorPlace): HTMLElement {
  return el('p', { class: 'lx-struck' }, t(`Убрано: ${gain.what}, `, `Removed: ${gain.what}, `), el('button', {
    type: 'button', class: 'lx-link', 'data-key': keyOf(place, date, gain), 'aria-label': t(`Вернуть: ${gain.what}`, `Put back: ${gain.what}`),
    onclick: () => save(ctx, date, (review) => restoreGain(review, gain)),
  }, t('вернуть', 'undo')));
}
