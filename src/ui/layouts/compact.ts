import { periodName } from '../../core/chapters';
import { compareDays } from '../../core/compare';
import { formatDay } from '../../core/dates';
import { hoursText } from '../../core/hours';
import { todayQuests } from '../../core/quests';
import { habitKey } from '../../core/streaks';
import type { Quest } from '../../core/types';
import { gainXp } from '../../core/xp';
import { activityCard } from '../activityCard';
import { AwardPage } from '../awardPage';
import { compareCard, deedCard, drawCharts, growthCard, hoverTip, lastReview, levelBar, levelTitle, pick, reviewSection, skillStrip } from '../cards';
import { chapterCard } from '../chapterCard';
import { GlobeCache, skyAt, type DashContext, type Layout, type SideTab, type UiState } from '../context';
import { daysText, el, present, signed } from '../dom';
import { echoCard, echoLine } from '../echoCard';
import { goalsCard } from '../goalsCard';
import { Stage } from '../hero/stage';
import { hoursCard } from '../hoursCard';
import { hoursIn } from '../hoursChart';
import { pencil } from '../icons';
import { PageScroll } from '../pageScroll';
import { removeButton } from '../removeButton';
import { versusCard } from '../versusCard';
import { quoted, t } from '../../i18n';

type Page = 'today' | 'growth' | 'goals' | 'awards';
type Fold = 'review' | 'quests' | 'activity' | 'echo' | 'hours' | 'chapter';
const FOLD_PAGE: Record<Fold, Page> = { review: 'today', quests: 'today', activity: 'today', echo: 'today', hours: 'growth', chapter: 'goals' };

const pageOptions = (): readonly (readonly [Page, string])[] => [['today', t('Сегодня', 'Today')], ['growth', t('Рост', 'Growth')], ['goals', t('Цели', 'Goals')], ['awards', t('Достижения', 'Awards')]];
/** Where a tab of the other views lives here. */
const PAGE_OF: Record<SideTab, Page> = { day: 'today', skill: 'growth', quests: 'goals', chapter: 'goals' };
const MAX_QUESTS = 7;
const MAX_DEEDS = 5;
const RANGE_TEXT = (days: number): string => (days === 365 ? t('за год', 'over the year') : t(`за ${days} дней`, `in ${days} days`));

/** One page in four screens: what happened today, how it grows, what it is for, what has been reached. The tabs follow the scrolling. */
export function createCompact(first: DashContext): Layout {
  let ctx = first;
  /** What is unfolded. One thing on each screen, so the page stays short and nothing closes out of sight. */
  let folds: Partial<Record<Page, Fold>> = first.ui.tab === 'chapter' ? { goals: 'chapter' } : {};
  const isUnfolded = (id: Fold): boolean => folds[FOLD_PAGE[id]] === id;
  let shown: Page = 'today';
  /** Where to go once everything is drawn. */
  let target: Page | null = PAGE_OF[first.ui.tab] === 'today' ? null : PAGE_OF[first.ui.tab];
  let isFirst = true;
  const globes = new GlobeCache();
  /** A touched planet answers here, without leaving the page. */
  const stay = (): DashContext => ({ ...ctx, set: (patch: Partial<UiState>) => ctx.set({ ...patch, tab: 'day' }) });
  const stage = new Stage('overview', { onPick: (hit) => pick(stay(), hit), onHover: (hit, x, y) => hoverTip(ctx, hit, x, y) });
  const tabs = el('div', { class: 'lx-switch lx-compact-tabs', role: 'group', 'aria-label': t('Страница', 'Page') });
  const head = el('div', { class: 'lx-compact-head' });
  const answer = el('div', { class: 'lx-compact-answer' });
  const today = el('div', { class: 'lx-compact-today' });
  const hero = el('div', { class: 'lx-compact-hero' }, stage.canvas, answer, today);
  const growth = el('div', { class: 'lx-compact-page' });
  const goals = el('div', { class: 'lx-compact-page' });
  const awards = new AwardPage(first, globes);
  const pages = el('div', {}, growth, goals);
  const root = el('div', { class: 'lx-compact' }, head, hero, pages, awards.root);
  const markTab = (): void => tabs.querySelectorAll<HTMLElement>('[data-page]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.page === shown)));
  const scroll = new PageScroll<Page>(root, head, [['today', hero], ['growth', growth], ['goals', goals], ['awards', awards.root]], (id) => { shown = id; markTab(); });
  stage.listenOn(hero);

  const toggle = (next: Fold, focus?: string) => (): void => {
    folds = { ...folds, [FOLD_PAGE[next]]: isUnfolded(next) ? undefined : next };
    ctx.set({});
    if (focus && isUnfolded(next)) root.querySelector<HTMLElement>(`[data-key="${CSS.escape(focus)}"]`)?.focus();
  };
  const link = (key: string, text: string, onclick: () => void, isOpen?: boolean): HTMLElement =>
    el('button', { type: 'button', class: 'lx-link', 'data-key': key, 'aria-expanded': isOpen === undefined ? null : String(isOpen), onclick }, text);

  /** One line with the answer; the whole card is a click away. */
  const line = (id: Fold, name: string, text: string, open: string, card: () => HTMLElement | null): HTMLElement => {
    const isOpen = isUnfolded(id);
    return el('section', { class: 'lx-fold' },
      el('p', { class: 'lx-fold-line' }, el('span', {}, el('b', {}, name), ` ${text}`), link(`fold-${id}`, isOpen ? t('Свернуть', 'Fold') : open, toggle(id), isOpen)),
      isOpen && card());
  };

  /** Last year's January must not pass for this one. */
  const dayWithYear = (date: string): string => (date.slice(0, 4) === ctx.state.today.slice(0, 4) ? formatDay(date) : `${formatDay(date)} ${date.slice(0, 4)}`);

  const daySummary = (): HTMLElement => {
    const review = lastReview(ctx);
    if (!review) return el('section', {}, el('h3', {}, t('Сегодня', 'Today')), el('p', { class: 'lx-empty' }, t('Здесь появится итог последней записи.', 'The summary of your latest entry will appear here.')));
    if (isUnfolded('review')) return el('section', {}, el('p', { class: 'lx-compact-links' }, link('fold-review', t('Свернуть разбор', 'Fold review'), toggle('review'), true)), reviewSection(ctx, review));
    const deeds = ctx.deeds.filter((d) => d.date === review.date);
    return el('section', {},
      el('h3', {}, review.date === ctx.state.today ? t('Сегодня', 'Today') : t(`Последняя запись: ${dayWithYear(review.date)}`, `Latest entry: ${dayWithYear(review.date)}`)),
      el('p', { class: 'lx-compact-lead' }, review.headline),
      el('ul', {}, ...deeds.slice(0, MAX_DEEDS).map(({ id, gain }) => el('li', {},
        el('button', { type: 'button', class: 'lx-compact-deed', 'data-key': `brief-${id}`, 'aria-pressed': String(id === ctx.ui.deed), onclick: () => ctx.set({ focus: gain.skill, deed: id === ctx.ui.deed ? null : id }) },
          el('i', { style: `background:${ctx.colorOf(gain.skill)}` }), el('span', {}, gain.what), el('b', {}, signed(gainXp(gain))))))),
      el('p', { class: 'lx-compact-links' }, link('fold-review', deeds.length > MAX_DEEDS ? t(`Весь разбор, дел: ${deeds.length}`, `Full review, ${deeds.length} deeds`) : t('Весь разбор', 'Full review'), toggle('review'), false)));
  };

  const questRow = (quest: Quest): HTMLElement => {
    const habit = quest.repeat === 'day' && ctx.streaks.habits.find((h) => h.key === habitKey(quest));
    // The tick is what the streak grows from, so it stays in sight after it.
    const mark = habit && habit.days > 0 ? t(`стрик ${daysText(habit.days)}`, `streak ${daysText(habit.days)}`) : !quest.done && quest.due && quest.due < ctx.state.today ? t(`с ${formatDay(quest.due)}`, `since ${formatDay(quest.due)}`) : null;
    const change = (e: Event): void => {
      const box = e.currentTarget as HTMLInputElement;
      ctx.actions.quests.toggle(quest).catch((error: Error) => { box.checked = quest.done; ctx.notify(error.message); });
    };
    return el('label', { class: quest.done ? 'lx-quest is-done' : 'lx-quest', style: quest.skill && `--skill:${ctx.colorOf(quest.skill)}` },
      el('input', { type: 'checkbox', checked: quest.done, 'data-key': `brief-quest-${quest.path}-${quest.skill}-${quest.text}`, onchange: change }),
      el('span', { class: 'lx-quest-text' }, quest.priority > 0 && el('b', { class: 'lx-prio', title: t('Важность', 'Priority') }, '!'.repeat(quest.priority)), quest.text),
      mark && el('span', { class: 'lx-quest-xp' }, mark),
      el('button', { type: 'button', class: 'lx-quest-pencil', 'data-key': `brief-edit-${quest.path}-${quest.raw}`, title: t('Изменить', 'Change'), 'aria-label': t(`Изменить квест «${quest.text}»`, `Change the quest "${quest.text}"`), onclick: (e: Event) => { e.preventDefault(); toggle('quests')(); ctx.quests.edit(quest); } }, pencil()),
      removeButton(quest, () => { ctx.actions.quests.remove(quest).catch((error: Error) => ctx.notify(error.message)); }));
  };

  const questSummary = (): HTMLElement => {
    if (isUnfolded('quests')) return el('section', {}, el('p', { class: 'lx-compact-links' }, link('fold-quests', t('Свернуть квесты', 'Fold quests'), toggle('quests'), true)), ctx.quests.root);
    const { now, later, done } = todayQuests(ctx.state.quests, ctx.state.today);
    const rows = [...now, ...done].slice(0, MAX_QUESTS);
    const hidden = now.length + done.length - rows.length;
    const rest = hidden ? t(`Ещё ${hidden + later}`, `${hidden + later} more`) : later ? t(`Ещё ${later} на потом`, `${later} more for later`) : t('Все квесты', 'All quests');
    return el('section', {}, el('h3', {}, t('Квесты на сегодня', 'Quests for today')),
      rows.length ? el('div', { class: 'lx-compact-quests' }, ...rows.map(questRow)) : el('p', { class: 'lx-empty' }, t('На сегодня ничего не назначено.', 'Nothing planned for today.')),
      el('p', { class: 'lx-compact-links' }, link('fold-quests', rest, toggle('quests'), false), link('brief-add', t('Добавить', 'Add'), toggle('quests', 'quest-text'))));
  };

  const activity = (): HTMLElement | null => {
    const isOpen = isUnfolded('activity');
    const card = activityCard(ctx, link('fold-activity', isOpen ? t('Свернуть', 'Fold') : t('Подробнее', 'More'), toggle('activity'), isOpen));
    if (isOpen) card?.append(el('div', { class: 'lx-active-more' }, compareDays(ctx.state.reviews, ctx.state.skills) && versusCard(ctx.state, ctx.colorOf), compareCard(ctx)));
    return card;
  };

  const echo = (): HTMLElement | null => {
    const text = echoLine(ctx);
    return text ? line('echo', t('Привет из прошлого:', 'Hello from the past:'), text, t('Открыть', 'Open'), () => echoCard(ctx)) : null;
  };

  const hours = (): HTMLElement | null => {
    const { timed, total, skills } = hoursIn(ctx);
    const top = [...skills].sort((a, b) => b.minutes - a.minutes)[0];
    const name = ctx.skills.find((s) => s.id === top?.skill)?.name;
    return timed ? line('hours', hoursText(total), t(`${RANGE_TEXT(ctx.ui.range)}${name ? `, больше всего ${name}` : ''}`, `${RANGE_TEXT(ctx.ui.range)}${name ? `, mostly ${name}` : ''}`), t('По неделям', 'By week'), () => hoursCard(ctx)) : null;
  };

  const chapter = (): HTMLElement => {
    const latest = [...ctx.state.chapters].sort((a, b) => b.to.localeCompare(a.to))[0];
    return latest
      ? line('chapter', t('Глава:', 'Chapter:'), `${periodName(latest)}, ${quoted(latest.title)}`, t('Читать', 'Read'), () => chapterCard(ctx))
      : line('chapter', t('Глава:', 'Chapter:'), t('что видно за неделю или месяц', 'what a week or a month shows'), t('Открыть', 'Open'), () => chapterCard(ctx));
  };

  const growthCards = (): HTMLElement[] => {
    // The strip also picks a deed for the planet, which is on another page.
    const strip = skillStrip({ ...ctx, set: ({ focus = ctx.ui.focus }) => ctx.set({ focus, deed: null }) });
    return present(strip, growthCard(ctx), hours(), el('section', { class: 'lx-fold' }, el('p', { class: 'lx-fold-line' },
      el('span', {}, el('b', {}, t('Планета тогда и сейчас', 'Your planet then and now')), t(' рядом', ' side by side')), link('to-chronicle', t('Открыть Хронику', 'Open Chronicle'), () => ctx.actions.setLayout('chronicle')))));
  };

  return {
    root,
    render(next) {
      if (PAGE_OF[next.ui.tab] !== PAGE_OF[ctx.ui.tab]) target = PAGE_OF[next.ui.tab];
      ctx = next;
      scroll.keep();
      tabs.replaceChildren(...pageOptions().map(([id, name]) => el('button', { type: 'button', 'data-key': `page-${id}`, 'data-page': id, onclick: () => scroll.go(id) }, name)));
      markTab();
      if (ctx.reader.parentElement !== head) head.replaceChildren(ctx.top, tabs, ctx.reader);
      const planet = globes.at(ctx);
      stage.setGlobes([{ ...planet, sky: skyAt(ctx) }], true);
      stage.select(ctx.ui.deed, ctx.ui.focus);
      answer.replaceChildren(...present(deedCard(ctx) ?? el('div', { class: 'lx-compact-level' }, levelTitle(ctx), levelBar(ctx))));
      today.replaceChildren(...present(daySummary(), questSummary(), activity(), echo()));
      growth.replaceChildren(...growthCards());
      goals.replaceChildren(goalsCard(ctx), chapter());
      awards.render(ctx);
    },
    measure(next) {
      drawCharts(next, pages);
      drawCharts(next, today);
      scroll.restore();
      const [id, isOpening] = [target, isFirst];
      [target, isFirst] = [null, false];
      if (!id) return;
      // Another view may have left the user at the goals: then the page opens there, once it is on screen.
      if (isOpening) requestAnimationFrame(() => requestAnimationFrame(() => scroll.go(id, false)));
      else scroll.go(id);
    },
    setTyping: (isTyping) => { stage.setTyping(isTyping); awards.setTyping(isTyping); },
    destroy: () => { scroll.destroy(); stage.destroy(); awards.destroy(); },
  };
}
