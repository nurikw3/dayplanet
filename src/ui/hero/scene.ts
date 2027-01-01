export type RGB = readonly [number, number, number];

export interface HeroSkill {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly level: number;
  readonly xp: number;
  /** Days since the last deed, null before the first one. */
  readonly idle: number | null;
  /** 0 clear, 1 covered. */
  readonly fog: number;
}

/** Small deterministic hash in 0..1, so pictures do not flicker between frames. */
export function noise(a: number, b = 0, c = 0): number {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export const hashText = (text: string): number => [...text].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261);

export const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));
