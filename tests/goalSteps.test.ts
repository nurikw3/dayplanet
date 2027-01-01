import { beforeEach, describe, expect, test, vi } from 'vitest';
import { finishGoal, parseGoals } from '../src/core/goals';
import { addStep, earnedTitles, removeStep, setTitle, shownTitle, titleFromLlm, toggleStep } from '../src/core/goalSteps';
import { DEFAULT_SKILLS } from './sampleSkills';
import { parseClaudeOutput } from '../src/llm/claudeCli';
import { buildTitlePrompt } from '../src/llm/titlePrompt';
import { DiaryReader } from '../src/reader';
import { LifeStore } from '../src/vault/lifeStore';
import { fakeApp } from './obsidianMock';

const askClaude = vi.hoisted(() => vi.fn());
vi.mock('../src/llm/claudeCli', async (original) => ({ ...(await original<object>()), askClaude }));

const IDS = ['ml', 'body'];
const FILE = [
  '# Цели',
  '- [ ] Закрыть трансформеры #ml 🏗️ трансформеры 📅 2027-03-01',
  '\t- [x] объясняю attention ✅ 2027-01-01',
  '\t- заметка для себя',
  '\t- [ ] свой трансформер с нуля',
  '',
  '- [x] Полумарафон #body 🏗️ забег ✅ 2026-12-01',
  '    - 🏅 Гроза набережной',
  '',
].join('\n');
const goals = (text = FILE) => parseGoals(text, IDS);

describe('conditions of a goal', () => {
  test('are the checkboxes nested under it', () => {
    const [first, second] = goals();
    expect(first!.steps.map((s) => [s.text, s.done])).toEqual([['объясняю attention', true], ['свой трансформер с нуля', false]]);
    expect(first!.title).toBeNull();
    expect(second).toMatchObject({ steps: [], title: 'Гроза набережной' });
  });
  test('are added after the last one, with the same indent', () => {
    const next = addStep(FILE, goals()[0]!, '  пост\nо проекте ');
    expect(next).toBe(FILE.replace('с нуля\n', 'с нуля\n\t- [ ] пост о проекте\n'));
    expect(addStep('- [ ] Книга 🏗️ книга\n- [ ] Другая\n', goals('- [ ] Книга 🏗️ книга\n- [ ] Другая\n')[0]!, 'дочитать'))
      .toBe('- [ ] Книга 🏗️ книга\n    - [ ] дочитать\n- [ ] Другая\n');
    expect(() => addStep(FILE, goals()[0]!, ' ')).toThrow('Напиши');
  });
  test('are ticked, unticked and removed alone', () => {
    const [goal] = goals();
    const ticked = toggleStep(FILE, goal!.steps[1]!);
    expect(ticked).toBe(FILE.replace('[ ] свой', '[x] свой'));
    expect(toggleStep(ticked, goals(ticked)[0]!.steps[1]!)).toBe(FILE);
    expect(toggleStep(FILE, goal!.steps[0]!)).toContain('\t- [ ] объясняю attention\n');
    expect(removeStep(FILE, goal!.steps[0]!)).toBe(FILE.replace('\t- [x] объясняю attention ✅ 2027-01-01\n', ''));
  });
  test('hold the goal open until all are met', () => {
    expect(() => finishGoal(FILE, goals()[0]!, '2027-01-02')).toThrow('условия');
    const met = toggleStep(FILE, goals()[0]!.steps[1]!);
    expect(goals(finishGoal(met, goals(met)[0]!, '2027-01-02'))[0]).toMatchObject({ done: true, doneOn: '2027-01-02' });
  });
});

describe('titles', () => {
  test('replace the old one or go under the conditions', () => {
    const [first, second] = goals();
    expect(setTitle(FILE, second!, 'Ветер')).toBe(FILE.replace('Гроза набережной', 'Ветер'));
    expect(goals(setTitle(FILE, first!, 'Голос attention'))[0]).toMatchObject({ title: 'Голос attention', steps: first!.steps });
  });
  test('count only for reached goals; the chosen one is shown, else the newest', () => {
    const text = `${FILE}- [x] Бот 🏗️ бот ✅ 2026-12-20\n    - 🏅 Капитан релиза\n`;
    const open = setTitle(text, goals(text)[0]!, 'Рано');
    expect(earnedTitles(goals(open)).map((t) => t.title)).toEqual(['Капитан релиза', 'Гроза набережной']);
    expect(shownTitle(goals(open), '')?.title).toBe('Капитан релиза');
    expect(shownTitle(goals(open), 'забег')?.title).toBe('Гроза набережной');
    expect(shownTitle(goals(open), 'удалена')?.title).toBe('Капитан релиза');
    expect(shownTitle([], '')).toBeNull();
  });
  test('from Claude are cleaned, and a bad answer is refused', () => {
    expect(titleFromLlm({ title: ' 🏅 «Голос\nattention». ' })).toBe('Голос attention');
    for (const bad of [null, {}, { title: '«»' }, { title: 'слово '.repeat(20) }]) expect(() => titleFromLlm(bad)).toThrow('титул');
  });
});

describe('a title from Claude', () => {
  const settings = { folder: 'LifeExe', language: 'auto', layout: 'compact', streakLook: 'rings', theme: 'plum', title: '', orbit: [], skills: DEFAULT_SKILLS, model: 'sonnet', claudePath: '', dayStartHour: 4, dateNotes: false } as const;
  const PATH = 'LifeExe/Цели.md';
  const DONE = '- [x] Закрыть трансформеры #ml 🏗️ трансформеры ✅ 2027-01-01\n    - [x] свой трансформер\n- [x] Забег 🏗️ забег ✅ 2026-12-01\n    - 🏅 Ветер\n';
  const setup = (text = DONE) => {
    const vault = fakeApp({ '01.01.27.md': 'личное: поссорился с другом\n- [x] прочитать статью #ml 🎯 трансформеры ✅ 2027-01-01\n', [PATH]: text });
    const store = new LifeStore(vault.app, () => settings);
    return { ...vault, store, reader: new DiaryReader(store, () => undefined) };
  };
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(2027, 0, 1, 20, 0) });
    askClaude.mockReset().mockResolvedValue({ title: 'Голос attention' });
  });

  test('sees the goal, its conditions and deeds, but not the diary', async () => {
    const { reader, text } = setup();
    await reader.nameGoal('трансформеры');
    const { prompt } = askClaude.mock.calls[0]![0];
    for (const part of ['Закрыть трансформеры', 'свой трансформер', 'прочитать статью', 'Ветер']) expect(prompt).toContain(part);
    expect(prompt).not.toContain('поссорился');
    expect(text(PATH)).toBe(DONE.replace('свой трансформер\n', 'свой трансформер\n    - 🏅 Голос attention\n'));
  });
  test('is not asked for an open goal, and an error leaves the file alone', async () => {
    const open = setup('- [ ] Книга 🏗️ книга\n');
    await open.reader.nameGoal('книга');
    expect(askClaude).not.toHaveBeenCalled();
    expect(open.reader.status.error).toContain('достигнут');
    askClaude.mockRejectedValue(new Error('нет сети'));
    const { reader, text } = setup();
    await reader.nameGoal('трансформеры');
    expect(reader.status).toMatchObject({ busy: null, error: 'нет сети' });
    expect(text(PATH)).toBe(DONE);
  });
  test('tells Claude which titles are taken', () => {
    const list = parseGoals(DONE, ['ml']);
    expect(buildTitlePrompt(list[0]!, [], list)).toMatch(/<taken>\nВетер\n<\/taken>/);
  });
  test('an expired sign-in is explained in plain words', () => {
    const answer = JSON.stringify({ is_error: true, result: 'Failed to authenticate: OAuth session expired and could not be refreshed' });
    expect(() => parseClaudeOutput(answer)).toThrow('claude auth login');
  });
});
