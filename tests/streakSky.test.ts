import { describe, expect, test } from 'vitest';
import { paintSky, type SkyStreak } from '../src/ui/hero/streakSky';
import type { StreakLook } from '../src/core/types';

const DISC = { cx: 75, cy: 70, r: 45 };
const streak = (days: number, extra: Partial<SkyStreak> = {}): SkyStreak => ({ days, marks: Array.from({ length: Math.min(30, days) }, () => true), isPaused: false, color: '#4488CC', ...extra });

function painted(look: StreakLook, streaks: readonly SkyStreak[], time = 0): { x: number; y: number; isBack: boolean; style: string }[] {
  const seen: { x: number; y: number; isBack: boolean; style: string }[] = [];
  for (const isBack of [true, false]) {
    const pen = { fillStyle: '', fillRect: (x: number, y: number) => seen.push({ x, y, isBack, style: pen.fillStyle }) };
    paintSky(pen as unknown as CanvasRenderingContext2D, { look, streaks }, DISC, time, isBack);
  }
  return seen;
}
const lit = (streaks: readonly SkyStreak[]): number => painted('rings', streaks).filter((p) => p.style === '#4488CC').length;

describe('streaks around the planet', () => {
  test.each(['rings', 'satellites', 'aurora'] as const)('%s: nothing without a streak, more with a longer one', (look) => {
    expect(painted(look, [streak(0), streak(0)])).toEqual([]);
    const size = (days: number): number => (look === 'rings' ? lit([streak(days)]) : painted(look, [streak(days)]).length);
    expect(size(3)).toBeGreaterThan(0);
    expect(size(20)).toBeGreaterThan(size(3));
  });
  test('rings and satellites pass behind the planet, the aurora stays over the pole', () => {
    for (const look of ['rings', 'satellites'] as const) expect(new Set(painted(look, [streak(30)]).map((p) => p.isBack)).size).toBe(2);
    expect(painted('aurora', [streak(30)]).every((p) => !p.isBack && p.y < DISC.cy)).toBe(true);
  });
  test('a forgiven day leaves a hole in the ring', () => {
    const marks = Array.from({ length: 10 }, (_, i) => i !== 4);
    expect(lit([streak(9, { marks })])).toBeLessThan(lit([streak(10)]));
  });
  test('five rings stay close enough for the texts beside the planet', () => {
    const far = Math.max(...painted('rings', Array.from({ length: 5 }, () => streak(30))).map((p) => Math.hypot(p.x - DISC.cx, p.y - DISC.cy)));
    expect(far / DISC.r).toBeLessThan(1.45);
  });
  test('an unknown look in the settings falls back to rings', () => {
    expect(painted('hearts' as StreakLook, [streak(5)])).toEqual(painted('rings', [streak(5)]));
  });
});
