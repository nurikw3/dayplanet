import { addDays, dayRange } from '../src/core/dates';
import { parseAwards } from '../src/core/awards';
import { parseGoals } from '../src/core/goals';
import { parseQuests } from '../src/core/quests';
import type { Gain, LifeState, Review, Skill } from '../src/core/types';
import { demoChapters } from './demoChapters';
import { noise } from '../src/ui/hero/scene';
import { withQuotes } from './quotes';

export const TODAY = '2027-01-01';
export const DEMO_SKILLS: readonly Skill[] = [
  { id: 'ml', name: 'ML', hint: '' }, { id: 'algo', name: 'Algorithms', hint: '' }, { id: 'dev', name: 'Projects', hint: '' },
  { id: 'mind', name: 'Mind', hint: '' }, { id: 'body', name: 'Body', hint: '' },
];
const DEEDS: Record<string, string[]> = {
  ml: ['Lecture on optimizers', 'Gradients of a two-layer net', 'Kaggle submission', 'Attention paper', 'Linear algebra: SVD'],
  algo: ['Two graph problems', 'Virtual contest', 'Segment tree', 'Upsolved div2 C'],
  dev: ['Date parser for the bot', 'Test refactoring', 'Obsidian plugin'],
  mind: ['A chapter of a book', 'Call with a friend', 'An article in Spanish'],
  body: ['5 km run', 'Back workout', 'Stretching'],
};
/** Usual minutes of a deed. About half of the diary names the time, like in life. */
const MINUTES: Record<string, number> = { ml: 80, algo: 70, dev: 95, mind: 40, body: 45 };
const minutesOf = (skill: string, i: number, k: number): number | null =>
  (noise(i, k, 4) < 0.5 ? null : Math.max(10, Math.round((MINUTES[skill]! * (0.5 + noise(i, k, 5) * 1.2)) / 5) * 5));
/** ML accelerates in December, algorithms fade: gives the chart a story. */
const chance = (skill: string, i: number): number =>
  ({ ml: 0.2 + i * 0.006, algo: 0.62 - i * 0.004, dev: 0.3, mind: 0.26, body: i > 60 ? 0.36 : 0.16 })[skill] ?? 0;
/** Days ago → a breakthrough, which leaves a landmark on the planet. */
const BREAKTHROUGHS: Record<number, readonly [skill: string, what: string]> = {
  88: ['algo', 'First div1 E solved'],
  61: ['dev', 'First release of the bot'],
  34: ['body', 'First 10 km without stopping'],
  9: ['ml', 'My own transformer writes poems'],
};
/** Deeds that move a long goal, from the given number of days ago on. */
const GOAL_DEEDS: readonly (readonly [goal: string, daysAgo: number, deeds: readonly string[]])[] = [
  ['transformers', 40, ['Attention paper', 'Gradients of a two-layer net', 'My own transformer writes poems']],
  ['half-marathon', 60, ['5 km run', 'Stretching', 'First 10 km without stopping']],
  ['bot', 90, ['Date parser for the bot', 'First release of the bot']],
];
const goalOf = (what: string, daysAgo: number): string | null =>
  GOAL_DEEDS.find(([, since, deeds]) => daysAgo <= since && deeds.includes(what))?.[0] ?? null;
const breakthrough = (daysAgo: number): Gain[] => {
  const found = BREAKTHROUGHS[daysAgo];
  return found ? [{ skill: found[0], what: found[1], quote: found[1], depth: 5, minutes: 240 }] : [];
};

function demoReview(date: string, i: number): Review {
  const gains = DEMO_SKILLS.flatMap((s, k): Gain[] => {
    if (noise(i, k, 1) > chance(s.id, i)) return [];
    const what = DEEDS[s.id]![Math.floor(noise(i, k, 2) * DEEDS[s.id]!.length)]!;
    return [{ skill: s.id, what, quote: what, depth: 1 + Math.floor(noise(i, k, 3) * 3.4), minutes: minutesOf(s.id, i, k) }];
  });
  return { date, entryHash: 'demo', headline: 'An ordinary day', versusSelf: '', gains: [...breakthrough(100 - i), ...gains].map((g) => ({ ...g, goal: goalOf(g.what, 100 - i) })), suggestions: [] };
}

const history = dayRange(addDays(TODAY, -100), addDays(TODAY, -1)).map(demoReview).map(withQuotes).filter((r) => r.gains.length);
export const TODAY_REVIEW: Review = {
  date: TODAY, entryHash: 'demo',
  headline: 'The day went into backprop by hand, and it matched on the third try.',
  versusSelf: 'A week ago this topic was only a lecture, now there is a derivation of your own. Algorithms have been quiet for four days.',
  gains: [
    { skill: 'ml', what: 'Backprop of a two-layer net by hand', quote: 'derived the gradients by hand and checked them against autograd, they only matched on the third try', depth: 4, minutes: 120, goal: 'transformers' },
    { skill: 'body', what: 'Morning run along the river', quote: 'ran along the river before breakfast', depth: 2, minutes: 30, goal: 'half-marathon' },
    { skill: 'mind', what: 'Called grandma', quote: 'called grandma', depth: 2, minutes: null },
  ],
  suggestions: [{ text: 'Write down where the gradients went wrong', skill: 'ml' }, { text: 'Solve one div2 C', skill: 'algo' }],
};
/** A daily quest with its past: «1» is a day it was done, the last one is yesterday. */
const habit = (words: string, pattern: string): string => [
  `- [ ] ${words} 🔁 every day 📅 ${TODAY}`,
  ...[...pattern].flatMap((c, i) => { const day = addDays(TODAY, i - pattern.length); return c === '1' ? [`- [x] ${words} 🔁 every day 📅 ${day} ✅ ${day}`] : []; }),
].join('\n');
const DEMO_HABITS = [
  habit('One problem on Codeforces #algo', '1'.repeat(23)), habit('Stretch before bed #body', '1111110111111'), habit('A page of Spanish #mind', '11111111100011110'),
].join('\n');
export const DEMO_QUESTS = `${DEMO_HABITS}
- [ ] Finish the attention paper 🎯 transformers #ml ⏫ 📅 2027-01-01
- [ ] Choose running shoes 🎯 half-marathon #body 📅 2027-01-06
- [ ] Train a baseline on Titanic #ml 🔼 📅 2027-01-04
- [ ] Tidy up the repository #dev
- [x] Call grandma #mind ✅ 2027-01-01
`;
export const DEMO_GOALS = `- [ ] Understand transformers #ml 🏗️ transformers 📅 2027-01-31
    - [x] train a small one from scratch
    - [x] explain attention without notes
    - [ ] derive the gradients by hand
- [ ] Run a half marathon #body 🏗️ half-marathon 📅 2027-04-11
- [x] My own Telegram bot #dev 🏗️ bot 📅 2026-12-01 ✅ 2026-11-24
    - 🏅 Keeper of the First Release
`;
export const DEMO_AWARDS = `- 🏆 [First place at a city hackathon](https://example.com) #dev 📅 2026-09
- 🏅 First 10 km race #body 📅 2026-11
- 🎓 Machine learning course #ml 📅 2026-06
- 🚀 Released my first app #dev 📅 2025-12
- ⭐ Spoke at a meetup #mind 📅 2026-04
- 🏅 Silver in a math olympiad #algo 📅 2024
- 🎓 Finished school with honours 📅 2024-06
`;
export const demoState = (questsMd: string, goalsMd: string, layout: LifeState['layout'], reviews: readonly Review[] = [...history, TODAY_REVIEW], streakLook: LifeState['streakLook'] = 'rings', awardsMd = DEMO_AWARDS, orbit: readonly string[] = []): LifeState => ({
  today: TODAY, layout, streakLook, title: '', skills: DEMO_SKILLS, reviews,
  entries: reviews.map((r) => ({ date: r.date, hash: r.entryHash, path: `${r.date}.md` })),
  goals: parseGoals(goalsMd, DEMO_SKILLS.map((s) => s.id)), chapters: demoChapters(reviews.map((r) => ({ date: r.date, hash: r.entryHash, path: '' })), TODAY).filter((c) => c.days.length), misdated: [],
  awards: parseAwards(awardsMd, DEMO_SKILLS.map((s) => s.id)), orbit,
  reader: { busy: null, error: null },
  quests: parseQuests(questsMd, DEMO_SKILLS.map((s) => s.id)),
});
