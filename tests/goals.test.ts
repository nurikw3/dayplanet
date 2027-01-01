import { describe, expect, test } from 'vitest';
import { correctGain } from '../src/core/corrections';
import type { Deed } from '../src/core/deeds';
import {
  QUEST_EFFORT, STAGE_EFFORT, appendGoal, finishGoal, formatGoal, goalProgress, goalSites, moveGoal, newGoal, nextStage, parseGoals, pinGoals, reopenGoal, slugOf,
} from '../src/core/goals';
import { reviewFromLlm } from '../src/core/journal';
import { attachQuest, diaryText, formatQuest, parseQuests, parseQuickQuest, stakeQuest, toggleQuest } from '../src/core/quests';
import { DEFAULT_SKILLS } from './sampleSkills';
import type { Gain, Goal, Quest, Review } from '../src/core/types';

const TODAY = '2027-01-10';
const IDS = DEFAULT_SKILLS.map((s) => s.id);
const LINE = '- [ ] Медаль на Kaggle #ml 🏗️ kaggle 📅 2027-03-31';
const goals = (md: string): Goal[] => parseGoals(md, IDS);
const one = (md: string): Goal => goals(md)[0]!;
const quests = (md: string): Quest[] => parseQuests(md, IDS);
const deed = (date: string, depth: number, goal: string | null = 'kaggle', what = `дело ${date}`): Deed =>
  ({ id: `${date}|ml|${what}`, date, gain: { skill: 'ml', what, quote: 'q', depth, minutes: null, goal } });
const progress = (md: string, deeds: readonly Deed[] = [], questMd = '') => goalProgress(goals(md), deeds, quests(questMd));

describe('goal lines', () => {
  test('are read with every field', () => {
    expect(goals(`# Цели\n${LINE}\nтекст`)).toEqual([
      { id: 'kaggle', text: 'Медаль на Kaggle', skill: 'ml', due: '2027-03-31', done: false, doneOn: null, steps: [], title: null, line: 1, raw: LINE },
    ]);
    expect(one('- [x] Релиз 🏗️ релиз ✅ 2027-01-02')).toMatchObject({ done: true, doneOn: '2027-01-02', skill: null });
  });
  test('the emoji may come without its variation selector', () => {
    expect(one(LINE.replace('\uFE0F', ''))).toMatchObject({ id: 'kaggle', text: 'Медаль на Kaggle' });
    expect(one(LINE.replace('📅', '📅\uFE0F')).due).toBe('2027-03-31');
  });
  test('round trip', () => {
    const md = appendGoal('# Цели', newGoal('  Медаль   на Kaggle ', 'ml', '2027-03-31', TODAY, [], IDS));
    expect(md).toBe('# Цели\n- [ ] Медаль на Kaggle #ml 🏗️ медаль-kaggle 📅 2027-03-31\n');
    expect(formatGoal(one(md))).toBe(one(md).raw);
  });
  test('nested steps and empty lines are not goals', () => {
    expect(goals(`${LINE}\n  - [ ] выбрать соревнование #ml\n- [ ]  \n- просто пункт`)).toHaveLength(1);
  });
  test('ids are made from the text and never repeat', () => {
    expect(slugOf('Медаль на Kaggle!')).toBe('медаль-kaggle');
    expect(slugOf('…')).toBe('цель');
    expect(slugOf('Медаль на Kaggle', ['медаль-kaggle', 'медаль-kaggle-2'])).toBe('медаль-kaggle-3');
    const ids = goals(`- [ ] Релиз\n- [ ] Релиз\n${LINE}\n${LINE}`).map((g) => g.id);
    expect(new Set(ids).size).toBe(4);
    expect(ids).toContain('kaggle');
  });
  test('what is typed is checked, and markers in it do not break the line', () => {
    expect(newGoal('Релиз #dev 📅 🏗️', 'ml', null, TODAY, [], IDS)).toEqual({ id: 'релиз', text: 'Релиз', skill: 'dev', due: null });
    expect(() => newGoal(' #ml ', 'ml', null, TODAY, [], IDS)).toThrow('Напиши');
    expect(() => newGoal('a', 'ml', '2027-01-09', TODAY, [], IDS)).toThrow('уже прошла');
    expect(() => newGoal('a', 'ml', 'x', TODAY, [], IDS)).toThrow('дату');
  });
  test('finishing and reopening change one line and lose nothing', () => {
    const md = `# Цели\n${LINE}\n- [ ] другое`;
    const done = finishGoal(md, goals(md)[0]!, TODAY);
    expect(done).toBe(`# Цели\n${LINE.replace('[ ]', '[x]')} ✅ 2027-01-10\n- [ ] другое`);
    expect(reopenGoal(done, goals(done)[0]!)).toBe(md);
    expect(finishGoal(`новая строка\n${md}`, goals(md)[0]!, TODAY)).toContain('✅');
    expect(() => finishGoal('- [ ] иное', one(md), TODAY)).toThrow('изменилась');
  });
  test('the date can be moved, added and taken away', () => {
    expect(moveGoal(LINE, one(LINE), '2027-04-15', TODAY)).toBe(LINE.replace('2027-03-31', '2027-04-15'));
    const bare = moveGoal(LINE, one(LINE), null, TODAY);
    expect(bare).toBe('- [ ] Медаль на Kaggle #ml 🏗️ kaggle');
    expect(moveGoal(bare, one(bare), '2027-03-31', TODAY)).toBe(LINE);
    expect(() => moveGoal(LINE, one(LINE), '2026-01-01', TODAY)).toThrow('уже прошла');
  });
  test('ids of handwritten lines can be written down, and then the text is free to change', () => {
    const md = `- [ ] Релиз бота #dev 📅 2027-02-01\n${LINE}\n- [x] Бег ✅ 2027-01-01`;
    const pinned = pinGoals(md, IDS);
    expect(pinned).toBe(`- [ ] Релиз бота #dev 🏗️ релиз-бота 📅 2027-02-01\n${LINE}\n- [x] Бег 🏗️ бег ✅ 2027-01-01`);
    expect(goals(pinned).map((g) => g.id)).toEqual(goals(md).map((g) => g.id));
    expect(pinGoals(pinned, IDS)).toBe(pinned);
  });
});

describe('quests of a goal', () => {
  const MD = '- [ ] бейзлайн 🎯 kaggle 🎲 20 #ml ⏫ 📅 2027-01-12';
  test('the marker is read, hidden from the text and written back', () => {
    const [quest] = quests(MD);
    expect(quest).toMatchObject({ text: 'бейзлайн', goal: 'kaggle', stake: 20, skill: 'ml', priority: 2, due: '2027-01-12' });
    expect(formatQuest(quest!)).toBe(MD);
    expect(quests('- [ ] a #ml 🎯\uFE0F Kaggle 📅 2027-01-12')[0]).toMatchObject({ text: 'a', goal: 'kaggle' });
  });
  test('the same emoji inside ordinary words is left alone', () => {
    expect(quests('- [ ] 🎯 выспаться #body')[0]).toMatchObject({ text: '🎯 выспаться', goal: null });
    expect(quests('- [ ] попасть 🎯 точно в цель')[0]).toMatchObject({ text: 'попасть 🎯 точно в цель', goal: null });
  });
  test('attaching goes before the fields of the Tasks plugin, detaching restores the line', () => {
    for (const [raw, attached] of [
      ['- [ ] a #ml ⏫ 🔁 every day 📅 2027-01-12', '- [ ] a #ml 🎯 kaggle ⏫ 🔁 every day 📅 2027-01-12'],
      ['- [x] a #ml 📅 2027-01-10 ✅ 2027-01-10', '- [x] a #ml 🎯 kaggle 📅 2027-01-10 ✅ 2027-01-10'],
      ['- [ ] a ^block-1', '- [ ] a 🎯 kaggle ^block-1'],
      ['- [ ] ⏫ a', '- [ ] ⏫ a 🎯 kaggle'],
      ['  - [ ] a', '  - [ ] a 🎯 kaggle'],
    ] as const) {
      const md = `текст\n${raw}\nещё`;
      const next = attachQuest(md, quests(md)[0]!, 'kaggle');
      expect(next).toBe(`текст\n${attached}\nещё`);
      expect(quests(next)[0]).toMatchObject({ goal: 'kaggle', text: quests(md)[0]!.text });
      expect(attachQuest(next, quests(next)[0]!, 'релиз')).toContain('🎯 релиз');
      expect(attachQuest(next, quests(next)[0]!, null)).toBe(md);
    }
  });
  test('stakes, ticking and repeating keep it', () => {
    const md = attachQuest('- [ ] a #ml 📅 2027-01-12', quests('- [ ] a #ml 📅 2027-01-12')[0]!, 'kaggle');
    expect(quests(stakeQuest(md, quests(md)[0]!, 10))[0]).toMatchObject({ goal: 'kaggle', stake: 10, text: 'a' });
    const done = toggleQuest(md, quests(md)[0]!, TODAY);
    expect(quests(done)[0]).toMatchObject({ goal: 'kaggle', done: true });
    expect(toggleQuest(done, quests(done)[0]!, TODAY)).toBe(md);
    const daily = '- [ ] бег 🎯 форма #body 🔁 every day 📅 2027-01-10';
    const ran = toggleQuest(daily, quests(daily)[0]!, TODAY);
    expect(quests(ran).map((q) => [q.goal, q.done])).toEqual([['форма', false], ['форма', true]]);
    expect(toggleQuest(ran, quests(ran)[1]!, TODAY)).toBe(daily);
  });
  test('quick input knows no goal, the panel adds it', () => {
    expect(formatQuest({ ...parseQuickQuest('a завтра', TODAY, IDS, 'ml'), goal: 'kaggle' })).toBe('- [ ] a 🎯 kaggle #ml 📅 2027-01-11');
  });
  test('attaching a ticked task in a note does not make the day look new', () => {
    const md = 'День\n- [x] помыть окна';
    expect(diaryText(attachQuest(md, quests(md)[0]!, 'дом'), IDS)).toBe(diaryText(md, IDS));
  });
});

describe('progress', () => {
  test('stages follow deeds and closed quests', () => {
    expect(progress(LINE)[0]).toMatchObject({ stage: 0, effort: 0, work: [] });
    expect(progress(LINE, [deed('2027-01-02', 4)])[0]).toMatchObject({ stage: 1, effort: 45 });
    const [p] = progress(LINE, [deed('2027-01-02', 3)], '- [x] a 🎯 kaggle #ml ✅ 2027-01-03\n- [ ] b 🎯 kaggle\n- [x] c 🎯 kaggle');
    expect(p).toMatchObject({ stage: 1, effort: 25 + QUEST_EFFORT });
    expect(p!.work.map((w) => [w.kind, w.text])).toEqual([['quest', 'a'], ['deed', 'дело 2027-01-02']]);
  });
  test('work of other goals and of none does not count', () => {
    expect(progress(LINE, [deed('2027-01-02', 5, 'другая'), deed('2027-01-03', 5, null)], '- [x] a 🎯 другая ✅ 2027-01-03')[0]!.effort).toBe(0);
  });
  test('no amount of work finishes a goal: only the user does', () => {
    const lots = Array.from({ length: 40 }, (_, i) => deed('2027-01-02', 5, 'kaggle', `дело ${i}`));
    const [p] = progress(LINE, lots);
    expect(p!.stage).toBe(3);
    expect(nextStage(p!)).toBeNull();
    expect(progress(finishGoal(LINE, one(LINE), TODAY))[0]!.stage).toBe(4);
  });
  test('reopening returns to the earned stage', () => {
    const done = finishGoal(LINE, one(LINE), TODAY);
    expect(progress(reopenGoal(done, one(done)), [deed('2027-01-02', 4)])[0]!.stage).toBe(1);
  });
  test('a missed date and a long pause take nothing away', () => {
    const late = LINE.replace('2027-03-31', '2026-01-01');
    const [p] = progress(late, [deed('2025-06-01', 4)]);
    expect(p!.stage).toBe(1);
    expect(goalSites([p!], '2030-01-01')[0]!.stage).toBe(1);
  });
  test('one quest counts once a day', () => {
    expect(progress(LINE, [], '- [x] бег 🎯 kaggle ✅ 2027-01-03\n'.repeat(30))[0]!.effort).toBe(QUEST_EFFORT);
  });
  test('says how much is left', () => {
    expect(nextStage(progress(LINE, [deed('2027-01-02', 4)])[0]!)).toEqual({ into: 5, need: STAGE_EFFORT[1] - STAGE_EFFORT[0] });
  });
});

describe('buildings on the planet of a day', () => {
  const work = [deed('2026-12-20', 4), deed('2026-12-25', 5), deed('2026-12-26', 5)];
  const at = (md: string, date?: string) => goalSites(progress(md, work), TODAY, date);
  test('the past shows what was earned by then', () => {
    expect(at(LINE, '2026-12-19')).toEqual([]);
    expect(at(LINE, '2026-12-20')).toEqual([{ id: 'goal:kaggle', skill: 'ml', since: '2026-12-20', stage: 1 }]);
    expect(at(LINE, '2026-12-26')[0]!.stage).toBe(2);
    expect(at(LINE)[0]!.stage).toBe(2);
  });
  test('a reached goal was still being built before its day', () => {
    const done = `${LINE.replace('[ ]', '[x]')} ✅ 2027-01-05`;
    expect(at(done, '2027-01-04')[0]!.stage).toBe(2);
    expect(at(done, '2027-01-05')[0]!.stage).toBe(4);
    expect(at(done, TODAY)[0]!.stage).toBe(4);
  });
  test('ticked by hand without a date it is finished today only', () => {
    const done = LINE.replace('[ ]', '[x]');
    expect(at(done, '2027-01-09')[0]!.stage).toBe(2);
    expect(at(done)[0]!.stage).toBe(4);
  });
  test('a goal without work stands only on the current planet, one without a skill nowhere', () => {
    expect(goalSites(progress(LINE), TODAY, '2027-01-09')).toEqual([]);
    expect(goalSites(progress(LINE), TODAY, TODAY)).toEqual([{ id: 'goal:kaggle', skill: 'ml', since: null, stage: 0 }]);
    expect(goalSites(progress('- [ ] Релиз'), TODAY)).toEqual([]);
  });
});

describe('the goal of a deed', () => {
  const gain: Gain = { skill: 'ml', what: 'сабмит', quote: 'отправил сабмит', depth: 3, minutes: null };
  const review = (g: Gain): Review => ({ date: TODAY, entryHash: 'h', headline: 'x', versusSelf: '', gains: [g], suggestions: [] });
  test('changing only the goal is no disagreement with the grade', () => {
    const fixed = correctGain(review(gain), gain, { goal: 'kaggle' });
    expect(fixed.gains).toEqual([{ ...gain, goal: 'kaggle' }]);
    expect(fixed.gains[0]).not.toHaveProperty('was');
    const graded = correctGain(fixed, fixed.gains[0]!, { depth: 4 });
    expect(graded.gains[0]).toMatchObject({ goal: 'kaggle', was: { skill: 'ml', depth: 3 } });
    expect(correctGain(graded, graded.gains[0]!, { goal: null }).gains[0]).toMatchObject({ goal: null, depth: 4, was: { skill: 'ml', depth: 3 } });
  });
  test('only an id that was offered is accepted', () => {
    const read = (goal: unknown, open: readonly string[]) =>
      reviewFromLlm({ headline: 'x', gains: [{ ...gain, goal }] }, TODAY, 'отправил сабмит', DEFAULT_SKILLS, [], [], open).gains[0]!;
    expect(read('kaggle', ['kaggle']).goal).toBe('kaggle');
    expect(read('выдумка', ['kaggle']).goal).toBeNull();
    expect(read(null, ['kaggle']).goal).toBeNull();
    expect(read('kaggle', [])).not.toHaveProperty('goal');
  });
});
