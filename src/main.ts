import { Notice, Plugin, debounce, getLanguage, type TAbstractFile } from 'obsidian';
import { parseChapter } from './core/chapters';
import { parseReview } from './core/journal';
import type { LifeState } from './core/types';
import { DiaryReader } from './reader';
import { LifeSettingTab, defaultSettings, type LifeSettings } from './settings';
import { chapterBody } from './ui/chapterCard';
import { reviewCard } from './ui/reviewCard';
import { LifeStore } from './vault/lifeStore';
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
    this.day = this.store.today();
    this.registerView(VIEW_TYPE, (leaf) => new LifeView(leaf, this));
    this.addRibbonIcon('orbit', t('Открыть DayPlanet', 'Open DayPlanet'), () => this.guard(this.openDashboard()));
    this.addSettingTab(new LifeSettingTab(this.app, this));
    this.addCommand({ id: 'open', name: t('Открыть дашборд', 'Open dashboard'), callback: () => this.guard(this.openDashboard()) });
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

  /** Open dashboards are built anew, because their buttons and fields are named once. */
  async changeLanguage(language: LanguageChoice): Promise<void> {
    setLanguage(languageFrom(language, getLanguage()));
    await this.saveSettings({ language });
    await Promise.all(this.views().map(async (view) => { await view.onClose(); await view.onOpen(); }));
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

  private async refreshViews(): Promise<void> { await Promise.all(this.views().map((view) => view.refresh())); }

  private async openDashboard(): Promise<void> {
    const { workspace } = this.app;
    const leaf = workspace.getLeavesOfType(VIEW_TYPE)[0] ?? workspace.getLeaf('tab');
    await leaf.setViewState({ type: VIEW_TYPE, active: true });
    await workspace.revealLeaf(leaf);
  }
}
