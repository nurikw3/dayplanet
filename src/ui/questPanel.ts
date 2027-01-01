import { formatDay } from '../core/dates';
import type { Goal, LifeState, Quest } from '../core/types';
import { byUrgency, isRestingToday } from '../core/quests';
import { habitKey, type Habit } from '../core/streaks';
import { STAKE_CHOICES, canStake, stakeOutcome } from '../core/stakes';
import { questXp } from '../core/xp';
import { daysText, el } from './dom';
import { removeButton } from './removeButton';
import { t } from '../i18n';

export interface QuestActions {
  add(input: string, skill: string | null, goal?: string | null): Promise<void>;
  toggle(quest: Quest): Promise<void>;
  stake(quest: Quest, amount: number): Promise<void>;
  attach(quest: Quest, goal: string | null): Promise<void>;
  /** Takes the quest out of its note and offers to put it back. */
  remove(quest: Quest): Promise<void>;
  openFile(): void;
}

/** Survives a change of the line, so the focus finds the quest again. */
const goalKeyOf = (quest: Quest): string => `quest-goal|${quest.path}|${quest.text}`;

/** A record is worth a word only after a few days. */
const WORTHY_BEST = 3;
function streakText({ days, best, isPaused }: Habit): string | null {
  const record = best > days && best >= WORTHY_BEST && t(`рекорд ${daysText(best)}`, `best ${daysText(best)}`);
  return [days > 0 && t(`стрик ${daysText(days)}`, `streak ${daysText(days)}`), days > 0 && isPaused && t('вчерашний пропуск его не сбросил', 'yesterday\'s miss did not reset it'), record].filter(Boolean).join(' · ') || null;
}

function groupQuests(quests: readonly Quest[], today: string): [string, Quest[]][] {
  const open = quests.filter((q) => !q.done).sort(byUrgency);
  const groups: [string, Quest[]][] = [
    [t('Ещё ждут', 'Still waiting'), open.filter((q) => q.due && q.due < today)],
    [t('Сегодня', 'Today'), open.filter((q) => q.due === today)],
    [t('Дальше', 'Next'), open.filter((q) => q.due && q.due > today)],
    [t('Без срока', 'No deadline'), open.filter((q) => !q.due)],
    [t('Закрыто сегодня', 'Done today'), quests.filter((q) => q.done && q.doneOn === today)],
  ];
  return groups.filter(([, items]) => items.length > 0);
}

/** The form lives as long as the panel, so a refresh never eats what is being typed. */
export class QuestPanel {
  private readonly input = el('input', { type: 'text', 'aria-label': t('Новый квест', 'New quest'), 'data-key': 'quest-text', placeholder: t('разобрать attention !! завтра', 'read the attention paper !! tomorrow'), enterkeyhint: 'done' });
  private readonly select = el('select', { 'aria-label': t('Навык', 'Skill') });
  /** Only there while some goal is open. */
  private readonly goal = el('select', { 'aria-label': t('Большая цель', 'Big goal'), onchange: () => this.followGoal() });
  private readonly list = el('div', { class: 'lx-quest-list' });
  private readonly note = el('p', { class: 'lx-note', role: 'status' });
  private skillKey = '';
  private goals: readonly Goal[] = [];
  /** Line of the quest whose stake is being chosen. */
  private betting: string | null = null;
  /** Line of the quest whose goal is being chosen. */
  private aiming: string | null = null;
  private habits: readonly Habit[] = [];
  private redraw = (): void => undefined;
  readonly root: HTMLElement;

  constructor(private readonly actions: QuestActions) {
    const form = el('form', { class: 'lx-quest-form', onsubmit: (e: Event) => { e.preventDefault(); void this.add(); } },
      this.input, this.select, this.goal, el('button', { type: 'submit', class: 'lx-small is-solid' }, t('Добавить', 'Add')));
    this.root = el('section', { class: 'lx-card lx-quests' },
      el('header', { class: 'lx-card-head' }, el('h3', {}, t('Квесты', 'Quests')),
        el('button', { type: 'button', class: 'lx-link', onclick: () => actions.openFile() }, t('Открыть файл', 'Open file'))),
      form,
      el('p', { class: 'lx-hint' }, t('Понимает: завтра, пт, 15.02, каждый день, ! и !! для важности, ставка 20', 'Understands: tomorrow, fri, 2/15, every day, ! and !! for priority, stake 20')),
      this.note, this.list);
  }

  update(state: LifeState, habits: readonly Habit[], colorOf: (id: string) => string): void {
    this.habits = habits;
    const key = state.skills.map((s) => `${s.id}${s.name}`).join();
    if (key !== this.skillKey) {
      this.skillKey = key;
      this.select.replaceChildren(...state.skills.map((s) => el('option', { value: s.id }, s.name)), el('option', { value: '' }, t('без навыка', 'no skill')));
    }
    this.updateGoals(state.goals.filter((g) => !g.done));
    this.redraw = () => this.update(state, habits, colorOf);
    const groups = groupQuests(state.quests, state.today);
    this.list.replaceChildren(...(groups.length
      ? groups.map(([title, quests]) => el('div', { class: 'lx-quest-group' },
        el('h4', {}, title, el('span', {}, String(quests.length))), ...quests.map((q) => this.row(q, state, colorOf))))
      : [el('p', { class: 'lx-empty' }, t('Квестов нет. Добавь один маленький на сегодня.', 'No quests. Add a small one for today.'))]));
  }

  private row(quest: Quest, state: LifeState, colorOf: (id: string) => string): HTMLElement {
    const skill = state.skills.find((s) => s.id === quest.skill);
    const isResting = isRestingToday(quest, state.quests, state.today);
    const outcome = stakeOutcome(quest, state.today);
    const stakeNote = { none: null, open: t(`ставка ${quest.stake} XP`, `stake ${quest.stake} XP`), won: t('ставка сыграла', 'stake won'), lost: t(`ставка сгорела, −${quest.stake} XP`, `stake lost, −${quest.stake} XP`) }[outcome];
    const prize = questXp(quest) + (outcome === 'open' || outcome === 'won' ? quest.stake : 0);
    const meta = [skill?.name, stakeNote, isResting && t('сегодня сделано', 'done for today'), quest.due && quest.due !== state.today && !quest.done && formatDay(quest.due), quest.repeat && (quest.repeat === 'day' ? t('каждый день', 'every day') : t('каждую неделю', 'every week'))];
    const habit = !quest.done && quest.repeat === 'day' && this.habits.find((h) => h.key === habitKey(quest));
    const streak = habit && streakText(habit);
    return el('label', { class: quest.done ? 'lx-quest is-done' : isResting ? 'lx-quest is-resting' : 'lx-quest', style: skill && `--skill:${colorOf(skill.id)}` },
      el('input', { type: 'checkbox', checked: quest.done, disabled: isResting, onchange: () => void this.run(() => this.actions.toggle(quest)) }),
      el('span', { class: 'lx-quest-text' }, quest.priority > 0 && el('b', { class: 'lx-prio', title: t('Важность', 'Priority') }, '!'.repeat(quest.priority)), quest.text,
        el('small', {}, meta.filter(Boolean).join(' · ')),
        streak && el('small', { class: 'lx-quest-streak' }, streak),
        canStake(quest, state.today) && this.stakeControl(quest),
        this.goalControl(quest, state.goals)),
      quest.skill && el('span', { class: 'lx-quest-xp' }, `+${prize}`, outcome === 'open' && el('small', {}, t(`или −${quest.stake}`, `or −${quest.stake}`))),
      removeButton(quest, () => void this.run(() => this.actions.remove(quest))));
  }

  /** First a quiet link, then the amounts: a stake cannot be taken back, so it takes two clicks. */
  private stakeControl(quest: Quest): HTMLElement {
    const choose = (raw: string | null) => (e: Event): void => { e.preventDefault(); this.betting = raw; this.redraw(); };
    if (this.betting !== quest.raw) return el('button', { type: 'button', class: 'lx-link lx-stake-open', onclick: choose(quest.raw) }, t('поставить XP', 'stake XP'));
    const place = (amount: number) => (e: Event): void => {
      e.preventDefault();
      void this.run(async () => { await this.actions.stake(quest, amount); this.betting = null; });
    };
    return el('span', { class: 'lx-stake' },
      ...STAKE_CHOICES.map((amount) => el('button', { type: 'button', class: 'lx-small', onclick: place(amount) }, `${amount} XP`)),
      el('button', { type: 'button', class: 'lx-link', onclick: choose(null) }, t('отмена', 'cancel')),
      el('span', { class: 'lx-hint' }, t(`Успеешь до конца ${formatDay(quest.due!)}: ставка вернётся вдвое. Нет: сгорит.`, `Make it by the end of ${formatDay(quest.due!)} and the stake comes back double. Miss it and it burns.`)));
  }

  /** The link names the goal, so it is also the only place where the row says whose step it is. */
  private goalControl(quest: Quest, goals: readonly Goal[]): HTMLElement | null {
    const own = goals.find((g) => g.id === quest.goal);
    if (!own && !this.goals.length) return null;
    const key = goalKeyOf(quest);
    const choose = (raw: string | null) => (e: Event): void => {
      e.preventDefault();
      this.aiming = raw;
      this.redraw();
      this.list.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
    };
    if (this.aiming !== quest.raw) {
      return el('button', { type: 'button', class: 'lx-link lx-quest-goal', 'data-key': key, 'aria-label': own && t(`Цель: ${own.text}. Изменить`, `Goal: ${own.text}. Change`), onclick: choose(quest.raw) }, own ? t(`цель: ${own.text}`, `goal: ${own.text}`) : t('к цели', 'link to goal'));
    }
    const attach = (goal: string | null) => (e: Event): void => {
      e.preventDefault();
      // The pressed button is about to vanish: it hands the focus to the link that opened the choice.
      (e.currentTarget as HTMLElement).dataset.key = key;
      this.aiming = null;
      if (goal === (own?.id ?? null)) this.redraw();
      else void this.run(() => this.actions.attach(quest, goal));
    };
    const options = [...this.goals.filter((g) => g.id !== own?.id), ...(own ? [own] : [])];
    return el('span', { class: 'lx-stake', role: 'group', 'aria-label': t(`Цель для «${quest.text}»`, `Goal for "${quest.text}"`) },
      ...options.map((g, i) => el('button', { type: 'button', class: 'lx-small', 'data-key': i === 0 && key, 'aria-pressed': String(g === own), onclick: attach(g.id) }, g.text)),
      own && el('button', { type: 'button', class: 'lx-link', onclick: attach(null) }, t('без цели', 'no goal')),
      el('button', { type: 'button', class: 'lx-link', onclick: choose(null) }, t('отмена', 'cancel')));
  }

  private updateGoals(goals: readonly Goal[]): void {
    const keyOf = (list: readonly Goal[]): string => list.map((g) => `${g.id}|${g.text}`).join();
    const isChanged = keyOf(goals) !== keyOf(this.goals);
    this.goals = goals;
    this.goal.hidden = goals.length === 0;
    if (!isChanged) return;
    const chosen = this.goal.value;
    this.goal.replaceChildren(el('option', { value: '' }, t('без цели', 'no goal')), ...goals.map((g) => el('option', { value: g.id }, t(`цель: ${g.text}`, `goal: ${g.text}`))));
    this.goal.value = goals.some((g) => g.id === chosen) ? chosen : '';
  }

  /** A step usually trains the skill of its goal. It can still be changed afterwards. */
  private followGoal(): void {
    const skill = this.goals.find((g) => g.id === this.goal.value)?.skill;
    if (skill) this.select.value = skill;
  }

  private async add(): Promise<void> {
    await this.run(async () => {
      await this.actions.add(this.input.value, this.select.value || null, this.goal.value || null);
      this.input.value = '';
    });
  }

  private async run(action: () => Promise<void>): Promise<void> {
    try { await action(); this.note.textContent = ''; } catch (error) { this.note.textContent = error instanceof Error ? error.message : String(error); }
  }
}
