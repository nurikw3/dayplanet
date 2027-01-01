import { openSteps } from '../core/goalSteps';
import type { Goal, GoalStep } from '../core/types';
import { el } from './dom';
import { t } from '../i18n';

export interface StepActions {
  addStep(goal: Goal, text: string): Promise<void>;
  toggleStep(step: GoalStep): Promise<void>;
  removeStep(step: GoalStep): Promise<void>;
}

interface StepList {
  readonly goal: Goal;
  readonly actions: StepActions;
  /** The field for a new condition while it is open. It is kept by the panel, so a refresh never eats the text. */
  readonly form: HTMLElement | null;
  readonly open: () => void;
  readonly run: (action: () => Promise<void>) => void;
}

/** What has to be true before the goal counts as reached. Without it «изучить» never ends. */
export function stepList({ goal, actions, form, open, run }: StepList): HTMLElement {
  const { steps } = goal;
  const row = (step: GoalStep): HTMLElement => el('label', { class: step.done ? 'lx-quest lx-step is-done' : 'lx-quest lx-step' },
    el('input', { type: 'checkbox', checked: step.done, 'data-key': `step-${goal.id}-${step.text}`, onchange: () => run(() => actions.toggleStep(step)) }),
    el('span', { class: 'lx-quest-text' }, step.text),
    el('button', {
      type: 'button', class: 'lx-quest-remove', title: t('Удалить', 'Delete'), 'aria-label': t(`Удалить условие «${step.text}»`, `Delete the condition "${step.text}"`),
      onclick: (e: Event) => { e.preventDefault(); run(() => actions.removeStep(step)); },
    }, '×'));
  return el('div', { class: 'lx-steps' },
    steps.length > 0 && el('h4', {}, t('Условия', 'Conditions'), el('span', {}, t(`${steps.length - openSteps(goal)} из ${steps.length}`, `${steps.length - openSteps(goal)} of ${steps.length}`))),
    ...steps.map(row),
    form ?? el('button', { type: 'button', class: 'lx-link', 'data-key': `step-new-${goal.id}`, onclick: open }, t('Добавить условие', 'Add condition')));
}
