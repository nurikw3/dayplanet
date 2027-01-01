import { Notice, PluginSettingTab, Setting, type App } from 'obsidian';
import { defaultSkills, formatSkills, parseSkills } from './core/skills';
import type { LayoutId, Skill, StreakLook } from './core/types';
import type DayPlanetPlugin from './main';
import { DEFAULT_THEME, type ThemeId } from './ui/palette';
import { t, type LanguageChoice } from './i18n';

export interface LifeSettings {
  readonly folder: string;
  readonly language: LanguageChoice;
  readonly layout: LayoutId;
  readonly streakLook: StreakLook;
  readonly theme: ThemeId;
  readonly title: string;
  readonly orbit: readonly string[];
  readonly skills: readonly Skill[];
  readonly model: string;
  readonly claudePath: string;
  readonly dayStartHour: number;
  readonly dateNotes: boolean;
}

export const DEFAULT_FOLDER = 'DayPlanet';
/** The language has to be known first: the skills are named in it. */
export const defaultSettings = (): LifeSettings => ({
  folder: DEFAULT_FOLDER, language: 'auto', layout: 'compact', streakLook: 'rings', theme: DEFAULT_THEME, title: '', orbit: [], skills: defaultSkills(), model: 'sonnet', claudePath: '', dayStartHour: 4, dateNotes: false,
});

export class LifeSettingTab extends PluginSettingTab {
  constructor(app: App, private readonly plugin: DayPlanetPlugin) { super(app, plugin); }

  display(): void {
    const { containerEl, plugin } = this;
    const { settings } = plugin;
    containerEl.empty();
    new Setting(containerEl).setName(t('Язык', 'Language'))
      .addDropdown((d) => d.addOptions({ auto: t('Как в Obsidian', 'Same as Obsidian'), en: 'English', ru: 'Русский' }).setValue(settings.language)
        .onChange(async (language) => { await plugin.changeLanguage(language as LanguageChoice); this.display(); }));
    new Setting(containerEl).setName(t('Навыки', 'Skills')).setDesc(t('По одному на строку: тег | название | что засчитывать. Последняя часть подсказывает Claude, куда отнести дело.', 'One per line: tag | name | what counts. The last part tells Claude where a deed belongs.'))
      .addTextArea((area) => {
        area.setValue(formatSkills(settings.skills));
        area.inputEl.rows = 8;
        area.inputEl.style.width = '100%';
        area.inputEl.addEventListener('change', () => {
          try { void plugin.saveSettings({ skills: parseSkills(area.getValue()) }); } catch (error) { new Notice((error as Error).message); }
        });
      });
    new Setting(containerEl).setName(t('Модель', 'Model')).setDesc(t('Sonnet хватает для разбора дня. Opus вдумчивее, но тратит больше лимита подписки. Claude читает только заметки с датой в названии и только по кнопке, тогда их текст уходит в Anthropic: «Обновить» отправляет новые дни и список открытых целей, «Написать главу» — все записи выбранной недели или месяца, «Получить титул» — саму цель, её условия и названия сделанных для неё дел.', 'Sonnet is enough to read a day. Opus is more thoughtful but uses more of your plan. Claude only reads notes with a date in the title, and only when you press a button. Then their text goes to Anthropic: "Update" sends new days and the list of open goals, "Write chapter" sends every entry of the chosen week or month, "Get a title" sends the goal, its conditions and the names of the deeds done for it.'))
      .addDropdown((d) => d.addOptions({ haiku: 'Haiku', sonnet: 'Sonnet', opus: 'Opus' }).setValue(settings.model).onChange((model) => plugin.saveSettings({ model })));
    new Setting(containerEl).setName(t('День начинается в', 'The day starts at')).setDesc(t('До этого часа дашборд считает, что ещё идёт вчерашний день.', 'Until this hour the dashboard treats it as still yesterday.'))
      .addSlider((s) => s.setLimits(0, 8, 1).setValue(settings.dayStartHour).setDynamicTooltip().onChange((dayStartHour) => plugin.saveSettings({ dayStartHour })));
    new Setting(containerEl).setName(t('Дата в новой заметке', 'Date new notes')).setDesc(t('Новая пустая заметка сразу называется сегодняшней датой. Вторая за день остаётся без даты.', 'A new empty note is named after today. A second one that day is left untitled.'))
      .addToggle((toggle) => toggle.setValue(settings.dateNotes).onChange((dateNotes) => plugin.saveSettings({ dateNotes })));
    new Setting(containerEl).setName(t('Путь к claude', 'Path to claude')).setDesc(t('Пусто — найти автоматически.', 'Leave empty to find it automatically.'))
      .addText((t) => t.setPlaceholder('/opt/homebrew/bin/claude').setValue(settings.claudePath).onChange((v) => plugin.saveSettings({ claudePath: v.trim() })));
    new Setting(containerEl).setName(t('Папка плагина', 'Plugin folder')).setDesc(t('Здесь лежат разборы, главы, списки квестов и целей. Твои заметки остаются там, где ты их пишешь. При смене папки старые файлы не переносятся.', 'Reviews, chapters, quests and goals live here. Your own notes stay where you write them. Changing the folder does not move old files.'))
      .addText((t) => {
        t.setValue(settings.folder);
        t.inputEl.addEventListener('change', () => void plugin.saveSettings({ folder: t.getValue().trim().replace(/^\/+|\/+$/g, '') || DEFAULT_FOLDER }));
      });
  }
}
