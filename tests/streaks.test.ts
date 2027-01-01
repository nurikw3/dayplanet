import { describe, expect, test } from 'vitest';
import { addDays } from '../src/core/dates';
import { parseQuests } from '../src/core/quests';
import { MARKS, habitKey, streakOf, streaksOf } from '../src/core/streaks';

const TODAY = '2027-01-01';
/** «11.1» are the days up to today, oldest first: done, done, missed, done today. */
const days = (pattern: string): string[] => [...pattern].flatMap((c, i) => (c === '1' ? [addDays(TODAY, i - pattern.length + 1)] : []));
const run = (pattern: string) => streakOf(days(pattern), TODAY);

describe('streakOf', () => {
  test.each([
    ['111', 3, 'today counts'],
    ['110', 2, 'today is not over yet'],
    ['1101', 3, 'one missed day is forgiven and not counted'],
    ['11010', 3, 'the same with today still open'],
    ['11100', 3, 'yesterday missed, today may still go on'],
    ['111001', 1, 'two missed days in a row start it anew'],
    ['11100000', 0, 'long gone'],
    ['110111101', 5, 'two missed days within a week are one too many'],
    ['1011111101', 8, 'missed days a week apart are both forgiven'],
    ['', 0, 'nothing yet'],
  ])('%s is %i: %s', (pattern, expected) => {
    expect(run(pattern).days).toBe(expected);
  });
  test('two missed days within a week break it at the older one', () => {
    expect(run('1110111011').days).toBe(5);
  });
  test('the best one outlives a break', () => {
    expect(run('11111001')).toMatchObject({ days: 1, best: 5 });
    expect(run('1111100000')).toMatchObject({ days: 0, best: 5, marks: [] });
  });
  test('marks show the hole and wait for today', () => {
    expect(run('1101').marks).toEqual([true, true, false, true]);
    expect(run('110').marks).toEqual([true, true]);
    expect(run('1100')).toMatchObject({ marks: [true, true, false], isPaused: true });
    expect(run('1101').isPaused).toBe(false);
  });
  test('marks keep only the latest days of a long one', () => {
    const long = run('1'.repeat(40));
    expect(long).toMatchObject({ days: 40, best: 40 });
    expect(long.marks).toHaveLength(MARKS);
  });
  test('a day done twice and days still to come change nothing', () => {
    expect(streakOf([...days('11'), ...days('11'), addDays(TODAY, 1)], TODAY)).toMatchObject({ days: 2, best: 2 });
  });
});

describe('streaksOf', () => {
  const file = `- [ ] Зарядка #body 🔁 every day 📅 2027-01-02
- [x] Зарядка #body 🔁 every day 📅 2027-01-01 ✅ 2027-01-01
- [x] Зарядка #body 🔁 every day 📅 2026-12-31 ✅ 2026-12-31
- [x] Зарядка #body 🔁 every day 📅 2026-12-30 ✅ 2026-12-31
- [ ] Чтение #mind 🔁 every day 📅 2027-01-01
- [ ] Уборка #mind 🔁 every week 📅 2027-01-01
- [x] Брошенное #ml 🔁 every day 📅 2026-12-31 ✅ 2026-12-31
- [x] Разовое #ml ✅ 2026-12-31
`;
  const quests = parseQuests(file, ['ml', 'mind', 'body']);
  const entries = [{ date: '2026-12-31' }, { date: TODAY }];
  test('only open daily quests have one, closed twice in a day is one day', () => {
    const { habits } = streaksOf(entries, quests, TODAY);
    expect(habits.map((h) => [h.text, h.skill, h.days])).toEqual([['Зарядка', 'body', 2], ['Чтение', 'mind', 0]]);
    expect(habits[0]!.key).toBe(habitKey(quests[0]!));
  });
  test('the diary has its own, and the past is seen as it was', () => {
    expect(streaksOf(entries, quests, TODAY).diary.days).toBe(2);
    const before = streaksOf(entries, quests, '2026-12-31');
    expect([before.diary.days, before.habits[0]!.days]).toEqual([1, 1]);
  });
});
