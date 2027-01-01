import { shownTitle } from '../core/goalSteps';
import { formatDay } from '../core/dates';
import type { Review, StreakLook, Suggestion } from '../core/types';
import { depthLabels, chartStart, gainXp, levelOf, sumXp, weekDelta } from '../core/xp';
import { growthChart, growthTable, heatmap, weekChart } from './charts';
import { OCEAN, type DashContext } from './context';
import { nextDeed, struckDeeds } from '../core/deeds';
import { goalOfSite } from '../core/goals';
import { daysText, el, signed } from './dom';
import { gainEditor, struckLine } from './gainEditor';
import { goalAnswer } from './goalsCard';
import { landShareOf } from './hero/globe';
import type { Hit } from './hero/planetScene';
import { drawHours } from './hoursChart';
import { spriteTitle, landmarkLabel } from './hero/sprites';
import { reviewCard } from './reviewCard';
import { t } from '../i18n';

const rangeOptions = () => [[30, t('30 дней', '30 days')], [90, t('90 дней', '90 days')], [365, t('Год', 'Year')]] as const;
const EVIDENCE_COUNT = 5;

/** A click on a light opens that deed, on a building site its goal, on land the latest one of the skill and then older, on water the ocean. */
export function pick(ctx: DashContext, hit: Hit): void {
  if (!hit.skill) { ctx.set({ deed: OCEAN }); return; }
  const deed = hit.deed ?? nextDeed(ctx.deeds, hit.skill, ctx.ui.deed)?.id ?? null;
  ctx.set({ focus: hit.skill, deed, tab: 'skill' });
}

export function hoverTip(ctx: DashContext, hit: Hit | null, x: number, y: number): void {
  if (!hit) { ctx.tip.hide(); return; }
  const goal = goalOfSite(ctx.goals, hit.deed)?.goal;
  const deed = ctx.deeds.find((d) => d.id === hit.deed);
  const skill = ctx.skills.find((s) => s.id === hit.skill);
  const landmark = deed && landmarkLabel(deed);
  if (goal) ctx.tip.show(x, y, [el('b', {}, goal.text), el('div', { class: 'lx-tip-head' }, t(`Большая цель${hit.sprite ? ` · ${spriteTitle(hit.sprite).toLowerCase()}` : ''}`, `Big goal${hit.sprite ? ` · ${spriteTitle(hit.sprite).toLowerCase()}` : ''}`))]);
  else if (deed) ctx.tip.show(x, y, [el('b', {}, deed.gain.what), ...(landmark ? [el('div', { class: 'lx-tip-head' }, landmark)] : []),
    el('div', { class: 'lx-tip-head' }, `${formatDay(deed.date)} · +${gainXp(deed.gain)} XP`)]);
  else if (skill) ctx.tip.show(x, y, [el('b', {}, skill.name), el('div', { class: 'lx-tip-head' }, t(`уровень ${skill.level} · ${skill.xp} XP`, `level ${skill.level} · ${skill.xp} XP`)),
    skill.fog > 0 && el('div', { class: 'lx-tip-head' }, t(`в тумане: ${daysText(skill.idle ?? 0)} без дел`, `in the fog: ${daysText(skill.idle ?? 0)} without deeds`))].filter((row): row is HTMLElement => Boolean(row)));
  else ctx.tip.hide();
}

/** What the planet answers when touched. Empty when nothing is chosen. */
export function deedCard(ctx: DashContext): HTMLElement | null {
  const { ui, deeds, skills } = ctx;
  if (!ui.deed) return null;
  const close = el('button', { type: 'button', class: 'lx-close', 'aria-label': t('Закрыть', 'Close'), onclick: () => ctx.set({ deed: null }) }, '×');
  if (ui.deed === OCEAN) {
    const share = Math.round(landShareOf(sumXp(ctx.ledger)) * 100);
    return el('article', { class: 'lx-deed', 'aria-live': 'polite', style: '--skill:#5B8BD6' }, close,
      el('p', { class: 'lx-deed-what' }, t('Океан', 'Ocean')),
      el('p', { class: 'lx-deed-meta' }, share ? t(`Суша занимает ${share}% планеты. Каждое дело поднимает её ещё немного.`, `Land covers ${share}% of the planet. Every deed raises a little more of it.`) : t('Первое дело поднимет первый остров.', 'Your first deed will raise the first island.')));
  }
  const goal = goalOfSite(ctx.goals, ui.deed);
  if (goal) return goalAnswer(ctx, goal, close);
  const deed = deeds.find((d) => d.id === ui.deed);
  const skill = skills.find((s) => s.id === deed?.gain.skill);
  if (!deed || !skill) {
    const struck = struckDeeds(ctx.state.reviews, ctx.state.skills).find((d) => d.id === ui.deed);
    return struck ? el('article', { class: 'lx-deed', 'aria-live': 'polite', style: `--skill:${ctx.colorOf(struck.gain.skill)}` }, close, struckLine(ctx, struck.date, struck.gain, 'planet')) : null;
  }
  const next = nextDeed(deeds, skill.id, deed.id);
  const landmark = landmarkLabel(deed);
  return el('article', { class: 'lx-deed', 'aria-live': 'polite', style: `--skill:${skill.color}` }, close,
    el('p', { class: 'lx-deed-meta' }, [skill.name, formatDay(deed.date), skill.fog > 0 && t('туман, его разгонит одно новое дело', 'fog, one new deed will clear it')].filter(Boolean).join(' · ')),
    el('p', { class: 'lx-deed-what' }, deed.gain.what),
    landmark && el('p', { class: 'lx-deed-meta' }, landmark),
    el('q', { class: 'lx-quote' }, deed.gain.quote),
    el('div', { class: 'lx-deed-foot' },
      el('b', {}, `+${gainXp(deed.gain)} XP`), el('span', {}, depthLabels()[deed.gain.depth - 1] ?? ''),
      el('button', { type: 'button', class: 'lx-link', 'data-key': 'deed-open', onclick: () => ctx.openDay(deed.date, deed.gain.quote) }, t('К записи', 'Open entry')),
      next && next.id !== deed.id && el('button', { type: 'button', class: 'lx-link', 'data-key': 'deed-next', onclick: () => ctx.set({ deed: next.id }) }, t('Ещё дело', 'Another deed'))),
    gainEditor(ctx, deed.date, deed.gain, 'planet'));
}

export function levelBar(ctx: DashContext): HTMLElement {
  const { level, into, need } = levelOf(sumXp(ctx.ledger));
  return el('div', { class: 'lx-level-bar' },
    el('div', { class: 'lx-meter' }, el('span', { style: `width:${(into / need) * 100}%` })),
    el('span', { class: 'lx-hint' }, t(`ещё ${need - into} XP до уровня ${level + 1}`, `${need - into} XP to level ${level + 1}`)));
}

/** The level tells how much was done, the title under it tells what was gone through. */
export function levelTitle(ctx: DashContext): HTMLElement {
  const earned = shownTitle(ctx.state.goals, ctx.state.title);
  return el('h1', { class: 'lx-title' }, t(`Уровень ${levelOf(sumXp(ctx.ledger)).level}`, `Level ${levelOf(sumXp(ctx.ledger)).level}`),
    earned && el('span', { class: 'lx-rank', title: t(`За цель: ${earned.goal.text}`, `For the goal: ${earned.goal.text}`) }, earned.title));
}

export function facts(ctx: DashContext): HTMLElement {
  const { today } = ctx.state;
  const { days, best } = ctx.streaks.diary;
  const week = weekDelta(ctx.ledger, today);
  const fact = (value: string, label: string): HTMLElement => el('div', { class: 'lx-fact' }, el('b', {}, value), el('span', {}, label));
  return el('div', { class: 'lx-facts' },
    fact(`${week.now} XP`, week.before && week.now > week.before ? t(`за 7 дней, ${signed(week.now - week.before)} к прошлым`, `in 7 days, ${signed(week.now - week.before)} vs the week before`) : t('за 7 дней', 'in 7 days')),
    days > 0 && fact(daysText(days), best > days ? t(`стрик дневника, рекорд ${best}`, `diary streak, best ${best}`) : t('стрик дневника', 'diary streak')));
}

const lookOptions = (): readonly (readonly [StreakLook, string])[] => [['rings', t('Кольца', 'Rings')], ['satellites', t('Спутники', 'Moons')], ['aurora', t('Сияние', 'Aurora')]];

/** How streaks look around the planet. Without a streak there is nothing to choose. */
export function streakSwitch(ctx: DashContext): HTMLElement | null {
  const { diary, habits } = ctx.streaks;
  if (!diary.days && !habits.some((h) => h.days)) return null;
  return el('div', { class: 'lx-look' }, el('span', { class: 'lx-hint' }, t('стрик', 'streak')),
    el('div', { class: 'lx-switch', role: 'group', 'aria-label': t('Вид стрика', 'How the streak looks') }, ...lookOptions().map(([id, name]) =>
      el('button', { type: 'button', 'data-key': `look-${id}`, 'aria-pressed': String(id === ctx.state.streakLook), onclick: () => ctx.actions.setStreakLook(id) }, name))));
}

/** Doubles as the filter for everything below it, and turns the planet to the skill. */
export function skillStrip(ctx: DashContext): HTMLElement {
  return el('div', { class: 'lx-skills', role: 'group', 'aria-label': t('Навык', 'Skill') }, ...ctx.skills.map((s) => {
    const { into, need } = levelOf(s.xp);
    const week = weekDelta(ctx.ledger, ctx.state.today, s.id);
    return el('button', {
      type: 'button', class: 'lx-skill', style: `--skill:${s.color}`, 'data-key': `skill-${s.id}`, 'aria-pressed': String(s.id === ctx.ui.focus),
      onclick: () => ctx.set({ focus: s.id, deed: nextDeed(ctx.deeds, s.id, ctx.ui.deed)?.id ?? null }),
    },
      el('span', { class: 'lx-skill-name' }, s.name),
      el('span', { class: 'lx-skill-level' }, t('ур ', 'lv '), el('b', {}, String(s.level))),
      el('span', { class: 'lx-meter' }, el('span', { style: `width:${(into / need) * 100}%` })),
      el('span', { class: 'lx-skill-week' }, s.fog > 0 ? t(`в тумане, ${daysText(s.idle ?? 0)}`, `in the fog, ${daysText(s.idle ?? 0)}`) : week.now ? t(`${signed(week.now)} за неделю`, `${signed(week.now)} this week`) : t('на этой неделе отдыхает', 'resting this week')));
  }));
}

export function growthCard(ctx: DashContext): HTMLElement {
  const { ledger, skills, state, ui } = ctx;
  const skill = skills.find((s) => s.id === ui.focus) ?? skills[0]!;
  const evidence = ctx.deeds.filter((d) => d.gain.skill === skill.id).slice(0, EVIDENCE_COUNT);
  return el('section', { class: 'lx-card lx-growth' },
    el('header', { class: 'lx-card-head' }, el('h3', {}, el('i', { style: `background:${skill.color}` }), t(`${skill.name}: накопленный опыт`, `${skill.name}: XP over time`)),
      el('div', { class: 'lx-switch', role: 'group', 'aria-label': t('Период', 'Period') }, ...rangeOptions().map(([days, label]) =>
        el('button', { type: 'button', 'data-key': `range-${days}`, 'aria-pressed': String(days === ui.range), onclick: () => ctx.set({ range: days }) }, label)))),
    el('div', { class: 'lx-plot' }),
    el('p', { class: 'lx-hint' }, t('Серым остальные навыки. Наведи, чтобы сравнить.', 'Other skills are grey. Hover to compare.')),
    growthTable({ ledger, skills, from: chartStart(ledger, state.today, ui.range), to: state.today }),
    el('h4', {}, t('За что начислено', 'What earned it')),
    evidence.length
      ? el('ul', { class: 'lx-evidence' }, ...evidence.map(({ id, date, gain }) => el('li', { class: id === ui.deed && 'is-chosen' },
        el('button', { type: 'button', class: 'lx-evidence-row', title: t('Открыть запись', 'Open entry'), onclick: () => ctx.openDay(date, gain.quote) },
          el('span', { class: 'lx-link' }, formatDay(date)),
          el('span', { class: 'lx-evidence-what' }, gain.what, el('small', {}, depthLabels()[gain.depth - 1]!)),
          el('b', {}, `+${gainXp(gain)}`)))))
      : el('p', { class: 'lx-empty' }, t(`Когда в записи появится что-то по теме «${skill.name}», линия пойдёт вверх.`, `Once an entry mentions something about "${skill.name}", the line will go up.`)));
}

export function reviewSection(ctx: DashContext, review: Review | undefined): HTMLElement {
  const { skills, quests } = ctx.state;
  const take = (s: Suggestion): void => { ctx.actions.quests.add(s.text, s.skill).catch((e: Error) => ctx.notify(e.message)); };
  return el('section', { class: 'lx-card' },
    el('header', { class: 'lx-card-head' }, el('h3', {}, review ? t(`Разбор: ${formatDay(review.date)}`, `Review: ${formatDay(review.date)}`) : t('Разбор дня', 'Review of the day')),
      review && el('button', { type: 'button', class: 'lx-link', onclick: () => ctx.openDay(review.date) }, t('К записи', 'Open entry'))),
    review
      ? reviewCard({ review, skills, onTake: take, onOpen: (gain) => ctx.openDay(review.date, gain.quote), editor: (gain) => gainEditor(ctx, review.date, gain, 'review'), struck: (gain) => struckLine(ctx, review.date, gain, 'review'), isTaken: (s) => quests.some((q) => q.text === s.text) })
      : el('p', { class: 'lx-empty' }, t('Здесь будет разбор последней записи: что засчитано, за какие слова и как этот день смотрится рядом с прошлыми.', 'The review of your latest entry will appear here: what counted, which words earned it, and how the day compares with the ones before.')));
}

export const lastReview = (ctx: DashContext): Review | undefined => [...ctx.state.reviews].sort((a, b) => b.date.localeCompare(a.date))[0];

export function compareCard(ctx: DashContext): HTMLElement {
  return el('section', { class: 'lx-card' },
    el('header', { class: 'lx-card-head' }, el('h3', {}, t('Ты против себя', 'You vs you'))), weekChart(ctx.ledger, ctx.skills, ctx.state.today),
    el('h4', {}, t('Активные дни', 'Active days')), el('div', { class: 'lx-heat-box' }));
}

/** Fills the chart boxes that a layout has put on the page. */
export function drawCharts(ctx: DashContext, root: HTMLElement): void {
  const plot = root.querySelector('.lx-plot');
  const heat = root.querySelector('.lx-heat-box');
  const { ledger, skills, tip, state: { today }, ui } = ctx;
  if (plot?.clientWidth) plot.replaceChildren(growthChart({ ledger, skills, focus: ui.focus, from: chartStart(ledger, today, ui.range), to: today, width: plot.clientWidth, tip }));
  if (heat?.clientWidth) heat.replaceChildren(heatmap(ledger, today, heat.clientWidth, tip, (date) => ctx.openDay(date)));
  drawHours(ctx, root);
}
