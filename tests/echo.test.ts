import { describe, expect, test } from 'vitest';
import { agoText, monthsAgoText, monthsBack } from '../src/core/ago';
import { addDays } from '../src/core/dates';
import { findEcho, type Echo } from '../src/core/echo';
import { isSimilar, stemsOf } from '../src/core/similar';
import { DEFAULT_SKILLS } from './sampleSkills';
import type { Gain, Review } from '../src/core/types';
import { echoText } from '../src/ui/echoCard';

const TODAY = '2027-01-01';
const gain = (skill: string, depth: number, what: string, quote = what): Gain => ({ skill, depth, what, quote, minutes: null });
const day = (date: string, ...gains: Gain[]): Review => ({ date, entryHash: '', headline: '', versusSelf: '', gains, suggestions: [] });
const ago = (days: number, ...gains: Gain[]): Review => day(addDays(TODAY, -days), ...gains);
const find = (reviews: readonly Review[], today = TODAY): Echo | null => findEcho(reviews, DEFAULT_SKILLS, today);
const idOf = (echo: Echo | null): string | undefined => echo?.deed.id;
/** Every echo shown over the next days, for reviews that do not change. */
const shown = (reviews: readonly Review[], days = 12): (Echo | null)[] => Array.from({ length: days }, (_, i) => find(reviews, addDays(TODAY, i)));

describe('agoText', () => {
  test.each([
    ['2027-01-01', 'сегодня'], ['2026-12-31', 'вчера'], ['2026-12-30', '2 дня назад'], ['2026-12-27', '5 дней назад'],
    ['2026-12-25', 'неделю назад'], ['2026-12-11', '3 недели назад'], ['2026-12-01', 'месяц назад'], ['2026-11-01', '2 месяца назад'],
    ['2026-08-01', '5 месяцев назад'], ['2026-07-01', 'полгода назад'], ['2026-02-01', '11 месяцев назад'], ['2026-01-01', 'год назад'],
    ['2025-07-01', 'полтора года назад'], ['2025-01-01', '2 года назад'], ['2022-01-01', '5 лет назад'],
  ])('%s is «%s»', (from, text) => expect(agoText(from, TODAY)).toBe(text));
  test('rounds to the nearest month', () => {
    expect(agoText('2026-11-03', TODAY)).toBe('2 месяца назад');
    expect(agoText('2026-11-25', TODAY)).toBe('месяц назад');
  });
  test('a month back from a long month lands on the last day of a short one', () => {
    expect(monthsBack('2027-03-31', 1)).toBe('2027-02-28');
    expect(monthsBack('2028-03-31', 1)).toBe('2028-02-29');
    expect(monthsBack('2027-01-15', 3)).toBe('2026-10-15');
    expect(monthsBack('2028-02-29', 12)).toBe('2027-02-28');
    expect(monthsAgoText(3)).toBe('3 месяца назад');
  });
});

describe('isSimilar', () => {
  const same = (a: string, b: string, quoteA = a, quoteB = b): boolean => isSimilar(stemsOf(gain('ml', 3, a, quoteA)), stemsOf(gain('ml', 3, b, quoteB)));
  test('sees through Russian endings', () => {
    expect(same('градиенты двухслойной сети', 'градиент для двухслойных сетей')).toBe(true);
    expect(same('пробежка 5 км', 'две пробежки по парку')).toBe(true);
    expect(same('обучение модели', 'обучил модели на Kaggle')).toBe(false);
    expect(same('дерево отрезков', 'задача на деревья отрезков')).toBe(true);
  });
  test('the form of a deed is not its subject', () => {
    expect(same('лекция про оптимизаторы', 'лекция про attention')).toBe(false);
    expect(same('две задачи на графы', 'две задачи на строки')).toBe(false);
    expect(same('тренировка', 'тренировка')).toBe(false);
  });
  test('one common word out of several is not enough', () => {
    expect(same('созвон с другом', 'созвон с мамой')).toBe(false);
    expect(same('градиенты двухслойной сети', 'градиенты логрегрессии')).toBe(false);
  });
  test('the quote can confirm the subject but not replace it', () => {
    expect(same('вывод градиентов', 'градиенты логрегрессии', 'вывел градиенты для логрегрессии')).toBe(true);
    expect(same('разбор статьи', 'сабмит на Kaggle', 'читал про трансформеры и бустинг', 'трансформеры и бустинг в деле')).toBe(false);
  });
  test('look-alike words stay apart', () => {
    expect(same('граф', 'график')).toBe(false);
    expect(same('дерево', 'деревня')).toBe(false);
  });
});

describe('findEcho', () => {
  const growth = [ago(60, gain('ml', 2, 'первая лекция', 'посмотрел первую лекцию')), ago(20, gain('ml', 4, 'attention на numpy')), ago(10, gain('ml', 1, 'статья'))];

  test('a young diary has no past yet', () => {
    expect(find([])).toBeNull();
    expect(find([ago(20, gain('ml', 1, 'лекция')), ago(5, gain('ml', 4, 'сеть'))])).toBeNull();
  });
  test('the first deed stands next to what came after it', () => {
    const echo = find(growth);
    expect(echo).toMatchObject({ kind: 'first', deed: { gain: { what: 'первая лекция' } } });
    expect(echo?.later.map((d) => d.gain.what)).toEqual(['статья', 'attention на numpy']);
  });
  test('the first deed needs depth or many deeds after it', () => {
    const same = Array.from({ length: 12 }, (_, i) => ago(10 + i, gain('ml', 2, `тема${i}`)));
    expect(find([ago(70, gain('ml', 2, 'начало')), ...same.slice(0, 3)])).toBeNull();
    expect(find([ago(70, gain('ml', 2, 'начало')), ...same])?.kind).toBe('first');
  });
  const effort = (...later: Review[]): Review[] => [ago(80, gain('ml', 5, 'диплом')), ago(50, gain('ml', 4, 'градиенты двухслойной сети')), ...later];
  test('an old effort is matched with later deeds that took less', () => {
    const echo = find(effort(ago(33, gain('ml', 2, 'градиенты двухслойной сети')), ago(20, gain('ml', 3, 'градиенты сети')), ago(10, gain('ml', 2, 'градиенты сети с dropout')), ago(9, gain('ml', 2, 'линейная алгебра'))));
    expect(echo).toMatchObject({ kind: 'deeper', deed: { gain: { depth: 4 } } });
    expect(echo?.later).toHaveLength(3);
  });
  test('no claim when there are too few similar deeds or one of them was as hard', () => {
    const two = [ago(33, gain('ml', 2, 'градиенты сети')), ago(20, gain('ml', 3, 'градиенты сети'))];
    expect(find(effort(...two))).toBeNull();
    expect(find(effort(...two, ago(10, gain('ml', 4, 'градиенты сети'))))).toBeNull();
    expect(find(effort(...two, ago(10, gain('algo', 2, 'градиенты сети'))))).toBeNull();
  });
  test('an anniversary forgives a day and prefers the deepest deed', () => {
    const year = find([day('2026-01-01', gain('ml', 2, 'лекция')), day('2026-01-02', gain('body', 3, 'пробежка'))]);
    expect(year).toMatchObject({ kind: 'anniversary', months: 12, isExact: false, deed: { gain: { what: 'пробежка' } } });
    expect(find([day('2026-10-01', gain('ml', 2, 'лекция'))])).toMatchObject({ months: 3, isExact: true });
    expect(find([day('2026-09-28', gain('ml', 2, 'лекция'))])).toBeNull();
  });
  test('the card does not change when today and yesterday are read', () => {
    const read = [...growth, ago(1, gain('algo', 4, 'контест')), ago(0, gain('ml', 5, 'своя модель'))];
    expect(idOf(find(read))).toBe(idOf(find(growth)));
    expect(find(read)?.later[0]?.gain.what).toBe('своя модель');
  });
  test('the order of reviews does not matter, and nothing is mutated', () => {
    const frozen = Object.freeze([...growth]);
    expect(idOf(find([...frozen].reverse()))).toBe(idOf(find(frozen)));
  });
  test('days bring different echoes and every kind gets its turn', () => {
    const rich = [...effort(ago(33, gain('ml', 2, 'градиенты сети')), ago(20, gain('ml', 3, 'градиенты сети')), ago(15, gain('ml', 2, 'градиенты сети'))),
      ago(75, gain('algo', 1, 'графы')), ago(40, gain('algo', 3, 'контест')), ago(74, gain('body', 1, 'растяжка')), ago(39, gain('body', 3, 'пробежка'))];
    const echoes = shown(rich, 6);
    echoes.slice(1).forEach((echo, i) => expect(idOf(echo)).not.toBe(idOf(echoes[i]!)));
    expect(new Set(echoes.map((e) => e?.kind)).size).toBeGreaterThan(1);
  });
  test('without anniversaries the lasting echoes go round with no repeats next to each other', () => {
    const long = ['ml', 'algo', 'dev', 'mind'].flatMap((id, i) => [ago(900 - i, gain(id, 1, `начало ${id}`)), ago(700 - i, gain(id, 3, `дальше ${id}`))]);
    const ids = shown(long, 12).map(idOf);
    expect(new Set(ids).size).toBe(4);
    ids.slice(1).forEach((id, i) => expect(id).not.toBe(ids[i]));
  });
  test('a deed without words, a removed skill and a date from the future are left out', () => {
    expect(find([ago(60, gain('ml', 2, 'лекция', ' ')), ago(20, gain('ml', 4, 'сеть'))])).toBeNull();
    expect(find([ago(60, gain('gone', 2, 'лекция')), ago(20, gain('gone', 4, 'сеть'))])).toBeNull();
    expect(find([ago(60, gain('ml', 2, 'лекция')), ago(-300, gain('ml', 5, 'сеть'))])).toBeNull();
  });
});

describe('echoText', () => {
  const now = { name: 'ML', level: 3 };
  const deed = (date: string, depth: number, what: string): Echo['deed'] => ({ id: `${date}${what}`, date, gain: gain('ml', depth, what) });
  const old = deed('2026-12-01', 2, 'лекция');
  test('a first deed: how many followed and the deepest of them', () => {
    const echo: Echo = { kind: 'first', deed: old, later: [deed('2026-12-20', 1, 'статья'), deed('2026-12-10', 4, 'Градиенты руками.')], months: null, isExact: false };
    expect(echoText(echo, now, TODAY)).toEqual({ then: 'Месяц назад это было первое дело в дневнике по теме «ML».', since: 'С тех пор 2 дела, самое глубокое: градиенты руками.' });
  });
  test('names the latest deed when nothing went deeper', () => {
    const echo: Echo = { kind: 'anniversary', deed: old, later: [deed('2026-12-20', 1, 'ML-курс')], months: 1, isExact: true };
    expect(echoText(echo, now, TODAY)).toEqual({ then: 'Ровно месяц назад, тема «ML».', since: 'С тех пор ещё одно дело: ML-курс.' });
  });
  test('silence after a deed is not mentioned', () => {
    const echo: Echo = { kind: 'anniversary', deed: old, later: [], months: 12, isExact: false };
    expect(echoText(echo, now, TODAY)).toEqual({ then: 'Год назад, тема «ML».', since: 'Сейчас здесь уровень 3.' });
  });
  test('an old effort is described by its marks only', () => {
    const echo: Echo = { kind: 'deeper', deed: deed('2026-11-01', 4, 'сеть'), later: [deed('2026-12-20', 2, 'сеть на numpy'), deed('2026-12-10', 3, 'сеть'), deed('2026-12-09', 2, 'сеть')], months: null, isExact: false };
    expect(echoText(echo, now, TODAY)).toEqual({
      then: '2 месяца назад это далось через силу, тема «ML».',
      since: 'Похожих дел потом 3: практика ×2, фокус. Последнее: сеть на numpy.',
    });
  });
});
