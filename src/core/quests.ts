import { addDays, isDate, weekday } from './dates';
import { stripFrontmatter } from './journal';
import { MAX_STAKE } from './stakes';
import type { Quest, Repeat } from './types';
import { t } from '../i18n';

/** Emoji markers follow the Obsidian Tasks plugin, so the file works with it too. */
const TASK_RE = /^\s*[-*+] \[([ xX])\] (.*)$/;
const TAG_RE = /(?:^|\s)#([\p{L}\p{N}_-]+)/gu;
/** Our own marker. It sits inside the description, so the Tasks plugin still reads the fields after it. */
const STAKE_RE = /🎲\s*(\d{1,3})/u;
/** The long goal of a quest, as in `🎯 kaggle`. Only at the end of the description: the same emoji before ordinary words is just text. */
const GOAL_RE = /(?<=\S)\s+🎯\uFE0F?\s*([\p{L}\p{N}_-]+)(?=\s*$|\s+[^\p{L}\p{N}\s])/u;
/** Everything after the description: fields of the Tasks plugin and the id of a block. */
const FIELDS_RE = /(?:\s+(?:[⏫🔼🔽🔺⏬]\uFE0F?|🔁\uFE0F?\s*[a-z0-9 ]+|[📅✅⏳🛫➕❌]\uFE0F?\s*\d{4}-\d{2}-\d{2}|\^[\w-]+))*\s*$/u;
const WEEKDAYS = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];
const WEEKDAYS_EN = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
/** «каждую пятницу», «по пятницам», `every friday`. The order is the order of the week. */
const EACH_WEEKDAY = ['пн|понедельник', 'вт|вторник', 'ср|среду', 'чт|четверг', 'пт|пятницу', 'сб|субботу', 'вс|воскресенье']
  .map((names, i) => new RegExp(
    `(^|\\s)(?:кажд(?:ый|ую|ое) (?:${names})|по ${['понедельникам', 'вторникам', 'средам', 'четвергам', 'пятницам', 'субботам', 'воскресеньям'][i]}|every ${WEEKDAYS_EN[i]!.slice(0, 3)}(?:${WEEKDAYS_EN[i]!.slice(3)})?)(?=\\s|$)`, 'iu'));
const EACH_WEEKDAY_RU = ['каждый понедельник', 'каждый вторник', 'каждую среду', 'каждый четверг', 'каждую пятницу', 'каждую субботу', 'каждое воскресенье'];
const RELATIVE = [['сегодня', 'today'], ['завтра', 'tomorrow'], ['послезавтра']];
const REPEAT_TEXT: Record<Repeat, string> = { day: 'every day', week: 'every week' };
const REPEAT_DAYS: Record<Repeat, number> = { day: 1, week: 7 };

const findDate = (body: string, emoji: string): string | null => {
  const found = new RegExp(`${emoji}\\s*(\\d{4}-\\d{2}-\\d{2})`, 'u').exec(body)?.[1];
  return found && isDate(found) ? found : null;
};

interface Source { readonly path: string; /** Day of the note: a task ticked by hand has no ✅ date. */ readonly date: string | null }

function parseLine(raw: string, line: number, skillIds: ReadonlySet<string>, source: Source): Quest | null {
  const match = TASK_RE.exec(raw);
  if (!match) return null;
  const body = match[2] ?? '';
  const skill = [...body.matchAll(TAG_RE)].map((m) => m[1] ?? '').find((tag) => skillIds.has(tag)) ?? null;
  const text = body
    .replace(/(📅|✅)\s*\d{4}-\d{2}-\d{2}/gu, '')
    .replace(/🔁\s*every (day|week)/gu, '')
    .replace(/⏫|🔼/gu, '')
    .replace(GOAL_RE, '')
    .replace(STAKE_RE, '')
    .replace(TAG_RE, (whole, tag: string) => (tag === skill ? '' : whole))
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;
  return {
    text,
    skill,
    due: findDate(body, '📅'),
    priority: body.includes('⏫') ? 2 : body.includes('🔼') ? 1 : 0,
    repeat: (/🔁\s*every (day|week)/u.exec(body)?.[1] as Repeat | undefined) ?? null,
    stake: Math.min(MAX_STAKE, Number(STAKE_RE.exec(body)?.[1] ?? 0)),
    goal: GOAL_RE.exec(body)?.[1]?.toLowerCase() ?? null,
    done: match[1] !== ' ',
    doneOn: findDate(body, '✅') ?? (match[1] !== ' ' ? source.date : null),
    path: source.path,
    line,
    raw,
  };
}

export function parseQuests(markdown: string, skillIds: readonly string[], source: Source = { path: '', date: null }): Quest[] {
  const ids = new Set(skillIds);
  return markdown.split('\n').flatMap((raw, line) => parseLine(raw, line, ids, source) ?? []);
}

/**
 * The part of a note worth reading as a diary. Plans are not deeds, and tagged tasks already earn XP
 * on their own, so ticking one must not trigger a new review.
 */
export function diaryText(markdown: string, skillIds: readonly string[]): string {
  const ids = new Set(skillIds);
  return stripFrontmatter(markdown).split('\n').filter((raw) => {
    if (!TASK_RE.test(raw)) return true;
    const quest = parseLine(raw, 0, ids, { path: '', date: null });
    return quest !== null && quest.done && !quest.skill;
    // Attaching such a task to a goal says nothing new about the day.
  }).map((raw) => (TASK_RE.test(raw) ? raw.replace(GOAL_RE, '') : raw)).join('\n').trim();
}

export type NewQuest = Pick<Quest, 'text' | 'skill' | 'due' | 'priority' | 'repeat' | 'stake' | 'goal'>;

export function formatQuest(q: NewQuest): string {
  return [
    `- [ ] ${q.text}`,
    q.goal && `🎯 ${q.goal}`,
    q.stake > 0 && `🎲 ${q.stake}`,
    q.skill && `#${q.skill}`,
    q.priority === 2 ? '⏫' : q.priority === 1 ? '🔼' : null,
    q.repeat && `🔁 ${REPEAT_TEXT[q.repeat]}`,
    q.due && `📅 ${q.due}`,
  ].filter(Boolean).join(' ');
}

/** «Sun», «sat» and «wed» are also ordinary words, so an English day counts only at the end: `isLast`. */
function weekdayOf(word: string, isLast: boolean): number {
  const russian = WEEKDAYS.indexOf(word);
  return russian < 0 && isLast ? WEEKDAYS_EN.findIndex((name) => word === name || word === name.slice(0, 3)) : russian;
}

/** The nearest such day. Today counts only if `fromToday`: «пт» said on a Friday means the next one. */
export const nearestWeekday = (day: number, today: string, fromToday: boolean): string => addDays(today, (day - weekday(today) + 7) % 7 || (fromToday ? 0 : 7));

function parseDueWord(word: string, today: string, isLast: boolean, fromToday: boolean): string | null {
  const relative = RELATIVE.findIndex((words) => words.includes(word));
  if (relative >= 0) return addDays(today, relative);
  const day = weekdayOf(word, isLast);
  if (day >= 0) return nearestWeekday(day, today, fromToday);
  // 15.02 is a day and a month, 2/15 is a month and a day.
  const [, dotDay, dotMonth] = /^(\d{1,2})\.(\d{1,2})$/.exec(word) ?? [];
  const [, slashMonth, slashDay] = /^(\d{1,2})\/(\d{1,2})$/.exec(word) ?? [];
  const [month, date] = [dotMonth ?? slashMonth, dotDay ?? slashDay];
  if (!month || !date) return null;
  const tail = `-${month.padStart(2, '0')}-${date.padStart(2, '0')}`;
  const thisYear = today.slice(0, 4) + tail;
  if (!isDate(thisYear)) return null;
  return thisYear >= today ? thisYear : `${Number(today.slice(0, 4)) + 1}${tail}`;
}

/** Turns «разобрать attention #ml !! завтра каждый день» or `read a paper #ml !! tomorrow` into a quest. */
export const parseQuickQuest = (input: string, today: string, skillIds: readonly string[], fallbackSkill: string | null): NewQuest =>
  checkQuest(readQuickQuest(input, today, skillIds, fallbackSkill));

/** The same while it is still being typed: nothing is missing yet. */
export function readQuickQuest(input: string, today: string, skillIds: readonly string[], fallbackSkill: string | null): NewQuest {
  let repeat: Repeat | null = null;
  let stake = 0;
  const spaced = input.replace(/\s+/g, ' ');
  const each = EACH_WEEKDAY.findIndex((pattern) => pattern.test(spaced));
  if (each >= 0) repeat = 'week';
  const source = (each < 0 ? spaced : spaced.replace(EACH_WEEKDAY[each]!, ''))
    .replace(/(^|\s)(?:кажд(?:ый день|ую неделю)|every (?:day|week))(?=\s|$)/iu, (found) => {
      repeat = /день|day/iu.test(found) ? 'day' : 'week';
      return '';
    })
    .replace(/(^|\s)(?:ставка|stake) (\d+)(?=\s|$)/iu, (_, _space, amount: string) => { stake = Number(amount); return ''; });
  let skill = fallbackSkill;
  let due = each < 0 ? null : nearestWeekday(each, today, true);
  let priority: Quest['priority'] = 0;
  const typed = source.trim().split(' ');
  const isMark = (word: string): boolean => word === '!' || word === '!!' || (word.startsWith('#') && skillIds.includes(word.slice(1)));
  const words = typed.filter((word, i) => {
    if (word.startsWith('#') && skillIds.includes(word.slice(1))) { skill = word.slice(1); return false; }
    if (word === '!' || word === '!!') { priority = word.length as 1 | 2; return false; }
    const date = due ? null : parseDueWord(word.toLowerCase(), today, typed.slice(i + 1).every(isMark), repeat !== null);
    if (date) { due = date; return false; }
    return true;
  });
  return { text: words.join(' ').trim(), skill, due: due ?? (repeat ? today : null), priority, repeat, stake, goal: null };
}

export function checkQuest(quest: NewQuest): NewQuest {
  const { text, skill, due, repeat, stake } = quest;
  if (!text) throw new Error(t('Напиши, что нужно сделать', 'Write what needs to be done'));
  if (stake) {
    if (repeat) throw new Error(t('Ставка работает только для разовых квестов', 'Only one-time quests can have a stake'));
    if (!due) throw new Error(t('Ставке нужен срок: допиши «завтра», «пт» или «15.02»', 'A stake needs a date: add "tomorrow", "fri" or "2/15"'));
    if (!skill) throw new Error(t('Ставке нужен навык', 'A stake needs a skill'));
  }
  return quest;
}

export const appendQuest = (markdown: string, quest: NewQuest): string =>
  `${markdown.trimEnd()}${markdown.trim() ? '\n' : ''}${formatQuest(quest)}\n`;

/** «каждую пятницу»: the day comes from the date of the quest. */
export function repeatText({ repeat, due }: Pick<Quest, 'repeat' | 'due'>): string {
  if (repeat === 'day') return t('каждый день', 'every day');
  if (!due) return t('каждую неделю', 'every week');
  const english = WEEKDAYS_EN[weekday(due)]!;
  return t(EACH_WEEKDAY_RU[weekday(due)]!, `every ${english[0]!.toUpperCase()}${english.slice(1)}`);
}

/** Next copy of a repeating quest, never due in the past. Done a whole step early, it still comes on its day. */
function nextOccurrence(quest: Quest, today: string): string | null {
  if (!quest.repeat) return null;
  const step = REPEAT_DAYS[quest.repeat];
  let due = quest.due ?? today;
  while (addDays(due, -step) > today) due = addDays(due, -step);
  if (addDays(due, -step) < today) due = addDays(due, step);
  while (due <= today) due = addDays(due, step);
  return formatQuest({ ...quest, due });
}

/** The next copy of a repeating quest waits for another day, otherwise it could be farmed for XP. */
export const isRestingToday = (quest: Quest, quests: readonly Quest[], today: string): boolean =>
  !quest.done && quest.repeat !== null
  && quests.some((q) => q.done && q.doneOn === today && q.text === quest.text && q.skill === quest.skill);

export const byUrgency = (a: Quest, b: Quest): number =>
  b.priority - a.priority || (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.line - b.line;

/** The short list: what is due today, then what still waits from before. Everything else is only counted. */
export function todayQuests(quests: readonly Quest[], today: string): { now: Quest[]; later: number; done: Quest[] } {
  const open = quests.filter((q) => !q.done && !isRestingToday(q, quests, today)).sort(byUrgency);
  const now = [...open.filter((q) => q.due === today), ...open.filter((q) => q.due && q.due < today)];
  return { now, later: open.length - now.length, done: quests.filter((q) => q.done && q.doneOn === today) };
}

/** The file may have changed since it was read, so a line is recognised by its text. */
export function findLine(lines: readonly string[], { line, raw }: Pick<Quest, 'line' | 'raw'>, problem = t('Квест изменился в файле, обнови дашборд', 'The quest changed in the file, refresh the dashboard')): number {
  const index = lines[line] === raw ? line : lines.indexOf(raw);
  if (index < 0) throw new Error(problem);
  return index;
}

/** Writes the goal into the quest's own line, or takes it out. */
export function attachQuest(markdown: string, quest: Quest, goal: string | null): string {
  const lines = markdown.split('\n');
  const index = findLine(lines, quest);
  const bare = quest.raw.replace(GOAL_RE, '');
  const next = goal ? bare.replace(FIELDS_RE, (fields) => ` 🎯 ${goal}${fields}`) : bare;
  return lines.map((l, i) => (i === index ? next : l)).join('\n');
}

/** Writes the stake into the quest's own line, before its dates. */
export function stakeQuest(markdown: string, quest: Quest, amount: number): string {
  const lines = markdown.split('\n');
  const index = findLine(lines, quest);
  return lines.map((l, i) => (i === index ? l.replace(/\s*(?=⏫|🔼|📅)/u, ` 🎲 ${amount} `) : l)).join('\n');
}

/** Finished days of a repeating quest are its history: to stop it, the open copy is removed. */
export const canRemove = (quest: Quest): boolean => !(quest.done && quest.repeat);

export function removeQuest(markdown: string, quest: Quest): string {
  const lines = markdown.split('\n');
  const index = findLine(lines, quest);
  return lines.filter((_, i) => i !== index).join('\n');
}

/** Undoes a removal: the line goes back to where it was. */
export function restoreQuest(markdown: string, quest: Quest): string {
  const lines = markdown.split('\n');
  return [...lines.slice(0, quest.line), quest.raw, ...lines.slice(quest.line)].join('\n');
}

export function toggleQuest(markdown: string, quest: Quest, today: string): string {
  const lines = markdown.split('\n');
  const index = findLine(lines, quest);
  if (!quest.done) {
    if (isRestingToday(quest, parseQuests(markdown, quest.skill ? [quest.skill] : []), today)) throw new Error(t('Сегодня это уже сделано', 'Already done today'));
    const completed = `${quest.raw.replace('[ ]', '[x]').trimEnd()} ✅ ${today}`;
    const next = nextOccurrence(quest, today);
    return [...lines.slice(0, index), ...(next ? [next] : []), completed, ...lines.slice(index + 1)].join('\n');
  }
  const reopened = quest.raw.replace(/\[[xX]\]/, '[ ]').replace(/\s*✅\s*\d{4}-\d{2}-\d{2}/u, '');
  const next = nextOccurrence(quest, quest.doneOn ?? today);
  const spawned = next ? lines.indexOf(next) : -1;
  return lines.map((l, i) => (i === index ? reopened : l)).filter((_, i) => i !== spawned).join('\n');
}
