import { attachQuest, findLine, formatQuest, parseQuests, type NewQuest } from './quests';
import type { Quest } from './types';
import { t } from '../i18n';

export type QuestChange = Partial<Omit<NewQuest, 'stake'>>;

/** Bullet and box, then everything up to the day it was done and the id of the block. */
const LINE_RE = /^(\s*[-*+] \[[ xX]\] ).*?(\s*✅\uFE0F?\s*\d{4}-\d{2}-\d{2})?(\s+\^[\w-]+)?\s*$/u;
const BLOCK_ID_RE = /\s*\^[\w-]+$/;

/** Writes the quest over its own line. What DayPlanet does not know about stays in the text. */
function rewrite(raw: string, quest: NewQuest): string {
  const [, box = '- [ ] ', done = '', id = ''] = LINE_RE.exec(raw) ?? [];
  const body = formatQuest({ ...quest, text: quest.text.replace(BLOCK_ID_RE, '') }).replace(/^- \[ \] /, '');
  return `${box}${body}${done}${id}`;
}

const isSame = (a: NewQuest, b: NewQuest, except?: keyof NewQuest): boolean =>
  (['text', 'skill', 'due', 'priority', 'repeat', 'goal'] as const).every((key) => key === except || a[key] === b[key]);

/** A tag typed into the name is the skill, and the name is one line without our own marks. */
function applied(quest: Quest, change: QuestChange, skillIds: readonly string[]): Quest {
  const typed = (change.text ?? quest.text).replace(/\s+/g, ' ').trim();
  if (!typed) throw new Error(t('Напиши, что нужно сделать', 'Write what needs to be done'));
  const next = { ...quest, ...change, text: typed };
  if (next.repeat && !next.due) throw new Error(t('Повтору нужен день', 'A repeat needs a day'));
  const seen = parseQuests(`- [ ] ${typed}`, skillIds)[0];
  if (!seen) throw new Error(t('Напиши, что нужно сделать', 'Write what needs to be done'));
  return { ...next, text: seen.text, skill: seen.skill ?? next.skill };
}

/**
 * Changes a quest where it is written. The finished days of a repeating quest take the new name and skill too:
 * they are one habit, and its streak and XP must not fall apart.
 */
export function editQuest(markdown: string, quest: Quest, change: QuestChange, skillIds: readonly string[]): string {
  const next = applied(quest, change, skillIds);
  if (isSame(quest, next)) return markdown;
  if (quest.stake && (next.skill !== quest.skill || next.due !== quest.due || next.repeat !== quest.repeat)) {
    throw new Error(t('На квесте ставка: навык и срок уже не поменять', 'There is a stake on this quest: its skill and date are fixed'));
  }
  if (isSame(quest, next, 'goal')) return attachQuest(markdown, quest, next.goal);
  const lines = markdown.split('\n');
  const index = findLine(lines, quest);
  const copies = new Map(quest.repeat === null || (next.text === quest.text && next.skill === quest.skill) ? [] : parseQuests(markdown, skillIds)
    .filter((q) => q.line !== index && q.repeat !== null && q.text === quest.text && q.skill === quest.skill).map((q) => [q.line, q]));
  return lines.map((line, i) => {
    if (i === index) return rewrite(line, next);
    const copy = copies.get(i);
    return copy ? rewrite(line, { ...copy, text: next.text, skill: next.skill }) : line;
  }).join('\n');
}
