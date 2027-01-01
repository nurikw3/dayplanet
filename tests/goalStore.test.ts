import { beforeEach, describe, expect, test, vi } from 'vitest';
import { correctGain } from '../src/core/corrections';
import { deedsOf } from '../src/core/deeds';
import { goalProgress } from '../src/core/goals';
import { DEFAULT_SKILLS } from './sampleSkills';
import { LifeStore } from '../src/vault/lifeStore';
import { fakeApp } from './obsidianMock';

const askClaude = vi.hoisted(() => vi.fn());
vi.mock('../src/llm/claudeCli', () => ({ askClaude }));

const settings = { folder: 'LifeExe', language: 'auto', layout: 'overview', streakLook: 'rings', theme: 'plum', title: '', orbit: [], skills: DEFAULT_SKILLS, model: 'sonnet', claudePath: '', dayStartHour: 4, dateNotes: false } as const;
const NOTE = 'Отправил сабмит.\n- [ ] прочитать правила #ml\n';
const GOALS = 'LifeExe/Цели.md';
const setup = (goals?: string) => {
  const vault = fakeApp({ '01.01.27.md': NOTE, ...(goals && { [GOALS]: goals }) });
  return { ...vault, store: new LifeStore(vault.app, () => settings) };
};
const answer = (goal?: string | null) => ({
  headline: 'День', versusSelf: '', suggestions: [],
  gains: [{ skill: 'ml', what: 'сабмит', quote: 'Отправил сабмит', depth: 4, minutes: null, ...(goal !== undefined && { goal }) }],
});

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2027, 0, 1, 20, 0) });
  askClaude.mockReset().mockResolvedValue(answer());
});

describe('goals in the vault', () => {
  test('a new goal creates its file and is not a quest', async () => {
    const { store, text } = setup();
    await store.addGoal('Медаль на Kaggle', 'ml', '2027-03-31');
    await store.addGoal('Медаль на Kaggle', 'ml', null);
    expect(text(GOALS)).toBe('- [ ] Медаль на Kaggle #ml 🏗️ медаль-kaggle 📅 2027-03-31\n- [ ] Медаль на Kaggle #ml 🏗️ медаль-kaggle-2\n');
    const state = await store.load();
    expect(state.goals.map((g) => g.id)).toEqual(['медаль-kaggle', 'медаль-kaggle-2']);
    expect(state.quests.map((q) => q.text)).toEqual(['прочитать правила']);
    await expect(store.addGoal(' ', 'ml', null)).rejects.toThrow('Напиши');
  });
  test('it is finished, reopened and moved in place', async () => {
    const { store, text } = setup('# Мои цели\n- [ ] Медаль #ml 🏗️ kaggle\n');
    const goal = async () => (await store.load()).goals[0]!;
    await store.moveGoal(await goal(), '2027-02-01');
    await store.finishGoal(await goal());
    expect(text(GOALS)).toBe('# Мои цели\n- [x] Медаль #ml 🏗️ kaggle 📅 2027-02-01 ✅ 2027-01-01\n');
    await store.reopenGoal(await goal());
    expect(text(GOALS)).toBe('# Мои цели\n- [ ] Медаль #ml 🏗️ kaggle 📅 2027-02-01\n');
  });
  test('attaching a quest from a diary note changes only its line, and the handwritten goal gets its id written down', async () => {
    const { store, text } = setup('- [ ] Медаль на Kaggle #ml\n');
    const before = await store.load();
    await store.editQuest(before.quests[0]!, { goal: before.goals[0]!.id });
    expect(text('01.01.27.md')).toBe('Отправил сабмит.\n- [ ] прочитать правила #ml 🎯 медаль-kaggle\n');
    expect(text(GOALS)).toBe('- [ ] Медаль на Kaggle #ml 🏗️ медаль-kaggle\n');
    const after = await store.load();
    expect(after.entries).toEqual(before.entries);
    await store.editQuest(after.quests[0]!, { goal: null });
    expect(text('01.01.27.md')).toBe(NOTE);
  });
  test('a quest can be born with a goal', async () => {
    const { store, text } = setup('- [ ] Медаль #ml 🏗️ kaggle\n');
    await store.addQuest('бейзлайн завтра', 'ml', 'kaggle');
    expect(text('LifeExe/Квесты.md')).toBe('- [ ] бейзлайн 🎯 kaggle #ml 📅 2027-01-02\n');
  });
});

describe('goals and Claude', () => {
  test('open goals are offered and the answer moves the building', async () => {
    const { store } = setup('- [ ] Медаль #ml 🏗️ kaggle\n- [x] Релиз 🏗️ релиз ✅ 2026-12-01\n');
    askClaude.mockResolvedValue(answer('kaggle'));
    await store.reviewDay('2027-01-01');
    const { prompt, schema } = askClaude.mock.calls[0]![0];
    expect(prompt).toContain('<goals>\nkaggle: Медаль\n</goals>');
    expect(JSON.stringify(schema)).not.toContain('релиз');
    const state = await store.load();
    expect(goalProgress(state.goals, deedsOf(state.reviews, state.skills), state.quests).map((p) => p.stage)).toEqual([1, 4]);
  });
  test('an invented goal is dropped, and the user can set the right one', async () => {
    const { store } = setup('- [ ] Медаль #ml 🏗️ kaggle\n');
    askClaude.mockResolvedValue(answer('релиз'));
    await store.reviewDay('2027-01-01');
    const gain = (await store.load()).reviews[0]!.gains[0]!;
    expect(gain.goal).toBeNull();
    await store.editReview('2027-01-01', (r) => correctGain(r, gain, { goal: 'kaggle' }));
    // Reading the day again keeps what the user has set.
    await store.reviewDay('2027-01-01');
    expect((await store.load()).reviews[0]!.gains).toEqual([{ ...gain, goal: 'kaggle' }]);
  });
  test('without open goals nothing about them is sent', async () => {
    const { store, paths } = setup();
    await store.reviewDay('2027-01-01');
    expect(JSON.stringify(askClaude.mock.calls[0]![0])).not.toMatch(/goal/);
    expect((await store.load()).reviews[0]!.gains[0]).not.toHaveProperty('goal');
    expect(paths()).not.toContain(GOALS);
  });
});

describe('awards in the vault', () => {
  const AWARDS = 'LifeExe/Достижения.md';
  test('a new award creates the file, and a removed one comes back to its place', async () => {
    const { store, text } = setup();
    const id = await store.addAward({ text: 'Kaggle Competitions Expert', kind: 'cup', skill: 'ml', when: '2026-10', url: null });
    await store.addAward({ text: 'Диплом', kind: 'diploma', skill: null, when: null, url: null });
    const before = text(AWARDS);
    expect(before).toBe('- 🏆 Kaggle Competitions Expert #ml 📅 2026-10\n- 🎓 Диплом\n');
    const { awards, orbit, entries, quests } = await store.load();
    expect([awards[0]!.id, orbit, entries.length, quests.length]).toEqual([id, [], 1, 1]);
    await store.removeAward(awards[0]!);
    expect(text(AWARDS)).toBe('- 🎓 Диплом\n');
    await store.restoreAward(awards[0]!);
    expect(text(AWARDS)).toBe(before);
  });
});
