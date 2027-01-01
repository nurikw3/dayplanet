import { ItemView, Notice, type WorkspaceLeaf } from 'obsidian';
import type DayPlanetPlugin from './main';
import type { Quest } from './core/types';
import { Dashboard, MAIN_LAYOUT } from './ui/dashboard';
import { el } from './ui/dom';
import { t } from './i18n';

export const VIEW_TYPE = 'dayplanet-dashboard';
const UNDO_MS = 10_000;

export class LifeView extends ItemView {
  private dashboard: Dashboard | null = null;

  constructor(leaf: WorkspaceLeaf, private readonly plugin: DayPlanetPlugin) { super(leaf); }

  getViewType(): string { return VIEW_TYPE; }
  getDisplayText(): string { return 'DayPlanet'; }
  override getIcon(): string { return 'orbit'; }

  override async onOpen(): Promise<void> {
    const { plugin } = this;
    const { store, reader } = plugin;
    this.contentEl.empty();
    this.contentEl.addClass('lx-view');
    const guard = (task: Promise<unknown>): void => { task.catch((error: Error) => new Notice(error.message)); };
    // Other views are for a look around: the next time the day starts from the main one again.
    if (plugin.settings.layout !== MAIN_LAYOUT) await plugin.saveSettings({ layout: MAIN_LAYOUT });
    this.dashboard = new Dashboard(await plugin.state(), {
      openDay: (date, quote) => guard(store.openDay(date, quote)),
      update: () => guard(reader.update()),
      stop: () => reader.stop(),
      writeChapter: (id) => guard(reader.writeChapter(id)),
      setLayout: (layout) => guard(plugin.saveSettings({ layout })),
      setStreakLook: (streakLook) => guard(plugin.saveSettings({ streakLook })),
      editReview: async (date, change) => { await store.editReview(date, change); await this.refresh(); },
      quests: {
        add: async (input, skill, goal) => { await store.addQuest(input, skill, goal); await this.refresh(); },
        toggle: async (quest) => { await store.toggleQuest(quest); await this.refresh(); },
        stake: async (quest, amount) => { await store.stakeQuest(quest, amount); await this.refresh(); },
        attach: async (quest, goal) => { await store.attachQuest(quest, goal); await this.refresh(); },
        remove: async (quest) => {
          await store.removeQuest(quest);
          await this.refresh();
          this.offerUndo(quest, () => guard(store.restoreQuest(quest).then(() => this.refresh())));
        },
        openFile: () => guard(store.openQuests()),
      },
      goals: {
        add: async (text, skill, due) => { await store.addGoal(text, skill, due); await this.refresh(); },
        finish: async (goal) => { await store.finishGoal(goal); await this.refresh(); },
        reopen: async (goal) => { await store.reopenGoal(goal); await this.refresh(); },
        move: async (goal, due) => { await store.moveGoal(goal, due); await this.refresh(); },
        addStep: async (goal, text) => { await store.addStep(goal, text); await this.refresh(); },
        toggleStep: async (step) => { await store.toggleStep(step); await this.refresh(); },
        removeStep: async (step) => { await store.removeStep(step); await this.refresh(); },
        // A new title is the one to look at.
        name: (goal) => guard(reader.nameGoal(goal.id).then(() => (reader.status.error ? undefined : plugin.saveSettings({ title: goal.id })))),
        show: (goal) => guard(plugin.saveSettings({ title: goal.id })),
        openFile: () => guard(store.openGoals()),
      },
    });
    this.contentEl.append(this.dashboard.root);
  }

  private offerUndo(quest: Quest, restore: () => void): void {
    const text = quest.repeat ? t(`Квест «${quest.text}» больше не повторяется. `, `The quest "${quest.text}" no longer repeats. `) : quest.done ? t(`Квест «${quest.text}» удалён вместе с опытом за него. `, `The quest "${quest.text}" and its XP are gone. `) : t(`Квест «${quest.text}» удалён. `, `The quest "${quest.text}" was deleted. `);
    const content = document.createDocumentFragment();
    content.append(text, el('button', { type: 'button', onclick: () => { notice.hide(); restore(); } }, t('Вернуть', 'Undo')));
    const notice = new Notice(content, UNDO_MS);
  }

  async refresh(): Promise<void> { this.dashboard?.update(await this.plugin.state()); }
  /** The scene livens up while the user writes in a note next to it. */
  notifyWriting(): void { this.dashboard?.notifyWriting(); }

  override async onClose(): Promise<void> { this.dashboard?.destroy(); this.dashboard = null; }
}
