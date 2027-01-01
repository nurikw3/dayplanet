import { isRecord, str } from './journal';
import { findLine } from './quests';
import type { Goal, GoalStep } from './types';
import { t } from '../i18n';

/** What belongs to a goal is nested under its line: checkboxes are conditions, the medal is its title. Other notes stay the user's own. */
const STEP_RE = /^(\s+)[-*+] \[([ xX])\] (.*)$/;
const TITLE_RE = /^\s+[-*+] 🏅\uFE0F?\s*(.*)$/u;
const DATES_RE = /\s*[📅✅⏳🛫➕]\uFE0F?\s*\d{4}-\d{2}-\d{2}/gu;
const INDENT = '    ';
const MAX_TITLE = 40;
const changedError = () => t('Цель изменилась в файле, обнови дашборд', 'The goal changed in the file, refresh the dashboard');

/** The line after the last nested one. An empty line ends the block. */
function blockEnd(lines: readonly string[], goalLine: number): number {
  const length = lines.slice(goalLine + 1).findIndex((l) => !/^\s+\S/.test(l));
  return length < 0 ? lines.length : goalLine + 1 + length;
}

export function readBlock(lines: readonly string[], goalLine: number): Pick<Goal, 'steps' | 'title'> {
  const end = blockEnd(lines, goalLine);
  const nested = lines.slice(goalLine + 1, end).map((raw, i) => ({ raw, line: goalLine + 1 + i }));
  const steps = nested.flatMap(({ raw, line }): GoalStep[] => {
    const match = STEP_RE.exec(raw);
    const text = match?.[3]!.replace(DATES_RE, '').trim();
    return match && text ? [{ text, done: match[2] !== ' ', line, raw }] : [];
  });
  return { steps, title: nested.map(({ raw }) => TITLE_RE.exec(raw)?.[1]!.trim()).find(Boolean) ?? null };
}

const insert = (lines: readonly string[], at: number, line: string): string => [...lines.slice(0, at), line, ...lines.slice(at)].join('\n');
const replace = (lines: readonly string[], at: number, line: string): string => lines.map((l, i) => (i === at ? line : l)).join('\n');

/** After the last condition, or right under the goal. */
function placeUnder(lines: readonly string[], goal: Goal): { readonly at: number; readonly indent: string } {
  const goalLine = findLine(lines, goal, changedError());
  const last = readBlock(lines, goalLine).steps.at(-1);
  return { at: (last?.line ?? goalLine) + 1, indent: (last && STEP_RE.exec(last.raw)?.[1]) ?? INDENT };
}

export function addStep(markdown: string, goal: Goal, input: string): string {
  const text = input.replace(/\s+/g, ' ').trim();
  if (!text) throw new Error(t('Напиши условие', 'Write a condition'));
  const lines = markdown.split('\n');
  const { at, indent } = placeUnder(lines, goal);
  return insert(lines, at, `${indent}- [ ] ${text}`);
}

export function toggleStep(markdown: string, step: GoalStep): string {
  const lines = markdown.split('\n');
  const next = step.done ? step.raw.replace(/\[[xX]\]/, '[ ]').replace(/\s*✅\uFE0F?\s*\d{4}-\d{2}-\d{2}/u, '') : step.raw.replace('[ ]', '[x]');
  return replace(lines, findLine(lines, step, changedError()), next);
}

export function removeStep(markdown: string, step: GoalStep): string {
  const lines = markdown.split('\n');
  const index = findLine(lines, step, changedError());
  return lines.filter((_, i) => i !== index).join('\n');
}

export function setTitle(markdown: string, goal: Goal, title: string): string {
  const lines = markdown.split('\n');
  const goalLine = findLine(lines, goal, changedError());
  const old = lines.findIndex((l, i) => i > goalLine && i < blockEnd(lines, goalLine) && TITLE_RE.test(l));
  const { at, indent } = placeUnder(lines, goal);
  const line = `${indent}- 🏅 ${title}`;
  return old < 0 ? insert(lines, at, line) : replace(lines, old, line.replace(indent, /^\s+/.exec(lines[old]!)![0]));
}

export const openSteps = ({ steps }: Pick<Goal, 'steps'>): number => steps.filter((s) => !s.done).length;

export interface EarnedTitle { readonly id: string; readonly title: string; readonly goal: Goal }

/** Newest first. A goal taken back into work keeps its title in the file, but does not show it. */
export const earnedTitles = (goals: readonly Goal[]): EarnedTitle[] => goals
  .flatMap((goal) => (goal.done && goal.title ? [{ id: goal.id, title: goal.title, goal }] : []))
  .sort((a, b) => (b.goal.doneOn ?? '').localeCompare(a.goal.doneOn ?? ''));

/** The chosen title, or the newest one. */
export function shownTitle(goals: readonly Goal[], chosen: string): EarnedTitle | null {
  const earned = earnedTitles(goals);
  return earned.find((t) => t.id === chosen) ?? earned[0] ?? null;
}

export function titleFromLlm(raw: unknown): string {
  const title = (isRecord(raw) ? str(raw.title) : '').replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  if (!title || title.length > MAX_TITLE) throw new Error(t('Claude не придумал подходящий титул, попробуй ещё раз', 'Claude did not find a fitting title, try again'));
  return title;
}
