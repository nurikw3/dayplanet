import { isDate } from './dates';
import { earnedTitles } from './goalSteps';
import { findLine } from './quests';
import type { Goal, OwnAward } from './types';
import { t } from '../i18n';

/** What an award looks like. The emoji stands at the beginning of its line. */
export const AWARD_KINDS = ['cup', 'medal', 'star', 'diploma', 'rocket'] as const;
export type AwardKind = (typeof AWARD_KINDS)[number];
const EMOJI: Readonly<Record<AwardKind, string>> = { cup: '🏆', medal: '🏅', star: '⭐', diploma: '🎓', rocket: '🚀' };

/** One thing on the shelf: written down by hand, or the title of a reached goal. */
export interface Award {
  readonly id: string;
  readonly name: string;
  readonly sprite: AwardKind | 'goal4';
  readonly skill: string | null;
  /** A year, a month or a day. */
  readonly when: string | null;
  readonly url: string | null;
  readonly goal: Goal | null;
  readonly own: OwnAward | null;
}
export interface AwardInput { readonly text: string; readonly kind: AwardKind; readonly skill: string | null; readonly when: string | null; readonly url: string | null }

/** More names around one planet could not be read. */
export const ON_ORBIT = 6;

const LINE_RE = /^[-*+] (?:\[[ xX]\] )?(.*)$/;
const TAG_RE = /(?:^|\s)#([\p{L}\p{N}_-]+)/gu;
const LINK_RE = /\[([^\]]+)\]\(((?:[^()]|\([^()]*\))*)\)/u;
const WHEN_RE = /\s*📅\uFE0F?\s*(\d{4}(?:-\d{2}){0,2})(?![\d-])/u;
const KIND_RE = new RegExp(`^(${Object.values(EMOJI).join('|')})\\uFE0F?\\s*`, 'u');
const MARKERS_RE = /[📅🏆🏅⭐🎓🚀]\uFE0F?/gu;
const tidy = (text: string): string => text.replace(/\s+/g, ' ').trim();
const isWhen = (when: string): boolean => isDate(`${when}-01-01`.slice(0, 10));

function webLink(url: string): string | null {
  try {
    const { protocol, href, hostname } = new URL(url);
    return /^https?:$/.test(protocol) && hostname.includes('.') ? href.replaceAll('(', '%28').replaceAll(')', '%29') : null;
  } catch { return null; }
}

export function parseAwards(markdown: string, skillIds: readonly string[]): OwnAward[] {
  return markdown.split('\n').reduce<OwnAward[]>((awards, raw, line) => {
    const body = LINE_RE.exec(raw)?.[1]!.trim();
    if (!body) return awards;
    const emoji = KIND_RE.exec(body)?.[1];
    const link = LINK_RE.exec(body);
    const when = WHEN_RE.exec(body)?.[1] ?? null;
    const skill = [...body.matchAll(TAG_RE)].map((m) => m[1]!).find((tag) => skillIds.includes(tag)) ?? null;
    const text = tidy(body.replace(KIND_RE, '').replace(LINK_RE, '$1').replace(/📅\uFE0F?\s*[\d-]*/gu, '')
      .replace(TAG_RE, (whole, tag: string) => (tag === skill ? '' : whole)));
    if (!text) return awards;
    const same = awards.filter((a) => a.text === text).length;
    return [...awards, {
      id: `own:${text}${same ? `:${same + 1}` : ''}`, text, skill, line, raw,
      kind: AWARD_KINDS.find((k) => EMOJI[k] === emoji) ?? 'cup',
      when: when && isWhen(when) ? when : null, url: link && webLink(link[2]!),
    }];
  }, []);
}

/** Checks what was typed into the form. A known tag in the text wins over the chosen skill, as in quests. */
export function newAward(input: AwardInput, today: string, skillIds: readonly string[]): AwardInput {
  const tag = [...input.text.matchAll(TAG_RE)].map((m) => m[1]!).find((id) => skillIds.includes(id));
  const words = input.text.replace(MARKERS_RE, '').replace(TAG_RE, (whole, id: string) => (skillIds.includes(id) ? '' : whole));
  const text = tidy(words.replaceAll('[', '(').replaceAll(']', ')'));
  if (!text) throw new Error(t('Напиши, что это за достижение', 'Write what you achieved'));
  const { when } = input;
  if (when !== null && (!/^\d{4}(-\d{2}){0,2}$/.test(when) || !isWhen(when))) throw new Error(t('Не получилось понять дату', 'That date does not look right'));
  if (when !== null && when > today.slice(0, when.length)) throw new Error(t('Этот месяц ещё не наступил', 'That month has not come yet'));
  const typed = input.url?.trim();
  const url = typed ? webLink(/^[a-z][a-z\d+.-]*:/i.test(typed) ? typed : `https://${typed}`) : null;
  if (typed && !url) throw new Error(t('Не получилось понять ссылку', 'That link does not look right'));
  return { text, kind: input.kind, skill: tag ?? input.skill, when, url };
}

const formatAward = ({ text, kind, skill, when, url }: AwardInput): string =>
  [`- ${EMOJI[kind]}`, url ? `[${text}](${url})` : text, skill && `#${skill}`, when && `📅 ${when}`].filter(Boolean).join(' ');
export const appendAward = (markdown: string, award: AwardInput): string => `${markdown.trimEnd()}${markdown.trim() ? '\n' : ''}${formatAward(award)}\n`;

export function removeAward(markdown: string, award: OwnAward): string {
  const lines = markdown.split('\n');
  const index = findLine(lines, award, t('Достижение изменилось в файле, обнови дашборд', 'The award changed in the file, refresh the dashboard'));
  return lines.filter((_, i) => i !== index).join('\n');
}
/** Undoes a removal: the line goes back to where it was. */
export function restoreAward(markdown: string, award: OwnAward): string {
  const lines = markdown.split('\n');
  return [...lines.slice(0, award.line), award.raw, ...lines.slice(award.line)].join('\n');
}

/** Newest first, those without a date at the end. */
export function allAwards(own: readonly OwnAward[], goals: readonly Goal[]): Award[] {
  const titles = earnedTitles(goals).map(({ id, title, goal }): Award => ({ id: `goal:${id}`, name: title, sprite: 'goal4', skill: goal.skill, when: goal.doneOn, url: null, goal, own: null }));
  const written = own.map((a): Award => ({ id: a.id, name: a.text, sprite: a.kind, skill: a.skill, when: a.when, url: a.url, goal: null, own: a }));
  return [...written, ...titles].sort((a, b) => (b.when ?? '').localeCompare(a.when ?? ''));
}

/** The chosen ones in the order they were chosen, or the newest. */
export function flyingAwards(awards: readonly Award[], chosen: readonly string[]): Award[] {
  const found = chosen.flatMap((id) => awards.find((a) => a.id === id) ?? []);
  return (found.length ? found : awards).slice(0, ON_ORBIT);
}

/** The choice after one award was sent to the orbit or taken from it. */
export function nextOrbit(awards: readonly Award[], chosen: readonly string[], id: string): string[] {
  const now = flyingAwards(awards, chosen).map((a) => a.id);
  return now.includes(id) ? now.filter((known) => known !== id) : [id, ...now].slice(0, ON_ORBIT);
}
