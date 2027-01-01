import { describe, expect, test } from 'vitest';
import type { Deed } from '../src/core/deeds';
import type { GoalSite, Stage } from '../src/core/goals';
import { AWARD_KINDS } from '../src/core/awards';
import { DEFAULT_SKILLS } from './sampleSkills';
import { LANDMARK_GAP, angleBetween, buildGlobe, texelOf, type Globe, type Spot } from '../src/ui/hero/globe';
import type { HeroSkill } from '../src/ui/hero/scene';
import { GOAL_SPRITES, LANDMARKS, SPRITES, landmarkLabel, landmarkOf } from '../src/ui/hero/sprites';

const skillsWith = (...xp: number[]): HeroSkill[] =>
  DEFAULT_SKILLS.map((s, i) => ({ id: s.id, name: s.name, color: '#E0604C', level: 1, xp: xp[i] ?? 0, idle: 0, fog: 0 }));
const deed = (id: string, depth: number, skill = 'ml'): Deed => ({ id, date: '2027-01-01', gain: { skill, what: id, quote: 'q', depth, minutes: null } });
const landmarksOf = (globe: Globe): Spot[] => globe.spots.filter((s) => s.sprite);
const skillUnder = (globe: Globe, spot: Spot): string | undefined => globe.skills[globe.owner[texelOf(spot)]!];
/** Newest first, as `deedsOf` gives them, spread over all skills. */
const breakthroughs = (count: number): Deed[] => Array.from({ length: count }, (_, i) => deed(`прорыв ${count - i}`, 5, DEFAULT_SKILLS[(count - i) % 5]!.id));

describe('landmarks', () => {
  test('an old breakthrough outlives any number of newer deeds', () => {
    const deeds = [...Array.from({ length: 200 }, (_, i) => deed(`дело ${i}`, 3)), deed('первый прорыв', 5)];
    const { spots } = buildGlobe(skillsWith(900, 200), deeds);
    expect(spots.find((s) => s.id === 'первый прорыв')?.sprite).toBeDefined();
    expect(spots.filter((s) => !s.sprite)).toHaveLength(80);
  });
  test('all of them fit even on the first tiny island', () => {
    const globe = buildGlobe(skillsWith(60), Array.from({ length: 30 }, (_, i) => deed(`прорыв ${i}`, 5)));
    expect(landmarksOf(globe)).toHaveLength(30);
    expect(new Set(globe.spots.map(texelOf)).size).toBe(30);
  });
  test('they stand on the land of their own skill', () => {
    const globe = buildGlobe(skillsWith(500, 300, 90, 40, 200), breakthroughs(25));
    expect(landmarksOf(globe)).toHaveLength(25);
    globe.spots.forEach((s) => expect(skillUnder(globe, s)).toBe(s.skill));
  });
  test('they keep their distance while there is room', () => {
    const spots = landmarksOf(buildGlobe(skillsWith(900, 700, 600, 500, 600), breakthroughs(20)));
    spots.forEach((a, i) => spots.slice(i + 1).forEach((b) => expect(angleBetween(a, b)).toBeGreaterThanOrEqual(LANDMARK_GAP)));
  });
  test('a newer landmark never pushes an older one away', () => {
    const skills = skillsWith(500, 300, 90, 40, 200);
    const later = buildGlobe(skills, breakthroughs(12)).spots;
    buildGlobe(skills, breakthroughs(11)).spots.forEach((s) => expect(later).toContainEqual(s));
  });
  test('they stay where they are while the land grows', () => {
    const deeds = breakthroughs(10);
    const planets = Array.from({ length: 12 }, (_, i) => buildGlobe(skillsWith(...[90, 70, 50, 45, 55].map((xp) => xp * (2 + i))), deeds));
    const moves = planets.slice(1).flatMap((globe, i) =>
      globe.spots.filter((s) => angleBetween(s, planets[i]!.spots.find((old) => old.id === s.id)!) > 0.001));
    expect(moves).toEqual([]);
  });
  test('the sprite depends on the deed alone and only a breakthrough has one', () => {
    expect(landmarkOf(deed('прорыв', 5))).toBe(landmarkOf(deed('прорыв', 5, 'algo')));
    expect(landmarkOf(deed('прорыв', 4))).toBeNull();
    expect(landmarkLabel(deed('прорыв', 4))).toBeNull();
    expect(landmarkLabel(deed('прорыв', 5))).toMatch(/^[А-Я][а-я]+: след прорыва$/);
    expect(new Set(breakthroughs(100).map(landmarkOf)).size).toBe(LANDMARKS.length);
  });
  test('sprites are small, rectangular and every frame has the same size', () => {
    for (const [name, { frames }] of Object.entries(SPRITES)) {
      const [width, height] = name.startsWith('goal') ? [11, 14] : AWARD_KINDS.some((k) => k === name) ? [13, 13] : [9, 11];
      const sizes = new Set(frames.flatMap((rows) => rows.map((row) => `${rows.length}x${row.length}`)));
      expect(sizes.size).toBe(1);
      expect(frames[0]![0]!.length).toBeLessThanOrEqual(width);
      expect(frames[0]!.length).toBeLessThanOrEqual(height);
    }
  });
});

describe('goal buildings', () => {
  const site = (stage: Stage, since: string | null = '2027-01-01', skill = 'ml'): GoalSite => ({ id: `goal:${skill}`, skill, stage, since });
  const skills = skillsWith(500, 300, 90, 40, 200);
  const find = (globe: Globe, id = 'goal:ml'): Spot | undefined => globe.spots.find((s) => s.id === id);
  test('every stage has its own picture on the same place', () => {
    const spots = GOAL_SPRITES.map((_, stage) => find(buildGlobe(skills, breakthroughs(5), [site(stage as Stage)]))!);
    expect(spots.map((s) => s.sprite)).toEqual([...GOAL_SPRITES]);
    expect(new Set(spots.map(texelOf)).size).toBe(1);
  });
  test('it stands on its own land and keeps its distance from breakthroughs', () => {
    const globe = buildGlobe(skillsWith(900, 700, 600, 500, 600), breakthroughs(10), DEFAULT_SKILLS.map((s) => site(2, null, s.id)));
    const goals = landmarksOf(globe).filter((s) => s.id.startsWith('goal:'));
    expect(goals).toHaveLength(5);
    goals.forEach((goal) => {
      expect(skillUnder(globe, goal)).toBe(goal.skill);
      landmarksOf(globe).filter((s) => s !== goal).forEach((s) => expect(angleBetween(s, goal)).toBeGreaterThanOrEqual(LANDMARK_GAP));
    });
  });
  test('a later breakthrough moves neither the goal nor what stood before it', () => {
    const later = { ...deed('новый прорыв', 5), date: '2027-02-01' };
    const before = buildGlobe(skills, breakthroughs(8), [site(1)]);
    const after = buildGlobe(skills, [later, ...breakthroughs(8)], [site(2)]);
    expect(texelOf(find(after)!)).toBe(texelOf(find(before)!));
    landmarksOf(before).filter((s) => !s.id.startsWith('goal:')).forEach((s) => expect(after.spots).toContainEqual(s));
  });
  test('it waits for the first land of its skill, even a tiny one', () => {
    expect(find(buildGlobe(skillsWith(0, 500), [], [site(0)]))).toBeUndefined();
    expect(find(buildGlobe(skillsWith(), [], [site(0)]))).toBeUndefined();
    for (const others of [100, 1000, 6000]) expect(find(buildGlobe(skillsWith(5, others, others), [], [site(0)]))).toBeDefined();
  });
});
