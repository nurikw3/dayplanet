import { beforeEach, describe, expect, test, vi } from 'vitest';
import { DEFAULT_SKILLS } from './sampleSkills';
import { DiaryReader } from '../src/reader';
import { LifeStore } from '../src/vault/lifeStore';
import { fakeApp } from './obsidianMock';

const askClaude = vi.hoisted(() => vi.fn());
vi.mock('../src/llm/claudeCli', () => ({ askClaude }));

const settings = { folder: 'LifeExe', language: 'auto', layout: 'overview', streakLook: 'rings', theme: 'plum', title: '', orbit: [], skills: DEFAULT_SKILLS, model: 'sonnet', claudePath: '', dayStartHour: 4, dateNotes: false } as const;
const NOTES = {
  '28.12.26.md': 'Опять отложил статью.', '29.12.26.md': 'Градиенты сошлись.', 'сон/29.12.26.md': 'Восемь часов сна.',
  '01.01.27.md': 'Статья подождёт.', '20.12.26.md': 'старая запись', '02.01.27.md': 'опечатка из будущего', 'resume.md': 'секретное резюме',
};
const answer = {
  title: 'Градиенты без статьи', summary: 'Короткая неделя.',
  insights: [{ text: 'Статья переезжает', quotes: [{ date: '2026-12-28', quote: 'отложил статью' }, { date: '2026-12-29', quote: 'не было такого' }, { date: '2027-01-01', quote: 'Статья подождёт' }] }],
};
const review = { headline: 'День', versusSelf: '', suggestions: [], gains: [] };
const setup = (notes: Record<string, string> = NOTES) => {
  const vault = fakeApp(notes);
  const store = new LifeStore(vault.app, () => settings);
  return { ...vault, store, reader: new DiaryReader(store, () => undefined) };
};

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2027, 0, 1, 20, 0) });
  askClaude.mockReset().mockResolvedValue(answer);
});

describe('store', () => {
  test('sends only the notes of the period and writes one own note', async () => {
    const { store, text, paths } = setup();
    await store.writeChapter('2026-W53');
    const { prompt } = askClaude.mock.calls[0]![0];
    for (const part of ['Опять отложил', 'Градиенты сошлись', 'Восемь часов', 'Статья подождёт']) expect(prompt).toContain(part);
    for (const part of ['старая запись', 'опечатка', 'резюме']) expect(prompt).not.toContain(part);
    expect(paths().filter((p) => p.startsWith('LifeExe/'))).toEqual(['LifeExe/Главы/2026-W53.md']);
    for (const [path, content] of Object.entries(NOTES)) expect(text(path)).toBe(content);
    const { chapters } = await store.load();
    expect(chapters).toHaveLength(1);
    expect(chapters[0]).toMatchObject({ id: '2026-W53', title: 'Градиенты без статьи', insights: [{ quotes: [{ date: '2026-12-28', quote: 'отложил статью' }, { date: '2027-01-01', quote: 'Статья подождёт' }] }] });
    expect(chapters[0]!.days.map((d) => d.date)).toEqual(['2026-12-28', '2026-12-29', '2027-01-01']);
  });
  test('too few days or an unknown period never reach Claude', async () => {
    const { store } = setup();
    await expect(store.writeChapter('2026-W51')).rejects.toThrow('хотя бы 3');
    await expect(store.writeChapter('2026-12')).rejects.toThrow('хотя бы 7');
    await expect(store.writeChapter('../../01.01.27')).rejects.toThrow('период');
    expect(askClaude).not.toHaveBeenCalled();
  });
  test('broken and foreign files in the folder are skipped', async () => {
    const { store } = setup({ ...NOTES, 'LifeExe/Главы/2026-W52.md': 'сломано', 'LifeExe/Главы/заметка.md': 'моё' });
    expect((await store.load()).chapters).toEqual([]);
  });
});

describe('reader', () => {
  test('nothing is written without a press, and busy names the chapter', async () => {
    const { store, reader } = setup();
    await store.load();
    expect(askClaude).not.toHaveBeenCalled();
    askClaude.mockImplementation(async () => { expect(reader.status).toEqual({ busy: '2026-W53', error: null }); return answer; });
    await reader.writeChapter('2026-W53');
    expect(reader.status).toEqual({ busy: null, error: null });
    expect(askClaude).toHaveBeenCalledTimes(1);
  });
  test('a chapter and a day are never read at the same time', async () => {
    const { store, reader } = setup();
    await Promise.all([reader.writeChapter('2026-W53'), reader.update()]);
    expect(askClaude).toHaveBeenCalledTimes(1);
    expect((await store.load()).reviews).toEqual([]);
    askClaude.mockClear().mockResolvedValue(review);
    await Promise.all([reader.update(), reader.writeChapter('2026-W52')]);
    const systems = new Set(askClaude.mock.calls.map(([request]) => request.system));
    expect(systems.size).toBe(1);
    expect((await store.load()).reviews.length).toBeGreaterThan(0);
  });
  test('a failure is tied to its chapter, keeps the old one and can be retried', async () => {
    const { store, reader } = setup();
    await reader.writeChapter('2026-W53');
    askClaude.mockRejectedValueOnce(new Error('лимит'));
    await reader.writeChapter('2026-W53');
    expect(reader.status).toEqual({ busy: null, error: 'лимит', errorChapter: '2026-W53' });
    expect((await store.load()).chapters).toHaveLength(1);
    await reader.writeChapter('2026-W53');
    expect(reader.status).toEqual({ busy: null, error: null });
  });
});
