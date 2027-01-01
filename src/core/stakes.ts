import type { Quest } from './types';
import { t } from '../i18n';

export const STAKE_CHOICES = [10, 20, 50] as const;
export const MAX_STAKE = 50;
/** Winnings per day. Without a limit it would pay to bet on trifles and tick them off at once. */
export const DAILY_WINNINGS = 50;

/** `open` is still in play, `none` means there is no valid stake. */
export type StakeOutcome = 'none' | 'open' | 'won' | 'lost';

/** The user picks the stake and the date; only the calendar decides, never Claude. */
export function stakeOutcome(quest: Quest, today: string): StakeOutcome {
  if (!quest.stake || !quest.due || !quest.skill || quest.repeat) return 'none';
  if (quest.done) return !quest.doneOn ? 'none' : quest.doneOn <= quest.due ? 'won' : 'lost';
  return today > quest.due ? 'lost' : 'open';
}

export const canStake = (quest: Quest, today: string): boolean =>
  !quest.done && !quest.stake && !quest.repeat && quest.skill !== null && quest.due !== null && quest.due >= today;

/** A stake has to be covered by XP the skill really has, otherwise losing it would cost nothing. */
export function checkStake(amount: number, skill: { name: string; xp: number }, quests: readonly Quest[], skillId: string, today: string): void {
  if (!Number.isInteger(amount) || amount < 1 || amount > MAX_STAKE) throw new Error(t(`Ставка бывает от 1 до ${MAX_STAKE} XP`, `A stake is between 1 and ${MAX_STAKE} XP`));
  const inPlay = quests.filter((q) => q.skill === skillId && stakeOutcome(q, today) === 'open').reduce((sum, q) => sum + q.stake, 0);
  const free = Math.max(0, skill.xp - inPlay);
  if (amount > free) throw new Error(t(`У навыка «${skill.name}» свободно ${free} XP, больше поставить нельзя`, `"${skill.name}" has ${free} XP free, you cannot stake more`));
}
