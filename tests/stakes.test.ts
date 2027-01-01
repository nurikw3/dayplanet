import { describe, expect, test } from 'vitest';
import { fogOf, idleDays } from '../src/core/fog';
import { formatQuest, parseQuests, parseQuickQuest, stakeQuest, toggleQuest } from '../src/core/quests';
import { DEFAULT_SKILLS } from './sampleSkills';
import { canStake, checkStake, stakeOutcome } from '../src/core/stakes';
import type { Quest, Review } from '../src/core/types';
import { buildLedger, sumXp } from '../src/core/xp';

const TODAY = '2027-01-10';
const IDS = DEFAULT_SKILLS.map((s) => s.id);
const quests = (md: string): Quest[] => parseQuests(md, IDS);
const one = (md: string): Quest => quests(md)[0]!;
const review = (date: string, skill: string, depth: number): Review =>
  ({ date, entryHash: '', headline: 'x', versusSelf: '', suggestions: [], gains: [{ skill, what: 'дело', quote: 'q', depth, minutes: null }] });
const xp = (md: string, today = TODAY, reviews = [review('2027-01-01', 'ml', 4)]): number =>
  sumXp(buildLedger({ skills: DEFAULT_SKILLS, reviews, quests: quests(md), today }), 'ml');

describe('stakes', () => {
  test('is written into the line and read back, leaving the text clean', () => {
    const line = formatQuest(parseQuickQuest('сдать контест #algo ставка 20 завтра', TODAY, IDS, null));
    expect(line).toBe('- [ ] сдать контест 🎲 20 #algo 📅 2027-01-11');
    expect(one(line)).toMatchObject({ text: 'сдать контест', stake: 20, skill: 'algo', due: '2027-01-11' });
  });
  test('needs a date, a skill and a quest that happens once', () => {
    expect(() => parseQuickQuest('контест ставка 20', TODAY, IDS, 'algo')).toThrow('нужен срок');
    expect(() => parseQuickQuest('контест ставка 20 завтра', TODAY, IDS, null)).toThrow('нужен навык');
    expect(() => parseQuickQuest('бег ставка 20 каждый день', TODAY, IDS, 'body')).toThrow('разовых');
  });
  test('can be put on an existing quest without touching anything else', () => {
    const md = '# Квесты\n- [ ] статья #ml ⏫ 📅 2027-01-12\n- [ ] другое';
    const staked = stakeQuest(md, quests(md)[0]!, 10);
    expect(staked).toBe('# Квесты\n- [ ] статья #ml 🎲 10 ⏫ 📅 2027-01-12\n- [ ] другое');
    expect(canStake(quests(md)[0]!, TODAY)).toBe(true);
    expect(canStake(quests(staked)[0]!, TODAY)).toBe(false);
  });
  test('in time it pays the quest and the stake, by the last day included', () => {
    expect(xp('- [x] a 🎲 20 #ml 📅 2027-01-09 ✅ 2027-01-09')).toBe(45 + 10 + 20);
  });
  test('in play it costs nothing, the day after the date it burns', () => {
    const md = '- [ ] a 🎲 20 #ml 📅 2027-01-10';
    expect(xp(md)).toBe(45);
    expect(xp(md, '2027-01-11')).toBe(25);
  });
  test('done late: the stake is gone, the quest itself still pays', () => {
    const md = '- [ ] a 🎲 20 #ml 📅 2027-01-05';
    expect(xp(toggleQuest(md, one(md), TODAY))).toBe(45 + 10 - 20);
  });
  test('never takes more than the skill had, and later deeds are not eaten', () => {
    expect(xp('- [ ] a 🎲 50 #ml 📅 2027-01-05', TODAY, [review('2027-01-02', 'ml', 2), review('2027-01-08', 'ml', 3)])).toBe(25);
  });
  test('winnings are limited per day', () => {
    const md = ['a', 'b', 'c'].map((t) => `- [x] ${t} 🎲 50 #ml 📅 2027-01-10 ✅ 2027-01-10`).join('\n');
    expect(xp(md, TODAY, [])).toBe(30 + 50);
  });
  test('without a date or on a repeating quest it means nothing', () => {
    expect(stakeOutcome(one('- [ ] a 🎲 20 #ml'), TODAY)).toBe('none');
    expect(stakeOutcome(one('- [ ] a 🎲 20 #ml 🔁 every day 📅 2027-01-01'), TODAY)).toBe('none');
  });
  test('has to be covered by free XP', () => {
    const inPlay = quests('- [ ] a 🎲 20 #ml 📅 2027-01-12');
    expect(() => checkStake(20, { name: 'ML', xp: 45 }, inPlay, 'ml', TODAY)).not.toThrow();
    expect(() => checkStake(30, { name: 'ML', xp: 45 }, inPlay, 'ml', TODAY)).toThrow('свободно 25 XP');
    expect(() => checkStake(80, { name: 'ML', xp: 500 }, [], 'ml', TODAY)).toThrow('от 1 до 50');
  });
});

describe('fog', () => {
  test('comes after a week, closes after two, and any deed lifts it', () => {
    expect([0, 6, 7, 10, 14, 90].map((d) => fogOf(d))).toEqual([0, 0, 0.125, 0.5, 1, 1]);
    const ledger = buildLedger({ skills: DEFAULT_SKILLS, reviews: [review('2027-01-01', 'ml', 3), review('2027-01-09', 'body', 1)], quests: [], today: TODAY });
    expect(idleDays(ledger, 'ml', TODAY)).toBe(9);
    expect(idleDays(ledger, 'body', TODAY)).toBe(1);
    expect(idleDays(ledger, 'algo', TODAY)).toBeNull();
    expect(fogOf(null)).toBe(0);
  });
  test('a lost stake is not a deed', () => {
    const ledger = buildLedger({ skills: DEFAULT_SKILLS, reviews: [review('2026-12-20', 'ml', 4)], quests: quests('- [ ] a 🎲 20 #ml 📅 2027-01-08'), today: TODAY });
    expect(sumXp(ledger, 'ml')).toBe(25);
    expect(idleDays(ledger, 'ml', TODAY)).toBe(21);
  });
});
