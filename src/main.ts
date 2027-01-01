import { Notice, Plugin, debounce, getLanguage, type TAbstractFile } from 'obsidian';
import { parseChapter } from './core/chapters';
import { parseReview } from './core/journal';
import type { LifeState } from './core/types';
import { DiaryReader } from './reader';
import { LifeSettingTab, defaultSettings, type LifeSettings } from './settings';
import { chapterBody } from './ui/chapterCard';
import { setTheme, type ThemeId } from './ui/palette';
import { reviewCard } from './ui/reviewCard';
import { LifeStore } from './vault/lifeStore';
import { dateNewNote } from './vault/newNote';
import { CALENDAR_TYPE, CalendarView } from './calendarView';
import { LifeView, VIEW_TYPE } from './view';
import { language, languageFrom, setLanguage, t, type LanguageChoice } from './i18n';

const REFRESH_MS = 600;
const DAY_CHECK_MS = 60_000;

export default class DayPlanetPlugin extends Plugin {
  settings: LifeSettings = defaultSettings();
  readonly store = new LifeStore(this.app, () => this.settings);
  readonly reader = new DiaryReader(this.store, () => this.guard(this.refreshViews()));
  private day = '';

  override async onload(): Promise<void> {
    const saved = (await this.loadData()) as Partial<LifeSettings> | null;
    setLanguage(languageFrom(saved?.language ?? 'auto', getLanguage()));
    this.settings = { ...defaultSettings(), ...saved };
    setTheme(this.settings.theme);
    this.day = this.store.today();
    this.registerView(VIEW_TYPE, (leaf) => new LifeView(leaf, this));
    this.registerView(CALENDAR_TYPE, (leaf) => new CalendarView(leaf, this));
    this.addRibbonIcon('orbit', t('Открыть DayPlanet', 'Open DayPlanet'), () => this.guard(this.openDashboard()));
    this.addRibbonIcon('calendar-range', t('Календарь DayPlanet', 'DayPlanet calendar'), () => this.guard(this.openCalendar()));
    this.addSettingTab(new LifeSettingTab(this.app, this));
    this.addCommand({ id: 'open', name: t('Открыть дашборд', 'Open dashboard'), callback: () => this.guard(this.openDashboard()) });
    this.addCommand({ id: 'calendar', name: t('Открыть календарь', 'Open calendar'), callback: () => this.guard(this.openCalendar()) });
    this.addCommand({ id: 'update', name: t('Обновить: прочитать новые записи', 'Update: read new entries'), callback: () => this.guard(this.reader.update()) });
    this.addBlock('', (source, container) => {
      const review = parseReview(source);
      container.addClass('lx-embed');
      container.lang = language();
      if (review) container.append(reviewCard({ review, skills: this.settings.skills }));
      else container.setText(t('Разбор повреждён. Удали этот файл, и день будет прочитан заново.', 'The review is damaged. Delete this file and the day will be read again.'));
    });
    this.addBlock('-chapter', (source, container) => {
      const chapter = parseChapter(source);
      container.addClass('lx-embed');
      container.lang = language();
      if (chapter) container.append(chapterBody(chapter, (date, quote) => this.guard(this.store.openDay(date, quote))));
      else container.setText(t('Глава повреждена. Удали этот файл и напиши её заново.', 'The chapter is damaged. Delete this file and write it again.'));
    });
    this.app.workspace.onLayoutReady(() => this.watch());
  }

  override onunload(): void { this.reader.stop(); }

  async state(): Promise<LifeState> { return { ...(await this.store.load()), reader: this.reader.status }; }

  async saveSettings(patch: Partial<LifeSettings>): Promise<void> {
    this.settings = { ...this.settings, ...patch };
    await this.saveData(this.settings);
    await this.refreshViews();
  }

  async changeTheme(theme: ThemeId): Promise<void> {
    setTheme(theme);
    this.settings = { ...this.settings, theme };
    [...this.views(), ...this.calendars()].forEach((view) => view.repaint());
    await this.saveData(this.settings);
  }

  /** Open dashboards are built anew, because their buttons and fields are named once. */
  async changeLanguage(language: LanguageChoice): Promise<void> {
    setLanguage(languageFrom(language, getLanguage()));
    await this.saveSettings({ language });
    await Promise.all([...this.views(), ...this.calendars()].map(async (view) => { await view.onClose(); await view.onOpen(); }));
  }

  /** Notes written when the project was called LifeExe are drawn too. */
  private addBlock(suffix: string, draw: (source: string, container: HTMLElement) => void): void {
    ['dayplanet', 'lifeexe'].forEach((name) => this.registerMarkdownCodeBlockProcessor(`${name}${suffix}`, draw));
  }

  private watch(): void {
    const { vault, workspace } = this.app;
    const refresh = debounce(() => this.guard(this.refreshViews()), REFRESH_MS, true);
    const onChange = (file: TAbstractFile): void => { if (this.store.concerns(file.path)) refresh(); };
    this.registerEvent(vault.on('create', onChange));
    this.registerEvent(vault.on('modify', onChange));
    this.registerEvent(vault.on('delete', onChange));
    this.registerEvent(vault.on('rename', refresh));
    this.registerEvent(workspace.on('file-open', (file) => {
      if (file && this.settings.dateNotes) this.guard(dateNewNote(this.app, this.store, file, this.settings.dayStartHour));
    }));
    this.registerEvent(workspace.on('editor-change', () => this.views().forEach((view) => view.notifyWriting())));
    this.registerInterval(window.setInterval(() => {
      const today = this.store.today();
      if (today !== this.day) { this.day = today; refresh(); }
    }, DAY_CHECK_MS));
  }

  private guard(task: Promise<unknown>): void { task.catch((error: Error) => new Notice(error.message)); }

  private views(): LifeView[] {
    return this.app.workspace.getLeavesOfType(VIEW_TYPE).map((leaf) => leaf.view).filter((view): view is LifeView => view instanceof LifeView);
  }

  private calendars(): CalendarView[] {
    return this.app.workspace.getLeavesOfType(CALENDAR_TYPE).map((leaf) => leaf.view).filter((view): view is CalendarView => view instanceof CalendarView);
  }

  private async refreshViews(): Promise<void> { await Promise.all([...this.views(), ...this.calendars()].map((view) => view.refresh())); }

  private openDashboard(): Promise<void> { return this.openView(VIEW_TYPE); }
  openCalendar(): Promise<void> { return this.openView(CALENDAR_TYPE); }

  private async openView(type: string): Promise<void> {
    const { workspace } = this.app;
    const leaf = workspace.getLeavesOfType(type)[0] ?? workspace.getLeaf('tab');
    await leaf.setViewState({ type, active: true });
    await workspace.revealLeaf(leaf);
  }
}
