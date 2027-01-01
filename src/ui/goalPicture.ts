import type { Stage } from '../core/goals';
import { toRgb } from './hero/globe';
import { GOAL_SPRITES, spriteTitle, paintSprite } from './hero/sprites';
import { theme } from './palette';

const [WIDTH, HEIGHT] = [27, 22];
const GROUND = 17;
const STARS = [[2, 3], [6, 9], [22, 2], [25, 8], [4, 13]] as const;
/** The land gets darker with depth, as on the planet. */
const SOIL = [1, 0.82, 0.66, 0.5, 0.5] as const;

export const stageName = (stage: Stage): string => spriteTitle(GOAL_SPRITES[stage]);

/** A piece of the planet with the building as it is now. */
export function goalPicture(stage: Stage, color: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', stageName(stage));
  const pen = canvas.getContext('2d');
  if (!pen) return canvas;
  const rgb = toRgb(color);
  pen.fillStyle = theme().shade;
  pen.fillRect(0, 0, WIDTH, HEIGHT);
  pen.fillStyle = theme().mute;
  for (const [x, y] of STARS) pen.fillRect(x, y, 1, 1);
  SOIL.forEach((tone, i) => {
    pen.fillStyle = `rgb(${rgb.map((c) => Math.round(c * tone)).join()})`;
    pen.fillRect(0, GROUND + i, WIDTH, 1);
  });
  paintSprite(pen, GOAL_SPRITES[stage], Math.floor(WIDTH / 2), GROUND, { rgb, light: 1, fog: 0, time: 0 });
  return canvas;
}
