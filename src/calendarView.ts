import { ItemView, Notice, type WorkspaceLeaf } from 'obsidian';
import type DayPlanetPlugin from './main';
import { Calendar } from './ui/calendar';
import { t } from './i18n';

export const CALENDAR_TYPE = 'dayplanet-calendar';

/** A window of its own, so it can stand in the sidebar next to the notes. */
export class CalendarView extends ItemView {
  private calendar: Calendar | null = null;

  constructor(leaf: WorkspaceLeaf, private readonly plugin: DayPlanetPlugin) { super(leaf); }

  getViewType(): string { return CALENDAR_TYPE; }
  getDisplayText(): string { return t('Календарь', 'Calendar'); }
  override getIcon(): string { return 'calendar-range'; }

  override async onOpen(): Promise<void> {
    this.contentEl.empty();
    this.contentEl.addClass('lx-view');
    this.calendar = new Calendar(await this.plugin.state(), this.plugin.store.noteDays(), (date, quote) => {
      this.plugin.store.openDay(date, quote).catch((error: Error) => new Notice(error.message));
    });
    this.contentEl.append(this.calendar.root);
  }

  repaint(): void { this.calendar?.repaint(); }
  async refresh(): Promise<void> { this.calendar?.update(await this.plugin.state(), this.plugin.store.noteDays()); }

  override async onClose(): Promise<void> { this.calendar?.root.remove(); this.calendar = null; }
}
