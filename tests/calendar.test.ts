import { expect, test } from 'vitest';
import { calendarDays, monthCells, shiftMonth, skillDays } from '../src/core/calendar';
import type { Gain, Quest, Review } from '../src/core/types';

const skills = [{ id: 'pure-ml', name: 'Pure ML', hint: '' }, { id: 'applied-ml', name: 'Applied ML', hint: '' }];
const gain = (skill: string, what: string, depth: number): Gain => ({ skill, what, quote: `«${what}»`, depth, minutes: null });
const review = (date: string, gains: Gain[], entryHash = 'h'): Review => ({ date, entryHash, headline: '', versusSelf: '', gains, suggestions: [] });
const entry = (date: string) => ({ date, hash: 'h', path: `${date}.md` });
const quest = (text: string, skill: string | null, doneOn: string | null): Quest => ({ text, skill, due: null, priority: 0, repeat: null, stake: 0, goal: null, done: doneOn !== null, doneOn, path: 'q.md', line: 0, raw: '' });
const state = (patch: object) => ({ entries: [], reviews: [], quests: [], skills, today: '2027-01-10', ...patch });

test('months follow each other over the new year', () => {
  expect(shiftMonth('2027-01', -1)).toBe('2026-12');
  expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  expect(shiftMonth('2027-01', -13)).toBe('2025-12');
});

test('a month is laid out in whole weeks from Monday', () => {
  const january = monthCells('2027-01'); // the 1st is a Friday
  expect(january).toHaveLength(35);
  expect(january.slice(0, 5)).toEqual([null, null, null, null, '2027-01-01']);
  expect(january.at(-1)).toBe('2027-01-31');
  expect(monthCells('2027-02')).toHaveLength(28);
  expect(monthCells('2028-02').filter(Boolean)).toHaveLength(29);
});

test('a day holds its deeds, the biggest first, then finished quests', () => {
  const day = calendarDays(state({
    entries: [entry('2027-01-02')],
    reviews: [review('2027-01-02', [gain('applied-ml', 'код', 2), gain('pure-ml', 'теория', 4), gain('removed', 'старое', 5)])],
    quests: [quest('повторить', 'pure-ml', '2027-01-02'), quest('не сделан', 'pure-ml', null)],
  })).get('2027-01-02')!;
  expect(day.items.map((i) => [i.kind, i.skill, i.text, i.xp])).toEqual([['deed', 'pure-ml', 'теория', 45], ['deed', 'applied-ml', 'код', 12], ['quest', 'pure-ml', 'повторить', 10]]);
  expect(day).toMatchObject({ hasEntry: true, isUnread: false });
});

test('tells a day that waits for reading from a day without a note', () => {
  const days = calendarDays(state({ entries: [entry('2027-01-03')], quests: [quest('без навыка', 'removed', '2027-01-04'), quest('без навыка', 'removed', '2027-01-04')] }));
  expect(days.get('2027-01-03')).toMatchObject({ hasEntry: true, isUnread: true, items: [] });
  expect(days.get('2027-01-04')).toMatchObject({ hasEntry: false, isUnread: false, items: [{ skill: null, xp: 0 }] });
  expect(days.has('2027-01-05')).toBe(false);
});

test('counts the days of a skill, not its deeds', () => {
  const days = calendarDays(state({ reviews: [
    review('2027-01-02', [gain('pure-ml', 'a', 1), gain('pure-ml', 'b', 1)]), review('2027-01-03', [gain('pure-ml', 'c', 1)]), review('2026-12-31', [gain('pure-ml', 'd', 1)]),
  ] }));
  expect([...skillDays(days, '2027-01')]).toEqual([['pure-ml', 2]]);
});

test('an empty note can be opened too, next to a finished quest', () => {
  const days = calendarDays(state({ entries: [entry('2027-01-02')], quests: [quest('Зарядка', 'pure-ml', '2027-01-01')] }), ['2027-01-01', '2027-01-02']);
  expect(days.get('2027-01-01')).toMatchObject({ hasEntry: true, isBlank: true, isUnread: false, items: [{ text: 'Зарядка' }] });
  expect(days.get('2027-01-02')).toMatchObject({ hasEntry: true, isBlank: false });
});
