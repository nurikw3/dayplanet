import { appendAward, newAward, parseAwards, removeAward } from '../src/core/awards';
import { appendGoal, finishGoal, moveGoal, newGoal, parseGoals, reopenGoal } from '../src/core/goals';
import { addStep, removeStep, setTitle, toggleStep } from '../src/core/goalSteps';
import { appendQuest, checkQuest, parseQuickQuest, removeQuest, stakeQuest, toggleQuest } from '../src/core/quests';
import { editQuest } from '../src/core/questEdit';
import { TITLE_JOB, type LayoutId, type ReaderStatus, type Review, type StreakLook } from '../src/core/types';
import { Dashboard } from '../src/ui/dashboard';
import { setTheme } from '../src/ui/palette';
import { DEMO_AWARDS, DEMO_GOALS, DEMO_QUESTS, DEMO_SKILLS, TODAY, TODAY_REVIEW, demoState } from './demoState';

const params = new URLSearchParams(location.search);
const isEmpty = params.has('empty');
/** Today is written but not read yet: the button «Update» then plays the reading with an answer prepared in advance. */
const READING_MS = 2200;
const DEMO_TITLE = 'Tamer of Gradients';
setTheme(params.get('theme'));
let layout = (params.get('view') ?? 'compact') as LayoutId;
let look = (params.get('streak') ?? 'rings') as StreakLook;
let quests = isEmpty ? '' : DEMO_QUESTS;
let goals = isEmpty ? '' : DEMO_GOALS;
let awards = isEmpty ? '' : DEMO_AWARDS;
let orbit: readonly string[] = [];
const ids = DEMO_SKILLS.map((s) => s.id);
let reviews: readonly Review[] = isEmpty ? [] : demoState('', '', layout).reviews.filter((r) => r.date !== TODAY || !params.has('unread'));
let reader: ReaderStatus = { busy: null, error: null };
const current = () => {
  const state = demoState(quests, goals, layout, reviews, look, awards, orbit);
  const isRead = isEmpty || reviews.some((r) => r.date === TODAY);
  return { ...state, reader, entries: isRead ? state.entries : [...state.entries, { date: TODAY, hash: 'demo', path: `${TODAY}.md` }] };
};
const refresh = (): void => dashboard.update(current());

const dashboard = new Dashboard(current(), {
  openDay: () => undefined,
  update: () => {
    reader = { busy: TODAY, error: null };
    refresh();
    window.setTimeout(() => { reader = { busy: null, error: null }; reviews = [...reviews, TODAY_REVIEW]; refresh(); }, READING_MS);
  },
  stop: () => undefined,
  writeChapter: (id) => {
    reader = { busy: id, error: null };
    refresh();
    window.setTimeout(() => { reader = { busy: null, error: 'Claude is not connected in the demo', errorChapter: id }; refresh(); }, 1500);
  },
  setLayout: (next) => { layout = next; refresh(); },
  setStreakLook: (next) => { look = next; refresh(); },
  setTheme: (theme) => { setTheme(theme); dashboard.repaint(); },
  editReview: async (date, change) => { reviews = reviews.map((r) => (r.date === date ? change(r) : r)); refresh(); },
  quests: {
    add: async (input, skill) => { quests = appendQuest(quests, parseQuickQuest(input, TODAY, ids, skill)); refresh(); },
    create: async (quest) => { quests = appendQuest(quests, checkQuest(quest)); refresh(); },
    edit: async (quest, next) => { quests = editQuest(quests, quest, next, ids); refresh(); },
    addSkill: async () => { throw new Error('The demo has a fixed set of skills'); },
    toggle: async (quest) => { quests = toggleQuest(quests, quest, TODAY); refresh(); },
    stake: async (quest, amount) => { quests = stakeQuest(quests, quest, amount); refresh(); },
    remove: async (quest) => { quests = removeQuest(quests, quest); refresh(); },
    openFile: () => undefined,
  },
  goals: {
    add: async (text, skill, due) => { goals = appendGoal(goals, newGoal(text, skill, due, TODAY, parseGoals(goals, ids), ids)); refresh(); },
    finish: async (goal) => { goals = finishGoal(goals, goal, TODAY); refresh(); },
    reopen: async (goal) => { goals = reopenGoal(goals, goal); refresh(); },
    move: async (goal, due) => { goals = moveGoal(goals, goal, due, TODAY); refresh(); },
    addStep: async (goal, text) => { goals = addStep(goals, goal, text); refresh(); },
    toggleStep: async (step) => { goals = toggleStep(goals, step); refresh(); },
    removeStep: async (step) => { goals = removeStep(goals, step); refresh(); },
    name: (goal) => {
      reader = { busy: `${TITLE_JOB}${goal.id}`, error: null };
      refresh();
      window.setTimeout(() => {
        reader = { busy: null, error: null };
        goals = setTitle(goals, parseGoals(goals, ids).find((g) => g.id === goal.id)!, DEMO_TITLE);
        refresh();
      }, READING_MS);
    },
    show: () => undefined,
    openFile: () => undefined,
  },
  awards: {
    add: async (input) => { awards = appendAward(awards, newAward(input, TODAY, ids)); refresh(); return parseAwards(awards, ids).at(-1)!.id; },
    remove: async (award) => { awards = removeAward(awards, award); refresh(); },
    choose: (next) => { orbit = next; refresh(); },
    openFile: () => undefined,
  },
});
document.body.append(dashboard.root);
// Stands in for typing in a note next to the dashboard.
document.addEventListener('keydown', () => dashboard.notifyWriting());
