import { activeDays, type ActiveDay } from '../core/activity';
import { formatDay } from '../core/dates';
import { weekDelta } from '../core/xp';
import type { DashContext } from './context';
import { el, signed } from './dom';
import { t } from '../i18n';

const DAYS = 14;
const xpText = (xp: number): string => `${String(xp).replace('-', '−')} XP`;

/** The day is not over yet, so a smaller number is «so far» and not a defeat. */
function againstYesterday(now: number, before: number): string {
  if (now > before) return t(`Лучше, чем вчера: ${xpText(now)} против ${before}`, `Better than yesterday: ${xpText(now)} vs ${before}`);
  if (now === before) return now ? t(`Как вчера: ${xpText(now)}`, `Same as yesterday: ${xpText(now)}`) : t('Сегодня и вчера пока 0 XP', '0 XP today and yesterday so far');
  return t(`Сегодня пока ${xpText(now)}, вчера было ${before}`, `${xpText(now)} so far, yesterday was ${before}`);
}

function weekText(ctx: DashContext): string {
  const { now, before } = weekDelta(ctx.ledger, ctx.state.today);
  return before > 0
    ? t(`За неделю ${xpText(now)}, ${signed(now - before)} к прошлой`, `${xpText(now)} this week, ${signed(now - before)} vs the last one`)
    : t(`За неделю ${xpText(now)}`, `${xpText(now)} this week`);
}

function column(ctx: DashContext, { date, total, parts }: ActiveDay, top: number): HTMLElement {
  const name = `${formatDay(date)}: ${xpText(total)}`;
  const show = (e: PointerEvent): void => ctx.tip.show(e.clientX, e.clientY, [el('b', {}, xpText(total)), el('div', { class: 'lx-tip-head' }, formatDay(date)),
    ...parts.map((p) => el('div', {}, `${ctx.skills.find((s) => s.id === p.skill)?.name ?? p.skill} +${p.xp}`))]);
  const bars = parts.map((p) => el('i', { style: `height:${(p.xp / top) * 100}%;background:${ctx.colorOf(p.skill)}` }));
  const attrs = { class: 'lx-active-day', onpointermove: show, onpointerleave: () => ctx.tip.hide() };
  return ctx.state.entries.some((e) => e.date === date)
    ? el('button', { ...attrs, type: 'button', 'data-key': `active-${date}`, 'aria-label': name, onclick: () => { ctx.tip.hide(); ctx.openDay(date); } }, ...bars)
    : el('span', { ...attrs, role: 'img', 'aria-label': name }, ...bars);
}

/** Today against yesterday, and two weeks at a glance. Nothing to show before the first XP. */
export function activityCard(ctx: DashContext, more: HTMLElement): HTMLElement | null {
  if (!ctx.ledger.length) return null;
  const days = activeDays(ctx.ledger, ctx.skills, ctx.state.today, DAYS);
  const top = Math.max(1, ...days.map((d) => d.parts.reduce((sum, p) => sum + p.xp, 0)));
  return el('section', {}, el('h3', {}, t('Активность', 'Activity')),
    el('p', { class: 'lx-active-lead' }, againstYesterday(days.at(-1)!.total, days.at(-2)!.total)),
    el('div', { class: 'lx-active-days' }, ...days.map((d) => column(ctx, d, top))),
    el('p', { class: 'lx-active-ends' }, el('span', {}, formatDay(days[0]!.date)), el('span', {}, t('сегодня', 'today'))),
    el('p', { class: 'lx-compact-links' }, el('span', { class: 'lx-active-week' }, weekText(ctx)), more));
}
