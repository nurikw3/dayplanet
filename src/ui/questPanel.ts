import { formatDay } from '../core/dates';
import type { LifeState, Quest } from '../core/types';
import { byUrgency, isRestingToday, repeatText, type NewQuest } from '../core/quests';
import { habitKey, type Habit } from '../core/streaks';
import { STAKE_CHOICES, canStake, stakeOutcome } from '../core/stakes';
import { questXp } from '../core/xp';
import { daysText, el } from './dom';
import { QuestForm } from './questForm';
import { removeButton } from './removeButton';
import { t } from '../i18n';

export interface QuestActions {
  /** From a line of text, as Claude suggests it. */
  add(input: string, skill: string | null): Promise<void>;
  create(quest: NewQuest): Promise<void>;
  edit(quest: Quest, next: NewQuest): Promise<void>;
  /** Returns the tag of the new skill. */
  addSkill(name: string, hint: string): Promise<string>;
  toggle(quest: Quest): Promise<void>;
  stake(quest: Quest, amount: number): Promise<void>;
  /** Takes the quest out of its note and offers to put it back. */
  remove(quest: Quest): Promise<void>;
  openFile(): void;
}

/** Survives a change of the line, so the focus finds the quest again. */
const editKeyOf = (quest: Quest): string => `quest-edit|${quest.path}|${quest.text}`;
const isSameLine = (a: Quest, b: Quest): boolean => a.path === b.path && a.raw === b.raw;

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

/** The forms live as long as the panel, so a refresh never eats what is being typed. */
export class QuestPanel {
  private readonly form: QuestForm;
  private readonly list = el('div', { class: 'lx-quest-list' });
  private readonly note = el('p', { class: 'lx-note', role: 'status' });
  private editor: { readonly quest: Quest; readonly form: QuestForm } | null = null;
  /** Line of the quest whose stake is being chosen. */
  private betting: string | null = null;
  private habits: readonly Habit[] = [];
  private redraw = (): void => undefined;
  readonly root: HTMLElement;

  constructor(private readonly actions: QuestActions) {
    this.form = new QuestForm({ name: 'quest', onSave: (quest) => actions.create(quest), onNewSkill: (name, hint) => actions.addSkill(name, hint) });
    this.root = el('section', { class: 'lx-card lx-quests' },
      el('header', { class: 'lx-card-head' }, el('h3', {}, t('Квесты', 'Quests')),
        el('button', { type: 'button', class: 'lx-link', onclick: () => actions.openFile() }, t('Открыть файл', 'Open file'))),
      this.form.root, this.note, this.list);
  }

  update(state: LifeState, habits: readonly Habit[], colorOf: (id: string) => string): void {
    this.habits = habits;
    const data = { today: state.today, skills: state.skills, goals: state.goals.filter((g) => !g.done), colorOf };
    this.form.update(data);
    const { editor } = this;
    if (editor && !state.quests.some((q) => isSameLine(q, editor.quest))) this.editor = null;
    this.editor?.form.update(data);
    this.redraw = () => this.update(state, habits, colorOf);
    const groups = groupQuests(state.quests, state.today);
    this.list.replaceChildren(...(groups.length
      ? groups.map(([title, quests]) => el('div', { class: 'lx-quest-group' },
        el('h4', {}, title, el('span', {}, String(quests.length))), ...quests.map((q) => this.row(q, state, colorOf))))
      : [el('p', { class: 'lx-empty' }, t('Квестов пока нет.', 'No quests yet.'))]));
  }

  /** Opens the form in place of the quest. */
  edit(quest: Quest): void {
    const close = (): void => { this.editor = null; this.redraw(); this.focusOn(editKeyOf(quest)); };
    const form = new QuestForm({
      name: 'edit', quest, onCancel: close,
      onSave: async (next) => {
        await this.actions.edit(quest, next);
        close();
        this.focusOn(editKeyOf({ ...quest, text: next.text.trim() }));
      },
      onNewSkill: (name, hint) => this.actions.addSkill(name, hint),
    });
    this.editor = { quest, form };
    this.redraw();
    form.focus();
  }

  private focusOn(key: string): void { this.list.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true }); }

  private row(quest: Quest, state: LifeState, colorOf: (id: string) => string): HTMLElement {
    if (this.editor && isSameLine(quest, this.editor.quest)) return this.editor.form.root;
    const skill = state.skills.find((s) => s.id === quest.skill);
    const goal = state.goals.find((g) => g.id === quest.goal);
    const isResting = isRestingToday(quest, state.quests, state.today);
    const outcome = stakeOutcome(quest, state.today);
    const stakeNote = { none: null, open: t(`ставка ${quest.stake} XP`, `stake ${quest.stake} XP`), won: t('ставка сыграла', 'stake won'), lost: t(`ставка сгорела, −${quest.stake} XP`, `stake lost, −${quest.stake} XP`) }[outcome];
    const prize = questXp(quest) + (outcome === 'open' || outcome === 'won' ? quest.stake : 0);
    const meta = [skill?.name, stakeNote, isResting && t('сегодня сделано', 'done for today'), quest.due && quest.due !== state.today && !quest.done && formatDay(quest.due), quest.repeat && repeatText(quest), goal && t(`цель: ${goal.text}`, `goal: ${goal.text}`)];
    const habit = !quest.done && quest.repeat === 'day' && this.habits.find((h) => h.key === habitKey(quest));
    const streak = habit && streakText(habit);
    return el('label', { class: quest.done ? 'lx-quest is-done' : isResting ? 'lx-quest is-resting' : 'lx-quest', style: skill && `--skill:${colorOf(skill.id)}` },
      el('input', { type: 'checkbox', checked: quest.done, disabled: isResting, onchange: () => void this.run(() => this.actions.toggle(quest)) }),
      el('span', { class: 'lx-quest-text' }, quest.priority > 0 && el('b', { class: 'lx-prio', title: t('Важность', 'Priority') }, '!'.repeat(quest.priority)), quest.text,
        el('small', {}, meta.filter(Boolean).join(' · ')),
        streak && el('small', { class: 'lx-quest-streak' }, streak),
        el('span', { class: 'lx-quest-links' },
          el('button', { type: 'button', class: 'lx-link', 'data-key': editKeyOf(quest), 'aria-label': t(`Изменить квест «${quest.text}»`, `Change the quest "${quest.text}"`), onclick: (e: Event) => { e.preventDefault(); this.edit(quest); } }, t('изменить', 'change')),
          canStake(quest, state.today) && this.stakeControl(quest))),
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

  private async run(action: () => Promise<void>): Promise<void> {
    try { await action(); this.note.textContent = ''; } catch (error) { this.note.textContent = error instanceof Error ? error.message : String(error); }
  }
}
