import { beforeEach, describe, expect, test, vi } from 'vitest';
import { canRemove, parseQuests, removeQuest, restoreQuest } from '../src/core/quests';
import { DEFAULT_SKILLS } from './sampleSkills';
import { LifeStore } from '../src/vault/lifeStore';
import { fakeApp } from './obsidianMock';

const LIST = [
  '- [ ] прочитать статью #ml 📅 2027-01-02',
  '- [ ] зарядка #body 🔁 every day 📅 2027-01-02',
  '- [x] зарядка #body 🔁 every day 📅 2027-01-01 ✅ 2027-01-01',
  '- [x] сдать зачёт #mind ✅ 2027-01-01',
  '',
].join('\n');
const IDS = ['ml', 'mind', 'body'];
const quests = parseQuests(LIST, IDS);

describe('removing a quest', () => {
  test('takes out its own line and nothing else', () => {
    expect(removeQuest(LIST, quests[0]!)).toBe(LIST.split('\n').slice(1).join('\n'));
  });
  test('a daily quest stops repeating, and its finished days stay', () => {
    const left = parseQuests(removeQuest(LIST, quests[1]!), IDS).filter((q) => q.text === 'зарядка');
    expect(left.map((q) => q.done)).toEqual([true]);
  });
  test('finds the line after the file has shifted, and refuses a changed one', () => {
    expect(removeQuest(`# Список\n${LIST}`, quests[0]!)).not.toContain('прочитать');
    expect(() => removeQuest('другое', quests[0]!)).toThrow('Квест изменился');
  });
  test('can be undone, with every line back in its place', () => {
    for (const quest of quests) expect(restoreQuest(removeQuest(LIST, quest), quest)).toBe(LIST);
  });
  test('finished days of a repeating quest have no button of their own', () => {
    expect(quests.map(canRemove)).toEqual([true, true, false, true]);
  });
});

describe('store', () => {
  const settings = { folder: 'LifeExe', language: 'auto', layout: 'compact', streakLook: 'rings', theme: 'plum', title: '', orbit: [], skills: DEFAULT_SKILLS, model: 'sonnet', claudePath: '', dayStartHour: 4, dateNotes: false } as const;
  beforeEach(() => { vi.useFakeTimers({ now: new Date(2027, 0, 1, 20, 0) }); });

  test('a quest from the diary leaves the words around it alone, and comes back', async () => {
    const note = 'Утром гулял.\n- [ ] дочитать главу #mind\nВечером читал.\n';
    const { app, text } = fakeApp({ '01.01.27.md': note });
    const store = new LifeStore(app, () => settings);
    const quest = (await store.load()).quests[0]!;
    await store.removeQuest(quest);
    expect(text('01.01.27.md')).toBe('Утром гулял.\nВечером читал.\n');
    await store.restoreQuest(quest);
    expect(text('01.01.27.md')).toBe(note);
  });
});
