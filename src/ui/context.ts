import { deedsOf, type Deed } from '../core/deeds';
import { fogOf, idleDays } from '../core/fog';
import { goalProgress, goalSites, type GoalProgress } from '../core/goals';
import type { Step } from '../core/timeline';
import { streaksOf, type Streaks } from '../core/streaks';
import type { LifeState, LayoutId, Review, StreakLook } from '../core/types';
import { buildLedger, levelOf, sumXp, type LedgerRow } from '../core/xp';
import type { AwardActions } from './awardPage';
import type { Tip } from './charts';
import type { GoalActions, GoalPanel } from './goalPanel';
import { buildGlobe, type Globe } from './hero/globe';
import type { HeroSkill } from './hero/scene';
import type { Sky } from './hero/streakSky';
import { colorAt, theme, themeId, type ThemeId } from './palette';
import type { QuestActions, QuestPanel } from './questPanel';

export interface DashboardActions {
  /** Opens the diary of a day, at the quoted words when given. */
  openDay(date: string, quote?: string): void;
  /** Opens the calendar, a window of its own. Missing where there are no windows, as in the demo. */
  openCalendar?(): void;
  /** Sends unread days to Claude. */
  update(): void;
  stop(): void;
  /** Sends the notes of one week or month to Claude. */
  writeChapter(id: string): void;
  setLayout(layout: LayoutId): void;
  setStreakLook(look: StreakLook): void;
  /** Saves the chosen colours and repaints every window. */
  setTheme(theme: ThemeId): void;
  /** Saves a correction of the user. Resolves when the dashboard already shows it. */
  editReview(date: string, change: (review: Review) => Review): Promise<void>;
  readonly quests: QuestActions;
  readonly goals: GoalActions;
  readonly awards: AwardActions;
}

export type SideTab = 'day' | 'skill' | 'quests' | 'chapter';

/** What the user is looking at. Shared by all layouts, so switching keeps the place. */
export interface UiState {
  readonly focus: string;
  readonly range: number;
  /** The chosen deed, the building of a goal, or `OCEAN` after a click on the water. */
  readonly deed: string | null;
  readonly tab: SideTab;
  readonly step: Step;
  readonly moment: string | null;
  /** How many days back the planet is compared with. */
  readonly span: number;
  /** The open grade editor: the deed and the card it was opened in. */
  readonly editing: string | null;
  /** Id of the week or month in the chapter card, written or not. Null for the latest chapter. */
  readonly chapter: string | null;
}
export const OCEAN = 'ocean';

export interface DashContext {
  readonly state: LifeState;
  readonly ledger: readonly LedgerRow[];
  readonly skills: readonly HeroSkill[];
  readonly deeds: readonly Deed[];
  readonly goals: readonly GoalProgress[];
  readonly streaks: Streaks;
  readonly ui: UiState;
  readonly actions: DashboardActions;
  readonly tip: Tip;
  readonly quests: QuestPanel;
  readonly goalPanel: GoalPanel;
  /** The «Обновить» button with its status, and the layout switch. Moved between layouts, never rebuilt. */
  readonly reader: HTMLElement;
  readonly top: HTMLElement;
  set(patch: Partial<UiState>): void;
  colorOf(id: string): string;
  openDay(date: string, quote?: string): void;
  notify(message: string): void;
}

export interface Layout {
  readonly root: HTMLElement;
  render(ctx: DashContext): void;
  /** Charts need the real width of their box, so they are drawn after layout. */
  measure(ctx: DashContext): void;
  setTyping(isTyping: boolean): void;
  destroy(): void;
}

export function skillsAt(state: LifeState, ledger: readonly LedgerRow[], date = state.today): HeroSkill[] {
  return state.skills.map((s, i) => {
    const xp = sumXp(ledger, s.id, '', date);
    const idle = idleDays(ledger, s.id, date);
    return { id: s.id, name: s.name, color: colorAt(i), xp, level: levelOf(xp).level, idle, fog: xp > 0 ? fogOf(idle) : 0 };
  });
}

export const contextData = (state: LifeState): Pick<DashContext, 'state' | 'ledger' | 'skills' | 'deeds' | 'goals' | 'streaks'> => {
  const ledger = buildLedger(state);
  const deeds = deedsOf(state.reviews, state.skills);
  return { state, ledger, skills: skillsAt(state, ledger), deeds, goals: goalProgress(state.goals, deeds, state.quests), streaks: streaksOf(state.entries, state.quests, state.today) };
};

/** More around one planet could not be told apart. */
const MAX_HABITS = 4;

/** The diary and the longest daily quests, as they stood on a day. */
export function skyAt(ctx: DashContext, date = ctx.state.today): Sky {
  const { entries, quests, today, streakLook } = ctx.state;
  const { diary, habits } = date === today ? ctx.streaks : streaksOf(entries, quests, date);
  const longest = [...habits].sort((a, b) => b.days - a.days).slice(0, MAX_HABITS);
  return { look: streakLook, streaks: [{ ...diary, color: theme().ink }, ...longest.map((h) => ({ ...h, color: h.skill ? ctx.colorOf(h.skill) : theme().ink }))] };
}

const MAX_CACHED = 60;

/** Planets for given days. Building one is the costly part, so they are kept until the numbers change. */
export class GlobeCache {
  private readonly known = new Map<string, Globe>();

  at(ctx: DashContext, date?: string): { globe: Globe; skills: HeroSkill[]; key: string } {
    const skills = skillsAt(ctx.state, ctx.ledger, date);
    const deeds = date ? ctx.deeds.filter((d) => d.date <= date) : ctx.deeds;
    const goals = goalSites(ctx.goals, ctx.state.today, date);
    const key = `${themeId()}|${skills.map((s) => `${s.id}${s.xp}`).join()}|${deeds.map((d) => `${d.id}${d.gain.depth}`).join()}|${goals.map((g) => `${g.id}${g.skill}${g.stage}${g.since}`).join()}`;
    const globe = this.known.get(key) ?? buildGlobe(skills, deeds, goals);
    if (this.known.size > MAX_CACHED) this.known.clear();
    this.known.set(key, globe);
    return { globe, skills, key };
  }
}
