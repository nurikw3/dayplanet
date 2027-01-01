import { describe, expect, test } from 'vitest';
import { hoursOf, hoursText, isComparable, minutesFrom, timesOf } from '../src/core/hours';
import type { Deed } from '../src/core/deeds';
import type { Review } from '../src/core/types';

const TODAY = '2027-01-01'; // Friday
let serial = 0;
const deed = (date: string, skill: string, minutes: number | null): Deed =>
  ({ id: `d${(serial += 1)}`, date, gain: { skill, what: 'дело', quote: 'q', depth: 2, minutes } });
const sum = (numbers: readonly number[]): number => numbers.reduce((a, b) => a + b, 0);
const minutesOf = (deeds: readonly Deed[]): number[] => timesOf(deeds).map((t) => t.minutes);

describe('hoursText', () => {
  test.each([[45, '45 мин'], [60, '1 ч'], [90, '1 ч 30 мин'], [840, '14 ч'], [0, '0 мин']])('%i minutes', (minutes, text) => {
    expect(hoursText(minutes).replaceAll('\u00a0', ' ')).toBe(text);
  });
});

describe('minutesFrom', () => {
  test.each([
    ['1', '30', 90], ['2', '', 120], ['', '45', 45], ['1,5', '', 90], ['0.25', '', 15], [' 1 ', ' 5 ', 65], ['', '90', 90], ['16', '', 960],
    ['', '', null], ['0', '0', null], ['0', '', null],
  ])('«%s» ч «%s» мин', (hours, minutes, expected) => {
    expect(minutesFrom(hours, minutes)).toBe(expected);
  });
  test.each([['час', ''], ['-1', ''], ['1', '1e2'], ['1:30', ''], ['.', '']])('«%s» ч «%s» мин is not a time', (hours, minutes) => {
    expect(() => minutesFrom(hours, minutes)).toThrow('числом');
  });
  test('more than a deed can take is refused, not cut in silence', () => {
    expect(() => minutesFrom('16', '1')).toThrow('16 часов');
  });
});

describe('timesOf', () => {
  test('one deed never takes more than 16 hours', () => {
    expect(minutesOf([deed(TODAY, 'ml', 6000)])).toEqual([960]);
  });
  test('a day never holds more than 24 hours, and the deeds keep their proportions', () => {
    expect(minutesOf([deed(TODAY, 'ml', 960), deed(TODAY, 'dev', 960), deed('2026-12-31', 'ml', 600)])).toEqual([720, 720, 600]);
    expect(sum(minutesOf([deed(TODAY, 'ml', 901), deed(TODAY, 'dev', 700), deed(TODAY, 'body', 77)]))).toBeLessThanOrEqual(1440);
  });
  test('tells what was cut', () => {
    expect(timesOf([deed(TODAY, 'ml', 6000), deed('2026-12-31', 'ml', 60)]).map((t) => t.isCut)).toEqual([true, false]);
    expect(timesOf([deed(TODAY, 'ml', 900), deed(TODAY, 'dev', 900)]).every((t) => t.isCut)).toBe(true);
  });
  test('skips deeds without a usable time', () => {
    expect(timesOf([null, 0, -5, NaN, Infinity].map((m) => deed(TODAY, 'ml', m)))).toEqual([]);
  });
});

describe('hoursOf', () => {
  const at = { today: TODAY, days: 30, hasBefore: true };

  test('sums per skill, longest first, without skills that have no time', () => {
    const hours = hoursOf([deed(TODAY, 'dev', 30), deed(TODAY, 'ml', 60), deed('2026-12-20', 'ml', 30), deed(TODAY, 'body', null)], at);
    expect(hours.skills).toEqual([{ skill: 'ml', minutes: 90 }, { skill: 'dev', minutes: 30 }]);
    expect(hours).toMatchObject({ from: '2026-12-03', to: TODAY, total: 120, timed: 3, count: 4, isCut: false });
  });
  test('keeps both edges of the period and leaves out the future', () => {
    const hours = hoursOf([deed('2026-12-03', 'ml', 10), deed('2026-12-02', 'ml', 100), deed('2027-01-02', 'ml', 1000)], at);
    expect(hours.total).toBe(10);
    expect(hours.count).toBe(1);
  });
  test('compares with the equal period before', () => {
    const deeds = [deed(TODAY, 'ml', 60), deed('2026-12-02', 'ml', 45), deed('2026-11-03', 'dev', null), deed('2026-11-02', 'ml', 500)];
    expect(hoursOf(deeds, at).before).toEqual({ total: 45, timed: 1, count: 2 });
    expect(hoursOf(deeds, { ...at, hasBefore: false }).before).toBeNull();
  });
  test('has nothing to compare with when no time was named before', () => {
    expect(hoursOf([deed(TODAY, 'ml', 60), deed('2026-12-02', 'ml', null)], at).before).toBeNull();
  });
  test('weeks run from Monday, include empty ones and add up to the total', () => {
    const { weeks, total } = hoursOf([deed(TODAY, 'ml', 60), deed('2026-12-28', 'dev', 15), deed('2026-12-27', 'ml', 20), deed('2026-12-08', 'ml', 5)], at);
    expect(weeks.map((w) => [w.from, w.to, w.total])).toEqual([
      ['2026-12-07', '2026-12-13', 5], ['2026-12-14', '2026-12-20', 0], ['2026-12-21', '2026-12-27', 20], ['2026-12-28', TODAY, 75],
    ]);
    expect(weeks.at(-1)?.skills).toEqual([{ skill: 'ml', minutes: 60 }, { skill: 'dev', minutes: 15 }]);
    expect(sum(weeks.map((w) => w.total))).toBe(total);
  });
  test('the first week does not reach before the period', () => {
    expect(hoursOf([deed('2026-12-03', 'ml', 5)], at).weeks[0]).toMatchObject({ from: '2026-12-03', to: '2026-12-06' });
  });
  test('the first week starts with the first deed, timed or not', () => {
    expect(hoursOf([deed('2026-12-15', 'ml', null), deed(TODAY, 'ml', 5)], at).weeks[0]).toMatchObject({ from: '2026-12-14', total: 0 });
  });
  test('an empty diary gives an empty result', () => {
    expect(hoursOf([], at)).toMatchObject({ total: 0, count: 0, timed: 0, skills: [], weeks: [], before: null });
  });
});

describe('isComparable', () => {
  const review = (date: string): Review => ({ date, entryHash: 'h', headline: '', versusSelf: '', gains: [], suggestions: [] });
  const entry = (date: string) => ({ date, hash: 'h', path: `${date}.md` });

  test('only when the diary began by the first day of the period before', () => {
    expect(isComparable({ today: TODAY, reviews: [review('2026-11-03')], entries: [] }, 30)).toBe(true);
    expect(isComparable({ today: TODAY, reviews: [review('2026-11-04')], entries: [] }, 30)).toBe(false);
    expect(isComparable({ today: TODAY, reviews: [], entries: [] }, 30)).toBe(false);
  });
  test('not while a day of that period is still unread', () => {
    const state = { today: TODAY, reviews: [review('2026-11-01')], entries: [entry('2026-11-01'), entry('2026-11-20')] };
    expect(isComparable(state, 30)).toBe(false);
    expect(isComparable({ ...state, reviews: [...state.reviews, review('2026-11-20')] }, 30)).toBe(true);
    expect(isComparable({ ...state, entries: [entry('2026-12-20')] }, 30)).toBe(true);
  });
});
