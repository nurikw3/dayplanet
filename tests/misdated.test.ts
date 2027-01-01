import { expect, test } from 'vitest';
import { findMisdated } from '../src/core/misdated';

test('notices last year\'s number in a note made in January', () => {
  expect(findMisdated([{ name: '1.01.26', date: '2026-01-01', created: '2027-01-01' }]))
    .toEqual([{ name: '1.01.26', date: '2026-01-01', likely: '2027-01-01' }]);
});
test('leaves alone right dates, old notes and days that already have a note', () => {
  expect(findMisdated([
    { name: '31.12.26', date: '2026-12-31', created: '2027-01-01' },
    { name: '30.07.26', date: '2026-07-30', created: '2027-01-01' },
  ])).toEqual([]);
  expect(findMisdated([
    { name: '1.01.26', date: '2026-01-01', created: '2027-01-01' },
    { name: '1.01.27', date: '2027-01-01', created: '2027-01-01' },
  ])).toEqual([]);
});
