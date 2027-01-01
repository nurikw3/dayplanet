import { beforeEach, describe, expect, test, vi } from 'vitest';
import { correctGain, rejectGain } from '../src/core/corrections';
import { DEFAULT_SKILLS } from './sampleSkills';
import { unreadDays } from '../src/core/reading';
import { buildLedger } from '../src/core/xp';
import { DiaryReader } from '../src/reader';
import { LifeStore } from '../src/vault/lifeStore';
import { fakeApp } from './obsidianMock';

const askClaude = vi.hoisted(() => vi.fn());
vi.mock('../src/llm/claudeCli', () => ({ askClaude }));

const settings = { folder: 'LifeExe', language: 'auto', layout: 'overview', streakLook: 'rings', theme: 'plum', title: '', orbit: [], skills: DEFAULT_SKILLS, model: 'sonnet', claudePath: '', dayStartHour: 4, dateNotes: false } as const;
const NOTES = {
  'sic/01.01.27.md': 'Разобрал attention.\n- [ ] дочитать статью #ml\n',
  'algo/01.01.27.md': 'Решил div2 C.',
  'resume.md': 'секретное резюме',
  'old/01.10.26.md': 'старая запись',
};
const answer = {
  headline: 'День attention', versusSelf: '', suggestions: [],
  gains: [{ skill: 'ml', what: 'attention', quote: 'Разобрал attention', depth: 3, minutes: null }],
};
const setup = () => {
  const vault = fakeApp(NOTES);
  return { ...vault, store: new LifeStore(vault.app, () => settings) };
};

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2027, 0, 1, 20, 0) });
  askClaude.mockReset().mockResolvedValue(answer);
});

describe('store', () => {
  test('collects a day from every dated note and never sends the others', async () => {
    const { store } = setup();
    expect((await store.load()).entries.map((e) => e.date).sort()).toEqual(['2026-10-01', '2027-01-01']);
    await store.reviewDay('2027-01-01');
    const { prompt } = askClaude.mock.calls[0]![0];
    expect(prompt).toContain('Разобрал attention');
    expect(prompt).toContain('div2 C');
    expect(prompt).not.toContain('дочитать статью');
    expect(prompt).not.toContain('резюме');
  });
  test('a review becomes XP and leaves the diary untouched', async () => {
    const { store, text } = setup();
    await store.reviewDay('2027-01-01');
    expect(buildLedger(await store.load())).toEqual([{ date: '2027-01-01', skill: 'ml', xp: 25 }]);
    for (const [path, content] of Object.entries(NOTES)) expect(text(path)).toBe(content);
  });
  test('ticking a quest changes only its own note', async () => {
    const { store, text } = setup();
    const quest = (await store.load()).quests[0]!;
    await store.toggleQuest(quest);
    expect(text('sic/01.01.27.md')).toBe('Разобрал attention.\n- [x] дочитать статью #ml ✅ 2027-01-01\n');
    expect(text('LifeExe/Квесты.md')).toBeUndefined();
  });
  test('new quests go to the list', async () => {
    const { store, text } = setup();
    await store.addQuest('зарядка завтра', 'body');
    expect(text('LifeExe/Квесты.md')).toBe('- [ ] зарядка #body 📅 2027-01-02\n');
  });
});

describe('corrections', () => {
  const REVIEW = 'LifeExe/Разборы/2027-01-01.md';
  test('a correction rewrites the review only, and the day stays read', async () => {
    const { store, text } = setup();
    await store.reviewDay('2027-01-01');
    const link = text(REVIEW)!.split('\n')[0];
    const gain = (await store.load()).reviews[0]!.gains[0]!;
    await store.editReview('2027-01-01', (r) => correctGain(r, gain, { depth: 4 }));
    const state = await store.load();
    expect(state.reviews[0]!.gains[0]).toMatchObject({ depth: 4, was: { skill: 'ml', depth: 3 } });
    expect(buildLedger(state)).toEqual([{ date: '2027-01-01', skill: 'ml', xp: 45 }]);
    expect(unreadDays(state).map((e) => e.date)).not.toContain('2027-01-01');
    expect(text(REVIEW)!.split('\n')[0]).toBe(link);
    for (const [path, content] of Object.entries(NOTES)) expect(text(path)).toBe(content);
    await expect(store.editReview('2026-10-01', (r) => r)).rejects.toThrow('Разбор');
  });
  test('a correction made while Claude is reading is not lost', async () => {
    const { store } = setup();
    await store.reviewDay('2027-01-01');
    const gain = (await store.load()).reviews[0]!.gains[0]!;
    askClaude.mockImplementation(async () => { await store.editReview('2027-01-01', (r) => rejectGain(r, gain)); return answer; });
    await store.reviewDay('2027-01-01');
    expect((await store.load()).reviews[0]).toMatchObject({ gains: [], rejected: [gain] });
  });
});

describe('reader', () => {
  test('reads nothing by itself, then every unread day once and in order', async () => {
    const { store, paths } = setup();
    const reader = new DiaryReader(store, () => undefined);
    await store.load();
    expect(askClaude).not.toHaveBeenCalled();
    await reader.update();
    expect(paths().filter((p) => p.includes('Разборы'))).toEqual(['LifeExe/Разборы/2026-10-01.md', 'LifeExe/Разборы/2027-01-01.md']);
    expect(askClaude.mock.calls[0]![0].prompt).toContain('старая запись');
    await reader.update();
    expect(askClaude).toHaveBeenCalledTimes(2);
  });
  test('text added after a review is read again and replaces it', async () => {
    const { store, app } = setup();
    const reader = new DiaryReader(store, () => undefined);
    await reader.update();
    const { vault } = app as unknown as { vault: { getAbstractFileByPath(p: string): never; process(f: never, c: (s: string) => string): Promise<void> } };
    await vault.process(vault.getAbstractFileByPath('sic/01.01.27.md'), (old) => `${old}\nВ три ночи дописал ещё.`);
    expect(unreadDays(await store.load()).map((e) => e.date)).toEqual(['2027-01-01']);
    await reader.update();
    expect(buildLedger(await store.load()).filter((r) => r.date === '2027-01-01')).toEqual([{ date: '2027-01-01', skill: 'ml', xp: 25 }]);
  });
  test('a second reading keeps what was counted and only adds new deeds', async () => {
    const { store, app } = setup();
    const reader = new DiaryReader(store, () => undefined);
    await reader.update();
    const { vault } = app as unknown as { vault: { getAbstractFileByPath(p: string): never; process(f: never, c: (s: string) => string): Promise<void> } };
    await vault.process(vault.getAbstractFileByPath('algo/01.01.27.md'), (old) => `${old} Ночью пробежал 3 км.`);
    askClaude.mockResolvedValue({ ...answer, gains: [
      { ...answer.gains[0], depth: 1, quote: 'Разобрал attention.' },
      { skill: 'body', what: 'пробежка', quote: 'Ночью пробежал 3 км', depth: 2, minutes: null },
    ] });
    await reader.update();
    expect(askClaude.mock.calls.at(-1)![0].prompt).toContain('[ml 3] attention');
    expect((await store.load()).reviews.find((r) => r.date === '2027-01-01')?.gains.map((g) => [g.skill, g.depth])).toEqual([['ml', 3], ['body', 2]]);
    // Text that is gone takes its XP with it.
    await vault.process(vault.getAbstractFileByPath('sic/01.01.27.md'), () => 'Передумал.');
    await reader.update();
    expect((await store.load()).reviews.find((r) => r.date === '2027-01-01')?.gains.map((g) => g.skill)).toEqual(['body']);
  });
  test('a deed opens the note with its words, in the tab where it is already open', async () => {
    const { store, app } = setup();
    const { vault, workspace } = app as unknown as { vault: { getAbstractFileByPath(p: string): unknown }; workspace: Record<string, unknown> };
    const leaf = (file: string) => ({ getViewState: () => ({ state: { file } }), openFile: vi.fn(async () => undefined) });
    const [shown, fresh] = [leaf('sic/01.01.27.md'), leaf('')];
    Object.assign(workspace, { getLeavesOfType: () => [shown], getLeaf: () => fresh, revealLeaf: async () => undefined });
    await store.openDay('2027-01-01', 'Разобрал attention');
    expect(shown.openFile).toHaveBeenCalledWith(vault.getAbstractFileByPath('sic/01.01.27.md'), expect.objectContaining({ eState: { line: expect.any(Number) } }));
    expect(fresh.openFile).not.toHaveBeenCalled();
    await expect(store.openDay('2020-01-01')).rejects.toThrow('записи нет');
  });
  test('a stake is written only when the skill can cover it', async () => {
    const { store, text } = setup();
    await store.addQuest('статья завтра', 'ml');
    const quest = async () => (await store.load()).quests.find((q) => q.text === 'статья')!;
    await expect(store.stakeQuest(await quest(), 20)).rejects.toThrow('свободно 0 XP');
    await expect(store.addQuest('контест завтра ставка 10', 'algo')).rejects.toThrow('свободно 0 XP');
    await store.reviewDay('2027-01-01'); // brings ML 25 XP
    await store.stakeQuest(await quest(), 20);
    expect(text('LifeExe/Квесты.md')).toBe('- [ ] статья #ml 🎲 20 📅 2027-01-02\n');
    await expect(store.addQuest('ещё завтра ставка 10', 'ml')).rejects.toThrow('свободно 5 XP');
  });
  test('stop skips the remaining days', async () => {
    const { store } = setup();
    const reader = new DiaryReader(store, () => undefined);
    askClaude.mockImplementation(async () => { reader.stop(); return answer; });
    await reader.update();
    expect(askClaude).toHaveBeenCalledTimes(1);
    expect(reader.status.busy).toBeNull();
  });
  test('a failure is shown, stops the queue and can be retried', async () => {
    const { store } = setup();
    const reader = new DiaryReader(store, () => undefined);
    askClaude.mockRejectedValueOnce(new Error('лимит'));
    await reader.update();
    expect(askClaude).toHaveBeenCalledTimes(1);
    expect(reader.status).toEqual({ busy: null, error: 'лимит' });
    await reader.update();
    expect(reader.status).toEqual({ busy: null, error: null });
    expect(unreadDays(await store.load())).toEqual([]);
  });
});

describe('late night', () => {
  test('it is still yesterday until there is a note for the new date', () => {
    vi.setSystemTime(new Date(2027, 0, 2, 2, 0));
    expect(setup().store.today()).toBe('2027-01-01');
    const { app } = fakeApp({ '02.01.27.md': 'новый день' });
    expect(new LifeStore(app, () => settings).today()).toBe('2027-01-02');
  });
});
