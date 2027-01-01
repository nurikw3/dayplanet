import { formatDay } from '../core/dates';
import type { GoalProgress } from '../core/goals';
import type { DashContext } from './context';
import { el } from './dom';
import { goalKey } from './goalPanel';
import { stageName } from './goalPicture';
import { t } from '../i18n';

/** Long goals and how far their buildings have grown. The panel is updated by the dashboard and only placed here. */
export const goalsCard = (ctx: DashContext): HTMLElement => ctx.goalPanel.root;

/** What the planet answers when the building of a goal is touched. It may stand on a past planet, so the card says «сейчас». */
export function goalAnswer(ctx: DashContext, { goal, work, stage }: GoalProgress, close: HTMLElement): HTMLElement {
  const skill = ctx.skills.find((s) => s.id === goal.skill);
  const latest = work[0];
  const toGoal = (): void => {
    ctx.set({ tab: 'quests' });
    ctx.reader.closest('.lx')?.querySelector<HTMLElement>(`[data-key="${CSS.escape(goalKey(goal.id))}"]`)?.focus();
  };
  return el('article', { class: 'lx-deed', 'aria-live': 'polite', style: `--skill:${skill?.color ?? 'currentColor'}` }, close,
    el('p', { class: 'lx-deed-meta' }, [t('Большая цель', 'Big goal'), skill?.name].filter(Boolean).join(' · ')),
    el('p', { class: 'lx-deed-what' }, goal.text),
    el('p', { class: 'lx-deed-meta' }, goal.done
      ? t(`Башня построена${goal.doneOn ? `, огонь горит с ${formatDay(goal.doneOn)}` : ''}`, `The tower is built${goal.doneOn ? `, its fire has burned since ${formatDay(goal.doneOn)}` : ''}`)
      : t(`Башня: ${stageName(stage).toLowerCase()}`, `Tower: ${stageName(stage).toLowerCase()}`)),
    latest
      ? el('p', { class: 'lx-deed-meta' }, t(`Последнее, ${formatDay(latest.date)}: ${latest.text}`, `Latest, ${formatDay(latest.date)}: ${latest.text}`))
      : null,
    el('div', { class: 'lx-deed-foot' },
      el('button', { type: 'button', class: 'lx-link', 'data-key': 'goal-open', onclick: toGoal }, t('К цели', 'Go to goal')),
      latest?.kind === 'deed' && el('button', { type: 'button', class: 'lx-link', 'data-key': 'deed-open', onclick: () => ctx.openDay(latest.date, latest.quote ?? '') }, t('К записи', 'Open entry'))));
}
