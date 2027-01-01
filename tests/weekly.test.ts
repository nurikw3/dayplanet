import { afterEach, describe, expect, test } from 'vitest';
import { parseQuests, parseQuickQuest, repeatText, toggleQuest } from '../src/core/quests';
import { setLanguage } from '../src/i18n';

const FRIDAY = '2027-01-01';
const IDS = ['body'];
const quest = (input: string, today = FRIDAY) => parseQuickQuest(input, today, IDS, 'body');
const tick = (due: string, today: string): string[] => {
  const md = `- [ ] помыться #body 🔁 every week 📅 ${due}`;
  return toggleQuest(md, parseQuests(md, IDS)[0]!, today).split('\n');
};
afterEach(() => setLanguage('ru'));

describe('a quest for a day of the week', () => {
  test.each([
    ['помыться каждую пятницу', 'помыться', '2027-01-01'],
    ['уборка каждую субботу', 'уборка', '2027-01-02'],
    ['Каждый понедельник планы', 'планы', '2027-01-04'],
    ['каждое воскресенье звонок маме !!', 'звонок маме', '2027-01-03'],
    ['бассейн каждую ср', 'бассейн', '2027-01-06'],
    ['бассейн по четвергам', 'бассейн', '2027-01-07'],
    ['помыться каждую неделю пт', 'помыться', '2027-01-01'],
    ['swim every Tuesday', 'swim', '2027-01-05'],
    ['swim every fri', 'swim', '2027-01-01'],
  ])('%s', (input, text, due) => {
    expect(quest(input)).toMatchObject({ text, due, repeat: 'week' });
  });
  test('other words after «каждую» stay in the text, and a single friday is still the next one', () => {
    expect(quest('проверить каждую среднюю задачу')).toMatchObject({ text: 'проверить каждую среднюю задачу', repeat: null, due: null });
    expect(quest('контест пт')).toMatchObject({ repeat: null, due: '2027-01-08' });
  });
  test('the day is named', () => {
    expect(repeatText({ repeat: 'week', due: '2027-01-08' })).toBe('каждую пятницу');
    expect(repeatText({ repeat: 'week', due: null })).toBe('каждую неделю');
    expect(repeatText({ repeat: 'day', due: FRIDAY })).toBe('каждый день');
    setLanguage('en');
    expect(repeatText({ repeat: 'week', due: '2027-01-08' })).toBe('every Friday');
  });
});

describe('the next week', () => {
  test.each([
    ['on the day', '2027-01-01', '2027-01-01', '2027-01-08'],
    ['a whole week early: that day still comes', '2027-01-08', '2027-01-01', '2027-01-08'],
    ['a day early: this week is done', '2027-01-08', '2027-01-07', '2027-01-15'],
    ['late', '2027-01-01', '2027-01-10', '2027-01-15'],
  ])('%s', (_name, due, today, next) => {
    expect(tick(due, today)[0]).toContain(`📅 ${next}`);
  });
  test('ticking early can be undone', () => {
    const md = '- [ ] помыться #body 🔁 every week 📅 2027-01-08';
    const done = toggleQuest(md, parseQuests(md, IDS)[0]!, FRIDAY);
    expect(toggleQuest(done, parseQuests(done, IDS)[1]!, FRIDAY)).toBe(md);
  });
});
