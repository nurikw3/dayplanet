import { monthsBack } from '../core/ago';
import { formatDay } from '../core/dates';
import { GOALS_AT_ONCE, nextStage, type GoalProgress, type GoalWork } from '../core/goals';
import { byUrgency } from '../core/quests';
import { earnedTitles, openSteps, shownTitle } from '../core/goalSteps';
import { TITLE_JOB, type Goal } from '../core/types';
import type { DashContext } from './context';
import { el, plural } from './dom';
import { goalPicture } from './goalPicture';
import { stepList, type StepActions } from './goalSteps';
import { colorAt } from './palette';
import { t } from '../i18n';

export interface GoalActions extends StepActions {
  add(text: string, skill: string | null, due: string | null): Promise<void>;
  finish(goal: Goal): Promise<void>;
  reopen(goal: Goal): Promise<void>;
  move(goal: Goal, due: string | null): Promise<void>;
  /** Asks Claude for the title of a reached goal. */
  name(goal: Goal): void;
  /** Shows the title of this goal next to the level. */
  show(goal: Goal): void;
  openFile(): void;
}

const WORK_SHOWN = 3;
const BUILT_SHOWN = 6;
const nextParts = () => [t('До фундамента башни', 'Tower foundation'), t('До стен башни', 'Tower walls'), t('До крыши башни', 'Tower roof')] as const;
const NO_SKILL = '#6F6179';

/** What the user is doing with one goal right now. */
interface Mode { readonly kind: 'finish' | 'move' | 'step'; readonly id: string }

/** The key of the name, so the planet can lead to the goal. */
export const goalKey = (id: string): string => `goal-name-${id}`;

/** The form and the date lie outside of the redrawn list, so a refresh never eats what is being typed. */
export class GoalPanel {
  private readonly input = el('input', { type: 'text', 'aria-label': t('Новая цель', 'New goal'), 'data-key': 'goal-text', placeholder: t('пробежать полумарафон', 'run a half marathon'), enterkeyhint: 'done' });
  private readonly skill = el('select', { 'aria-label': t('Навык цели', 'Skill of the goal'), 'data-key': 'goal-skill' });
  private readonly due = el('input', { type: 'date', 'aria-label': t('Срок, если он есть', 'Deadline, if there is one'), 'data-key': 'goal-due' });
  private readonly moved = el('input', { type: 'date', 'aria-label': t('Новый срок', 'New deadline'), 'data-key': 'goal-moved' });
  private readonly step = el('input', { type: 'text', 'aria-label': t('Новое условие', 'New condition'), 'data-key': 'goal-step', placeholder: t('объясняю тему без подсказок', '10 km without stopping'), enterkeyhint: 'done' });
  private readonly stepForm = el('form', { class: 'lx-quest-form lx-step-form', onsubmit: (e: Event) => { e.preventDefault(); void this.addStep(); } },
    this.step, el('button', { type: 'submit', class: 'lx-small is-solid', 'data-key': 'goal-step-add' }, t('Добавить', 'Add')),
    el('button', { type: 'button', class: 'lx-link', 'data-key': 'goal-step-close', onclick: () => this.setMode(null, `step-new-${this.mode?.id}`) }, t('Готово', 'Done')));
  private readonly many = el('p', { class: 'lx-hint' });
  private readonly form = el('form', { class: 'lx-quest-form lx-goal-form', onsubmit: (e: Event) => { e.preventDefault(); void this.add(); } },
    this.input, this.skill, this.due, el('button', { type: 'submit', class: 'lx-small is-solid', 'data-key': 'goal-add' }, t('Поставить цель', 'Set goal')), this.many);
  private readonly opener = el('button', { type: 'button', class: 'lx-link', 'data-key': 'goal-new', onclick: () => this.toggleForm() }, t('Новая цель', 'New goal'));
  private readonly empty = el('p', { class: 'lx-empty' }, t('Поставь цель на один-три месяца. Закроешь её и получишь титул.', 'Set a goal for one to three months. Reach it and you get a title.'));
  private readonly list = el('div', { class: 'lx-goals' });
  private readonly built = el('div', { class: 'lx-goals-built' });
  private readonly note = el('p', { class: 'lx-note', role: 'status' });
  private skillKey = '';
  private isAdding = false;
  private mode: Mode | null = null;
  private goals: readonly Goal[] = [];
  private redraw = (): void => undefined;
  readonly root: HTMLElement;

  constructor(private readonly actions: GoalActions) {
    this.root = el('section', { class: 'lx-card lx-goals-card' },
      el('header', { class: 'lx-card-head' }, el('h3', {}, t('Большие цели', 'Big goals')),
        el('div', { class: 'lx-goals-links' }, this.opener, el('button', { type: 'button', class: 'lx-link', 'data-key': 'goal-file', onclick: () => actions.openFile() }, t('Открыть файл', 'Open file')))),
      this.empty, this.form, this.note, this.list, this.built);
  }

  update(ctx: DashContext): void {
    this.redraw = () => this.update(ctx);
    this.goals = ctx.state.goals;
    const { skills, today } = ctx.state;
    const key = skills.map((s) => `${s.id}${s.name}`).join();
    if (key !== this.skillKey) {
      this.skillKey = key;
      this.skill.replaceChildren(...skills.map((s) => el('option', { value: s.id }, s.name)));
    }
    this.due.min = today;
    this.moved.min = today;
    const open = ctx.goals.filter((g) => !g.goal.done);
    const built = ctx.goals.filter((g) => g.goal.done).sort((a, b) => (b.goal.doneOn ?? '').localeCompare(a.goal.doneOn ?? ''));
    this.empty.hidden = open.length > 0;
    this.form.hidden = open.length > 0 && !this.isAdding;
    this.many.hidden = open.length < GOALS_AT_ONCE;
    this.many.textContent = t(`Открытых целей уже ${open.length}`, `${open.length} goals are already open`);
    this.opener.hidden = open.length === 0;
    this.opener.setAttribute('aria-expanded', String(!this.form.hidden));
    this.list.replaceChildren(...open.map((g) => this.site(ctx, g)));
    this.built.replaceChildren(...(built.length ? this.builtList(ctx, built) : []));
  }

  private site(ctx: DashContext, progress: GoalProgress): HTMLElement {
    const { goal, work, stage } = progress;
    const { today } = ctx.state;
    const skill = ctx.skills.find((s) => s.id === goal.skill);
    const isLate = goal.due !== null && goal.due < today;
    const next = nextStage(progress);
    const quests = ctx.state.quests.filter((q) => !q.done && q.goal === goal.id).sort(byUrgency).slice(0, WORK_SHOWN);
    return el('article', { class: 'lx-goal', style: `--skill:${skill?.color ?? NO_SKILL}` },
      goalPicture(stage, skill?.color ?? NO_SKILL),
      el('div', { class: 'lx-goal-head' },
        el('h4', { class: 'lx-goal-name', tabindex: '-1', 'data-key': goalKey(goal.id) }, goal.text),
        el('p', { class: 'lx-goal-meta' }, [skill?.name, goal.due && !isLate && t(`до ${formatDay(goal.due)}`, `by ${formatDay(goal.due)}`)].filter(Boolean).join(' · ')),
        next && progress.effort > 0 && el('span', { class: 'lx-meter', title: t(`${nextParts()[stage as 0 | 1 | 2]} ещё ${next.need - next.into} ${plural(next.need - next.into, 'очко', 'очка', 'очков')}`, `${nextParts()[stage as 0 | 1 | 2]}: ${next.need - next.into} more points`) },
          el('span', { style: `width:${(next.into / next.need) * 100}%` }))),
      el('div', { class: 'lx-goal-body' },
        stepList({
          goal, actions: this.actions,
          form: this.mode?.kind === 'step' && this.mode.id === goal.id ? this.stepForm : null,
          open: () => this.setMode({ kind: 'step', id: goal.id }, 'goal-step'),
          run: (action) => void this.attempt(action),
        }),
        ...(work.length ? [el('h4', {}, t('Сделано', 'Done so far')), el('ul', {}, ...work.slice(0, WORK_SHOWN).map((w) => el('li', {}, workRow(ctx, w))))] : []),
        ...(quests.length
          ? [el('h4', {}, t('Дальше', 'Next')), el('ul', {}, ...quests.map((q) => el('li', { class: 'lx-goal-row' }, el('span', {}, q.due ? formatDay(q.due) : t('без срока', 'no date')), el('span', {}, q.text))))]
          : [])),
      this.footOf(goal, isLate, today));
  }

  private footOf(goal: Goal, isLate: boolean, today: string): HTMLElement {
    const kind = this.mode?.id === goal.id ? this.mode.kind : null;
    if (kind === 'finish' && openSteps(goal) === 0) return this.confirm(goal);
    return kind === 'move' ? this.mover(goal) : this.controls(goal, isLate, today);
  }

  private controls(goal: Goal, isLate: boolean, today: string): HTMLElement {
    const move = (): void => {
      this.moved.value = goal.due && !isLate ? goal.due : monthsBack(today, -1);
      this.setMode({ kind: 'move', id: goal.id }, 'goal-moved');
    };
    const left = openSteps(goal);
    return el('div', { class: 'lx-goal-foot' },
      el('button', { type: 'button', class: 'lx-small', 'data-key': `goal-finish-${goal.id}`, disabled: left > 0, onclick: () => this.setMode({ kind: 'finish', id: goal.id }, `goal-yes-${goal.id}`) }, t('Закрыть и получить титул', 'Finish and get a title')),
      left > 0 && el('span', { class: 'lx-hint' }, t(`ещё ${left} ${plural(left, 'условие', 'условия', 'условий')}`, `${left} ${left === 1 ? 'condition' : 'conditions'} left`)),
      isLate && el('span', { class: 'lx-hint' }, t(`срок был ${formatDay(goal.due!)}`, `was due ${formatDay(goal.due!)}`)),
      el('button', { type: 'button', class: 'lx-link', 'data-key': `goal-move-${goal.id}`, onclick: move }, isLate ? t('Новый срок', 'New deadline') : goal.due ? t('Изменить срок', 'Change deadline') : t('Поставить срок', 'Set deadline')));
  }

  /** A second step, because a goal should not be closed by accident. The same click asks Claude for the title. */
  private confirm(goal: Goal): HTMLElement {
    return el('div', { class: 'lx-goal-foot' },
      el('span', {}, t('Цель точно достигнута?', 'Is the goal really reached?')),
      el('button', { type: 'button', class: 'lx-small is-solid', 'data-key': `goal-yes-${goal.id}`, onclick: () => void this.close(goal) }, t('Да', 'Yes')),
      el('button', { type: 'button', class: 'lx-link', 'data-key': `goal-no-${goal.id}`, onclick: () => this.setMode(null, `goal-finish-${goal.id}`) }, t('Ещё нет', 'Not yet')));
  }

  private async close(goal: Goal): Promise<void> {
    await this.run(() => this.actions.finish(goal), goalKey(goal.id));
    if (!this.note.textContent) this.actions.name(goal);
  }

  private mover(goal: Goal): HTMLElement {
    const back = `goal-move-${goal.id}`;
    const move = (due: string | null) => (): void => void this.run(() => this.actions.move(goal, due), back);
    return el('div', { class: 'lx-goal-foot lx-quest-form' }, this.moved,
      el('button', { type: 'button', class: 'lx-small is-solid', 'data-key': `goal-save-${goal.id}`, onclick: () => move(this.moved.value || null)() }, t('Сохранить', 'Save')),
      goal.due && el('button', { type: 'button', class: 'lx-link', 'data-key': `goal-free-${goal.id}`, onclick: move(null) }, t('Без срока', 'No deadline')),
      el('button', { type: 'button', class: 'lx-link', 'data-key': `goal-stay-${goal.id}`, onclick: () => this.setMode(null, back) }, t('Отмена', 'Cancel')));
  }

  private builtList(ctx: DashContext, built: readonly GoalProgress[]): HTMLElement[] {
    const rest = built.length - BUILT_SHOWN;
    return [el('h4', {}, t('Достигнуто', 'Reached'), el('span', {}, String(built.length))),
      el('ul', {}, ...built.slice(0, BUILT_SHOWN).map(({ goal, stage }) => el('li', {},
        goalPicture(stage, goal.skill ? ctx.colorOf(goal.skill) : colorAt(0)),
        el('span', { class: 'lx-goal-name', tabindex: '-1', 'data-key': goalKey(goal.id) }, goal.title && el('b', { class: 'lx-earned' }, goal.title), goal.text, goal.doneOn && el('small', {}, t(`с ${formatDay(goal.doneOn)}`, `on ${formatDay(goal.doneOn)}`))),
        el('span', { class: 'lx-goals-links' }, ...this.titleLinks(ctx, goal),
        el('button', { type: 'button', class: 'lx-link', 'data-key': `goal-reopen-${goal.id}`, 'aria-label': t(`Вернуть в стройку: ${goal.text}`, `Reopen: ${goal.text}`), onclick: () => void this.run(() => this.actions.reopen(goal), goalKey(goal.id)) }, t('Вернуть', 'Reopen')))))),
      ...(rest > 0 ? [el('p', { class: 'lx-hint' }, t(`И ещё ${rest} в файле`, `${rest} more in the file`))] : [])];
  }

  /** Claude is asked only here, by a click. */
  private titleLinks(ctx: DashContext, goal: Goal): (HTMLElement | false)[] {
    const { busy } = ctx.state.reader;
    const isNaming = busy === `${TITLE_JOB}${goal.id}`;
    const isShown = shownTitle(ctx.state.goals, ctx.state.title)?.id === goal.id;
    const isChoice = earnedTitles(ctx.state.goals).length > 1;
    return [
      isChoice && goal.title !== null && (isShown
        ? el('span', { class: 'lx-hint' }, t('у уровня', 'shown by your level'))
        : el('button', { type: 'button', class: 'lx-link', 'data-key': `title-show-${goal.id}`, 'aria-label': t(`Показывать у уровня: ${goal.title}`, `Show by your level: ${goal.title}`), onclick: () => this.actions.show(goal) }, t('Показать у уровня', 'Show by your level'))),
      el('button', {
        type: 'button', class: goal.title ? 'lx-link' : 'lx-small is-solid', 'data-key': `title-ask-${goal.id}`, disabled: busy !== null, onclick: () => this.actions.name(goal),
      }, isNaming ? t('Claude думает…', 'Claude is thinking…') : goal.title ? t('Другой титул', 'Another title') : t('Получить титул', 'Get a title')),
    ];
  }

  private toggleForm(): void {
    this.isAdding = !this.isAdding;
    this.redraw();
    this.focus(this.isAdding ? 'goal-text' : 'goal-new');
  }

  private setMode(mode: Mode | null, focus: string): void {
    this.mode = mode;
    this.note.textContent = '';
    this.redraw();
    this.focus(focus);
  }

  private focus(key: string): void { this.root.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true }); }

  private async add(): Promise<void> {
    await this.run(async () => {
      await this.actions.add(this.input.value, this.skill.value || null, this.due.value || null);
      this.input.value = '';
      this.due.value = '';
      this.isAdding = false;
    }, 'goal-new');
    // A fresh goal is asked at once how its end will look.
    const added = this.goals.at(-1);
    if (!this.note.textContent && added) this.setMode({ kind: 'step', id: added.id }, 'goal-step');
  }

  private async addStep(): Promise<void> {
    const goal = this.goals.find((g) => g.id === this.mode?.id);
    if (!goal) return;
    await this.attempt(async () => {
      await this.actions.addStep(goal, this.step.value);
      this.step.value = '';
    });
  }

  /** Unlike `run`, keeps what is open. */
  private async attempt(action: () => Promise<void>): Promise<void> {
    try { await action(); this.note.textContent = ''; } catch (error) { this.note.textContent = error instanceof Error ? error.message : String(error); }
  }

  private async run(action: () => Promise<void>, focus: string): Promise<void> {
    try {
      await action();
      this.setMode(null, focus);
    } catch (error) { this.note.textContent = error instanceof Error ? error.message : String(error); }
  }
}

/** A deed leads to its words in the diary, a quest is only named. */
function workRow(ctx: DashContext, { kind, date, text, quote }: GoalWork): HTMLElement {
  const cells = [el('span', {}, formatDay(date)), el('span', {}, text, kind === 'quest' && el('small', {}, t('квест', 'quest')))];
  return kind === 'deed'
    ? el('button', { type: 'button', class: 'lx-goal-row is-link', title: t('Открыть запись', 'Open entry'), onclick: () => ctx.openDay(date, quote ?? '') }, ...cells)
    : el('div', { class: 'lx-goal-row' }, ...cells);
}
