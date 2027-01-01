import { monthsBack } from './ago';
import { addDays, daysBetween } from './dates';
import { deedsOf, type Deed } from './deeds';
import { isSimilar, stemsOf } from './similar';
import type { Review, Skill } from './types';

/** Younger deeds are not the past yet. */
const OLD_DAYS = 21;
/** So many deeds after the first one are a change even without more depth. */
const MANY_DEEDS = 10;
/** «Через силу». */
const HARD_DEPTH = 4;
const SEVERAL = 3;
const ANNIVERSARIES = [12, 6, 3, 1] as const;
const NEAR_DAYS = 1;
/** Today and yesterday are still being read, so they do not take part in the choice: the card stays the same all day. */
const SETTLED_DAYS = 2;
const TURN = 3;
const EPOCH = '2000-01-01';

export type EchoKind = 'first' | 'deeper' | 'anniversary';

/** One old deed and what came after it. */
export interface Echo {
  readonly kind: EchoKind;
  readonly deed: Deed;
  /** Newest first: later deeds of the skill, for `deeper` only the similar ones. */
  readonly later: readonly Deed[];
  /** Anniversaries only. */
  readonly months: number | null;
  /** The anniversary falls on this very day, not next to it. */
  readonly isExact: boolean;
}

const deepest = (deeds: readonly Deed[]): number => Math.max(0, ...deeds.map((d) => d.gain.depth));
const laterThan = (deed: Deed, deeds: readonly Deed[]): Deed[] => deeds.filter((d) => d.gain.skill === deed.gain.skill && d.date > deed.date);
const echoOf = (kind: EchoKind, deed: Deed, later: readonly Deed[]): Echo => ({ kind, deed, later, months: null, isExact: false });

function firsts(deeds: readonly Deed[], skills: readonly Skill[], old: string): Echo[] {
  return skills.flatMap(({ id }) => {
    const own = deeds.filter((d) => d.gain.skill === id);
    const day = own.at(-1)?.date;
    const deed = own.find((d) => d.date === day);
    if (!deed || deed.date > old) return [];
    const later = laterThan(deed, own);
    return deepest(later) > deed.gain.depth || later.length >= MANY_DEEDS ? [echoOf('first', deed, later)] : [];
  });
}

/** Depth is effort, not skill, so this only finds the marks. If a similar deed was as hard again, there is nothing to tell. */
function deepers(deeds: readonly Deed[], old: string): Echo[] {
  const stems = new Map(deeds.map((d) => [d, stemsOf(d.gain)]));
  return deeds.filter((d) => d.gain.depth === HARD_DEPTH && d.date <= old).flatMap((deed) => {
    const later = laterThan(deed, deeds).filter((d) => isSimilar(stems.get(deed)!, stems.get(d)!));
    return later.length >= SEVERAL && deepest(later) < HARD_DEPTH ? [echoOf('deeper', deed, later)] : [];
  });
}

function anniversaries(deeds: readonly Deed[], today: string): Echo[] {
  return ANNIVERSARIES.flatMap((months) => {
    const target = monthsBack(today, months);
    const off = (d: Deed): number => Math.abs(daysBetween(d.date, target));
    const deed = deeds.filter((d) => off(d) <= NEAR_DAYS).sort((a, b) => b.gain.depth - a.gain.depth || off(a) - off(b))[0];
    return deed ? [{ ...echoOf('anniversary', deed, laterThan(deed, deeds)), months, isExact: off(deed) === 0 }] : [];
  });
}

/** First deeds and old efforts in turn, then whatever is left of the longer list. */
const alternate = (a: readonly Echo[], b: readonly Echo[]): Echo[] =>
  Array.from({ length: Math.max(a.length, b.length) }, (_, i) => [a[i], b[i]]).flat().filter((e): e is Echo => Boolean(e));

/**
 * Two days of the lasting echoes, then a day for an anniversary, which exists on its date only.
 * Everything in the list is shown once before anything repeats.
 */
function choose(lasting: readonly Echo[], dated: readonly Echo[], day: number): Echo | null {
  if (!lasting.length) return dated[day % Math.max(1, dated.length)] ?? null;
  const isDatedTurn = day % TURN === TURN - 1;
  const shown = day - Math.floor((day + 1) / TURN);
  if (!isDatedTurn) return lasting[shown % lasting.length]!;
  const known = new Set(lasting.map((e) => e.deed.id));
  const fresh = dated.filter((e) => !known.has(e.deed.id));
  // Without an anniversary: neither yesterday's echo nor tomorrow's.
  return fresh[Math.floor(day / TURN) % Math.max(1, fresh.length)] ?? lasting[(shown + 2) % lasting.length]!;
}

/** The echo of the day: the same until midnight, another one tomorrow while there is a choice. */
export function findEcho(reviews: readonly Review[], skills: readonly Skill[], today: string): Echo | null {
  const deeds = deedsOf(reviews, skills).filter((d) => d.date <= today && d.gain.quote.trim());
  const settled = deeds.filter((d) => d.date <= addDays(today, -SETTLED_DAYS));
  const old = addDays(today, -OLD_DAYS);
  const lasting = alternate(firsts(settled, skills, old), deepers(settled, old));
  const echo = choose(lasting, anniversaries(settled, today), daysBetween(EPOCH, today));
  if (!echo) return null;
  const own = stemsOf(echo.deed.gain);
  const isRelated = (d: Deed): boolean => echo.kind !== 'deeper' || isSimilar(own, stemsOf(d.gain));
  return { ...echo, later: laterThan(echo.deed, deeds).filter(isRelated) };
}
