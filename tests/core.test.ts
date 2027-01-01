import { describe, expect, test } from 'vitest';
import { addDays, dateFromTitle, formatDay, isDate, lifeDay, weekday } from '../src/core/dates';
import { hashText, lineOfQuote, reviewFromLlm, reviewFromNote, reviewToNote, stripFrontmatter } from '../src/core/journal';
import { appendQuest, diaryText, formatQuest, parseQuests, parseQuickQuest, toggleQuest } from '../src/core/quests';
import { DEFAULT_SKILLS } from './sampleSkills';
import { formatSkills, parseSkills } from '../src/core/skills';
import type { Gain, Review } from '../src/core/types';
import { DAILY_SKILL_CAP, buildLedger, chartStart, cumulative, levelOf, levelStart, sumXp, weekDelta } from '../src/core/xp';

const TODAY = '2027-01-01'; // Friday
const IDS = DEFAULT_SKILLS.map((s) => s.id);
const gain = (skill: string, depth: number, quote = 'q'): Gain => ({ skill, depth, what: 'дело', quote, minutes: null });
const review = (date: string, gains: Gain[]): Review => ({ date, entryHash: '', headline: 'h', versusSelf: '', gains, suggestions: [] });
const only = <T>(items: readonly T[]): T => { expect(items).toHaveLength(1); return items[0] as T; };

describe('dates', () => {
  test('a night entry belongs to the previous day until the day starts', () => {
    expect(lifeDay(new Date(2027, 0, 1, 3, 2), 4)).toBe('2026-12-31');
    expect(lifeDay(new Date(2027, 0, 1, 4, 0), 4)).toBe(TODAY);
  });
  test('arithmetic crosses months and rejects impossible dates', () => {
    expect(addDays('2026-12-31', 1)).toBe(TODAY);
    expect(weekday(TODAY)).toBe(4);
    expect(isDate('2027-02-30')).toBe(false);
    expect(formatDay(TODAY)).toBe('1 янв');
  });
});

describe('note titles', () => {
  test.each([['30.07.26', '2026-07-30'], ['2027-01-01', '2027-01-01'], ['1.8.2026 вечер', '2026-08-01'], ['дневник 2027.1.5', '2027-01-05']])('%s is a diary day', (title, date) => {
    expect(dateFromTitle(title)).toBe(date);
  });
  test.each(['6', 'resume', '31.02.27', 'v1.2.345', 'Welcome'])('%s is not', (title) => {
    expect(dateFromTitle(title)).toBeNull();
  });
});

describe('quests', () => {
  test('a task ticked by hand in a diary note counts for that day', () => {
    expect(only(parseQuests('- [x] сабмит #ml', IDS, { path: 'a.md', date: TODAY }))).toMatchObject({ doneOn: TODAY, path: 'a.md' });
  });
  test('quick input understands tag, priority, date and repeat', () => {
    const q = parseQuickQuest('разобрать attention #ml !! завтра', TODAY, IDS, null);
    expect(formatQuest(q)).toBe('- [ ] разобрать attention #ml ⏫ 📅 2027-01-02');
    expect(parseQuickQuest('зарядка каждый день', TODAY, IDS, 'body')).toMatchObject({ text: 'зарядка', skill: 'body', repeat: 'day', due: TODAY });
    expect(parseQuickQuest('сдать отчёт 15.02', TODAY, IDS, null).due).toBe('2027-02-15');
    expect(parseQuickQuest('контест пт', TODAY, IDS, null).due).toBe('2027-01-08');
  });
  test('quick input keeps unknown tags and impossible dates as text, rejects empty', () => {
    expect(parseQuickQuest('купить #хлеб 31.02', TODAY, IDS, null).text).toBe('купить #хлеб 31.02');
    expect(() => parseQuickQuest('#ml завтра', TODAY, IDS, null)).toThrow('Напиши');
  });
  test('markdown survives a round trip and other lines are ignored', () => {
    const md = appendQuest('# Квесты', { text: 'задача C', skill: 'algo', due: TODAY, priority: 1, repeat: 'week', stake: 0, goal: null });
    expect(only(parseQuests(md, IDS))).toMatchObject({ text: 'задача C', skill: 'algo', due: TODAY, priority: 1, repeat: 'week', done: false, line: 1 });
  });
  test('toggle completes and reopens without losing anything', () => {
    const md = '- [ ] a #ml\n- [ ] b\n';
    const done = toggleQuest(md, parseQuests(md, IDS)[0]!, TODAY);
    expect(done).toBe('- [x] a #ml ✅ 2027-01-01\n- [ ] b\n');
    expect(toggleQuest(done, parseQuests(done, IDS)[0]!, TODAY)).toBe(md);
  });
  test('repeating quest spawns the next copy after today and undo removes it', () => {
    const md = '- [ ] бег #body 🔁 every day 📅 2026-12-28';
    const done = toggleQuest(md, only(parseQuests(md, IDS)), TODAY);
    expect(done.split('\n')[0]).toBe('- [ ] бег #body 🔁 every day 📅 2027-01-02');
    expect(toggleQuest(done, parseQuests(done, IDS)[1]!, TODAY)).toBe(md);
  });
  test('a repeating quest cannot be farmed: one completion and one reward a day', () => {
    const md = '- [ ] бег #body 🔁 every day 📅 2027-01-01';
    const done = toggleQuest(md, only(parseQuests(md, IDS)), TODAY);
    const next = parseQuests(done, IDS)[0]!;
    expect(() => toggleQuest(done, next, TODAY)).toThrow('уже сделано');
    expect(toggleQuest(done, next, '2027-01-02')).toContain('📅 2027-01-03');
    const farmed = parseQuests('- [x] бег #body 🔁 every day ✅ 2027-01-01\n'.repeat(90), IDS);
    expect(sumXp(buildLedger({ today: TODAY, skills: DEFAULT_SKILLS, reviews: [], quests: farmed }))).toBe(10);
  });
  test('finds the line of a quote, also when it runs over lines or is gone', () => {
    const note = 'Утро.\n\nВывел градиент,\nсошлось с sklearn.\nВечер.';
    expect(lineOfQuote(note, 'сошлось с sklearn')).toBe(3);
    expect(lineOfQuote(note, 'градиент, сошлось')).toBe(2);
    expect(lineOfQuote(note, 'бегал')).toBeNull();
    expect(lineOfQuote(note, '')).toBeNull();
  });
  test('toggle finds a moved line and refuses a changed one', () => {
    const q = only(parseQuests('- [ ] a', IDS));
    expect(toggleQuest('new\n- [ ] a', q, TODAY)).toContain('new\n- [x] a');
    expect(() => toggleQuest('- [ ] other', q, TODAY)).toThrow('изменился');
  });
});

describe('xp', () => {
  test('levels start where the curve says', () => {
    expect([1, 2, 3, 4].map(levelStart)).toEqual([0, 100, 250, 450]);
    expect(levelOf(99)).toEqual({ level: 1, into: 99, need: 100 });
    expect(levelOf(250)).toEqual({ level: 3, into: 0, need: 200 });
  });
  test('ledger merges reviews and quests, caps the diary and skips unknown skills', () => {
    const quests = parseQuests('- [x] a #ml ⏫ ✅ 2027-01-01\n- [x] без навыка ✅ 2027-01-01\n- [ ] b #ml', IDS);
    const ledger = buildLedger({ today: TODAY, skills: DEFAULT_SKILLS, quests, reviews: [review(TODAY, [gain('ml', 5), gain('ml', 5), gain('nope', 5)])] });
    expect(ledger).toEqual([{ date: TODAY, skill: 'ml', xp: DAILY_SKILL_CAP + 20 }]);
  });
  test('cumulative includes earlier XP, weeks do not overlap', () => {
    const ledger = [
      { date: '2026-12-01', skill: 'ml', xp: 10 }, { date: '2026-12-25', skill: 'ml', xp: 7 },
      { date: '2026-12-26', skill: 'ml', xp: 5 }, { date: TODAY, skill: 'ml', xp: 3 },
    ];
    expect(cumulative(ledger, 'ml', '2026-12-31', TODAY)).toEqual([22, 25]);
    expect(weekDelta(ledger, TODAY, 'ml')).toEqual({ now: 8, before: 7 });
    expect(sumXp(ledger)).toBe(25);
  });
  test('chart starts near the first XP until the diary outgrows the window', () => {
    const from = (date: string) => chartStart([{ date, skill: 'ml', xp: 1 }], TODAY, 90);
    expect(from('2026-12-20')).toBe('2026-12-19');
    expect(from(TODAY)).toBe('2026-12-26');
    expect(from('2026-01-01')).toBe('2026-10-04');
    expect(chartStart([], TODAY, 90)).toBe('2026-10-04');
  });
});

describe('journal', () => {
  const entry = 'Сегодня я три часа разбирал attention, потом пробежал 5 км.';
  const raw = {
    headline: 'День внимания', versusSelf: 'Истории нет',
    gains: [
      { skill: 'ml', what: 'разбор attention', quote: 'три часа разбирал Attention', depth: 9, minutes: 180 },
      { skill: 'algo', what: 'выдумка', quote: 'решил десять задач', depth: 3, minutes: null },
      { skill: 'body', what: 'обрывок слова', quote: 'бежал 5 км', depth: 2, minutes: null },
    ],
    suggestions: [{ text: 'написать attention с нуля', skill: 'ml' }, { text: 'x', skill: 'unknown' }],
  };
  test('gains without a real quote are dropped and depth is clamped', () => {
    const result = reviewFromLlm(raw, TODAY, entry, DEFAULT_SKILLS);
    expect(only(result.gains)).toMatchObject({ skill: 'ml', depth: 5, minutes: 180 });
    expect(result.suggestions).toHaveLength(1);
    expect(result.entryHash).toBe(hashText(entry));
  });
  test('malformed output is an error, not an empty day', () => {
    expect(() => reviewFromLlm({ gains: [] }, TODAY, entry, DEFAULT_SKILLS)).toThrow('формате');
  });
  test('review survives being stored in a note', () => {
    const result = reviewFromLlm({ ...raw, headline: 'код ```js``` внутри' }, TODAY, entry, DEFAULT_SKILLS);
    expect(reviewFromNote(reviewToNote(result, 'x'))).toEqual(result);
    expect(reviewFromNote('```dayplanet\n{broken\n```')).toBeNull();
    expect(reviewFromNote('просто текст')).toBeNull();
  });
  test('frontmatter is not diary', () => {
    expect(stripFrontmatter('---\na: 1\n---\nтекст')).toBe('текст');
  });
  test('plans and tagged tasks are left out of the diary, untagged deeds stay', () => {
    const md = 'Хороший день\n- [ ] план\n- [x] сабмит #ml ✅ 2027-01-01\n- [x] помыть окна';
    expect(diaryText(md, IDS)).toBe('Хороший день\n- [x] помыть окна');
  });
});

describe('skills', () => {
  test('settings text round trips and bad input is explained', () => {
    expect(parseSkills(formatSkills(DEFAULT_SKILLS))).toEqual(DEFAULT_SKILLS);
    expect(() => parseSkills('a b | x')).toThrow('Некорректный');
    expect(() => parseSkills('a\na')).toThrow('повторяется');
    expect(() => parseSkills('')).toThrow('хотя бы один');
    expect(() => parseSkills('123456789'.split('').join('\n'))).toThrow('Не больше');
  });
});
