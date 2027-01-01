import type { Review } from '../src/core/types';
import { noise } from '../src/ui/hero/scene';

/** Diary words for the deeds of the demo, so that quotes do not repeat the names. */
const QUOTES: Record<string, readonly string[]> = {
  'Lecture on optimizers': ['watched a lecture on optimizers, Adam makes sense, momentum not yet', 'rewatched the optimizer lecture and wrote out the formulas'],
  'Gradients of a two-layer net': ['spent half the evening on gradients of a two-layer net, got lost in the shapes', 'the gradients matched autograd to the fifth digit'],
  'Kaggle submission': ['sent a submission to Kaggle, bottom of the table for now', 'new submission, +0.02 over the last one'],
  'Attention paper': ['read the attention paper, got about half of it', 'figured out why attention needs three matrices'],
  'Linear algebra: SVD': ['SVD finally became a picture: rotate, stretch, rotate', 'solved a set of SVD problems'],
  'Two graph problems': ['two graph problems, the second only after the editorial', 'BFS and Dijkstra, both on the first try'],
  'Virtual contest': ['wrote a virtual contest, three problems out of six'],
  'Segment tree': ['wrote a segment tree from scratch, hunted an index bug for an hour', 'segment tree with lazy propagation'],
  'Upsolved div2 C': ['finished that C, it was a plain greedy'],
  'Date parser for the bot': ['the bot parser reads dates now, time is next'],
  'Test refactoring': ['cleaned up the tests, they run in two seconds now'],
  'Obsidian plugin': ['the Obsidian plugin opened without errors for the first time', 'fixed saving in the plugin'],
  'A chapter of a book': ['read a chapter before bed'],
  'Call with a friend': ['talked with a friend for an hour, felt lighter'],
  'An article in Spanish': ['read an article in Spanish, wrote down ten words'],
  '5 km run': ['ran five kilometres, almost walked the last one', 'five kilometres along the river, cold and good'],
  'Back workout': ['back day at the gym, paused pull-ups'],
  'Stretching': ['twenty minutes of stretching before bed'],
};

export const withQuotes = (review: Review, day: number): Review => ({
  ...review,
  gains: review.gains.map((gain, i) => {
    const said = QUOTES[gain.what] ?? [gain.what];
    return { ...gain, quote: said[Math.floor(noise(day, i, 7) * said.length)]! };
  }),
});
