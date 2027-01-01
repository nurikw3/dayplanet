import { addDays, formatDay } from '../../core/dates';
import { moments, type Moment, type Step } from '../../core/timeline';
import { levelOf, sumXp } from '../../core/xp';
import { deedCard, drawCharts, growthCard, hoverTip, pick, reviewSection, skillStrip, streakSwitch } from '../cards';
import { chapterCard } from '../chapterCard';
import { GlobeCache, OCEAN, skyAt, type DashContext, type Layout } from '../context';
import { el, present, signed } from '../dom';
import { echoCard } from '../echoCard';
import { goalsCard } from '../goalsCard';
import { bestTurn } from '../hero/globe';
import { paintStill } from '../hero/paint';
import { Stage } from '../hero/stage';
import { hoursCard } from '../hoursCard';
import { versusCard } from '../versusCard';
import { t } from '../../i18n';

const STILL_RADIUS = 20;
const spanOptions = () => [[1, t('день', 'day')], [7, t('неделя', 'week')], [30, t('месяц', 'month')]] as const;
const stepOptions = (): readonly (readonly [Step, string])[] => [['day', t('По дням', 'By day')], ['week', t('По неделям', 'By week')]];

/** Time is the menu: every day is a planet, and any of them stands next to its own past. */
export function createChronicle(first: DashContext): Layout {
  let ctx = first;
  const globes = new GlobeCache();
  const stage = new Stage('pair', {
    onPick: (hit) => {
      pick(ctx, hit);
      const date = hit.deed && ctx.deeds.find((d) => d.id === hit.deed)?.date;
      const moment = date && strip().find((m) => m.from <= date && date <= m.date);
      if (moment) ctx.set({ moment: moment.date });
    },
    onHover: (hit, x, y) => hoverTip(ctx, hit, x, y),
  });
  const then = el('p', { class: 'lx-pair-label' });
  const now = el('p', { class: 'lx-pair-label' });
  const middle = el('div', { class: 'lx-pair-middle' });
  const hero = el('section', { class: 'lx-hero lx-pair' }, stage.canvas, ctx.top, el('div', { class: 'lx-pair-body' }, then, middle, now));
  const days = el('div', { class: 'lx-days' });
  const panels = el('div', { class: 'lx-panels' });
  stage.listenOn(hero);

  const firstDay = (): string | null => ctx.state.reviews.map((r) => r.date).sort()[0] ?? null;
  const strip = (): Moment[] => moments(firstDay(), ctx.state.today, ctx.ui.step);
  /** The chosen moment, or the last one with something in it. */
  const current = (): Moment => {
    const all = strip();
    const busy = [...all].reverse().find((m) => ctx.state.reviews.some((r) => r.date >= m.from && r.date <= m.date));
    return all.find((m) => m.date === ctx.ui.moment) ?? busy ?? all.at(-1)!;
  };

  const growth = (from: string, to: string): HTMLElement => {
    const [before, after] = [levelOf(sumXp(ctx.ledger, undefined, '', from)).level, levelOf(sumXp(ctx.ledger, undefined, '', to)).level];
    const gained = sumXp(ctx.ledger, undefined, addDays(from, 1), to);
    const past = globes.at(ctx, from).skills;
    const present = globes.at(ctx, to).skills;
    return el('div', { class: 'lx-pair-growth' },
      el('h1', { class: 'lx-title' }, before === after ? t(`Уровень ${after}`, `Level ${after}`) : t(`Уровень ${before} → ${after}`, `Level ${before} → ${after}`)),
      el('p', { class: 'lx-pair-sum' }, gained ? t(`${signed(gained)} XP между этими планетами`, `${signed(gained)} XP between these planets`) : t('Планета держится такой же', 'The planet holds steady')),
      el('ul', { class: 'lx-pair-rows' }, ...present.map((s, i) => {
        const was = past[i]!;
        return el('li', { class: s.xp > was.xp ? 'is-up' : '' }, el('i', { style: `background:${s.color}` }), el('span', {}, s.name),
          el('span', { class: 'lx-pair-level' }, was.level === s.level ? t(`ур ${s.level}`, `lv ${s.level}`) : t(`ур ${was.level} → ${s.level}`, `lv ${was.level} → ${s.level}`)),
          el('b', {}, s.xp === was.xp ? '·' : signed(s.xp - was.xp)));
      })));
  };

  const dayButton = (moment: Moment, chosen: Moment, turn: number): HTMLElement => {
    const { globe, skills } = globes.at(ctx, moment.date);
    const canvas = el('canvas', { 'aria-hidden': 'true' });
    paintStill(canvas, globe, STILL_RADIUS, turn, skills.map((s) => s.fog));
    const active = ctx.skills.filter((s) => sumXp(ctx.ledger, s.id, moment.from, moment.date) > 0);
    const xp = sumXp(ctx.ledger, undefined, moment.from, moment.date);
    const name = moment.from === moment.date ? formatDay(moment.date) : `${formatDay(moment.from)} – ${formatDay(moment.date)}`;
    return el('button', {
      type: 'button', class: xp ? 'lx-day' : 'lx-day is-quiet', 'data-key': `day-${moment.date}`, 'aria-pressed': String(moment.date === chosen.date),
      'aria-label': t(`${name}: ${xp ? `${xp} XP, ${active.map((s) => s.name).join(', ')}` : 'без дел'}`, `${name}: ${xp ? `${xp} XP, ${active.map((s) => s.name).join(', ')}` : 'no deeds'}`),
      onclick: () => ctx.set({ moment: moment.date, deed: null }),
    }, canvas, el('span', { class: 'lx-day-date' }, name),
      el('span', { class: 'lx-day-dots' }, ...active.map((s) => el('i', { style: `background:${s.color}` }))),
      el('span', { class: 'lx-day-xp' }, xp ? signed(xp) : t('тихо', 'quiet')));
  };

  const detail = (moment: Moment): HTMLElement => {
    const inside = ctx.state.reviews.filter((r) => r.date >= moment.from && r.date <= moment.date).sort((a, b) => b.date.localeCompare(a.date));
    if (!inside.length) {
      return el('section', { class: 'lx-card' }, el('h3', {}, formatDay(moment.date)),
        el('p', { class: 'lx-empty' }, t('В этот день разбора нет. Планета никуда не делась: всё набранное остаётся.', 'No review on this day. The planet is still here: nothing you earned goes away.')));
    }
    if (inside.length === 1) {
      const upTo = { ...ctx.state, reviews: ctx.state.reviews.filter((r) => r.date <= moment.date) };
      return el('div', { class: 'lx-stack' }, versusCard(upTo, ctx.colorOf), reviewSection(ctx, inside[0]));
    }
    return el('section', { class: 'lx-card' }, el('h3', {}, `${formatDay(moment.from)} – ${formatDay(moment.date)}`),
      el('ul', { class: 'lx-headlines' }, ...inside.map((r) => el('li', {},
        el('button', { type: 'button', class: 'lx-link', onclick: () => ctx.openDay(r.date) }, formatDay(r.date)), el('span', {}, r.headline)))));
  };

  const choice = <T extends string | number>(label: string, options: readonly (readonly [T, string])[], value: T, onPick: (v: T) => void): HTMLElement =>
    el('div', { class: 'lx-switch', role: 'group', 'aria-label': label }, ...options.map(([id, name]) =>
      el('button', { type: 'button', 'data-key': `${label}-${id}`, 'aria-pressed': String(id === value), onclick: () => onPick(id) }, name)));

  return {
    root: el('div', {}, hero, days, panels),
    render(next) {
      ctx = next;
      const moment = current();
      const from = addDays(moment.date, -ctx.ui.span);
      const [before, after] = [globes.at(ctx, from), globes.at(ctx, moment.date)];
      stage.setGlobes([{ ...before, sky: skyAt(ctx, from) }, { ...after, sky: skyAt(ctx, moment.date) }]);
      stage.select(ctx.ui.deed, ctx.ui.focus);
      then.replaceChildren(el('b', {}, formatDay(from)), t('ты тогда', 'you then'));
      now.replaceChildren(el('b', {}, formatDay(moment.date)), moment.date === ctx.state.today ? t('ты сейчас', 'you now') : t('выбранный день', 'chosen day'));
      const card = ctx.ui.deed === OCEAN ? null : deedCard(ctx);
      middle.replaceChildren(...present(
        el('div', { class: 'lx-pair-span' }, el('span', { class: 'lx-hint' }, t('разница', 'distance')), choice(t('Разница', 'Distance'), spanOptions(), ctx.ui.span, (span) => ctx.set({ span }))),
        card ?? growth(from, moment.date), streakSwitch(ctx), ctx.reader));
      const turn = bestTurn(globes.at(ctx).globe);
      const list = el('div', { class: 'lx-day-list' }, ...strip().map((m) => dayButton(m, moment, turn)));
      days.replaceChildren(el('header', { class: 'lx-card-head' }, el('h3', {}, t('Как росла планета', 'How the planet grew')), choice(t('Шаг', 'Step'), stepOptions(), ctx.ui.step, (step) => ctx.set({ step, moment: null }))), list);
      panels.replaceChildren(...present(el('div', { class: 'lx-row is-even' }, detail(moment), ctx.quests.root),
        echoCard(ctx), goalsCard(ctx), skillStrip(ctx), growthCard(ctx), hoursCard(ctx), chapterCard(ctx)));
    },
    measure(next) {
      drawCharts(next, panels);
      const list = days.querySelector<HTMLElement>('.lx-day-list');
      const chosen = list?.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (list && chosen) list.scrollLeft = chosen.offsetLeft - list.clientWidth / 2;
    },
    setTyping: (isTyping) => stage.setTyping(isTyping),
    destroy: () => stage.destroy(),
  };
}
