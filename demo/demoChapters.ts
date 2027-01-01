import { daysOf, periodById } from '../src/core/chapters';
import type { Chapter, DayEntry } from '../src/core/types';

type Draft = Pick<Chapter, 'id' | 'title' | 'summary' | 'insights'>;

const DRAFTS: readonly Draft[] = [
  {
    id: '2026-12',
    title: 'Gradients instead of contests',
    summary: 'December began with lectures on optimizers and ended with gradients derived on paper. Contests went on until the middle of the month, after that only plans for them are left in the entries.',
    insights: [
      {
        text: 'The attention paper moves from week to week. Every time, code takes its place.',
        quotes: [
          { date: '2026-12-08', quote: 'pushed the attention paper to the weekend again, finished the parser instead' },
          { date: '2026-12-15', quote: 'opened the paper, read one paragraph and went to fix the tests' },
          { date: '2026-12-27', quote: 'the attention paper has been sitting in a tab since the start of the month' },
        ],
      },
      {
        text: 'The day before each of your three deepest days there is a run or an early night. There are few such days, so for now it is a coincidence worth watching.',
        quotes: [
          { date: '2026-12-10', quote: 'ran five k in the snow and was asleep by eleven' },
          { date: '2026-12-19', quote: 'went to bed early, clear head in the morning' },
          { date: '2026-12-30', quote: 'stretched my back and closed the laptop before ten' },
        ],
      },
      {
        text: 'Hard things move when you work them out on paper: the word stands next to every "it matched".',
        quotes: [
          { date: '2026-12-11', quote: 'wrote SVD out on paper for a two by two matrix, it finally matched' },
          { date: '2026-12-20', quote: 'found an extra transpose on paper, after that the loss went down' },
        ],
      },
    ],
  },
  {
    id: '2026-W51',
    title: 'Tests and early nights',
    summary: 'The week went into refactoring tests. By Saturday they run in one minute instead of five.',
    insights: [{
      text: 'The tests moved in short sessions after dinner, two evenings in a row.',
      quotes: [
        { date: '2026-12-15', quote: 'an hour on tests after dinner, moved the fixtures out' },
        { date: '2026-12-16', quote: 'another evening on tests, two slow ones left' },
      ],
    }],
  },
];

export const demoChapters = (entries: readonly DayEntry[], today: string): Chapter[] => DRAFTS.map((draft) => {
  const period = periodById(draft.id)!;
  return { ...period, ...draft, days: daysOf(period, entries, today).map(({ date, hash }) => ({ date, hash })) };
});
