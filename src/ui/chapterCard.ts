import { MIN_DAYS, changedSince, daysOf, isUnfinished, periodById, periodName, periodOf, writablePeriods, type Period } from '../core/chapters';
import { formatDay, isDate } from '../core/dates';
import type { Chapter, ChapterKind } from '../core/types';
import type { DashContext } from './context';
import { daysText, el, plural } from './dom';
import { t } from '../i18n';

const kindOptions = (): readonly (readonly [ChapterKind, string])[] => [['week', t('Неделя', 'Week')], ['month', t('Месяц', 'Month')]];
const SHELF_SIZE = 6;

/** Used both on the dashboard and inside chapter notes. */
export function chapterBody(chapter: Chapter, onOpen: (date: string, quote: string) => void): HTMLElement {
  return el('article', { class: 'lx-chapter' },
    el('p', { class: 'lx-chapter-title' }, chapter.title),
    el('p', { class: 'lx-chapter-summary' }, chapter.summary),
    chapter.insights.length > 0
      ? el('ul', { class: 'lx-insights' }, ...chapter.insights.map((insight, i) => el('li', {},
        el('p', {}, insight.text),
        ...insight.quotes.map(({ date, quote }, j) => el('button', {
          type: 'button', class: 'lx-chapter-quote', 'data-key': `quote-${i}-${j}`, title: t('Открыть запись', 'Open entry'), onclick: () => onOpen(date, quote),
        }, el('span', { class: 'lx-chapter-date' }, formatDay(date)), el('q', { class: 'lx-quote' }, quote))))))
      : el('p', { class: 'lx-empty' }, t('Повторов, которые видны по записям, не нашлось. Так тоже бывает.', 'No patterns showed up in these entries. That happens.')));
}

const newestFirst = (chapters: readonly Chapter[]): Chapter[] => [...chapters].sort((a, b) => b.to.localeCompare(a.to));

/** Where the card opens for a kind: the last written chapter, else the last period that can be written, else the current one. */
function startOf({ state: { chapters, entries, today } }: DashContext, kind: ChapterKind): Period {
  return newestFirst(chapters).find((c) => c.kind === kind) ?? writablePeriods(entries, kind, today)[0] ?? periodOf(today, kind);
}

function shownPeriod(ctx: DashContext): Period {
  const chosen = ctx.ui.chapter && periodById(ctx.ui.chapter);
  return chosen || newestFirst(ctx.state.chapters)[0] || startOf(ctx, 'week');
}

function periodPicker(ctx: DashContext, shown: Period): HTMLElement {
  const { chapters, entries, today } = ctx.state;
  const written = new Set(chapters.map((c) => c.id));
  const known = [...writablePeriods(entries, shown.kind, today), ...chapters.filter((c) => c.kind === shown.kind), shown];
  const periods = [...new Map(known.map((p) => [p.id, p])).values()].sort((a, b) => b.from.localeCompare(a.from));
  return el('div', { class: 'lx-chapter-pick' },
    el('select', { 'aria-label': t('Период', 'Period'), 'data-key': 'chapter-period', onchange: (e: Event) => ctx.set({ chapter: (e.target as HTMLSelectElement).value }) },
      ...periods.map((p) => el('option', { value: p.id, selected: p.id === shown.id }, t(`${periodName(p)}${written.has(p.id) ? ' · есть глава' : ''}`, `${periodName(p)}${written.has(p.id) ? ' · written' : ''}`)))),
    isUnfinished(shown, today) && el('span', { class: 'lx-hint' }, shown.kind === 'week' ? t('пока не закончилась', 'not over yet') : t('пока не закончился', 'not over yet')));
}

/** The only place that starts a chapter, so it also says what leaves the computer. */
function writer(ctx: DashContext, period: Period, chapter: Chapter | undefined): HTMLElement | null {
  const { entries, reader, today } = ctx.state;
  const days = daysOf(period, entries, today).length;
  const least = MIN_DAYS[period.kind];
  if (days < least) {
    return chapter ? null : el('p', { class: 'lx-empty' },
      t(`Глава складывается хотя бы из ${least} ${plural(least, 'дня', 'дней', 'дней')} с записями. Здесь пока ${days}.`, `A chapter needs at least ${least} days with entries. This period has ${days}.`));
  }
  const changed = chapter ? changedSince(chapter, entries, today).length : 0;
  if (chapter && !changed) return null;
  const isWriting = reader.busy === period.id;
  const button = isWriting ? t('Claude пишет главу…', 'Claude is writing the chapter…') : chapter ? t('Переписать', 'Rewrite') : t('Написать главу', 'Write chapter');
  // While it writes, the button stays focusable, so the keyboard keeps its place.
  const write = (): void => { if (isWriting) return; ctx.set({ chapter: period.id }); ctx.actions.writeChapter(period.id); };
  return el('div', { class: 'lx-chapter-write' },
    chapter && el('p', {}, t(`С тех пор ${plural(changed, 'появился или изменился', 'появились или изменились', 'появились или изменились')} ${daysText(changed)}.`, `Since then ${daysText(changed)} appeared or changed.`)),
    el('button', { type: 'button', class: 'lx-small is-solid', 'data-key': 'chapter-write', disabled: reader.busy !== null && !isWriting, 'aria-disabled': isWriting && 'true', onclick: write }, button),
    reader.busy !== null && isDate(reader.busy) && el('p', { class: 'lx-hint' }, t('Сейчас Claude читает дни. Глава после них.', 'Claude is reading days now. The chapter comes after them.')),
    reader.error && reader.errorChapter === period.id && el('p', { class: 'lx-note' }, t(`Не получилось: ${reader.error}`, `That did not work: ${reader.error}`)),
    el('p', { class: 'lx-hint' }, t(`По этой кнопке в Claude (Anthropic) уйдёт текст записей за ${daysText(days)}, их разборы, квесты и большие цели.`, `This button sends to Claude (Anthropic) the text of ${daysText(days)}, their reviews, your quests and big goals.`)));
}

function shelf(ctx: DashContext, shown: Period): HTMLElement | null {
  const others = newestFirst(ctx.state.chapters).filter((c) => c.id !== shown.id).slice(0, SHELF_SIZE);
  const open = (id: string): void => {
    ctx.set({ chapter: id });
    // The pressed row is gone now: go up to the chapter instead of staying at the bottom of the card.
    ctx.reader.closest('.lx')?.querySelector<HTMLElement>('[data-key="chapter-period"]')?.focus();
  };
  return others.length === 0 ? null : el('div', {}, el('h4', {}, t('Другие главы', 'Other chapters')),
    el('ul', { class: 'lx-shelf' }, ...others.map((c) => el('li', {},
      el('button', { type: 'button', class: 'lx-shelf-row', 'data-key': `chapter-${c.id}`, onclick: () => open(c.id) },
        el('span', { class: 'lx-link' }, periodName(c)), el('span', {}, c.title))))));
}

/** What Claude noticed over a week or a month. */
export function chapterCard(ctx: DashContext): HTMLElement {
  const { chapters } = ctx.state;
  const period = shownPeriod(ctx);
  const chapter = chapters.find((c) => c.id === period.id);
  return el('section', { class: 'lx-card lx-chapter-card' },
    el('header', { class: 'lx-card-head' }, el('h3', {}, t('Глава', 'Chapter')),
      el('div', { class: 'lx-switch', role: 'group', 'aria-label': t('О чём глава', 'What the chapter covers') }, ...kindOptions().map(([kind, name]) =>
        el('button', { type: 'button', 'data-key': `chapter-${kind}`, 'aria-pressed': String(kind === period.kind), onclick: () => ctx.set({ chapter: startOf(ctx, kind).id }) }, name)))),
    periodPicker(ctx, period),
    chapter
      ? chapterBody(chapter, ctx.openDay)
      : el('p', { class: 'lx-chapter-about' }, t('За один день не видно, что повторяется, что всё время откладывается и что бывает перед сильными днями. Глава читает записи подряд и показывает это цитатами.', 'One day cannot show what repeats, what keeps being put off and what comes before your strong days. A chapter reads the entries in a row and shows it in quotes.')),
    writer(ctx, period, chapter),
    shelf(ctx, period));
}
