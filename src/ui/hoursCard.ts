import { formatDay, weekday } from '../core/dates';
import { hoursText, type Hours } from '../core/hours';
import type { DashContext } from './context';
import { el, plural } from './dom';
import { hoursIn } from './hoursChart';
import { t } from '../i18n';

const timeTip = () => t('Чтобы дело попало в часы, назови время в заметке: «2 часа».', 'For a deed to count here, name the time in your note: "2 hours".');
/** Outlives the card, which is rebuilt on every change. */
let isTableOpen = false;

const lastDays = (days: number): string => (days === 365 ? t('за последний год', 'over the last year') : t(`за последние ${days} дней`, `over the last ${days} days`));
const daysBefore = (days: number): string => (days === 365 ? t('За год до этого', 'The year before') : t(`За ${days} дней до этого`, `The ${days} days before`));
const timedOf = (timed: number, count: number): string => t(`у ${timed} ${plural(timed, 'дела', 'дел', 'дел')} из ${count}`, `for ${timed} of ${count} deeds`);

/** How much of the diary these hours speak for. */
function coverage({ timed, count, isCut }: Hours): HTMLElement {
  const rest = count - timed;
  return el('p', { class: 'lx-hint lx-hours-note' }, [
    rest === 0 ? t('Время названо у всех дел.', 'Every deed has its time named.') : t(`Время названо ${timedOf(timed, count)}. ${rest === 1 ? 'Оставшееся' : 'Остальные'} сюда не ${rest === 1 ? 'попало' : 'попали'}.`, `Time is named ${timedOf(timed, count)}. ${rest === 1 ? 'The other one is' : 'The rest are'} not counted here.`),
    rest > 0 && timeTip(),
    isCut && t('Больше 16 часов на одно дело и 24 часов в сутки не считается.', 'Anything over 16 hours per deed or 24 hours per day is not counted.'),
  ].filter(Boolean).join(' '));
}

function skillRows(ctx: DashContext, { skills }: Hours): HTMLElement {
  const max = Math.max(1, ...skills.map((s) => s.minutes));
  return el('ul', { class: 'lx-hours-rows' }, ...skills.map(({ skill, minutes }) => el('li', { style: `--skill:${ctx.colorOf(skill)};--share:${(minutes / max).toFixed(4)}` },
    el('span', { class: 'lx-hours-name' }, ctx.skills.find((s) => s.id === skill)?.name ?? skill),
    el('span', { class: 'lx-hours-line' }, el('i', {}), el('b', {}, hoursText(minutes))))));
}

/** The chart as text, latest week first. */
function weekTable(ctx: DashContext, { weeks, skills }: Hours): HTMLElement {
  const shown = ctx.skills.filter((s) => skills.some((h) => h.skill === s.id));
  return el('details', { class: 'lx-table', open: isTableOpen, ontoggle: (e: Event) => { isTableOpen = (e.currentTarget as HTMLDetailsElement).open; } },
    el('summary', { 'data-key': 'hours-table' }, t('Таблицей', 'As a table')),
    el('table', {},
      el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, t('Неделя с', 'Week of')), ...shown.map((s) => el('th', { scope: 'col' }, s.name)))),
      el('tbody', {}, ...[...weeks].reverse().map((w) => el('tr', {}, el('th', { scope: 'row' }, formatDay(w.from)),
        ...shown.map((s) => { const own = w.skills.find((h) => h.skill === s.id); return el('td', {}, own ? hoursText(own.minutes) : '·'); }))))));
}

/** Hours per skill, from the minutes named in the diary. */
export function hoursCard(ctx: DashContext): HTMLElement | null {
  if (!ctx.deeds.length) return null;
  const { range } = ctx.ui;
  const hours = hoursIn(ctx);
  const head = el('header', { class: 'lx-card-head' }, el('h3', {}, t('Часы по навыкам', 'Hours by skill')), hours.timed > 0 && el('span', { class: 'lx-hint' }, lastDays(range)));
  if (!hours.timed) {
    return el('section', { class: 'lx-card lx-hours' }, head,
      el('p', { class: 'lx-empty' }, t(`${lastDays(range).replace('за', 'За')} время не названо. Хватит «2 часа» в заметке.`, `No time was named ${lastDays(range)}. Writing "2 hours" in a note is enough.`)));
  }
  const { before } = hours;
  return el('section', { class: 'lx-card lx-hours' }, head,
    el('div', { class: 'lx-hours-body' },
      el('div', {},
        el('div', { class: 'lx-fact' }, el('b', {}, hoursText(hours.total)), el('span', {}, t('всего, где время названо', 'in total, where time is named'))),
        before && el('p', { class: 'lx-hint' }, t(`${daysBefore(range)}: ${hoursText(before.total)}, время названо ${timedOf(before.timed, before.count)}.`, `${daysBefore(range)}: ${hoursText(before.total)}, time named ${timedOf(before.timed, before.count)}.`)),
        skillRows(ctx, hours)),
      el('div', {}, el('h4', {}, t('По неделям', 'By week'), weekday(hours.to) < 6 && el('span', {}, t('· последняя ещё идёт', '· the last one is still going'))), el('div', { class: 'lx-hours-plot' }), weekTable(ctx, hours))),
    coverage(hours));
}
