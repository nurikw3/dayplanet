import { addDays, dayRange } from './dates';
import { DAILY_WINNINGS, stakeOutcome } from './stakes';
import type { Gain, LifeState, Quest } from './types';
import { t } from '../i18n';

/** XP by depth 1..5. The LLM only picks the depth, so days stay comparable. */
export const DEPTH_XP = [5, 12, 25, 45, 70] as const;
export const depthLabels = () => [t('касание', 'touch'), t('практика', 'practice'), t('фокус', 'focus'), t('через силу', 'hard push'), t('прорыв', 'breakthrough')] as const;
/** Long-winded entries should not out-earn real work. */
export const DAILY_SKILL_CAP = 100;
/** A small bonus for keeping a plan. The effort itself is scored from the diary, even for the same deed. */
const QUEST_XP = [10, 15, 20] as const;

export interface LedgerRow { readonly date: string; readonly skill: string; readonly xp: number }
export interface Level { readonly level: number; readonly into: number; readonly need: number }

export const gainXp = (gain: Gain): number => DEPTH_XP[gain.depth - 1] ?? 0;
export const questXp = (quest: Pick<Quest, 'priority' | 'skill'>): number => (quest.skill ? QUEST_XP[quest.priority] : 0);

/** Total XP at which level `n` starts: 0, 100, 250, 450, 700… */
export const levelStart = (n: number): number => 25 * (n - 1) * (n + 2);

export function levelOf(xp: number): Level {
  let level = 1;
  while (levelStart(level + 1) <= xp) level += 1;
  return { level, into: xp - levelStart(level), need: levelStart(level + 1) - levelStart(level) };
}

/** A lost stake is taken the day after its date, and never more than the skill had by then. */
function withLosses(earned: readonly LedgerRow[], { quests, today }: Pick<LifeState, 'quests' | 'today'>, known: ReadonlySet<string>): LedgerRow[] {
  return quests
    .filter((q) => q.skill && known.has(q.skill) && stakeOutcome(q, today) === 'lost')
    .map((q) => ({ date: addDays(q.due!, 1), skill: q.skill!, stake: q.stake }))
    .sort((a, b) => a.date.localeCompare(b.date))
    .reduce<LedgerRow[]>((rows, { date, skill, stake }) => {
      const loss = Math.min(stake, sumXp(rows, skill, '', date));
      return loss > 0 ? [...rows, { date, skill, xp: -loss }] : rows;
    }, [...earned]);
}

/** Everything earned, one row per day and skill, and lost stakes as negative rows. All progress derives from this. */
export function buildLedger(state: Pick<LifeState, 'reviews' | 'quests' | 'skills' | 'today'>): LedgerRow[] {
  const known = new Set(state.skills.map((s) => s.id));
  const sums = new Map<string, number>();
  const add = (date: string, skill: string, xp: number, cap = Infinity): void => {
    if (!known.has(skill) || xp <= 0) return;
    const key = `${date}|${skill}`;
    sums.set(key, Math.min(cap, (sums.get(key) ?? 0) + xp));
  };
  for (const review of state.reviews) {
    for (const gain of review.gains) add(review.date, gain.skill, gainXp(gain), DAILY_SKILL_CAP);
  }
  const rewarded = new Set<string>();
  const winnings = new Map<string, number>();
  for (const quest of state.quests) {
    const key = `${quest.doneOn}|${quest.skill}|${quest.text}`;
    if (!quest.done || rewarded.has(key)) continue; // the same quest pays once a day
    rewarded.add(key);
    if (!quest.doneOn || !quest.skill) continue;
    const won = winnings.get(quest.doneOn) ?? 0;
    const prize = stakeOutcome(quest, state.today) === 'won' ? Math.min(quest.stake, DAILY_WINNINGS - won) : 0;
    winnings.set(quest.doneOn, won + prize);
    add(quest.doneOn, quest.skill, questXp(quest) + prize);
  }
  const earned = [...sums].map(([key, xp]) => ({ date: key.slice(0, 10), skill: key.slice(11), xp }));
  return withLosses(earned, state, known).sort((a, b) => a.date.localeCompare(b.date));
}

export const sumXp = (ledger: readonly LedgerRow[], skill?: string, from = '', to = '9999'): number =>
  ledger.reduce((sum, r) => ((!skill || r.skill === skill) && r.date >= from && r.date <= to ? sum + r.xp : sum), 0);

/** A young diary is shown from the day before its first XP, not as a cliff after months of nothing. */
export function chartStart(ledger: readonly LedgerRow[], today: string, days: number): string {
  const full = addDays(today, 1 - days);
  const first = ledger[0]?.date;
  if (!first) return full;
  const young = [addDays(first, -1), addDays(today, -6)].sort()[0]!;
  return young > full ? young : full;
}

/** Running total per day, including what was earned before the window. */
export function cumulative(ledger: readonly LedgerRow[], skill: string, from: string, to: string): number[] {
  let total = sumXp(ledger, skill, '', addDays(from, -1));
  return dayRange(from, to).map((day) => (total += sumXp(ledger, skill, day, day)));
}

export interface WeekDelta { readonly now: number; readonly before: number }

/** Last 7 days against the 7 before them. */
export const weekDelta = (ledger: readonly LedgerRow[], today: string, skill?: string): WeekDelta => ({
  now: sumXp(ledger, skill, addDays(today, -6), today),
  before: sumXp(ledger, skill, addDays(today, -13), addDays(today, -7)),
});
