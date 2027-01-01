import { beforeEach, describe, expect, test, vi } from 'vitest';
import { agoText } from '../src/core/ago';
import { chapterFromNote } from '../src/core/chapters';
import { formatDay } from '../src/core/dates';
import { hoursText } from '../src/core/hours';
import { reviewFromNote } from '../src/core/journal';
import { parseQuickQuest } from '../src/core/quests';
import { isSimilar, stemsOf } from '../src/core/similar';
import { defaultSkills } from '../src/core/skills';
import { languageFrom, setLanguage } from '../src/i18n';
import { chapterSchema, chapterSystemPrompt } from '../src/llm/chapterPrompt';
import { reviewSchema, systemPrompt } from '../src/llm/prompt';
import { titleSchema, titleSystemPrompt } from '../src/llm/titlePrompt';
import { LifeStore } from '../src/vault/lifeStore';
import { fakeApp } from './obsidianMock';
import { DEFAULT_SKILLS } from './sampleSkills';

const TODAY = '2027-01-01'; // Friday
const CYRILLIC = /[А-Яа-яЁё]/;
const quest = (input: string) => parseQuickQuest(input, TODAY, ['ml'], null);

beforeEach(() => setLanguage('en'));

describe('language', () => {
  test('follows Obsidian unless the user has chosen one', () => {
    expect(languageFrom('auto', 'ru')).toBe('ru');
    expect(languageFrom('auto', 'en')).toBe('en');
    expect(languageFrom('auto', 'de')).toBe('en');
    expect(languageFrom('ru', 'en')).toBe('ru');
  });
  test('dates, hours and skills are in English', () => {
    expect(formatDay(TODAY)).toBe('Jan 1');
    expect(hoursText(90)).toBe('1\u00a0h\u00a030\u00a0min');
    expect(agoText('2026-12-31', TODAY)).toBe('yesterday');
    expect(agoText('2026-12-28', TODAY)).toBe('4 days ago');
    expect(JSON.stringify(defaultSkills())).not.toMatch(CYRILLIC);
  });
  test('Claude gets English rules and answers in the language of the diary', () => {
    for (const prompt of [systemPrompt([]), chapterSystemPrompt(), titleSystemPrompt()]) {
      expect(prompt).not.toMatch(CYRILLIC);
      expect(prompt).toContain('Nothing else decides the language');
    }
  });
});

describe('answers of Claude', () => {
  const first = (schema: object): string | undefined => Object.keys((schema as { properties: object }).properties)[0];
  test('name the language of the diary before anything else', () => {
    expect([reviewSchema(['ml']), chapterSchema([TODAY]), titleSchema()].map(first)).toEqual(['language', 'language', 'language']);
    setLanguage('ru');
    expect([reviewSchema(['ml']), chapterSchema([TODAY]), titleSchema()].map(first)).toEqual(['headline', 'title', 'ideas']);
  });
});

describe('quick quests in English', () => {
  test('understands a date, priority, skill and stake', () => {
    expect(quest('read a paper #ml !! tomorrow stake 20')).toMatchObject({ text: 'read a paper', skill: 'ml', priority: 2, due: '2027-01-02', stake: 20 });
    expect(quest('stretch every day')).toMatchObject({ text: 'stretch', repeat: 'day', due: TODAY });
    expect(quest('call home every week')).toMatchObject({ text: 'call home', repeat: 'week' });
    expect(quest('send the form 2/15')).toMatchObject({ text: 'send the form', due: '2027-02-15' });
    expect(quest('send the form 15.02')).toMatchObject({ due: '2027-02-15' });
  });
  test('a weekday counts only at the end, because it may be an ordinary word', () => {
    expect(quest('gym mon')).toMatchObject({ text: 'gym', due: '2027-01-04' });
    expect(quest('gym Monday #ml !')).toMatchObject({ text: 'gym', due: '2027-01-04' });
    expect(quest('buy sun cream')).toMatchObject({ text: 'buy sun cream', due: null });
  });
});

describe('similar deeds in English', () => {
  const stems = (what: string) => stemsOf({ what, quote: '' });
  test('finds the same topic in another form', () => {
    expect(isSimilar(stems('Read about gradients'), stems('Gradient by hand'))).toBe(true);
  });
  test('two lectures are not similar for being lectures', () => {
    expect(isSimilar(stems('Lecture on optimizers'), stems('Lecture on anatomy'))).toBe(false);
  });
});

describe('files', () => {
  const settings = { folder: 'LifeExe', language: 'auto', layout: 'compact', streakLook: 'rings', theme: 'plum', title: '', orbit: [], skills: DEFAULT_SKILLS, model: 'sonnet', claudePath: '', dayStartHour: 4, dateNotes: false } as const;
  const store = (files: Record<string, string>) => { const vault = fakeApp(files); return { ...vault, store: new LifeStore(vault.app, () => settings) }; };

  test('a new vault gets English names', async () => {
    vi.useFakeTimers({ now: new Date(2027, 0, 1, 20, 0) });
    const { store: life, paths } = store({});
    await life.addQuest('stretch tomorrow', 'body');
    await life.addGoal('Run a half marathon', 'body', null);
    expect(paths()).toEqual(['LifeExe/Goals.md', 'LifeExe/Quests.md']);
  });
  test('a list started in Russian stays in its file after the language changes', async () => {
    vi.useFakeTimers({ now: new Date(2027, 0, 1, 20, 0) });
    const { store: life, paths, text } = store({ 'LifeExe/Квесты.md': '- [ ] зарядка #body\n' });
    await life.addQuest('stretch tomorrow', 'body');
    expect(paths()).toEqual(['LifeExe/Квесты.md']);
    expect(text('LifeExe/Квесты.md')).toBe('- [ ] зарядка #body\n- [ ] stretch #body 📅 2027-01-02\n');
  });
  test('reads notes from the time when the project was called LifeExe', () => {
    expect(reviewFromNote('```lifeexe\n{"date":"2027-01-01","headline":"x","gains":[]}\n```')?.headline).toBe('x');
    const chapter = { id: '2026-W53', kind: 'week', from: '2026-12-28', to: '2027-01-03', title: 'x', summary: 'y', insights: [], days: [] };
    expect(chapterFromNote(`\`\`\`lifeexe-chapter\n${JSON.stringify(chapter)}\n\`\`\``)?.title).toBe('x');
  });
});
