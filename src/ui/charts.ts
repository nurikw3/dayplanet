import { addDays, dayRange, daysBetween, formatDay, weekday } from '../core/dates';
import { cumulative, sumXp, weekDelta, type LedgerRow } from '../core/xp';
import { el, svg } from './dom';
import type { HeroSkill } from './hero/scene';
import { t } from '../i18n';

export interface Tip { show(x: number, y: number, rows: readonly Node[]): void; hide(): void }

const HEIGHT = 250;
const PAD = { top: 18, right: 56, bottom: 26, left: 44 };
const NICE = [1, 2, 2.5, 5, 10];

function niceStep(max: number, count: number): number {
  const rough = Math.max(1, max / count);
  const base = 10 ** Math.floor(Math.log10(rough));
  return base * (NICE.find((n) => n * base >= rough) ?? 10);
}

const pathOf = (points: readonly (readonly [number, number])[]): string =>
  points.map(([x, y], i) => (i === 0 ? `M${x},${y}` : `H${x}V${y}`)).join('');

export interface GrowthOptions {
  readonly ledger: readonly LedgerRow[];
  readonly skills: readonly HeroSkill[];
  readonly focus: string;
  readonly from: string;
  readonly to: string;
  readonly width: number;
  readonly tip: Tip;
}

/** Cumulative XP: the chosen skill in colour, the others as grey context. */
export function growthChart(o: GrowthOptions): SVGSVGElement {
  const days = dayRange(o.from, o.to);
  const series = o.skills.map((skill) => ({ skill, values: cumulative(o.ledger, skill.id, o.from, o.to) }));
  const max = Math.max(50, ...series.flatMap((s) => s.values));
  const step = niceStep(max, 4);
  const top = Math.ceil(max / step) * step;
  const plotW = o.width - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const x = (i: number): number => PAD.left + (days.length > 1 ? (i / (days.length - 1)) * plotW : plotW);
  const y = (v: number): number => PAD.top + plotH * (1 - v / top);
  const focused = series.find((s) => s.skill.id === o.focus) ?? series[0]!;
  const last = focused.values.length - 1;
  const total = focused.values[last] ?? 0;
  const points = focused.values.map((v, i) => [x(i), y(v)] as const);
  const line = pathOf(points);
  const tickCount = Math.min(days.length, o.width < 480 ? 3 : 5);
  const ticks = Array.from({ length: tickCount }, (_, i) => Math.round((i / Math.max(1, tickCount - 1)) * (days.length - 1)));

  const hair = svg('line', { class: 'lx-hair', y1: PAD.top, y2: HEIGHT - PAD.bottom, visibility: 'hidden' });
  const dot = svg('circle', { class: 'lx-dot', r: 4.5, style: `fill:${focused.skill.color}`, visibility: 'hidden' });
  const hover = (event: PointerEvent): void => {
    const box = chart.getBoundingClientRect();
    const i = Math.max(0, Math.min(days.length - 1, Math.round(((event.clientX - box.left - PAD.left) / plotW) * (days.length - 1))));
    for (const [key, value] of [['x1', x(i)], ['x2', x(i)]] as const) hair.setAttribute(key, String(value));
    dot.setAttribute('cx', String(x(i)));
    dot.setAttribute('cy', String(y(focused.values[i] ?? 0)));
    for (const node of [hair, dot]) node.setAttribute('visibility', 'visible');
    const rows = [...series].sort((a, b) => (b.values[i] ?? 0) - (a.values[i] ?? 0)).map(({ skill, values }) =>
      el('div', { class: skill.id === o.focus ? 'lx-tip-row is-focus' : 'lx-tip-row' },
        el('i', { style: `background:${skill.color}` }), el('b', {}, String(values[i] ?? 0)), el('span', {}, skill.name)));
    o.tip.show(event.clientX, event.clientY, [el('div', { class: 'lx-tip-head' }, formatDay(days[i]!)), ...rows]);
  };
  const leave = (): void => {
    for (const node of [hair, dot]) node.setAttribute('visibility', 'hidden');
    o.tip.hide();
  };

  const chart = svg('svg', {
    class: 'lx-chart', width: o.width, height: HEIGHT, role: 'img',
    'aria-label': t(`${focused.skill.name}: ${total} XP на ${formatDay(o.to)}, было ${focused.values[0] ?? 0} на ${formatDay(o.from)}`, `${focused.skill.name}: ${total} XP on ${formatDay(o.to)}, was ${focused.values[0] ?? 0} on ${formatDay(o.from)}`),
    onpointermove: hover, onpointerleave: leave,
  },
    ...Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).flatMap((v) => [
      svg('line', { class: 'lx-grid', x1: PAD.left, x2: o.width - PAD.right, y1: y(v), y2: y(v) }),
      svg('text', { class: 'lx-tick', x: PAD.left - 8, y: y(v) + 4, 'text-anchor': 'end' }, String(v)),
    ]),
    ...ticks.map((i, n) => svg('text', {
      class: 'lx-tick', x: x(i), y: HEIGHT - 6, 'text-anchor': n === 0 ? 'start' : n === ticks.length - 1 ? 'end' : 'middle',
    }, formatDay(days[i]!))),
    ...series.filter((s) => s !== focused).map((s) =>
      svg('path', { class: 'lx-line is-context', d: pathOf(s.values.map((v, i) => [x(i), y(v)] as const)) })),
    svg('path', { class: 'lx-area', d: `${line}V${y(0)}H${x(0)}Z`, style: `fill:${focused.skill.color}` }),
    svg('path', { class: 'lx-line', d: line, style: `stroke:${focused.skill.color}` }),
    svg('circle', { class: 'lx-dot', cx: x(last), cy: y(total), r: 4.5, style: `fill:${focused.skill.color}` }),
    svg('text', { class: 'lx-end', x: x(last) + 10, y: y(total) + 5 }, String(total)),
    hair, dot,
  );
  return chart;
}

/** This week against the previous one, a pair of bars per skill. */
export function weekChart(ledger: readonly LedgerRow[], skills: readonly HeroSkill[], today: string): HTMLElement {
  const rows = skills.map((skill) => ({ skill, ...weekDelta(ledger, today, skill.id) }));
  const max = Math.max(1, ...rows.flatMap((r) => [r.now, r.before]));
  const bar = (value: number, style: string, kind: string): HTMLElement =>
    el('div', { class: 'lx-bar-line' },
      el('span', { class: `lx-bar ${kind}`, style: `width:${(Math.max(0, value) / max) * 82}%;${style}` }), el('span', { class: 'lx-bar-value' }, String(value)));
  return el('div', { class: 'lx-weeks' },
    el('div', { class: 'lx-legend' },
      el('span', {}, el('i', { class: 'is-now' }), t('последние 7 дней', 'last 7 days')), el('span', {}, el('i', { class: 'is-before' }), t('7 дней до них', '7 days before'))),
    ...rows.map((r) => el('div', { class: 'lx-week-row' },
      el('span', { class: 'lx-week-name' }, r.skill.name),
      el('div', {}, bar(r.now, `background:${r.skill.color}`, 'is-now'), bar(r.before, '', 'is-before')))));
}

const HEAT_LEVELS = [1, 40, 80, 130];

/** One cell per day, darker means more XP. Click opens the day. */
export function heatmap(ledger: readonly LedgerRow[], today: string, width: number, tip: Tip, onOpen: (date: string) => void): SVGSVGElement {
  const cell = 14;
  const gap = 3;
  const weeks = Math.max(8, Math.min(26, Math.floor((width - 24) / (cell + gap))));
  const start = addDays(today, -weekday(today) - (weeks - 1) * 7);
  const days = dayRange(start, today);
  const active = days.filter((d) => sumXp(ledger, undefined, d, d) > 0).length;
  return svg('svg', {
    class: 'lx-heat', width: 24 + weeks * (cell + gap), height: 7 * (cell + gap) + 18, role: 'img',
    'aria-label': t(`Активных дней: ${active} из ${days.length}`, `Active days: ${active} of ${days.length}`), onpointerleave: () => tip.hide(),
  },
    ...[t('пн', 'Mon'), t('ср', 'Wed'), t('пт', 'Fri')].map((name, i) => svg('text', { class: 'lx-tick', x: 0, y: i * 2 * (cell + gap) + 11 }, name)),
    ...days.map((date, i) => {
      const xp = sumXp(ledger, undefined, date, date);
      return svg('rect', {
        class: `lx-cell is-${HEAT_LEVELS.filter((min) => xp >= min).length}`, width: cell, height: cell,
        x: 24 + Math.floor(i / 7) * (cell + gap), y: (i % 7) * (cell + gap),
        onpointermove: (e: PointerEvent) => tip.show(e.clientX, e.clientY, [el('b', {}, `${xp} XP`), el('div', { class: 'lx-tip-head' }, formatDay(date))]),
        onclick: () => onOpen(date),
      });
    }),
    svg('text', { class: 'lx-tick', x: 24, y: 7 * (cell + gap) + 13 }, formatDay(start)),
    svg('text', { class: 'lx-tick', x: 24 + weeks * (cell + gap) - gap, y: 7 * (cell + gap) + 13, 'text-anchor': 'end' }, t('сегодня', 'today')),
  );
}

/** The same numbers as text: by day for a short window, by week for a long one. */
export function growthTable(o: Pick<GrowthOptions, 'ledger' | 'skills' | 'from' | 'to'>): HTMLElement {
  const span = daysBetween(o.from, o.to);
  const step = span <= 14 ? 1 : 7;
  const dates = Array.from({ length: Math.min(Math.floor(span / step), 13) + 1 }, (_, i) => addDays(o.to, -i * step));
  return el('details', { class: 'lx-table' }, el('summary', {}, t('Таблицей', 'As a table')),
    el('table', {},
      el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, t('Дата', 'Date')), ...o.skills.map((s) => el('th', { scope: 'col' }, s.name)))),
      el('tbody', {}, ...dates.map((d) => el('tr', {}, el('th', { scope: 'row' }, formatDay(d)), ...o.skills.map((s) => el('td', {}, String(sumXp(o.ledger, s.id, '', d)))))))));
}
