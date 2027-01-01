import { expect, test } from 'vitest';
import { dayForNote, titleForDay } from '../src/core/newNote';

const at = (hour: number, day = 1): Date => new Date(2027, 0, day, hour);
const fresh = (name = 'Untitled', hour = 21, day = 1) => ({ name, size: 0, created: at(hour, day) });
const none = (): boolean => false;
const written = (...days: string[]) => (day: string): boolean => days.includes(day);

test('a new empty note gets today, in English and in Russian', () => {
  ['Untitled', 'Untitled 3', 'Без названия', 'Без названия 2'].forEach((name) =>
    expect(dayForNote(fresh(name), at(21), 4, none)).toBe('2027-01-01'));
});

test('leaves alone named notes, notes with text and notes of another day', () => {
  expect(dayForNote(fresh('Untitled ideas'), at(21), 4, none)).toBeNull();
  expect(dayForNote({ ...fresh(), size: 5 }, at(21), 4, none)).toBeNull();
  expect(dayForNote(fresh('Untitled', 21, 1), at(12, 3), 4, none)).toBeNull();
});

test('the second note of a day stays untitled', () => {
  expect(dayForNote(fresh(), at(21), 4, written('2027-01-01'))).toBeNull();
});

test('after midnight it is still yesterday, unless yesterday is written', () => {
  const night = fresh('Untitled', 1, 2);
  expect(dayForNote(night, at(1, 2), 4, none)).toBe('2027-01-01');
  expect(dayForNote(night, at(1, 2), 4, written('2027-01-01'))).toBe('2027-01-02');
  expect(dayForNote(night, at(1, 2), 4, written('2027-01-01', '2027-01-02'))).toBeNull();
});

test('the title follows the daily notes format when the date can be read back', () => {
  const write = (day: string, format: string): string => ({ 'DD.MM.YY': '01.01.27', 'YYYY/MM/YYYY-MM-DD': '2027/01/2027-01-01', 'MMMM Do': 'January 1st' })[format] ?? day;
  expect(titleForDay('2027-01-01', 'DD.MM.YY', write)).toBe('01.01.27');
  expect(titleForDay('2027-01-01', 'YYYY/MM/YYYY-MM-DD', write)).toBe('2027-01-01');
  expect(titleForDay('2027-01-01', 'MMMM Do', write)).toBe('2027-01-01');
  expect(titleForDay('2027-01-01', undefined, write)).toBe('2027-01-01');
});
