import { describe, expect, test } from 'vitest';
import { editQuest, type QuestChange } from '../src/core/questEdit';
import { parseQuests } from '../src/core/quests';
import { parseSkills, withSkill } from '../src/core/skills';
import { streaksOf } from '../src/core/streaks';

const IDS = ['body', 'mind'];
const edit = (md: string, change: QuestChange, at = 0): string => editQuest(md, parseQuests(md, IDS)[at]!, change, IDS);

describe('changing a quest', () => {
  test.each<[string, string, QuestChange, string]>([
    ['skill added', '- [ ] помыться 🔁 every week 📅 2027-01-01', { skill: 'body' }, '- [ ] помыться #body 🔁 every week 📅 2027-01-01'],
    ['skill taken away', '- [ ] бег #body ⏫', { skill: null }, '- [ ] бег ⏫'],
    ['name', '- [ ] бег #body 📅 2027-01-01', { text: '  бег   5 км ' }, '- [ ] бег 5 км #body 📅 2027-01-01'],
    ['date, priority and repeat', '- [ ] бег #body', { due: '2027-01-02', priority: 1, repeat: 'day' }, '- [ ] бег #body 🔼 🔁 every day 📅 2027-01-02'],
    ['a tag in the name is the skill', '- [ ] бег', { text: 'бег #mind' }, '- [ ] бег #mind'],
    ['place in the note, day done and block id', '  * [x] бег #body ✅ 2027-01-01 ^abc', { skill: 'mind' }, '  * [x] бег #mind ✅ 2027-01-01 ^abc'],
    ['goal only: the rest of the line is not touched', '- [ ] бег #body ⏳ 2027-01-01', { goal: 'форма' }, '- [ ] бег #body 🎯 форма ⏳ 2027-01-01'],
    ['nothing', '- [ ]  бег   #body', {}, '- [ ]  бег   #body'],
  ])('%s', (_name, md, change, expected) => { expect(edit(md, change)).toBe(expected); });

  test('a habit keeps its streak and its finished days under a new name and skill', () => {
    const md = ['- [ ] бег 🔁 every day 📅 2027-01-03', '- [x] бег 🔁 every day 📅 2027-01-02 ✅ 2027-01-02', '- [x] бег 🔁 every day 📅 2027-01-01 ✅ 2027-01-01', '- [x] бег ✅ 2026-12-01', 'текст'].join('\n');
    const next = edit(md, { text: 'бег 5 км', skill: 'body', due: '2027-01-04' });
    expect(next.split('\n')).toEqual(['- [ ] бег 5 км #body 🔁 every day 📅 2027-01-04', '- [x] бег 5 км #body 🔁 every day 📅 2027-01-02 ✅ 2027-01-02', '- [x] бег 5 км #body 🔁 every day 📅 2027-01-01 ✅ 2027-01-01', '- [x] бег ✅ 2026-12-01', 'текст']);
    expect(streaksOf([], parseQuests(next, IDS), '2027-01-02').habits[0]).toMatchObject({ skill: 'body', days: 2 });
  });
  test('an empty name is refused, a stake keeps its skill and date', () => {
    expect(() => edit('- [ ] бег', { text: ' ' })).toThrow('Напиши');
    expect(() => edit('- [ ] бег', { text: '#body' })).toThrow('Напиши');
    const staked = '- [ ] бег 🎲 20 #body 📅 2027-01-02';
    expect(() => edit(staked, { due: '2027-02-02' })).toThrow('ставка');
    expect(() => edit(staked, { skill: 'mind' })).toThrow('ставка');
    expect(edit(staked, { text: 'бег 5 км' })).toBe('- [ ] бег 5 км 🎲 20 #body 📅 2027-01-02');
  });
});

describe('a skill made on the spot', () => {
  const skills = parseSkills('body | Тело | спорт');
  test('gets a tag from its name', () => {
    expect(withSkill(skills, ' Английский  язык ', 'уроки | слова')).toEqual({ id: 'английский-язык', skills: [...skills, { id: 'английский-язык', name: 'Английский язык', hint: 'уроки слова' }] });
  });
  test('is refused without a name, twice, or over the limit', () => {
    expect(() => withSkill(skills, ' 100 ')).toThrow('название');
    expect(() => withSkill(skills, 'тело')).toThrow('уже есть');
    expect(() => withSkill(Array.from({ length: 8 }, (_, i) => ({ id: `a${i}`, name: `a${i}`, hint: '' })), 'b')).toThrow('Не больше');
  });
});
