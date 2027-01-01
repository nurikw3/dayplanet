import { isDate } from './dates';
import type { Deed } from './deeds';
import { openSteps, readBlock } from './goalSteps';
import { findLine } from './quests';
import type { Goal, Quest } from './types';
import { gainXp } from './xp';
import { t } from '../i18n';

/** Lines with an indent belong to the goal above them. */
const TASK_RE = /^[-*+] \[([ xX])\] (.*)$/;
const TAG_RE = /(?:^|\s)#([\p{L}\p{N}_-]+)/gu;
const ID_RE = /🏗\uFE0F?\s*([\p{L}\p{N}_-]+)/u;
const DATES_RE = /[📅✅⏳🛫➕]\uFE0F?\s*\d{4}-\d{2}-\d{2}/gu;
const DUE_RE = /\s*📅\uFE0F?\s*\d{4}-\d{2}-\d{2}/u;
const DONE_RE = /\s*✅\uFE0F?\s*\d{4}-\d{2}-\d{2}/u;
const MARKERS_RE = /[🏗📅✅⏳🛫➕]\uFE0F?/gu;
const SLUG_WORDS = 2;
const SLUG_LENGTH = 24;
const SHORT_WORD = 3;
const changedError = () => t('Цель изменилась в файле, обнови дашборд', 'The goal changed in the file, refresh the dashboard');

/** More at once is allowed, but then each of them gets little. */
export const GOALS_AT_ONCE = 3;

type NewGoal = Pick<Goal, 'id' | 'text' | 'skill' | 'due'>;

/** «Медаль на Kaggle» → `медаль-kaggle`. */
export function slugOf(text: string, taken: readonly string[] = []): string {
  const words = text.normalize('NFC').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const telling = words.filter((w) => w.length >= SHORT_WORD || /\p{N}/u.test(w));
  const base = (telling.length ? telling : words).slice(0, SLUG_WORDS).join('-').slice(0, SLUG_LENGTH).replace(/-+$/, '') || t('цель', 'goal');
  let slug = base;
  for (let n = 2; taken.includes(slug); n += 1) slug = `${base}-${n}`;
  return slug;
}

const dateAfter = (body: string, emoji: string): string | null => {
  const found = new RegExp(`${emoji}\\uFE0F?\\s*(\\d{4}-\\d{2}-\\d{2})`, 'u').exec(body)?.[1];
  return found && isDate(found) ? found : null;
};

export function parseGoals(markdown: string, skillIds: readonly string[]): Goal[] {
  const lines = markdown.split('\n');
  const found = lines.flatMap((raw, line) => {
    const match = TASK_RE.exec(raw);
    if (!match) return [];
    const body = match[2]!;
    const skill = [...body.matchAll(TAG_RE)].map((m) => m[1]!).find((tag) => skillIds.includes(tag)) ?? null;
    const text = body.replace(ID_RE, '').replace(DATES_RE, '')
      .replace(TAG_RE, (whole, tag: string) => (tag === skill ? '' : whole)).replace(/\s+/g, ' ').trim();
    if (!text) return [];
    const done = match[1] !== ' ';
    return [{ id: ID_RE.exec(body)?.[1]?.toLowerCase() ?? '', text, skill, due: dateAfter(body, '📅'), done, doneOn: done ? dateAfter(body, '✅') : null, ...readBlock(lines, line), line, raw }];
  });
  // A line written by hand has no id yet, and a copied one has somebody else's.
  const written = found.map((g) => g.id).filter(Boolean);
  return found.reduce<Goal[]>((goals, goal) => {
    const isOwn = goal.id && !goals.some((g) => g.id === goal.id);
    return [...goals, isOwn ? goal : { ...goal, id: slugOf(goal.text, [...written, ...goals.map((g) => g.id)]) }];
  }, []);
}

export const formatGoal = (goal: NewGoal): string =>
  [`- [ ] ${goal.text}`, goal.skill && `#${goal.skill}`, `🏗️ ${goal.id}`, goal.due && `📅 ${goal.due}`].filter(Boolean).join(' ');

/** Checks what was typed into the form. A known tag in the text wins over the chosen skill, as in quests. */
export function newGoal(input: string, skill: string | null, due: string | null, today: string, goals: readonly Goal[], skillIds: readonly string[]): NewGoal {
  const tag = [...input.matchAll(TAG_RE)].map((m) => m[1]!).find((t) => skillIds.includes(t));
  const text = input.replace(MARKERS_RE, '').replace(TAG_RE, (whole, t: string) => (skillIds.includes(t) ? '' : whole)).replace(/\s+/g, ' ').trim();
  if (!text) throw new Error(t('Напиши, к чему идёшь', 'Write what you are working towards'));
  checkDue(due, today);
  return { id: slugOf(text, goals.map((g) => g.id)), text, skill: tag ?? skill, due };
}

function checkDue(due: string | null, today: string): void {
  if (due === null) return;
  if (!isDate(due)) throw new Error(t('Не получилось понять дату', 'That date does not look right'));
  if (due < today) throw new Error(t('Эта дата уже прошла, выбери другую', 'That date has passed, pick another one'));
}

export const appendGoal = (markdown: string, goal: NewGoal): string => `${markdown.trimEnd()}${markdown.trim() ? '\n' : ''}${formatGoal(goal)}\n`;

function editLine(markdown: string, goal: Goal, change: (raw: string) => string): string {
  const lines = markdown.split('\n');
  const index = findLine(lines, goal, changedError());
  return lines.map((l, i) => (i === index ? change(l) : l)).join('\n');
}

/** Only the user decides that a goal is reached, by their own conditions. */
export function finishGoal(markdown: string, goal: Goal, today: string): string {
  if (openSteps(goal) > 0) throw new Error(t('Сначала отметь все условия цели', 'Check off all the conditions first'));
  return editLine(markdown, goal, (raw) => (goal.done ? raw : `${raw.replace('[ ]', '[x]').trimEnd()} ✅ ${today}`));
}

export const reopenGoal = (markdown: string, goal: Goal): string =>
  editLine(markdown, goal, (raw) => raw.replace(/\[[xX]\]/, '[ ]').replace(DONE_RE, ''));

export function moveGoal(markdown: string, goal: Goal, due: string | null, today: string): string {
  checkDue(due, today);
  return editLine(markdown, goal, (raw) => {
    const bare = raw.replace(DUE_RE, '').trimEnd();
    if (!due) return bare;
    return DONE_RE.test(bare) ? bare.replace(DONE_RE, (done) => ` 📅 ${due}${done}`) : `${bare} 📅 ${due}`;
  });
}

/** Writes down the ids of lines made by hand. Without that, editing the text would cut a goal off from its work. */
export function pinGoals(markdown: string, skillIds: readonly string[]): string {
  const byLine = new Map(parseGoals(markdown, skillIds).map((g) => [g.line, g]));
  return markdown.split('\n').map((raw, i) => {
    const goal = byLine.get(i);
    if (!goal || ID_RE.exec(raw)?.[1]?.toLowerCase() === goal.id) return raw;
    const bare = raw.replace(ID_RE, '').trimEnd();
    const at = bare.search(/\s*[📅✅⏳🛫➕]\uFE0F?\s*\d{4}/u);
    const cut = at < 0 ? bare.length : at;
    return `${bare.slice(0, cut).trimEnd()} 🏗️ ${goal.id}${bare.slice(cut)}`;
  }).join('\n');
}

/** 0 marked site, 1 foundation, 2 walls, 3 almost finished, 4 reached. */
export type Stage = 0 | 1 | 2 | 3 | 4;
/** A closed quest is a kept plan. The work itself is weighed by the diary, so it adds less than a day of focus. */
export const QUEST_EFFORT = 15;
/** Effort at which stages 1, 2 and 3 begin: a couple of deeds, a few weeks, a month or two of steady work. */
export const STAGE_EFFORT = [40, 160, 400] as const;

/** Something done for a goal. */
export interface GoalWork { readonly kind: 'deed' | 'quest'; readonly date: string; readonly text: string; readonly quote: string | null; readonly effort: number }
export interface GoalProgress { readonly goal: Goal; /** Newest first. */ readonly work: readonly GoalWork[]; readonly effort: number; readonly stage: Stage }

const effortOf = (work: readonly GoalWork[]): number => work.reduce((sum, w) => sum + w.effort, 0);
const earnedStage = (effort: number): Stage => STAGE_EFFORT.filter((least) => effort >= least).length as Stage;

/** What is missing until the next stage, null when only the user can finish the building. */
export function nextStage({ effort, stage }: GoalProgress): { readonly into: number; readonly need: number } | null {
  const starts: readonly number[] = [0, ...STAGE_EFFORT];
  const [from, to] = [starts[stage], starts[stage + 1]];
  return from === undefined || to === undefined ? null : { into: effort - from, need: to - from };
}

/** Everything done for each goal. Dates and pauses take nothing away. */
export function goalProgress(goals: readonly Goal[], deeds: readonly Deed[], quests: readonly Quest[]): GoalProgress[] {
  return goals.map((goal) => {
    const done = quests.filter((q) => q.goal === goal.id && q.done && q.doneOn);
    // As with XP, the same quest counts once a day.
    const once = [...new Map(done.map((q) => [`${q.doneOn}|${q.skill}|${q.text}`, q])).values()];
    const work = [
      ...deeds.filter((d) => d.gain.goal === goal.id).map(({ date, gain }): GoalWork => ({ kind: 'deed', date, text: gain.what, quote: gain.quote, effort: gainXp(gain) })),
      ...once.map((q): GoalWork => ({ kind: 'quest', date: q.doneOn!, text: q.text, quote: null, effort: QUEST_EFFORT })),
    ].sort((a, b) => b.date.localeCompare(a.date));
    const effort = effortOf(work);
    return { goal, work, effort, stage: goal.done ? 4 : earnedStage(effort) };
  });
}

/** A building on the planet. */
export interface GoalSite { readonly id: string; readonly skill: string; readonly stage: Stage; /** First known day of the goal: nobody writes down when it was set. */ readonly since: string | null }

const SITE = 'goal:';
/** Buildings share their ids with deeds on the planet, and no deed begins like this. */
export const siteId = (goal: Pick<Goal, 'id'>): string => `${SITE}${goal.id}`;
export const goalOfSite = (goals: readonly GoalProgress[], id: string | null): GoalProgress | undefined => goals.find((g) => siteId(g.goal) === id);

/** What stood on a given day. A goal without any work yet is visible only today. */
export function goalSites(goals: readonly GoalProgress[], today: string, date = today): GoalSite[] {
  return goals.flatMap(({ goal, work, stage }) => {
    if (!goal.skill) return [];
    const since = [work.at(-1)?.date, goal.doneOn].filter((d): d is string => Boolean(d)).sort()[0] ?? null;
    const site = { id: siteId(goal), skill: goal.skill, since };
    if (date >= today) return [{ ...site, stage }];
    if (!since || since > date) return [];
    const isReached = goal.done && goal.doneOn !== null && goal.doneOn <= date;
    return [{ ...site, stage: isReached ? 4 : earnedStage(effortOf(work.filter((w) => w.date <= date))) }];
  });
}
