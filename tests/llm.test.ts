import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { DEFAULT_SKILLS } from './sampleSkills';
import { parseGoals } from '../src/core/goals';
import type { LifeState } from '../src/core/types';
import { askClaude, claudeArgs, findClaude, parseClaudeOutput } from '../src/llm/claudeCli';
import { buildPrompt, reviewSchema, systemPrompt } from '../src/llm/prompt';

const state: LifeState = {
  today: '2027-01-01', layout: 'overview', streakLook: 'rings', title: '', skills: DEFAULT_SKILLS, entries: [],
  reviews: [
    { date: '2026-12-30', entryHash: '', headline: '', versusSelf: '', suggestions: [], gains: [{ skill: 'ml', what: 'лекция', quote: '', depth: 2, minutes: null }] },
    { date: '2026-11-01', entryHash: '', headline: '', versusSelf: '', suggestions: [], gains: [{ skill: 'ml', what: 'старое', quote: '', depth: 2, minutes: null }] },
  ],
  quests: [{ text: 'закрытый квест', skill: 'ml', due: null, priority: 0, repeat: null, stake: 0, goal: null, done: true, doneOn: '2027-01-01', path: '', line: 0, raw: '' }],
  goals: [], awards: [], orbit: [], chapters: [], misdated: [],
  reader: { busy: null, error: null },
};
const fakeClaude = (script: string): string => {
  const path = join(mkdtempSync(join(tmpdir(), 'dayplanet-')), 'claude');
  writeFileSync(path, `#!/bin/sh\n${script}\n`);
  chmodSync(path, 0o755);
  return path;
};
const request = { system: 's', prompt: 'привет', schema: {}, model: 'sonnet' };

describe('prompt', () => {
  test('carries recent history, not old days', () => {
    const prompt = buildPrompt(state, '2027-01-01', 'текст дня');
    expect(prompt).toContain('[ml 2] лекция');
    // A ticked quest must not hide the work described in the diary.
    expect(prompt).not.toContain('закрытый квест');
    expect(prompt).toContain('текст дня');
    expect(prompt).not.toContain('старое');
  });
  test('schema limits skills to the configured ones', () => {
    expect(JSON.stringify(reviewSchema(['ml']))).toContain('"enum":["ml"]');
  });
  test('offers open goals only, and says nothing about goals when there are none', () => {
    const goals = parseGoals('- [ ] Медаль на Kaggle #ml 🏗️ kaggle\n- [x] Релиз 🏗️ релиз ✅ 2026-12-01', ['ml']);
    expect(buildPrompt({ ...state, goals }, '2027-01-01', 'текст')).toContain('<goals>\nkaggle: Медаль на Kaggle\n</goals>');
    expect(JSON.stringify(reviewSchema(['ml'], ['kaggle']))).toContain('"goal":{"type":["string","null"],"enum":["kaggle",null]}');
    expect(systemPrompt(goals)).toContain('<goals>');
    for (const silent of [buildPrompt({ ...state, goals: goals.slice(1) }, '2027-01-01', 'текст'), systemPrompt(goals.slice(1)), JSON.stringify(reviewSchema(['ml']))]) {
      expect(silent).not.toContain('goal');
    }
  });
});

describe('claude cli', () => {
  test('runs with every tool disabled', () => {
    const args = claudeArgs(request);
    expect(args[args.indexOf('--tools') + 1]).toBe('');
    expect(args).toContain('--safe-mode');
  });
  test('finds the binary or says what to do', () => {
    expect(findClaude('', (p) => p === '/usr/local/bin/claude')).toBe('/usr/local/bin/claude');
    expect(() => findClaude('', () => false)).toThrow('настройках');
    expect(() => findClaude('/nope', () => false)).toThrow('/nope');
  });
  test('sends the diary through stdin and returns structured output', async () => {
    const binary = fakeClaude('printf \'{"structured_output":{"echo":"%s"}}\' "$(cat)"');
    await expect(askClaude({ ...request, binary })).resolves.toEqual({ echo: 'привет' });
  });
  test('surfaces a crash and a reported error', async () => {
    await expect(askClaude({ ...request, binary: fakeClaude('echo boom >&2; exit 3') })).rejects.toThrow('кодом 3: boom');
    expect(() => parseClaudeOutput('{"is_error":true,"result":"limit"}')).toThrow('limit');
    expect(() => parseClaudeOutput('nope')).toThrow('не JSON');
    expect(() => parseClaudeOutput('{}')).toThrow('не вернул');
  });
});
