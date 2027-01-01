import { addDays, dayRange } from './dates';
import { sumXp, type LedgerRow } from './xp';

export interface ActiveDay { readonly date: string; readonly total: number; readonly parts: readonly { readonly skill: string; readonly xp: number }[] }

/** The last days up to today, with the XP of each skill. A lost stake lowers the total but has no part of its own. */
export function activeDays(ledger: readonly LedgerRow[], skills: readonly { readonly id: string }[], today: string, count: number): ActiveDay[] {
  return dayRange(addDays(today, 1 - count), today).map((date) => ({
    date,
    total: sumXp(ledger, undefined, date, date),
    parts: skills.map(({ id }) => ({ skill: id, xp: ledger.reduce((sum, r) => (r.skill === id && r.date === date && r.xp > 0 ? sum + r.xp : sum), 0) })).filter((p) => p.xp > 0),
  }));
}
