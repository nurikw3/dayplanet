import { describe, expect, test } from 'vitest';
import { parseQuests, todayQuests } from '../src/core/quests';

const TODAY = '2027-01-10';
const plan = (...lines: string[]): ReturnType<typeof todayQuests> => todayQuests(parseQuests(lines.join('\n'), ['ml', 'body']), TODAY);
const texts = (quests: readonly { text: string }[]): string[] => quests.map((q) => q.text);

describe('quests of the day', () => {
  test('today comes first, then what still waits, and the rest is only counted', () => {
    const { now, later } = plan('- [ ] старое #ml 📅 2027-01-07', '- [ ] сегодня #ml 📅 2027-01-10', '- [ ] завтра #ml 📅 2027-01-11', '- [ ] без срока #ml');
    expect(texts(now)).toEqual(['сегодня', 'старое']);
    expect(later).toBe(2);
  });
  test('the important one leads within its group', () => {
    expect(texts(plan('- [ ] обычный #ml 📅 2027-01-10', '- [ ] важный #ml ⏫ 📅 2027-01-10').now)).toEqual(['важный', 'обычный']);
  });
  test('only what was closed today stays in sight', () => {
    expect(texts(plan('- [x] сейчас #ml ✅ 2027-01-10', '- [x] давно #ml ✅ 2027-01-08').done)).toEqual(['сейчас']);
  });
  test('a daily quest done today is not counted once more as a later one', () => {
    const { now, later, done } = plan('- [x] зарядка #body 🔁 every day 📅 2027-01-10 ✅ 2027-01-10', '- [ ] зарядка #body 🔁 every day 📅 2027-01-11');
    expect([texts(now), later, texts(done)]).toEqual([[], 0, ['зарядка']]);
  });
  test('without quests everything is empty', () => {
    expect(plan('')).toEqual({ now: [], later: 0, done: [] });
  });
});
