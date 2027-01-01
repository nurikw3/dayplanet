import { describe, expect, test } from 'vitest';
import type { Deed } from '../src/core/deeds';
import { deedsOf, nextDeed } from '../src/core/deeds';
import { DEFAULT_SKILLS } from './sampleSkills';
import { moments } from '../src/core/timeline';
import { buildGlobe, placeAt, project, texelOf, turnTo, wrap, TEX_H, TEX_W } from '../src/ui/hero/globe';
import type { HeroSkill } from '../src/ui/hero/scene';

const skillsWith = (...xp: number[]): HeroSkill[] =>
  DEFAULT_SKILLS.map((s, i) => ({ id: s.id, name: s.name, color: '#E0604C', level: 1, xp: xp[i] ?? 0, idle: 0, fog: 0 }));
const deed = (n: number, skill = 'ml'): Deed =>
  ({ id: `d${n}`, date: `2027-01-0${n}`, gain: { skill, what: `дело ${n}`, quote: 'q', depth: 3, minutes: null } });
const areas = (owner: Int8Array): number[] => {
  const sums = DEFAULT_SKILLS.map(() => 0);
  owner.forEach((o, i) => { if (o >= 0) sums[o]! += Math.sin(((Math.floor(i / TEX_W) + 0.5) / TEX_H) * Math.PI); });
  const total = sums.reduce((a, b) => a + b, 0);
  return sums.map((s) => s / total);
};

describe('globe', () => {
  test('continents take the same share of land as the skill has of XP', () => {
    const got = areas(buildGlobe(skillsWith(200, 140, 65, 45, 55), []).owner);
    [200, 140, 65, 45, 55].forEach((xp, i) => expect(Math.abs(got[i]! - xp / 505)).toBeLessThan(0.05));
  });
  test('a skill without XP has no land, an empty diary is an ocean', () => {
    expect(areas(buildGlobe(skillsWith(100, 0, 50), []).owner)[1]).toBe(0);
    expect(buildGlobe(skillsWith(), []).owner.every((o) => o === -1)).toBe(true);
  });
  test('land only grows, and one more day hardly moves the borders', () => {
    const before = buildGlobe(skillsWith(200, 100, 65, 45, 55), []);
    const after = buildGlobe(skillsWith(225, 145, 65, 45, 55), []);
    let kept = 0;
    let land = 0;
    before.owner.forEach((o, i) => { if (o >= 0) { land += 1; expect(after.owner[i]).toBeGreaterThanOrEqual(0); if (after.owner[i] === o) kept += 1; } });
    expect(after.landShare).toBeGreaterThan(before.landShare);
    expect(kept / land).toBeGreaterThan(0.85);
  });
  test('deeds settle on the land of their own skill', () => {
    const globe = buildGlobe(skillsWith(200, 100), [deed(1), deed(2, 'algo')]);
    expect(globe.spots.map((s) => globe.skills[globe.owner[texelOf(s)]!])).toEqual(['ml', 'algo']);
  });
  test('a click finds the place that was drawn there, and turning brings it to the front', () => {
    const place = { lon: 0.31, lat: 0.4 };
    const p = project(place, 0.2 - 0.5);
    const back = placeAt(p.x, p.y, 0.2 - 0.5)!;
    expect(p.z).toBeGreaterThan(0);
    expect(back.lon).toBeCloseTo(place.lon, 5);
    expect(back.lat).toBeCloseTo(place.lat, 5);
    expect(project(place, turnTo(place)).z).toBeCloseTo(Math.sin(0.4 * Math.PI), 5);
    expect(placeAt(1, 0.2, 0)).toBeNull();
    expect(wrap(0.9)).toBeCloseTo(-0.1);
  });
});

describe('deeds and moments', () => {
  test('touching a skill again goes one deed back and then around', () => {
    const deeds = [deed(3), deed(2, 'algo'), deed(1)];
    expect(nextDeed(deeds, 'ml', null)?.id).toBe('d3');
    expect(nextDeed(deeds, 'ml', 'd3')?.id).toBe('d1');
    expect(nextDeed(deeds, 'ml', 'd1')?.id).toBe('d3');
    expect(nextDeed(deeds, 'body', null)).toBeNull();
  });
  test('deeds come newest first and skip removed skills', () => {
    const review = (date: string, skill: string) => ({ date, entryHash: '', headline: '', versusSelf: '', suggestions: [], gains: [deed(1, skill).gain] });
    expect(deedsOf([review('2027-01-01', 'ml'), review('2027-01-03', 'ml'), review('2027-01-02', 'gone')], DEFAULT_SKILLS).map((d) => d.date)).toEqual(['2027-01-03', '2027-01-01']);
  });
  test('the strip is short for a young diary and capped for an old one', () => {
    expect(moments('2026-12-30', '2027-01-01', 'day')).toHaveLength(7);
    expect(moments('2026-12-23', '2027-01-01', 'day')[0]).toEqual({ from: '2026-12-23', date: '2026-12-23' });
    expect(moments('2026-01-01', '2027-01-01', 'day')).toHaveLength(14);
    expect(moments('2026-01-01', '2027-01-01', 'week').at(-1)).toEqual({ from: '2026-12-26', date: '2027-01-01' });
    expect(moments(null, '2027-01-01', 'week')).toHaveLength(2);
  });
});
