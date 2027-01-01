import { daysBetween } from './dates';
import type { LedgerRow } from './xp';

/** A week off is a rest. After it the fog comes in and closes by the end of the second week. */
const CLEAR_DAYS = 6;
const CLOSING_DAYS = 8;

/** Days since the skill last earned anything, null when it never has. */
export function idleDays(ledger: readonly LedgerRow[], skill: string, date: string): number | null {
  const last = ledger.reduce((latest, r) => (r.skill === skill && r.xp > 0 && r.date <= date && r.date > latest ? r.date : latest), '');
  return last ? daysBetween(last, date) : null;
}

/** 0 is clear, 1 is covered. Only a picture: fog never touches XP, and one deed lifts it. */
export const fogOf = (idle: number | null): number =>
  idle === null ? 0 : Math.min(1, Math.max(0, (idle - CLEAR_DAYS) / CLOSING_DAYS));
