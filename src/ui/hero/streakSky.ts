import { toRgb, type RGB } from './globe';
import { paintMoon, type Disc } from './paint';
import { clamp, noise } from './scene';
import { MARKS, type Streak } from '../../core/streaks';
import type { StreakLook } from '../../core/types';
import { theme } from '../palette';

/** A streak in the colour of its skill. The first one is the diary. */
export interface SkyStreak extends Pick<Streak, 'days' | 'marks' | 'isPaused'> { readonly color: string }
export interface Sky { readonly look: StreakLook; readonly streaks: readonly SkyStreak[] }

type Pen = CanvasRenderingContext2D;
/** Painted twice, before and after the planet, so that things can pass behind it. */
type Painter = (pen: Pen, streaks: readonly SkyStreak[], disc: Disc, time: number, isBack: boolean) => void;
interface Point { readonly x: number; readonly y: number; readonly isBack: boolean }

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const threshold = (x: number, y: number): number => BAYER[(y & 3) * 4 + (x & 3)]! / 16;
const GLOW: RGB = [190, 255, 225];
const TURN = Math.PI * 2;
/** On a planet smaller than this, lines are one pixel wide. */
const SMALL = 30;

const mix = (a: RGB, b: RGB, t: number): string => `rgb(${a.map((c, i) => Math.round(c + (b[i]! - c) * t)).join()})`;

/** A tilted circle around the planet. Its upper half lies behind. */
function orbit({ cx, cy, r }: Disc, reach: number, flat: number, tilt: number): (angle: number) => Point {
  const [cos, sin] = [Math.cos(tilt), Math.sin(tilt)];
  return (angle) => {
    const [x, y] = [Math.cos(angle) * r * reach, Math.sin(angle) * r * reach * flat];
    return { x: Math.round(cx + x * cos - y * sin), y: Math.round(cy + x * sin + y * cos), isBack: Math.sin(angle) < 0 };
  };
}

const RING = { first: 1.16, step: 0.062, flat: 0.3, tilt: -0.3, start: Math.PI * 0.62, filled: 0.8 };
/** One ring per streak, one part per day, a full circle in `MARKS` days. A forgiven day stays open. */
const rings: Painter = (pen, streaks, disc, _time, isBack) => {
  // The diary frames the others.
  [...streaks.slice(1), streaks[0]!].forEach(({ marks, color }, i) => {
    const at = orbit(disc, RING.first + i * RING.step, RING.flat, RING.tilt);
    const steps = Math.round(disc.r * 9);
    for (let s = 0; s < steps; s += 1) {
      const day = (s / steps) * MARKS;
      if (day % 1 > RING.filled) continue;
      const p = at(RING.start + (s / steps) * TURN);
      if (p.isBack !== isBack) continue;
      const isLit = marks[Math.floor(day)] === true;
      // The empty part would only clutter the planet, so it shows beside it.
      if (!isLit && Math.hypot(p.x - disc.cx, p.y - disc.cy) < disc.r + 1) continue;
      pen.fillStyle = isLit ? color : theme().dim;
      pen.fillRect(p.x, p.y, 1, isLit && disc.r > SMALL ? 2 : 1);
    }
  });
};

/** Reach, flatness, tilt, place at the start and speed: no two fly alike. */
const PATHS = [[1.36, 0.25, 0, 0, 0.35], [1.22, 0.34, -0.35, 0.9, 0.28], [1.44, 0.24, 0.3, 2.5, 0.2], [1.3, 0.6, -0.9, 5.9, 0.24], [1.5, 0.3, 0.75, 4.2, 0.17]] as const;
const TAIL_PER_DAY = 0.1;
const TAIL_STEPS = 260;
/** Every streak flies around the planet, and its tail is as long as its days. */
const satellites: Painter = (pen, streaks, disc, time, isBack) => streaks.forEach(({ days, color, isPaused }, i) => {
  const [reach, flat, tilt, start, speed] = PATHS[i % PATHS.length]!;
  const at = orbit(disc, reach, flat, tilt);
  const rgb = toRgb(color);
  const space = toRgb(theme().bg);
  const head = start + time * speed;
  const length = Math.min(MARKS, days) * TAIL_PER_DAY;
  for (let s = 0; s < TAIL_STEPS; s += 1) {
    const t = s / TAIL_STEPS;
    const p = at(head - t * length);
    if (p.isBack !== isBack || threshold(p.x, p.y) < t * 0.8 + (isPaused ? 0.3 : 0)) continue;
    pen.fillStyle = mix(rgb, space, t * 0.6);
    pen.fillRect(p.x, p.y, 1, t < 0.35 && disc.r > SMALL ? 2 : 1);
  }
  const p = at(head);
  if (p.isBack === isBack) paintMoon(pen, p.x, p.y, disc.r > SMALL ? 3 : 2, rgb);
});

const AURORA = { least: 0.35, perDay: 0.02, most: 1.2, lean: -0.12, paused: 0.5 };
/** All streaks light the sky over the pole together: more days, a wider and higher glow. */
const aurora: Painter = (pen, streaks, disc, time, isBack) => {
  if (isBack) return;
  const total = streaks.reduce((sum, s) => sum + Math.min(MARKS, s.days), 0);
  const wide = Math.min(AURORA.most, AURORA.least + total * AURORA.perDay);
  const scale = disc.r / 48;
  // Neighbouring curtains take turns, each streak gets its share of the width.
  const ends = streaks.map((_, i) => streaks.slice(0, i + 1).reduce((sum, s) => sum + Math.min(MARKS, s.days), 0) / total);
  const curtains = streaks.map(({ days, color, isPaused }) => ({ rgb: toRgb(color), high: (9 + Math.min(MARKS, days) * 0.45) * scale, power: isPaused ? AURORA.paused : 1 }));
  const reach = Math.ceil(disc.r * 1.5);
  for (let y = disc.cy - reach; y < disc.cy; y += 1) {
    for (let x = disc.cx - reach; x <= disc.cx + reach; x += 1) {
      const [dx, dy] = [x - disc.cx, y - disc.cy];
      const angle = Math.atan2(dx, -dy) - AURORA.lean;
      const far = Math.hypot(dx, dy);
      if (Math.abs(angle) > wide || far < disc.r - 11 * scale) continue;
      const fold = Math.sin(angle * 9 + time * 0.5) * 2.4 + Math.sin(angle * 23 + 1 - time * 0.3) * 1.3;
      const curtain = curtains[ends.findIndex((end) => (angle + wide) / (wide * 2) <= end)] ?? curtains.at(-1)!;
      const pillar = 0.5 + 0.5 * noise(Math.floor(angle * 40 + time * 0.8), 3);
      const t = (far - disc.r + (6 - fold) * scale) / (curtain.high * pillar * Math.cos((angle / wide) * 1.3));
      if (t < 0 || t > 1 || threshold(x, y) > clamp(1 - t, 0, 1) ** 0.8 * curtain.power) continue;
      pen.fillStyle = mix(curtain.rgb, GLOW, t < 0.25 ? 0.5 : 0.12);
      pen.fillRect(x, y, 1, 1);
    }
  }
};

const PAINTERS: Record<StreakLook, Painter> = { rings, satellites, aurora };

export function paintSky(pen: Pen, { look, streaks }: Sky, disc: Disc, time: number, isBack: boolean): void {
  const alive = streaks.filter((s) => s.days > 0);
  // Settings are a file, and an unknown look must not stop the whole picture.
  if (alive.length) (PAINTERS[look] ?? rings)(pen, alive, disc, time, isBack);
}
