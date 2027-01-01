import { MarkdownView, TFile, moment, normalizePath, type App } from 'obsidian';
import { dayForNote, titleForDay } from '../core/newNote';
import type { LifeStore } from './lifeStore';

/** Obsidian types `moment` as a module, though it is the function itself. */
const formatDate = (day: string, format: string): string =>
  (moment as unknown as (day: string) => { format(format: string): string })(day).format(format);

async function dailyFormat(app: App): Promise<string | undefined> {
  const path = normalizePath(`${app.vault.configDir}/daily-notes.json`);
  if (!(await app.vault.adapter.exists(path))) return undefined;
  try {
    const { format } = JSON.parse(await app.vault.adapter.read(path)) as { format?: unknown };
    return typeof format === 'string' ? format : undefined;
  } catch { return undefined; } // a broken file of another plugin: the usual format will do
}

/** Gives an empty untitled note of today its date and puts the cursor into the text. */
export async function dateNewNote(app: App, store: LifeStore, file: TFile, dayStartHour: number): Promise<void> {
  if (file.extension !== 'md' || store.isOwn(file.path)) return;
  const note = { name: file.basename, size: file.stat.size, created: new Date(file.stat.ctime) };
  const day = dayForNote(note, new Date(), dayStartHour, (d) => store.hasEntry(d));
  if (!day) return;
  const title = titleForDay(day, await dailyFormat(app), formatDate);
  await app.fileManager.renameFile(file, normalizePath(`${file.parent?.path ?? ''}/${title}.md`));
  const view = app.workspace.getActiveViewOfType(MarkdownView);
  if (view?.file === file) view.editor.focus();
}
