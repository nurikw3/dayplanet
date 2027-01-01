import { isDate } from './dates';
import type { Gain, Review, Skill, Suggestion } from './types';
import { t } from '../i18n';

/** The project used to be called LifeExe, and notes from that time still open. */
const FENCE_RE = /^```(?:dayplanet|lifeexe)\n([\s\S]*?)\n```/m;

export const stripFrontmatter = (markdown: string): string => markdown.replace(/^---\n[\s\S]*?\n---(?:\n|$)/, '').trim();

/** FNV-1a: only tells whether a day changed since it was reviewed. */
export function hashText(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, '0');
}

const normalize = (text: string): string =>
  text.toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Line of the note that holds the quote, or null when the text has changed since. */
export function lineOfQuote(note: string, quote: string): number | null {
  const wanted = normalize(quote);
  if (!wanted) return null;
  const lines = note.split('\n').map(normalize);
  const whole = lines.findIndex((line) => ` ${line} `.includes(` ${wanted} `));
  // A quote may run over several lines: then the line it starts on.
  const at = whole >= 0 ? whole : lines.findIndex((line, i) => line && ` ${lines.slice(i).filter(Boolean).join(' ')} `.includes(` ${wanted} `)
    && !` ${lines.slice(i + 1).filter(Boolean).join(' ')} `.includes(` ${wanted} `));
  return at >= 0 ? at : null;
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
export const str = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
export const list = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.filter(isRecord) : []);

/** An unreadable grade is dropped: the deed then simply counts as never corrected. */
const toWas = (raw: unknown): Pick<Gain, 'was'> => {
  if (!isRecord(raw)) return {};
  const [skill, depth] = [str(raw.skill), raw.depth];
  return skill && typeof depth === 'number' && Number.isInteger(depth) && depth >= 1 && depth <= 5 ? { was: { skill, depth } } : {};
};
const toGoal = (raw: unknown): Pick<Gain, 'goal'> => (raw === null || typeof raw === 'string' ? { goal: str(raw) || null } : {});
const toGain = (raw: Record<string, unknown>): Gain => ({
  skill: str(raw.skill),
  what: str(raw.what),
  quote: str(raw.quote),
  depth: Math.min(5, Math.max(1, Math.round(Number(raw.depth)) || 1)),
  minutes: typeof raw.minutes === 'number' && raw.minutes > 0 ? Math.round(raw.minutes) : null,
  ...toWas(raw.was),
  ...toGoal(raw.goal),
});
const toSuggestion = (raw: Record<string, unknown>): Suggestion => ({ text: str(raw.text), skill: str(raw.skill) });

const isQuoted = (gain: Gain, entry: string): boolean => {
  const quote = normalize(gain.quote);
  return quote.length > 0 && ` ${normalize(entry)} `.includes(` ${quote} `);
};
const overlaps = (a: Gain, b: Gain): boolean => {
  const [x, y] = [normalize(a.quote), normalize(b.quote)];
  return x.includes(y) || y.includes(x);
};

/** What an earlier reading of the day already counted and the text still says. */
export const countedGains = (previous: Review | undefined | null, entry: string, skills: readonly Skill[]): Gain[] =>
  (previous?.gains ?? []).filter((g) => skills.some((s) => s.id === g.skill) && isQuoted(g, entry));

/** What the user struck out, as long as the words are still there. */
export const rejectedGains = (previous: Review | undefined | null, entry: string): Gain[] => (previous?.rejected ?? []).filter((g) => isQuoted(g, entry));

/**
 * Validates LLM output. A gain survives only if its quote really is in the diary.
 * `counted` gains stay as they were, so adding a line at night never lowers what the morning earned.
 * `rejected` ones never come back, whatever the model says. `goals` are the ids the model could choose from.
 */
export function reviewFromLlm(
  raw: unknown, date: string, entry: string, skills: readonly Skill[], counted: readonly Gain[] = [], rejected: readonly Gain[] = [],
  goals: readonly string[] = [],
): Review {
  if (!isRecord(raw) || !str(raw.headline)) throw new Error(t('Модель вернула разбор в неожиданном формате', 'The model returned a review in an unexpected format'));
  const ids = new Set(skills.map((s) => s.id));
  const settled = [...counted, ...rejected];
  const goalOf = (id: unknown): Pick<Gain, 'goal'> => (goals.length ? { goal: goals.find((known) => known === str(id)) ?? null } : {});
  // Only the user corrects, so a `was` from the model means nothing.
  const fresh = list(raw.gains).map(({ was: _, goal, ...gain }) => ({ ...toGain(gain), ...goalOf(goal) }))
    .filter((g) => ids.has(g.skill) && g.what && isQuoted(g, entry) && !settled.some((s) => overlaps(s, g)));
  return {
    date,
    entryHash: hashText(entry),
    headline: str(raw.headline),
    versusSelf: str(raw.versusSelf),
    gains: [...counted, ...fresh],
    suggestions: list(raw.suggestions).map(toSuggestion).filter((s) => ids.has(s.skill) && s.text).slice(0, 3),
    ...(rejected.length > 0 && { rejected }),
  };
}

const fence = (review: Review): string => `\`\`\`dayplanet\n${JSON.stringify(review, null, 2)}\n\`\`\``;

export const reviewToNote = (review: Review, entryPath: string): string =>
  t(`[[${entryPath}|Запись дня]]\n\n${fence(review)}\n`, `[[${entryPath}|The entry of the day]]\n\n${fence(review)}\n`);

export function parseReview(json: string): Review | null {
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { return null; }
  if (!isRecord(raw) || !isDate(str(raw.date))) return null;
  const rejected = list(raw.rejected).map(toGain);
  return {
    date: str(raw.date),
    entryHash: str(raw.entryHash),
    headline: str(raw.headline),
    versusSelf: str(raw.versusSelf),
    gains: list(raw.gains).map(toGain),
    suggestions: list(raw.suggestions).map(toSuggestion),
    ...(rejected.length > 0 && { rejected }),
  };
}

export function reviewFromNote(markdown: string): Review | null {
  const json = FENCE_RE.exec(markdown.replace(/\r\n/g, '\n'))?.[1];
  return json ? parseReview(json) : null;
}

/** Changes the review inside its note. The link above it and anything the user added around it stay. */
export function updateReviewNote(markdown: string, change: (review: Review) => Review): string {
  const review = reviewFromNote(markdown);
  if (!review) throw new Error(t('Разбор повреждён. Удали этот файл, и день будет прочитан заново', 'The review is damaged. Delete this file and the day will be read again'));
  const next = fence(change(review));
  return markdown.replace(/\r\n/g, '\n').replace(FENCE_RE, () => next);
}
