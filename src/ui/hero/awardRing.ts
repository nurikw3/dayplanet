import { toRgb } from './globe';
import type { Disc } from './paint';
import { clamp } from './scene';
import { paintSprite, spriteSize, type SpriteName } from './sprites';
import { theme } from '../palette';

export interface AwardMoon { readonly id: string; readonly sprite: SpriteName; readonly color: string }
/** The middle of an award in CSS pixels. `depth` goes from -1 behind the planet to 1 in front of it. */
export interface AwardPoint { readonly id: string; readonly x: number; readonly y: number; readonly depth: number; /** Half the height of the picture. */ readonly half: number }

const TURN = Math.PI * 2;
const FRONT = Math.PI / 2;
/** A full circle takes about a minute and a half. */
const SPEED = TURN / 90;
const FLAT = 0.36;
const REACH = 2.5;
/** Room for half a name beside the outermost award. */
const MARGIN = 84;
/** CSS pixels of one pixel of the picture: far away and up close. */
const FAR = 2.6;
const NEAR = 5;
const SETTLED = 0.002;
const DOTS = 84;
const TILE = 17;
const GROUND = 15;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** The shorter way around. */
const wrapTurn = (a: number): number => a - TURN * Math.round(a / TURN);

/** Awards that circle around the planet. They are drawn over its picture in finer steps, so that they can grow as they come closer. */
export class AwardRing {
  private moons: readonly AwardMoon[] = [];
  private chosen: string | null = null;
  private spin = 0;
  private pace = SPEED;
  private readonly tiles = new Map<string, HTMLCanvasElement>();
  points: readonly AwardPoint[] = [];
  isHeld = false;

  set(moons: readonly AwardMoon[], chosen: string | null): void { this.moons = moons; this.chosen = chosen; }

  get isMoving(): boolean { return this.moons.length > 0 && (this.chosen === null || Math.abs(this.left()) > SETTLED); }

  /** The chosen award comes to the front and waits there. */
  step(dt: number): void {
    const left = this.left();
    if (this.moons.some((m) => m.id === this.chosen)) { this.spin += left * (1 - Math.exp(-dt * 5)); this.pace = 0; return; }
    this.pace += ((this.isHeld ? 0 : SPEED) - this.pace) * (1 - Math.exp(-dt * 6));
    this.spin += this.pace * dt;
  }
  settle(): void { this.spin += this.left(); }

  paint(ctx: CanvasRenderingContext2D, disc: Disc, width: number, height: number, time: number): void {
    const rx = Math.max(disc.r * 1.25, Math.min(disc.r * REACH, width / 2 - MARGIN));
    const ry = disc.r * REACH * FLAT;
    this.points = this.moons.map(({ id, sprite }, i) => {
      const angle = this.angleOf(i);
      const depth = Math.sin(angle);
      return { id, x: disc.cx + Math.cos(angle) * rx, y: disc.cy + depth * ry, depth, half: (spriteSize(sprite).height / 2) * scaleAt(depth) };
    });
    if (!this.moons.length) return;
    const order = this.points.map((point, i) => ({ point, moon: this.moons[i]! })).sort((a, b) => a.point.depth - b.point.depth);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.arc(disc.cx, disc.cy, disc.r, 0, TURN);
    ctx.clip('evenodd');
    paintPath(ctx, disc, rx, ry, true);
    order.filter(({ point }) => point.depth < 0).forEach(({ point, moon }) => this.paintMoon(ctx, moon, point, time));
    ctx.restore();
    paintPath(ctx, disc, rx, ry, false);
    order.filter(({ point }) => point.depth >= 0).forEach(({ point, moon }) => this.paintMoon(ctx, moon, point, time));
  }

  private angleOf(index: number): number { return FRONT + this.spin - (index / this.moons.length) * TURN; }
  /** How far the chosen award still has to go. */
  private left(): number {
    const index = this.moons.findIndex((m) => m.id === this.chosen);
    return index < 0 ? 0 : wrapTurn(FRONT - this.angleOf(index));
  }

  private paintMoon(ctx: CanvasRenderingContext2D, { sprite, color }: AwardMoon, { x, y, depth }: AwardPoint, time: number): void {
    const tile = this.tileOf(sprite, color, depth, time);
    const size = TILE * scaleAt(depth);
    const middle = (GROUND - spriteSize(sprite).height / 2 + 1.5) * scaleAt(depth);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(tile, x - size / 2, y - middle, size, size);
  }

  /** The picture with its light: dim behind the planet. */
  private tileOf(name: SpriteName, color: string, depth: number, time: number): HTMLCanvasElement {
    const light = Math.round(lerp(0.45, 1, clamp(depth + 0.8, 0, 1)) * 8) / 8;
    const beat = name === 'rocket' ? Math.floor(time / 0.35) % 2 : 0;
    const key = [name, color, light, beat].join('|');
    const known = this.tiles.get(key);
    if (known) return known;
    const tile = document.createElement('canvas');
    tile.width = TILE;
    tile.height = TILE;
    const pen = tile.getContext('2d');
    if (pen) paintSprite(pen, name, Math.floor(TILE / 2), GROUND, { rgb: toRgb(color), light, fog: 0, time: beat * 1.4 });
    this.tiles.set(key, tile);
    return tile;
  }
}

const scaleAt = (depth: number): number => lerp(FAR, NEAR, (depth + 1) / 2);

function paintPath(ctx: CanvasRenderingContext2D, { cx, cy }: Disc, rx: number, ry: number, isBack: boolean): void {
  ctx.fillStyle = isBack ? theme().dim : theme().mute;
  for (let i = 0; i < DOTS; i += 1) {
    const angle = (i / DOTS) * TURN;
    if (Math.sin(angle) < 0 !== isBack) continue;
    ctx.fillRect(Math.round((cx + Math.cos(angle) * rx) / 4) * 4, Math.round((cy + Math.sin(angle) * ry) / 4) * 4, 4, 4);
  }
}
