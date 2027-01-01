import { calendarDays, monthCells, monthOf, shiftMonth, skillDays, type CalendarDay, type CalendarItem } from '../core/calendar';
import { formatDay, whenText } from '../core/dates';
import type { LifeState } from '../core/types';
import { daysText, el } from './dom';
import { colorAt, paintRoot } from './palette';
import { language, t } from '../i18n';

const MAX_ITEMS = 4;
const weekdays = (): readonly string[] => t(['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'], ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** A month of the diary. Every deed has the colour of its skill, and a touch opens the note it came from. */
export class Calendar {
  private readonly page = el('div', { class: 'lx-calendar' });
  readonly root = el('div', { class: 'lx', lang: language() }, this.page);
  private days: ReadonlyMap<string, CalendarDay> = new Map();
  private month: string;
  /** The skill the others step back for. */
  private only: string | null = null;

  constructor(private state: LifeState, noteDays: readonly string[], private readonly openDay: (date: string, quote?: string) => void) {
    this.month = monthOf(state.today);
    paintRoot(this.root);
    this.update(state, noteDays);
  }

  update(state: LifeState, noteDays: readonly string[]): void {
    // Left open overnight, the calendar moves on with the month.
    if (this.month === monthOf(this.state.today)) this.month = monthOf(state.today);
    this.state = state;
    this.days = calendarDays(state, noteDays);
    if (!state.skills.some((s) => s.id === this.only)) this.only = null;
    this.render();
  }

  repaint(): void { paintRoot(this.root); this.render(); }

  private render(): void {
    const focused = this.root.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : undefined;
    this.page.replaceChildren(this.head(), this.legend(), this.grid());
    if (focused) this.root.querySelector<HTMLElement>(`[data-key="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  }

  private go(month: string): void { this.month = month; this.render(); }

  private head(): HTMLElement {
    const now = monthOf(this.state.today);
    const known = [...this.days.keys(), this.state.today].map(monthOf).sort();
    const step = (by: number, sign: string, name: string): HTMLElement => {
      const month = shiftMonth(this.month, by);
      return el('button', { type: 'button', class: 'lx-small', 'data-key': `month${by}`, 'aria-label': name, disabled: month < known[0]! || month > known.at(-1)!, onclick: () => this.go(month) }, sign);
    };
    return el('header', { class: 'lx-calendar-head' },
      el('h3', { 'aria-live': 'polite' }, capital(whenText(this.month))),
      this.month !== now && el('button', { type: 'button', class: 'lx-link', 'data-key': 'month-now', onclick: () => this.go(now) }, t('Сегодня', 'Today')),
      step(-1, '←', t('Предыдущий месяц', 'Previous month')), step(1, '→', t('Следующий месяц', 'Next month')));
  }

  private legend(): HTMLElement {
    const counts = skillDays(this.days, this.month);
    return el('div', { class: 'lx-calendar-skills', role: 'group', 'aria-label': t('Навыки', 'Skills') }, ...this.state.skills.map(({ id, name }, i) =>
      el('button', { type: 'button', 'data-key': `only-${id}`, style: `--skill:${colorAt(i)}`, 'aria-pressed': String(this.only === id), onclick: () => { this.only = this.only === id ? null : id; this.render(); } },
        el('i'), name, counts.has(id) && el('span', {}, daysText(counts.get(id)!)))));
  }

  private grid(): HTMLElement {
    return el('div', { class: 'lx-calendar-grid' },
      ...weekdays().map((name) => el('span', { class: 'lx-calendar-weekday' }, name)),
      ...monthCells(this.month).map((date) => (date ? this.cell(date) : el('span', { class: 'lx-calendar-gap' }))));
  }

  private cell(date: string): HTMLElement {
    const day = this.days.get(date);
    const { today } = this.state;
    const all = day?.items ?? [];
    // The chosen skill comes first, so it is never hidden behind the «+2».
    const items = this.only ? [...all.filter((i) => i.skill === this.only), ...all.filter((i) => i.skill !== this.only)] : all;
    const shown = items.slice(0, MAX_ITEMS);
    const number = String(Number(date.slice(8)));
    const note = day?.isUnread ? t('не прочитано', 'not read yet') : day?.hasEntry && items.length === 0 ? (day.isBlank ? t('пусто', 'empty') : t('запись', 'entry')) : null;
    const about = [formatDay(date), ...items.map((i) => `${this.nameOf(i.skill)}${i.text}`), note].filter(Boolean).join('\n');
    const state = `${day?.hasEntry ? ' has-entry' : ''}${date === today ? ' is-today' : ''}${date > today ? ' is-ahead' : ''}`;
    return el('div', { class: `lx-calendar-day${state}`, title: items.length || note ? about : null },
      day?.hasEntry
        // The button covers the whole day, the deeds lie above it.
        ? el('button', { type: 'button', class: 'lx-calendar-open', 'data-key': `day-${date}`, 'aria-label': `${t('Открыть запись', 'Open the entry')}: ${about}`, 'aria-current': date === today ? 'date' : null, onclick: () => this.openDay(date) }, number)
        : el('span', { class: 'lx-calendar-number', 'aria-current': date === today ? 'date' : null }, number),
      el('div', { class: 'lx-calendar-items' }, ...shown.map((item) => this.item(item, day!))),
      items.length > shown.length && el('span', { class: 'lx-calendar-more' }, `+${items.length - shown.length}`),
      note && el('span', { class: 'lx-calendar-note' }, el('i'), el('span', {}, note)));
  }

  private item({ kind, skill, text, quote }: CalendarItem, { date, hasEntry }: CalendarDay): HTMLElement {
    const index = this.state.skills.findIndex((s) => s.id === skill);
    const attrs = { class: `lx-calendar-item${this.only && skill !== this.only ? ' is-dim' : ''}`, style: index < 0 ? null : `--skill:${colorAt(index)}` };
    const label = el('span', {}, kind === 'quest' ? `✓ ${text}` : text);
    return hasEntry && quote
      ? el('button', { ...attrs, type: 'button', 'data-key': `item-${date}-${skill}-${text}`, onclick: () => this.openDay(date, quote) }, label)
      : el('span', attrs, label);
  }

  private nameOf(skill: string | null): string {
    const name = this.state.skills.find((s) => s.id === skill)?.name;
    return name ? `${name}: ` : '';
  }
}
