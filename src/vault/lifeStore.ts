import { TFile, normalizePath, type App } from 'obsidian';
import { MIN_DAYS, chapterFromLlm, chapterFromNote, chapterToNote, daysOf, periodById } from '../core/chapters';
import { dateFromTitle, isDate, lifeDay } from '../core/dates';
import { deedsOf } from '../core/deeds';
import { appendAward, newAward, parseAwards, removeAward, restoreAward, type AwardInput } from '../core/awards';
import { appendGoal, finishGoal, goalProgress, moveGoal, newGoal, parseGoals, pinGoals, reopenGoal } from '../core/goals';
import { addStep, removeStep, setTitle, titleFromLlm, toggleStep } from '../core/goalSteps';
import { countedGains, hashText, lineOfQuote, rejectedGains, reviewFromLlm, reviewFromNote, reviewToNote, updateReviewNote } from '../core/journal';
import { findMisdated } from '../core/misdated';
import { appendQuest, checkQuest, diaryText, parseQuests, parseQuickQuest, removeQuest, restoreQuest, stakeQuest, toggleQuest, type NewQuest } from '../core/quests';
import { editQuest, type QuestChange } from '../core/questEdit';
import { checkStake } from '../core/stakes';
import { buildLedger, sumXp } from '../core/xp';
import type { Chapter, DayEntry, Goal, GoalStep, LifeState, OwnAward, Quest, Review, Skill } from '../core/types';
import { buildChapterPrompt, chapterSchema, chapterSystemPrompt } from '../llm/chapterPrompt';
import { askClaude } from '../llm/claudeCli';
import { buildPrompt, openGoals, reviewSchema, systemPrompt } from '../llm/prompt';
import { buildTitlePrompt, titleSchema, titleSystemPrompt } from '../llm/titlePrompt';
import type { LifeSettings } from '../settings';
import { t } from '../i18n';

interface Note { readonly path: string; readonly date: string; readonly text: string; readonly created: string }

const skillIds = (skills: readonly Skill[]): string[] => skills.map((s) => s.id);

function groupByDay(notes: readonly Note[], ids: readonly string[]): (DayEntry & { text: string })[] {
  const days = new Map<string, Note[]>();
  for (const note of notes) {
    const text = diaryText(note.text, ids);
    if (text) days.set(note.date, [...(days.get(note.date) ?? []), { ...note, text }]);
  }
  return [...days].map(([date, parts]) => {
    const text = parts.map((p) => p.text).join('\n\n');
    return { date, text, hash: hashText(text), path: parts[0]!.path };
  });
}

/** Reads the user's own notes; writes only reviews, chapters, the lists of quests, goals and awards, ticked checkboxes and the removal of a quest. */
export class LifeStore {
  constructor(private readonly app: App, private readonly settings: () => LifeSettings) {}

  /** Late at night it is still yesterday, unless there already is a note for the new date. */
  today(): string {
    const now = new Date();
    const calendarDay = lifeDay(now);
    return this.hasEntry(calendarDay) ? calendarDay : lifeDay(now, this.settings().dayStartHour);
  }
  hasEntry(day: string): boolean { return this.noteDays().includes(day); }
  /** Days that have a note, even an empty one. */
  noteDays(): string[] { return this.app.vault.getMarkdownFiles().map((f) => this.diaryDate(f.path)).filter((d): d is string => d !== null); }
  questsPath(): string { return this.ownPath(this.ownName('Квесты', 'Quests')); }
  goalsPath(): string { return this.ownPath(this.ownName('Цели', 'Goals')); }
  awardsPath(): string { return this.ownPath(this.ownName('Достижения', 'Awards')); }
  isOwn(path: string): boolean { return path.startsWith(`${this.settings().folder}/`); }
  concerns(path: string): boolean { return this.isOwn(path) || this.diaryDate(path) !== null; }

  async load(): Promise<Omit<LifeState, 'reader'>> {
    const { layout, streakLook, title, orbit, skills } = this.settings();
    const ids = skillIds(skills);
    const [notes, reviews, chapters, questList, goalList, awardList] = await Promise.all([
      this.notes(), this.reviews(), this.chapters(), this.read(this.questsPath()), this.read(this.goalsPath()), this.read(this.awardsPath()),
    ]);
    return {
      today: this.today(), layout, streakLook, title, skills, reviews, goals: parseGoals(goalList, ids), awards: parseAwards(awardList, ids), orbit, chapters,
      misdated: findMisdated(notes.map((n) => ({ name: n.path.slice(n.path.lastIndexOf('/') + 1, -3), date: n.date, created: n.created }))),
      entries: groupByDay(notes, ids).map(({ date, hash, path }) => ({ date, hash, path })),
      quests: [
        ...parseQuests(questList, ids, { path: this.questsPath(), date: null }),
        ...notes.flatMap((n) => parseQuests(n.text, ids, { path: n.path, date: n.date })),
      ],
    };
  }

  async reviewDay(date: string): Promise<Review> {
    const { skills, model, claudePath } = this.settings();
    const ids = skillIds(skills);
    const entry = groupByDay(await this.notes(), ids).find((d) => d.date === date);
    if (!entry) throw new Error(t('В этом дне пока нет текста', 'This day has no text yet'));
    await this.pinGoals();
    const state = { ...(await this.load()), reader: { busy: date, error: null } };
    const goals = openGoals(state.goals).map((g) => g.id);
    const counted = countedGains(state.reviews.find((r) => r.date === date), entry.text, skills);
    const raw = await askClaude({
      system: systemPrompt(state.goals), prompt: buildPrompt(state, date, entry.text, counted), schema: reviewSchema(ids, goals), model, binary: claudePath,
    });
    let review = reviewFromLlm(raw, date, entry.text, skills, [], [], goals);
    await this.edit(this.ownPath(this.reviewsName(), date), (old) => {
      // Reading takes minutes, and a deed may have been corrected meanwhile: the note as it is now decides.
      const previous = reviewFromNote(old);
      review = reviewFromLlm(raw, date, entry.text, skills, countedGains(previous, entry.text, skills), rejectedGains(previous, entry.text), goals);
      return reviewToNote(review, entry.path.replace(/\.md$/, ''));
    });
    return review;
  }

  /** The hash of the entry stays, so a corrected day does not become unread. */
  async editReview(date: string, change: (review: Review) => Review): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(this.ownPath(this.reviewsName(), date));
    if (!(file instanceof TFile)) throw new Error(t('Разбор этого дня удалён или переименован', 'The review of this day was deleted or renamed'));
    await this.pinGoals();
    await this.app.vault.process(file, (old) => updateReviewNote(old, change));
  }

  /** Reads the diary text of the whole period, whether or not its days have been reviewed. */
  async writeChapter(id: string): Promise<Chapter> {
    const { skills, model, claudePath } = this.settings();
    const period = periodById(id);
    if (!period) throw new Error(t('Не получилось понять, какой это период', 'Could not tell which period this is'));
    const state = await this.load();
    const days = daysOf(period, groupByDay(await this.notes(), skillIds(skills)), state.today);
    const least = MIN_DAYS[period.kind];
    if (days.length < least) throw new Error(t(`Для главы пока мало записей: дней нужно хотя бы ${least}`, `Too few entries for a chapter: it needs at least ${least} days`));
    const raw = await askClaude({
      system: chapterSystemPrompt(), prompt: buildChapterPrompt(state, period, days), schema: chapterSchema(days.map((d) => d.date)), model, binary: claudePath,
    });
    const chapter = chapterFromLlm(raw, period, days);
    await this.edit(this.ownPath(this.chaptersName(), id), () => chapterToNote(chapter));
    return chapter;
  }

  async addQuest(input: string, skill: string | null, goal: string | null = null): Promise<void> {
    await this.createQuest({ ...parseQuickQuest(input, this.today(), skillIds(this.settings().skills), skill), goal });
  }

  async createQuest(quest: NewQuest): Promise<void> {
    const { goal } = checkQuest(quest);
    if (quest.stake && quest.skill) await this.allowStake(quest.stake, quest.skill);
    if (goal) await this.pinGoals();
    await this.edit(this.questsPath(), (old) => appendQuest(old, quest));
  }

  async editQuest(quest: Quest, change: QuestChange): Promise<void> {
    if (change.goal) await this.pinGoals();
    await this.app.vault.process(this.questFile(quest), (old) => editQuest(old, quest, change, skillIds(this.settings().skills)));
  }

  async stakeQuest(quest: Quest, amount: number): Promise<void> {
    if (!quest.skill) throw new Error(t('Ставке нужен навык', 'A stake needs a skill'));
    await this.allowStake(amount, quest.skill);
    await this.app.vault.process(this.questFile(quest), (old) => stakeQuest(old, quest, amount));
  }

  async toggleQuest(quest: Quest): Promise<void> {
    await this.app.vault.process(this.questFile(quest), (old) => toggleQuest(old, quest, this.today()));
  }

  async removeQuest(quest: Quest): Promise<void> {
    await this.app.vault.process(this.questFile(quest), (old) => removeQuest(old, quest));
  }
  async restoreQuest(quest: Quest): Promise<void> {
    await this.app.vault.process(this.questFile(quest), (old) => restoreQuest(old, quest));
  }

  async openQuests(): Promise<void> { await this.openOwn(this.questsPath()); }
  async openGoals(): Promise<void> { await this.openOwn(this.goalsPath()); }

  async addGoal(text: string, skill: string | null, due: string | null): Promise<void> {
    const ids = skillIds(this.settings().skills);
    await this.edit(this.goalsPath(), (old) => appendGoal(old, newGoal(text, skill, due, this.today(), parseGoals(old, ids), ids)));
  }
  async finishGoal(goal: Goal): Promise<void> { await this.editGoal((old) => finishGoal(old, goal, this.today())); }
  async reopenGoal(goal: Goal): Promise<void> { await this.editGoal((old) => reopenGoal(old, goal)); }
  async moveGoal(goal: Goal, due: string | null): Promise<void> { await this.editGoal((old) => moveGoal(old, goal, due, this.today())); }

  async addStep(goal: Goal, text: string): Promise<void> { await this.editGoal((old) => addStep(old, goal, text)); }
  async toggleStep(step: GoalStep): Promise<void> { await this.editGoal((old) => toggleStep(old, step)); }
  async removeStep(step: GoalStep): Promise<void> { await this.editGoal((old) => removeStep(old, step)); }

  /** Returns the id of the new award. */
  async addAward(input: AwardInput): Promise<string> {
    const ids = skillIds(this.settings().skills);
    const award = newAward(input, this.today(), ids);
    let id = '';
    await this.edit(this.awardsPath(), (old) => {
      const next = appendAward(old, award);
      id = parseAwards(next, ids).at(-1)!.id;
      return next;
    });
    return id;
  }
  async removeAward(award: OwnAward): Promise<void> { await this.edit(this.awardsPath(), (old) => removeAward(old, award)); }
  async restoreAward(award: OwnAward): Promise<void> { await this.edit(this.awardsPath(), (old) => restoreAward(old, award)); }
  async openAwards(): Promise<void> { await this.openOwn(this.awardsPath()); }

  /** Claude gives a name to a goal that the user has already closed. */
  async nameGoal(id: string): Promise<void> {
    const { model, claudePath, skills } = this.settings();
    const { goals, reviews, quests } = await this.load();
    const goal = goals.find((g) => g.id === id && g.done);
    if (!goal) throw new Error(t('Титул дают, когда цель достигнута', 'A title is given once the goal is reached'));
    const work = goalProgress([goal], deedsOf(reviews, skills), quests)[0]!.work;
    const title = titleFromLlm(await askClaude({
      system: titleSystemPrompt(), prompt: buildTitlePrompt(goal, work, goals), schema: titleSchema(), model, binary: claudePath,
    }));
    await this.editGoal((old) => {
      // The file may have changed while Claude was thinking.
      const now = parseGoals(old, skillIds(skills)).find((g) => g.id === id);
      if (!now) throw new Error(t('Цель удалили, пока Claude придумывал титул', 'The goal was deleted while Claude was thinking'));
      return setTitle(old, now, title);
    });
  }

  /** Opens the diary at the quoted words. A day may have several notes, so the one with the quote wins. */
  async openDay(date: string, quote = ''): Promise<void> {
    const notes = (await this.notes()).filter((n) => n.date === date);
    const found = notes.map((n) => ({ path: n.path, line: lineOfQuote(n.text, quote) })).find((n) => n.line !== null);
    const path = found?.path ?? notes[0]?.path;
    if (!path) throw new Error(t('За этот день записи нет', 'There is no entry for this day'));
    await this.open(path, found?.line ?? null);
  }

  /** Goes to the tab that already shows the note instead of opening it twice. */
  private async open(path: string, line: number | null = null): Promise<void> {
    const { vault, workspace } = this.app;
    const file = vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) throw new Error(t('Заметка удалена или переименована', 'The note was deleted or renamed'));
    const shown = workspace.getLeavesOfType('markdown').find((leaf) => leaf.getViewState().state?.file === path);
    const leaf = shown ?? workspace.getLeaf('tab');
    await leaf.openFile(file, { active: true, ...(line === null ? {} : { eState: { line } }) });
    await workspace.revealLeaf(leaf);
  }

  private async openOwn(path: string): Promise<void> {
    await this.edit(path, (old) => old);
    await this.open(path);
  }

  private async editGoal(change: (old: string) => string): Promise<void> {
    const pin = (text: string): string => pinGoals(text, skillIds(this.settings().skills));
    await this.edit(this.goalsPath(), (old) => pin(change(old)));
  }
  /** Quests and deeds are about to point at a goal, so its id has to be in the file. */
  private async pinGoals(): Promise<void> {
    const old = await this.read(this.goalsPath());
    if (old && pinGoals(old, skillIds(this.settings().skills)) !== old) await this.editGoal((text) => text);
  }

  private questFile(quest: Quest): TFile {
    const file = this.app.vault.getAbstractFileByPath(quest.path);
    if (!(file instanceof TFile)) throw new Error(t('Заметка с этим квестом удалена или переименована', 'The note with this quest was deleted or renamed'));
    return file;
  }

  private async allowStake(amount: number, skillId: string): Promise<void> {
    const state = await this.load();
    const name = state.skills.find((s) => s.id === skillId)?.name ?? skillId;
    checkStake(amount, { name, xp: sumXp(buildLedger(state), skillId) }, state.quests, skillId, state.today);
  }

  private reviewsName(): string { return this.ownName('Разборы', 'Reviews'); }
  private chaptersName(): string { return this.ownName('Главы', 'Chapters'); }
  /** A file or a folder keeps the name it was created with, so a change of language never hides what is already written. */
  private ownName(ru: string, en: string): string {
    const [name, other] = t([ru, en], [en, ru]);
    const exists = (known: string | undefined): boolean => {
      const path = normalizePath(`${this.settings().folder}/${known}`);
      return this.app.vault.getMarkdownFiles().some((f) => f.path === `${path}.md` || f.path.startsWith(`${path}/`));
    };
    return !exists(name) && exists(other) ? other! : name!;
  }

  private ownPath(...parts: string[]): string { return normalizePath(`${[this.settings().folder, ...parts].join('/')}.md`); }

  /** A diary note is any note with a date in its title, wherever it lies. */
  private diaryDate(path: string): string | null {
    if (!path.endsWith('.md') || this.isOwn(path)) return null;
    return dateFromTitle(path.slice(path.lastIndexOf('/') + 1, -3));
  }

  private async notes(): Promise<Note[]> {
    const files = this.app.vault.getMarkdownFiles().sort((a, b) => a.path.localeCompare(b.path));
    const notes = await Promise.all(files.map(async (file): Promise<Note | null> => {
      const date = this.diaryDate(file.path);
      return date ? { path: file.path, date, text: await this.app.vault.cachedRead(file), created: lifeDay(new Date(file.stat.ctime)) } : null;
    }));
    return notes.filter((n): n is Note => n !== null);
  }

  private async reviews(): Promise<Review[]> {
    const folder = normalizePath(`${this.settings().folder}/${this.reviewsName()}`);
    const files = this.app.vault.getMarkdownFiles().filter((f) => f.path.startsWith(`${folder}/`) && isDate(f.basename));
    const reviews = await Promise.all(files.map(async (f): Promise<Review | null> => {
      const review = reviewFromNote(await this.app.vault.cachedRead(f));
      return review && { ...review, date: f.basename };
    }));
    return reviews.filter((r): r is Review => r !== null);
  }

  private async chapters(): Promise<Chapter[]> {
    const folder = normalizePath(`${this.settings().folder}/${this.chaptersName()}`);
    const files = this.app.vault.getMarkdownFiles().filter((f) => f.path.startsWith(`${folder}/`));
    const chapters = await Promise.all(files.map(async (f) => {
      const chapter = chapterFromNote(await this.app.vault.cachedRead(f));
      return chapter?.id === f.basename ? chapter : null;
    }));
    return chapters.filter((c): c is Chapter => c !== null);
  }

  private async read(path: string): Promise<string> {
    const file = this.app.vault.getAbstractFileByPath(path);
    return file instanceof TFile ? this.app.vault.cachedRead(file) : '';
  }

  private async edit(path: string, change: (old: string) => string): Promise<void> {
    const { vault } = this.app;
    const file = vault.getAbstractFileByPath(path);
    if (file instanceof TFile) { await vault.process(file, change); return; }
    const content = change('');
    const folders = path.split('/').slice(0, -1);
    for (let i = 1; i <= folders.length; i += 1) {
      const folder = folders.slice(0, i).join('/');
      if (!vault.getAbstractFileByPath(folder)) await vault.createFolder(folder);
    }
    await vault.create(path, content);
  }
}
