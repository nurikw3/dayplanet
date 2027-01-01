import { describe, expect, test } from 'vitest';
import { compareDays } from '../src/core/compare';
import { DEFAULT_SKILLS } from './sampleSkills';
import type { Gain, Review } from '../src/core/types';

const gain = (skill: string, depth: number, what = 'дело'): Gain => ({ skill, depth, what, quote: '', minutes: null });
const day = (date: string, ...gains: Gain[]): Review => ({ date, entryHash: '', headline: '', versusSelf: '', gains, suggestions: [] });

describe('compareDays', () => {
  test('sees growth where XP is equal', () => {
    const result = compareDays([
      day('2026-12-31', gain('ml', 3), gain('ml', 4, 'attention на numpy'), gain('mind', 2)),
      day('2026-12-30', gain('ml', 3), gain('body', 2)),
    ], DEFAULT_SKILLS);
    expect(result).toMatchObject({ date: '2026-12-31', against: '2026-12-30', deeper: { what: 'attention на numpy' } });
    expect(result?.shifts).toEqual([
      { skill: 'ml', before: 3, now: 4 }, { skill: 'mind', before: 0, now: 2 }, { skill: 'body', before: 2, now: 0 },
    ]);
  });
  test('an empty day is not an opponent', () => {
    const result = compareDays([day('2026-12-29', gain('ml', 2)), day('2026-12-28'), day('2026-12-27', gain('ml', 4))], DEFAULT_SKILLS);
    expect(result?.against).toBe('2026-12-27');
    expect(result?.deeper).toBeNull();
  });
  test('a skill that was absent last time is new, not deeper', () => {
    expect(compareDays([day('2026-12-29', gain('dev', 5)), day('2026-12-28', gain('ml', 1))], DEFAULT_SKILLS)?.deeper).toBeNull();
  });
  test('needs two days, and ignores skills removed from settings', () => {
    expect(compareDays([], DEFAULT_SKILLS)).toBeNull();
    expect(compareDays([day('2026-12-29', gain('ml', 2)), day('2026-12-28', gain('gone', 3))], DEFAULT_SKILLS)).toBeNull();
  });
});
