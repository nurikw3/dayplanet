import { describe, expect, test } from 'vitest';
import { correctGain, correctionExamples, rejectGain, restoreGain } from '../src/core/corrections';
import { deedsOf, followDeed } from '../src/core/deeds';
import { countedGains, parseReview, rejectedGains, reviewFromLlm, reviewFromNote, reviewToNote, updateReviewNote } from '../src/core/journal';
import { DEFAULT_SKILLS } from './sampleSkills';
import type { Gain, LifeState, Review } from '../src/core/types';
import { buildLedger } from '../src/core/xp';
import { buildPrompt } from '../src/llm/prompt';

const DAY = '2027-01-01';
const ENTRY = 'Три часа разбирал attention. Созвонился с бабушкой. Пробежал 5 км.';
const ml: Gain = { skill: 'ml', what: 'разбор attention', quote: 'Три часа разбирал attention', depth: 3, minutes: 180 };
const call: Gain = { skill: 'mind', what: 'созвон', quote: 'Созвонился с бабушкой', depth: 2, minutes: null };
const review = (gains: readonly Gain[], extra: Partial<Review> = {}): Review =>
  ({ date: DAY, entryHash: 'h', headline: 'День', versusSelf: '', gains, suggestions: [], ...extra });

describe('correcting a grade', () => {
  test('keeps what Claude decided and leaves the old review alone', () => {
    const before = review([ml, call]);
    const after = correctGain(before, ml, { depth: 4 });
    expect(after.gains).toEqual([{ ...ml, depth: 4, was: { skill: 'ml', depth: 3 } }, call]);
    expect(after.entryHash).toBe('h');
    expect(before.gains[0]).toBe(ml);
  });
  test('a second correction still remembers the first grade', () => {
    const once = correctGain(review([ml]), ml, { depth: 4 });
    const twice = correctGain(once, once.gains[0]!, { skill: 'dev' });
    expect(twice.gains[0]).toMatchObject({ skill: 'dev', depth: 4, was: { skill: 'ml', depth: 3 } });
  });
  test('going back to the grade of Claude is no correction', () => {
    const once = correctGain(review([ml]), ml, { depth: 4 });
    expect(correctGain(once, once.gains[0]!, { depth: 3 }).gains[0]).not.toHaveProperty('was');
    expect(correctGain(review([ml]), ml, { depth: 3 }).gains).toEqual([ml]);
  });
  test('the time is no grade: nothing to disagree about and nothing to teach', () => {
    const timed = correctGain(review([ml, call]), call, { minutes: 40 });
    expect(timed.gains).toEqual([ml, { ...call, minutes: 40 }]);
    expect(correctionExamples([timed], 12)).toEqual([]);
    expect(correctGain(timed, timed.gains[1]!, { minutes: null }).gains).toEqual([ml, call]);
  });
  test('the time may change next to a corrected grade', () => {
    const graded = correctGain(review([ml]), ml, { depth: 4 });
    expect(correctGain(graded, graded.gains[0]!, { minutes: 60 }).gains[0]).toEqual({ ...ml, depth: 4, minutes: 60, was: { skill: 'ml', depth: 3 } });
  });
  test('a deed that is no longer there is an error', () => {
    expect(() => correctGain(review([call]), ml, { depth: 1 })).toThrow('уже нет');
    expect(() => rejectGain(review([call]), ml)).toThrow('уже нет');
    expect(() => restoreGain(review([call]), ml)).toThrow('уже нет');
  });
  test('a struck out deed earns nothing until it is restored', () => {
    const struck = rejectGain(review([ml, call]), ml);
    expect(struck).toMatchObject({ gains: [call], rejected: [ml] });
    const xp = (r: Review): number => buildLedger({ reviews: [r], quests: [], skills: DEFAULT_SKILLS, today: DAY }).reduce((sum, row) => sum + row.xp, 0);
    expect(xp(struck)).toBe(12);
    const back = restoreGain(struck, ml);
    expect(back.gains).toEqual([call, ml]);
    expect(back).not.toHaveProperty('rejected');
  });
});

describe('the chosen deed', () => {
  const deeds = (r: Review) => deedsOf([r], DEFAULT_SKILLS);
  const before = deeds(review([ml, call]));
  test('stays chosen when its skill changes', () => {
    const id = before.find((d) => d.gain === ml)!.id;
    const after = deeds(correctGain(review([ml, call]), ml, { skill: 'dev' }));
    expect(followDeed(id, before, after)?.gain).toMatchObject({ skill: 'dev', what: ml.what });
  });
  test('is lost only when the deed is', () => {
    expect(followDeed(before[0]!.id, before, [])).toBeNull();
    expect(followDeed('ocean', before, before)).toBeNull();
  });
});

describe('storing corrections', () => {
  const fixed = { ...ml, depth: 4, was: { skill: 'ml', depth: 3 }, goal: 'kaggle' };
  test('was, goal and rejected survive the note', () => {
    const full = review([fixed, { ...call, goal: null }], { rejected: [{ ...call, what: 'другое' }] });
    expect(reviewFromNote(reviewToNote(full, 'x'))).toStrictEqual(full);
    const plain = review([ml]);
    expect(reviewFromNote(reviewToNote(plain, 'x'))).toStrictEqual(plain);
  });
  test('broken values are dropped', () => {
    const parsed = parseReview(JSON.stringify({
      ...review([]), gains: [{ ...ml, was: { skill: 'ml', depth: 9 }, goal: 5 }, { ...ml, was: 'x' }, { ...ml, was: { skill: '', depth: 2 } }], rejected: [{ ...call, quote: '…' }, 'x'],
    }))!;
    expect(parsed.gains).toStrictEqual([ml, ml, ml]);
    // An empty quote overlaps everything and would hide every new deed.
    expect(rejectedGains(parsed, ENTRY)).toEqual([]);
  });
  test('an edit touches only the block, not the words around it', () => {
    const note = `${reviewToNote(review([ml, call], { headline: 'Стоит $& и $1' }), 'sic/01.01.27')}\nмоя приписка\n`;
    const edited = updateReviewNote(note, (r) => rejectGain(r, call));
    expect(edited.split('\n')[0]).toBe('[[sic/01.01.27|Запись дня]]');
    expect(edited.endsWith('\nмоя приписка\n')).toBe(true);
    expect(reviewFromNote(edited)).toMatchObject({ entryHash: 'h', headline: 'Стоит $& и $1', gains: [ml], rejected: [call] });
    expect(() => updateReviewNote('пусто', (r) => r)).toThrow('повреждён');
  });
});

describe('reading the day again', () => {
  const fixed = { ...ml, depth: 5, was: { skill: 'ml', depth: 3 } };
  const previous = review([fixed], { rejected: [call] });
  const raw = { headline: 'Новый', versusSelf: '', suggestions: [], gains: [
    { ...ml, depth: 1 }, { ...call, what: 'разговор', quote: 'созвонился с бабушкой' },
    { skill: 'body', what: 'пробежка', quote: 'Пробежал 5 км', depth: 2, minutes: null, was: { skill: 'ml', depth: 5 } },
  ] };
  const read = (entry: string): Review =>
    reviewFromLlm(raw, DAY, entry, DEFAULT_SKILLS, countedGains(previous, entry, DEFAULT_SKILLS), rejectedGains(previous, entry));
  test('corrected stays corrected, rejected stays rejected, Claude cannot fake a correction', () => {
    const next = read(ENTRY);
    expect(next.gains).toStrictEqual([fixed, { skill: 'body', what: 'пробежка', quote: 'Пробежал 5 км', depth: 2, minutes: null }]);
    expect(next.rejected).toEqual([call]);
  });
  test('the time set by the user survives another reading', () => {
    const own = review([{ ...ml, minutes: 30 }]);
    const next = reviewFromLlm(raw, DAY, ENTRY, DEFAULT_SKILLS, countedGains(own, ENTRY, DEFAULT_SKILLS));
    expect(next.gains[0]).toMatchObject({ what: ml.what, minutes: 30 });
  });
  test('a rejected deed is forgotten together with its words', () => {
    expect(read('Три часа разбирал attention.')).not.toHaveProperty('rejected');
  });
});

describe('what Claude learns', () => {
  const day = (date: string, gains: readonly Gain[], rejected?: readonly Gain[]): Review => ({ ...review(gains), date, ...(rejected && { rejected }) });
  const fixed = { ...ml, depth: 4, was: { skill: 'dev', depth: 3 } };
  test('the newest corrections come first and are limited', () => {
    const reviews = [day('2026-12-01', [{ ...fixed, what: 'старое' }]), day('2026-12-30', [ml, fixed], [{ ...call, was: { skill: 'mind', depth: 5 } }])];
    expect(correctionExamples(reviews, 12)).toEqual([
      { what: ml.what, quote: ml.quote, from: { skill: 'dev', depth: 3 }, to: { skill: 'ml', depth: 4 } },
      { what: call.what, quote: call.quote, from: { skill: 'mind', depth: 5 }, to: null },
      { what: 'старое', quote: ml.quote, from: { skill: 'dev', depth: 3 }, to: { skill: 'ml', depth: 4 } },
    ]);
    expect(correctionExamples(reviews, 1)).toHaveLength(1);
  });
  test('the prompt carries them, and what was struck out of this very day', () => {
    const state = (reviews: readonly Review[]) => ({ skills: DEFAULT_SKILLS, reviews, goals: [] }) as unknown as LifeState;
    const prompt = buildPrompt(state([day('2026-12-30', [fixed], [call]), day(DAY, [], [{ ...ml, what: 'не то' }])]), DAY, ENTRY);
    expect(prompt).toContain('разбор attention — «Три часа разбирал attention»: dev 3 -> ml 4');
    expect(prompt).toContain('созвон — «Созвонился с бабушкой»: mind 2 -> не дело');
    expect(/<rejected>\n([\s\S]*)\n<\/rejected>/.exec(prompt)?.[1]).toBe('не то — «Три часа разбирал attention»');
    expect(buildPrompt(state([]), DAY, ENTRY)).toContain('<corrections>\nпусто\n</corrections>');
  });
});
