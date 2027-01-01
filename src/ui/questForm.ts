import { addDays, isDate, weekday } from '../core/dates';
import { nearestWeekday, readQuickQuest, type NewQuest } from '../core/quests';
import { MAX_SKILLS } from '../core/skills';
import { stakeOutcome } from '../core/stakes';
import type { Goal, Quest, Repeat, Skill } from '../core/types';
import { questXp } from '../core/xp';
import { el } from './dom';
import { t } from '../i18n';

export interface QuestFormData {
  readonly today: string;
  readonly skills: readonly Skill[];
  readonly goals: readonly Goal[];
  readonly colorOf: (id: string) => string;
}

interface QuestFormOptions {
  /** Start of every `data-key`, so the focus stays in this form. */
  readonly name: string;
  /** The quest being changed. Without it the form adds a new one. */
  readonly quest?: Quest;
  readonly onSave: (quest: NewQuest) => Promise<void>;
  readonly onCancel?: () => void;
  /** Returns the tag of the new skill. */
  readonly onNewSkill: (name: string, hint: string) => Promise<string>;
}

type Picks = Partial<Omit<NewQuest, 'text' | 'stake'>>;
type Option = readonly [id: string, label: string, isOn: boolean, pick: Picks, color?: string];

const WEEK = (): readonly string[] => [t('пн', 'Mon'), t('вт', 'Tue'), t('ср', 'Wed'), t('чт', 'Thu'), t('пт', 'Fri'), t('сб', 'Sat'), t('вс', 'Sun')];
const PRIORITIES = [0, 1, 2] as const;

/**
 * One form for a new quest and for a change. In a new one the words «завтра» or «каждую пятницу» light up the same
 * buttons that can be pressed by hand, and a pressed button wins over a word.
 */
export class QuestForm {
  private readonly input: HTMLInputElement;
  private readonly date: HTMLInputElement;
  private readonly options = el('div', { class: 'lx-pick-rows' });
  private readonly note = el('p', { class: 'lx-note', role: 'alert' });
  private readonly skillName: HTMLInputElement;
  private readonly skillHint: HTMLInputElement;
  private picks: Picks = {};
  private isNamingSkill = false;
  private data: QuestFormData | null = null;
  readonly root: HTMLFormElement;

  constructor(private readonly config: QuestFormOptions) {
    const { name, quest } = config;
    const field = (key: string, label: string, placeholder: string): HTMLInputElement =>
      el('input', { type: 'text', 'aria-label': label, 'data-key': `${name}-${key}`, placeholder, autocomplete: 'off', enterkeyhint: 'done' });
    this.input = field('text', quest ? t('Название', 'Name') : t('Новый квест', 'New quest'), t('помыться каждую пятницу', 'tidy up every friday'));
    this.input.value = quest?.text ?? '';
    this.input.addEventListener('input', () => this.draw());
    this.date = el('input', { type: 'date', 'aria-label': t('Дата', 'Date'), 'data-key': `${name}-date`, min: '2000-01-01', onchange: () => {
      if (isDate(this.date.value) && this.date.value >= this.date.min) this.pick({ due: this.date.value });
    } });
    this.skillName = field('skill-name', t('Название навыка', 'Name of the skill'), t('название', 'name'));
    this.skillHint = field('skill-hint', t('Что засчитывать в навык', 'What counts as this skill'), t('что сюда относится', 'what belongs here'));
    for (const typed of [this.skillName, this.skillHint]) typed.addEventListener('keydown', (e) => this.onSkillKey(e));
    this.root = el('form', { class: quest ? 'lx-quest-form lx-quest-edit' : 'lx-quest-form', onsubmit: (e: Event) => { e.preventDefault(); void this.save(); } },
      this.input, !quest && el('button', { type: 'submit', class: 'lx-small is-solid', 'data-key': `${name}-save` }, t('Добавить', 'Add')),
      this.options, this.note,
      quest && el('div', { class: 'lx-quest-edit-foot' },
        el('button', { type: 'submit', class: 'lx-small is-solid', 'data-key': `${name}-save` }, t('Сохранить', 'Save')),
        el('button', { type: 'button', class: 'lx-link', 'data-key': `${name}-cancel`, onclick: () => config.onCancel?.() }, t('Отмена', 'Cancel'))));
    this.root.addEventListener('keydown', (e) => { if (e.key === 'Escape' && config.onCancel) { e.stopPropagation(); config.onCancel(); } });
  }

  update(data: QuestFormData): void { this.data = data; this.draw(); }

  focus(): void { this.input.focus(); this.input.setSelectionRange(this.input.value.length, this.input.value.length); }

  /** What would be saved now. */
  private quest(): NewQuest {
    const { quest } = this.config;
    const { today, skills } = this.data!;
    if (quest) return { ...quest, ...this.picks, text: this.input.value };
    return { ...readQuickQuest(this.input.value, today, skills.map((s) => s.id), null), ...this.picks };
  }

  private pick(picks: Picks): void { this.picks = { ...this.picks, ...picks }; this.note.textContent = ''; this.draw(); }

  private draw(): void {
    if (!this.data) return;
    const { name, quest } = this.config;
    // An empty new quest has nothing to choose for.
    this.options.hidden = !quest && !this.input.value.trim() && !this.isNamingSkill;
    if (this.options.hidden) return;
    const now = this.quest();
    const isStaked = quest !== undefined && stakeOutcome(quest, this.data.today) !== 'none';
    const focused = this.options.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : undefined;
    this.options.replaceChildren(...[
      !isStaked && this.skillRow(now), !isStaked && !quest?.done && this.whenRow(now), this.priorityRow(now), this.goalRow(now),
    ].filter((row): row is HTMLElement => Boolean(row)));
    if (focused?.startsWith(name)) this.options.querySelector<HTMLElement>(`[data-key="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  }

  private row(label: string, options: readonly Option[], ...rest: (HTMLElement | false)[]): HTMLElement {
    return el('div', { class: 'lx-pick', role: 'group', 'aria-label': label }, el('span', { class: 'lx-pick-name', 'aria-hidden': 'true' }, label),
      el('div', { class: 'lx-pick-options' }, ...options.map(([id, text, isOn, picks, color]) =>
        el('button', { type: 'button', 'data-key': `${this.config.name}-${id}`, 'aria-pressed': String(isOn), class: color && 'has-color', style: color && `--skill:${color}`, onclick: () => this.pick(picks) }, text)), ...rest));
  }

  private skillRow({ skill }: NewQuest): HTMLElement {
    const { skills, colorOf } = this.data!;
    const { name } = this.config;
    const isFull = skills.length >= MAX_SKILLS;
    return this.row(t('Навык', 'Skill'), [
      ...skills.map((s): Option => [`skill-${s.id}`, s.name, s.id === skill, { skill: s.id }, colorOf(s.id)]),
      ['skill-', t('без навыка', 'no skill'), skill === null, { skill: null }],
    ],
    !isFull && !this.isNamingSkill && el('button', { type: 'button', class: 'lx-link', 'data-key': `${name}-skill-new`, onclick: () => { this.isNamingSkill = true; this.draw(); this.skillName.focus(); } }, t('новый навык', 'new skill')),
    this.isNamingSkill && el('div', { class: 'lx-pick-skill' }, this.skillName, this.skillHint,
      el('button', { type: 'button', class: 'lx-small', 'data-key': `${name}-skill-add`, onclick: () => void this.addSkill() }, t('Создать', 'Create')),
      el('button', { type: 'button', class: 'lx-link', 'data-key': `${name}-skill-cancel`, onclick: () => this.closeSkill() }, t('Отмена', 'Cancel'))),
    skill === null && !this.isNamingSkill && el('small', { class: 'lx-pick-hint' }, t('XP идут в навык: без него их не будет', 'XP go to a skill: without one there are none')));
  }

  private whenRow({ due, repeat }: NewQuest): HTMLElement {
    const { today } = this.data!;
    const own = this.config.quest;
    const start = (next: Repeat): string => (own?.repeat === next && own.due ? own.due : today);
    const tomorrow = addDays(today, 1);
    const once = repeat === null;
    this.date.value = due ?? '';
    this.date.classList.toggle('is-on', once && due !== null && due !== today && due !== tomorrow);
    const day = due ? weekday(due) : -1;
    return this.row(t('Когда', 'When'), [
      ['today', t('сегодня', 'today'), once && due === today, { repeat: null, due: today }],
      ['tomorrow', t('завтра', 'tomorrow'), once && due === tomorrow, { repeat: null, due: tomorrow }],
      ['no-date', t('без срока', 'no date'), once && due === null, { repeat: null, due: null }],
      ['daily', t('каждый день', 'every day'), repeat === 'day', { repeat: 'day', due: start('day') }],
      ['weekly', t('каждую неделю', 'every week'), repeat === 'week', { repeat: 'week', due: repeat === 'week' ? due : start('week') }],
    ], once && this.date, repeat === 'week' && el('div', { class: 'lx-pick-week', role: 'group', 'aria-label': t('День недели', 'Day of the week') }, ...WEEK().map((name, i) =>
      el('button', { type: 'button', 'data-key': `${this.config.name}-week-${i}`, 'aria-pressed': String(i === day), onclick: () => i !== day && this.pick({ due: nearestWeekday(i, today, true) }) }, name))));
  }

  private priorityRow({ priority, skill }: NewQuest): HTMLElement {
    const names = [t('обычная', 'normal'), '!', '!!'];
    return this.row(t('Важность', 'Priority'), PRIORITIES.map((p): Option =>
      [`priority-${p}`, skill ? `${names[p]} +${questXp({ priority: p, skill })} XP` : names[p]!, p === priority, { priority: p }]));
  }

  private goalRow({ goal }: NewQuest): HTMLElement | null {
    const { goals, skills } = this.data!;
    if (!goals.length) return null;
    // A step usually trains the skill of its goal. It can still be changed afterwards.
    const skillOf = (g: Goal): Picks => (this.config.quest || !skills.some((s) => s.id === g.skill) ? {} : { skill: g.skill });
    return this.row(t('Цель', 'Goal'), [
      ...goals.map((g): Option => [`goal-${g.id}`, g.text, g.id === goal, { goal: g.id, ...skillOf(g) }]),
      ['goal-', t('без цели', 'no goal'), !goals.some((g) => g.id === goal), { goal: null }],
    ]);
  }

  private onSkillKey(e: KeyboardEvent): void {
    if (e.key === 'Enter') { e.preventDefault(); void this.addSkill(); }
    if (e.key === 'Escape') { e.stopPropagation(); this.closeSkill(); }
  }

  private closeSkill(): void {
    this.isNamingSkill = false;
    this.skillName.value = '';
    this.skillHint.value = '';
    this.draw();
    this.options.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
  }

  private async addSkill(): Promise<void> {
    await this.run(async () => {
      const skill = await this.config.onNewSkill(this.skillName.value, this.skillHint.value);
      this.picks = { ...this.picks, skill };
      this.closeSkill();
    });
  }

  private async save(): Promise<void> {
    await this.run(async () => {
      await this.config.onSave(this.quest());
      if (this.config.quest) return;
      this.input.value = '';
      this.picks = {};
      this.draw();
    });
  }

  private async run(action: () => Promise<void>): Promise<void> {
    try { await action(); this.note.textContent = ''; } catch (error) { this.note.textContent = error instanceof Error ? error.message : String(error); }
  }
}
