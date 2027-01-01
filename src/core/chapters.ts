import { addDays, daysBetween, formatDay, isDate, weekday } from './dates';
import { isRecord, lineOfQuote, list, str } from './journal';
import type { Chapter, ChapterKind, ChapterQuote, DayEntry, Insight } from './types';
import { locale, t } from '../i18n';

export type Period = Pick<Chapter, 'id' | 'kind' | 'from' | 'to'>;

/** Fewer days than this and a pattern is only a coincidence. */
export const MIN_DAYS: Record<ChapterKind, number> = { week: 3, month: 7 };
const MAX_INSIGHTS = 4;
/** One day is an event, not a pattern. */
const MIN_QUOTED_DAYS = 2;
const FENCE_RE = /^```(?:dayplanet|lifeexe)-chapter\n([\s\S]*?)\n```/m;

const monday = (date: string): string => addDays(date, -weekday(date));
/** ISO 8601: a week belongs to the year of its Thursday, and 4 January is always in the first one. */
const firstMonday = (year: string): string => monday(`${year}-01-04`);
function weekId(date: string): string {
  const start = monday(date);
  const year = addDays(start, 3).slice(0, 4);
  return `${year}-W${String(daysBetween(firstMonday(year), start) / 7 + 1).padStart(2, '0')}`;
}

export function periodById(id: string): Period | null {
  const week = /^(\d{4})-W(\d{2})$/.exec(id);
  if (week) {
    const from = addDays(firstMonday(week[1]!), (Number(week[2]) - 1) * 7);
    return weekId(from) === id ? { id, kind: 'week', from, to: addDays(from, 6) } : null;
  }
  const from = `${id}-01`;
  return isDate(from) ? { id, kind: 'month', from, to: addDays(`${addDays(from, 31).slice(0, 7)}-01`, -1) } : null;
}

export const periodOf = (date: string, kind: ChapterKind): Period => periodById(kind === 'week' ? weekId(date) : date.slice(0, 7))!;

export const isUnfinished = (period: Period, today: string): boolean => today <= period.to;

export function periodName({ kind, from, to }: Period): string {
  if (kind === 'week') return `${formatDay(from)} – ${formatDay(to)} ${to.slice(0, 4)}`;
  return `${new Date(`${from}T00:00:00Z`).toLocaleDateString(locale(), { month: 'long', timeZone: 'UTC' })} ${from.slice(0, 4)}`;
}

/** Diary days inside the period, oldest first. A future date is a typo, not a day. */
export const daysOf = <T extends Pick<DayEntry, 'date'>>({ from, to }: Period, entries: readonly T[], today: string): T[] =>
  entries.filter((e) => e.date >= from && e.date <= to && e.date <= today).sort((a, b) => a.date.localeCompare(b.date));

/** Periods with enough diary days in them, newest first. */
export function writablePeriods(entries: readonly DayEntry[], kind: ChapterKind, today: string): Period[] {
  const ids = new Set(entries.map((e) => periodOf(e.date, kind).id));
  return [...ids].map((id) => periodById(id)!)
    .filter((p) => daysOf(p, entries, today).length >= MIN_DAYS[kind])
    .sort((a, b) => b.from.localeCompare(a.from));
}

/** Days that appeared or got new text after the chapter was written. */
export const changedSince = (chapter: Chapter, entries: readonly DayEntry[], today: string): DayEntry[] =>
  daysOf(chapter, entries, today).filter((e) => !chapter.days.some((d) => d.date === e.date && d.hash === e.hash));

function toInsights(raw: unknown, isReal: (quote: ChapterQuote) => boolean): Insight[] {
  return list(raw).map((insight) => ({
    text: str(insight.text),
    quotes: list(insight.quotes).map((q) => ({ date: str(q.date), quote: str(q.quote) }))
      .filter((q, i, all) => q.quote && isReal(q) && all.findIndex((other) => other.date === q.date && other.quote === q.quote) === i),
  })).filter((insight) => insight.text && new Set(insight.quotes.map((q) => q.date)).size >= MIN_QUOTED_DAYS).slice(0, MAX_INSIGHTS);
}

/** Validates LLM output: a quote survives only if the diary of that very date has it, an insight only with quotes from different days. */
export function chapterFromLlm(raw: unknown, period: Period, days: readonly (Pick<DayEntry, 'date' | 'hash'> & { readonly text: string })[]): Chapter {
  if (!isRecord(raw) || !str(raw.title) || !str(raw.summary)) throw new Error(t('Модель вернула главу в неожиданном формате', 'The model returned a chapter in an unexpected format'));
  const texts = new Map(days.map((d) => [d.date, d.text]));
  return {
    ...period,
    title: str(raw.title),
    summary: str(raw.summary),
    insights: toInsights(raw.insights, (q) => lineOfQuote(texts.get(q.date) ?? '', q.quote) !== null),
    days: days.map(({ date, hash }) => ({ date, hash })),
  };
}

export const chapterToNote = (chapter: Chapter): string => `\`\`\`dayplanet-chapter\n${JSON.stringify(chapter, null, 2)}\n\`\`\`\n`;

export function parseChapter(json: string): Chapter | null {
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { return null; }
  const period = isRecord(raw) ? periodById(str(raw.id)) : null;
  if (!isRecord(raw) || !period || !str(raw.title)) return null;
  return {
    ...period,
    title: str(raw.title),
    summary: str(raw.summary),
    insights: toInsights(raw.insights, (q) => isDate(q.date)),
    days: list(raw.days).map((d) => ({ date: str(d.date), hash: str(d.hash) })).filter((d) => isDate(d.date)),
  };
}

export function chapterFromNote(markdown: string): Chapter | null {
  const json = FENCE_RE.exec(markdown.replace(/\r\n/g, '\n'))?.[1];
  return json ? parseChapter(json) : null;
}
