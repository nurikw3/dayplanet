import { describe, expect, test } from 'vitest';
import { ON_ORBIT, allAwards, appendAward, flyingAwards, newAward, nextOrbit, parseAwards, removeAward, restoreAward, type Award } from '../src/core/awards';
import { parseGoals } from '../src/core/goals';

const IDS = ['ml', 'body'];
const TODAY = '2027-01-01';
const add = (input: Partial<Parameters<typeof newAward>[0]>) => newAward({ text: 'Финалист', kind: 'cup', skill: null, when: null, url: null, ...input }, TODAY, IDS);

describe('the list of awards', () => {
  test('a line becomes an award with its kind, skill, month and link', () => {
    const [award] = parseAwards('- 🏆 [Kaggle Competitions Expert](https://www.kaggle.com/me) #ml 📅 2026-10\n', IDS);
    expect(award).toMatchObject({ text: 'Kaggle Competitions Expert', kind: 'cup', skill: 'ml', when: '2026-10', url: 'https://www.kaggle.com/me' });
  });
  test('handwritten lines need nothing but words', () => {
    const awards = parseAwards('# Мои\n\n* Диплом\n- [x] ⭐️ Звезда #незнакомый 📅 2025\n    - вложенная заметка\nпросто текст\n- \n- 🎓\n', IDS);
    expect(awards.map(({ text, kind, skill, when }) => ({ text, kind, skill, when }))).toEqual([
      { text: 'Диплом', kind: 'cup', skill: null, when: null }, { text: 'Звезда #незнакомый', kind: 'star', skill: null, when: '2025' },
    ]);
  });
  test('a date that does not exist is left out, and only web links open', () => {
    const [award] = parseAwards('- 🏅 [Медаль](javascript:alert(1)) 📅 2026-13\n', IDS);
    expect(award).toMatchObject({ when: null, url: null });
  });
  test('two awards with the same words stay apart', () => {
    expect(new Set(parseAwards('- Медаль\n- Медаль\n', IDS).map((a) => a.id)).size).toBe(2);
  });
});

describe('a new award', () => {
  test('what is written can be read back', () => {
    const award = add({ text: '  Первый   релиз #body ', kind: 'rocket', skill: 'ml', when: '2026-12', url: 'github.com/me/repo_(one)' });
    const file = appendAward('- 🏆 Старое\n', award);
    expect(file).toBe('- 🏆 Старое\n- 🚀 [Первый релиз](https://github.com/me/repo_%28one%29) #body 📅 2026-12\n');
    expect(parseAwards(file, IDS)[1]).toMatchObject({ text: 'Первый релиз', kind: 'rocket', skill: 'body', when: '2026-12', url: 'https://github.com/me/repo_%28one%29' });
  });
  test('brackets in the words do not break the link', () => {
    const file = appendAward('', add({ text: 'Приз [1 место] 📅', url: 'https://a.io' }));
    expect(parseAwards(file, IDS)[0]).toMatchObject({ text: 'Приз (1 место)', url: 'https://a.io/' });
  });
  test.each([[{ text: ' ' }, 'Напиши'], [{ when: '2027-02' }, 'ещё не наступил'], [{ when: 'вчера' }, 'дату'], [{ url: 'javascript:alert(1)' }, 'ссылк'], [{ url: 'просто слова' }, 'ссылк']])('%o is refused', (input, problem) => {
    expect(() => add(input)).toThrow(problem);
  });
  test('a removed line can be put back', () => {
    const file = '- 🏆 А\n- 🏆 Б\n- 🏆 В\n';
    const award = parseAwards(file, IDS)[1]!;
    const without = removeAward(file, award);
    expect(without).toBe('- 🏆 А\n- 🏆 В\n');
    expect(restoreAward(without, award)).toBe(file);
    expect(() => removeAward(without, award)).toThrow('изменил');
  });
});

describe('what flies around the planet', () => {
  const goals = parseGoals('- [x] Сыграть песню #body 🏗️ песня ✅ 2026-11-20\n    - 🏅 Хозяин припева\n- [x] Без титула 🏗️ пусто ✅ 2026-12-01\n- [ ] Открытая 🏗️ открытая\n    - 🏅 Рано\n', IDS);
  const awards = allAwards(parseAwards('- 🎓 Без даты\n- 🏆 Эксперт #ml 📅 2026-12\n- ⭐ Давно 📅 2025\n', IDS), goals);

  test('titles of reached goals stand among the awards, the newest first', () => {
    expect(awards.map((a) => a.name)).toEqual(['Эксперт', 'Хозяин припева', 'Давно', 'Без даты']);
    expect(awards[1]).toMatchObject({ sprite: 'goal4', skill: 'body', when: '2026-11-20', goal: { text: 'Сыграть песню' }, own: null });
  });
  const many: Award[] = Array.from({ length: 9 }, (_, i) => ({ ...awards[0]!, id: `a${i}` }));
  const ids = (list: readonly Award[]): string[] => list.map((a) => a.id);
  test('without a choice the newest fly, and the chosen ones replace them', () => {
    expect(ids(flyingAwards(many, []))).toEqual(['a0', 'a1', 'a2', 'a3', 'a4', 'a5']);
    expect(ids(flyingAwards(many, ['a8', 'gone', 'a1']))).toEqual(['a8', 'a1']);
    expect(ids(flyingAwards(many, ['gone']))).toHaveLength(ON_ORBIT);
  });
  test('a full orbit gives up its last place', () => {
    expect(nextOrbit(many, [], 'a7')).toEqual(['a7', 'a0', 'a1', 'a2', 'a3', 'a4']);
    expect(nextOrbit(many, ['a8', 'a1'], 'a8')).toEqual(['a1']);
  });
});
