import { formatDay } from '../core/dates';
import { hoursOf, hoursText, isComparable, type Hours, type HoursWeek } from '../core/hours';
import type { DashContext } from './context';
import { el, svg } from './dom';
import { t } from '../i18n';

const HEIGHT = 170;
const PAD = { top: 10, right: 4, bottom: 24, left: 52 };
const STEPS = [15, 30, 60, 120, 300, 600, 1200, 1800, 3600];
const GRID_LINES = 3;
const MAX_SLOT = 110;
const MAX_COLUMN = 28;
const TICK_WIDTH = 54;
const GAP = 2;

/** The period is chosen in the growth card and applies here too. */
export const hoursIn = ({ deeds, state, ui }: DashContext): Hours =>
  hoursOf(deeds, { today: state.today, days: ui.range, hasBefore: isComparable(state, ui.range) });

const weekName = ({ from, to }: HoursWeek): string => (from === to ? formatDay(from) : `${formatDay(from)} – ${formatDay(to)}`);

/** One column per week, skills stacked in the order of the settings so a colour keeps its place. */
function hoursChart(ctx: DashContext, { weeks, total }: Hours, width: number): SVGSVGElement {
  const max = Math.max(1, ...weeks.map((w) => w.total));
  const step = STEPS.find((s) => max / s <= GRID_LINES) ?? STEPS.at(-1)!;
  const top = Math.ceil(max / step) * step;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const base = PAD.top + plotH;
  const slot = Math.min(MAX_SLOT, (width - PAD.left - PAD.right) / weeks.length);
  const column = Math.max(2, Math.min(MAX_COLUMN, Math.floor(slot * 0.72)));
  const left = (i: number): number => Math.round(PAD.left + i * slot + (slot - column) / 2);
  const y = (minutes: number): number => Math.round(base - (minutes / top) * plotH);
  // The last label is pulled inside the box when its column is too narrow, so it needs more room before it.
  const isPulled = left(weeks.length - 1) + (column + TICK_WIDTH) / 2 > width;
  const every = Math.ceil((isPulled ? TICK_WIDTH * 1.5 : TICK_WIDTH) / slot);

  const segments = (week: HoursWeek, i: number): SVGRectElement[] => {
    let below = 0;
    return ctx.skills.flatMap((skill) => {
      const minutes = week.skills.find((s) => s.skill === skill.id)?.minutes ?? 0;
      if (!minutes) return [];
      const [from, to] = [y(below), y(below + minutes)];
      const gap = below > 0 ? GAP : 0;
      below += minutes;
      return [svg('rect', { x: left(i), y: to, width: column, height: Math.max(1, from - to - gap), style: `fill:${skill.color}` })];
    });
  };
  const show = (week: HoursWeek) => (e: PointerEvent): void => ctx.tip.show(e.clientX, e.clientY, [
    el('div', { class: 'lx-tip-head' }, weekName(week)),
    el('b', {}, week.total ? hoursText(week.total) : t('время не названо', 'no time named')),
    ...week.skills.map(({ skill, minutes }) => el('div', { class: 'lx-hours-tip' },
      el('i', { style: `background:${ctx.colorOf(skill)}` }), el('span', {}, ctx.skills.find((s) => s.id === skill)?.name ?? skill), el('span', {}, hoursText(minutes)))),
  ]);

  return svg('svg', {
    class: 'lx-chart', width, height: HEIGHT, role: 'img', onpointerleave: () => ctx.tip.hide(),
    'aria-label': t(`Часы по неделям с ${formatDay(weeks[0]!.from)} по ${formatDay(weeks.at(-1)!.to)}, всего ${hoursText(total)}. Числа по неделям в таблице ниже.`, `Hours by week from ${formatDay(weeks[0]!.from)} to ${formatDay(weeks.at(-1)!.to)}, ${hoursText(total)} in total. The weekly numbers are in the table below.`),
  },
    ...Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).flatMap((v) => [
      svg('line', { class: 'lx-grid', x1: PAD.left, x2: PAD.left + slot * weeks.length, y1: y(v), y2: y(v) }),
      svg('text', { class: 'lx-tick', x: PAD.left - 8, y: y(v) + 4, 'text-anchor': 'end' }, v ? hoursText(v) : '0'),
    ]),
    ...weeks.flatMap((week, i) => {
      const isNamed = (weeks.length - 1 - i) % every === 0;
      const isAtEdge = isPulled && i === weeks.length - 1;
      return [
        svg('g', { class: 'lx-hours-week', onpointermove: show(week), onpointerdown: show(week) },
          svg('rect', { class: 'lx-hours-hit', x: PAD.left + i * slot, y: PAD.top, width: slot, height: plotH }), ...segments(week, i)),
        isNamed && svg('text', { class: 'lx-tick', x: isAtEdge ? left(i) + column : left(i) + column / 2, y: HEIGHT - 6, 'text-anchor': isAtEdge ? 'end' : 'middle' }, formatDay(week.from)),
      ].filter((node): node is SVGGElement | SVGTextElement => Boolean(node));
    }),
  );
}

export function drawHours(ctx: DashContext, root: HTMLElement): void {
  const box = root.querySelector('.lx-hours-plot');
  if (box?.clientWidth) box.replaceChildren(hoursChart(ctx, hoursIn(ctx), box.clientWidth));
}
