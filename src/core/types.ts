export type LayoutId = 'overview' | 'orbit' | 'chronicle' | 'compact';
/** How streaks look around the planet. */
export type StreakLook = 'rings' | 'satellites' | 'aurora';

export interface Skill {
  /** Also the tag used in quests: `#ml`. */
  readonly id: string;
  readonly name: string;
  /** Tells the LLM what counts towards this skill. */
  readonly hint: string;
}

export interface Gain {
  readonly skill: string;
  readonly what: string;
  /** Verbatim fragment of the diary that justifies the gain. */
  readonly quote: string;
  readonly depth: number;
  readonly minutes: number | null;
  /** What Claude had decided, when the user corrected it. */
  readonly was?: { readonly skill: string; readonly depth: number };
  /** Id of the long goal this deed moved forward. */
  readonly goal?: string | null;
}

export interface Suggestion {
  readonly text: string;
  readonly skill: string;
}

export interface Review {
  readonly date: string;
  readonly entryHash: string;
  readonly headline: string;
  readonly versusSelf: string;
  readonly gains: readonly Gain[];
  readonly suggestions: readonly Suggestion[];
  /** Deeds the user struck out. They never earn XP and must not come back after another reading. */
  readonly rejected?: readonly Gain[];
}

/** One of the things that must be true before a goal counts as reached. */
export interface GoalStep { readonly text: string; readonly done: boolean; readonly line: number; readonly raw: string }

/** A long goal, one to three months. Lives as a line in `Цели.md`. */
export interface Goal {
  /** Short tag that quests and deeds point to. */
  readonly id: string;
  readonly text: string;
  readonly skill: string | null;
  readonly due: string | null;
  readonly done: boolean;
  readonly doneOn: string | null;
  readonly steps: readonly GoalStep[];
  /** Given by Claude once the goal is reached. */
  readonly title: string | null;
  readonly line: number;
  readonly raw: string;
}

/** Something reached outside of the diary. Lives as a line in `Достижения.md`. */
export interface OwnAward {
  readonly id: string;
  readonly text: string;
  readonly kind: 'cup' | 'medal' | 'star' | 'diploma' | 'rocket';
  readonly skill: string | null;
  /** A year, a month or a day. */
  readonly when: string | null;
  readonly url: string | null;
  readonly line: number;
  readonly raw: string;
}

export type ChapterKind = 'week' | 'month';
export interface ChapterQuote { readonly date: string; readonly quote: string }
/** A pattern across many days. Without quotes that really are in the diary it is dropped. */
export interface Insight { readonly text: string; readonly quotes: readonly ChapterQuote[] }
/** What Claude noticed over a week or a month, written only when the user asks. */
export interface Chapter {
  /** `2026-W53` or `2026-12`. */
  readonly id: string;
  readonly kind: ChapterKind;
  readonly from: string;
  readonly to: string;
  readonly title: string;
  readonly summary: string;
  readonly insights: readonly Insight[];
  /** The diary days it was written from: tells whether something new has appeared since. */
  readonly days: readonly Pick<DayEntry, 'date' | 'hash'>[];
}

/** A note whose year looks mistyped, judging by the day it was created. */
export interface Misdated { readonly name: string; readonly date: string; readonly likely: string }

export type Repeat = 'day' | 'week';

export interface Quest {
  readonly text: string;
  readonly skill: string | null;
  readonly due: string | null;
  readonly priority: 0 | 1 | 2;
  readonly repeat: Repeat | null;
  /** XP put on finishing by `due`, 0 for none. */
  readonly stake: number;
  /** Id of the long goal it works for. */
  readonly goal: string | null;
  readonly done: boolean;
  readonly doneOn: string | null;
  /** Note the task lives in. */
  readonly path: string;
  readonly line: number;
  readonly raw: string;
}

/** Everything written on one day, possibly across several notes. */
export interface DayEntry {
  readonly date: string;
  readonly hash: string;
  readonly path: string;
}

/** Whether Claude is working right now, and why the last try failed. */
export const TITLE_JOB = 'title:';
export interface ReaderStatus {
  /** Date of the day being read, id of the chapter being written, or `TITLE_JOB` with the id of a goal. */
  readonly busy: string | null;
  readonly error: string | null;
  /** The chapter that failed, when the error is about one. */
  readonly errorChapter?: string;
}

export interface LifeState {
  readonly today: string;
  readonly layout: LayoutId;
  readonly streakLook: StreakLook;
  /** Id of the goal whose title is shown, empty for the newest. */
  readonly title: string;
  readonly skills: readonly Skill[];
  readonly entries: readonly DayEntry[];
  readonly reviews: readonly Review[];
  readonly quests: readonly Quest[];
  readonly goals: readonly Goal[];
  readonly awards: readonly OwnAward[];
  /** Ids of the awards that fly around the planet, empty for the newest. */
  readonly orbit: readonly string[];
  readonly chapters: readonly Chapter[];
  readonly misdated: readonly Misdated[];
  readonly reader: ReaderStatus;
}
