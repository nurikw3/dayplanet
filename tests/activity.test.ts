import { expect, test } from 'vitest';
import { activeDays } from '../src/core/activity';

const skills = [{ id: 'pure-ml' }, { id: 'body' }];

test('splits the last days by skill and keeps the empty ones', () => {
  const ledger = [{ date: '2026-12-30', skill: 'body', xp: 99 }, { date: '2026-12-31', skill: 'body', xp: 10 }, { date: '2027-01-02', skill: 'body', xp: 10 }, { date: '2027-01-02', skill: 'pure-ml', xp: 25 }];
  expect(activeDays(ledger, skills, '2027-01-02', 3)).toEqual([
    { date: '2026-12-31', total: 10, parts: [{ skill: 'body', xp: 10 }] },
    { date: '2027-01-01', total: 0, parts: [] },
    { date: '2027-01-02', total: 35, parts: [{ skill: 'pure-ml', xp: 25 }, { skill: 'body', xp: 10 }] },
  ]);
});

test('a lost stake lowers the day without a part of its own', () => {
  const ledger = [{ date: '2027-01-02', skill: 'body', xp: 10 }, { date: '2027-01-02', skill: 'body', xp: -30 }];
  expect(activeDays(ledger, skills, '2027-01-02', 1)).toEqual([{ date: '2027-01-02', total: -20, parts: [{ skill: 'body', xp: 10 }] }]);
});
