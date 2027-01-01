import { TEX_H, TEX_W, getTerrain, project, texelOf, type Globe, type Place, type RGB, type Spot } from './globe';
import { clamp } from './scene';
import { paintSprite, spriteSize } from './sprites';
import { theme } from '../palette';

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const SHADES = [0.3, 0.56, 0.86, 1];
const FOG: RGB = [158, 148, 168];
/** Even a covered continent keeps some gaps, so it is still recognisable. */
const FOG_COVER = 0.88;
const FOG_BLEND = 0.78;
const LAMP = '#FFE08A';
const LAMP_BASE = '#2A1E22';
/** Landmarks on small pictures: no lamp and no continent has this colour. */
const LANDMARK = '#A8FFF4';
/** Even at night a landmark stays readable. */
const NIGHT = 0.5;
export const RIPPLE_S = 1.3;
const RIPPLE_SPEED = 1.7;
const RIPPLE_WIDTH = 0.11;

export interface Disc { readonly cx: number; readonly cy: number; readonly r: number }
export interface Ripple { readonly place: Place; readonly born: number; readonly rgb: RGB }

interface Geometry { readonly size: number; readonly shade: Int8Array; readonly column: Float32Array; readonly row: Int16Array; readonly x: Float32Array; readonly y: Float32Array; readonly z: Float32Array }
const geometries = new Map<number, Geometry>();

/** The sphere itself never changes, so its trigonometry is done once per size. */
function geometryOf(r: number): Geometry {
  const known = geometries.get(r);
  if (known) return known;
  const size = r * 2 + 1;
  const count = size * size;
  const g: Geometry = {
    size, shade: new Int8Array(count).fill(-1), column: new Float32Array(count), row: new Int16Array(count),
    x: new Float32Array(count), y: new Float32Array(count), z: new Float32Array(count),
  };
  for (let i = 0; i < count; i += 1) {
    const [px, py] = [i % size, Math.floor(i / size)];
    const [dx, dy] = [(px - r) / (r + 0.3), (py - r) / (r + 0.3)];
    const flat = dx * dx + dy * dy;
    if (flat >= 1) continue;
    const z = Math.sqrt(1 - flat);
    const light = -dx * 0.55 - dy * 0.5 + z * 0.67 + (BAYER[(py % 4) * 4 + (px % 4)]! / 16 - 0.5) * 0.16;
    g.shade[i] = light > 0.55 ? 3 : light > 0.22 ? 2 : light > -0.08 ? 1 : 0;
    g.x[i] = dx; g.y[i] = dy; g.z[i] = z;
    const [tx, ty] = [dx * Math.cos(0.32) + dy * Math.sin(0.32), -dx * Math.sin(0.32) + dy * Math.cos(0.32)];
    g.column[i] = (Math.atan2(tx, z) / (Math.PI * 2) + 0.5) * TEX_W;
    g.row[i] = Math.min(TEX_H - 1, Math.floor((Math.acos(clamp(-ty, -1, 1)) / Math.PI) * TEX_H)) * TEX_W;
  }
  geometries.set(r, g);
  return g;
}

export interface GlobeLook { readonly turn: number; readonly time: number; readonly ripples?: readonly Ripple[]; readonly hasClouds?: boolean; /** Per skill, 0..1. */ readonly fog?: readonly number[] }

export function paintGlobe(pen: CanvasRenderingContext2D, globe: Globe, { cx, cy, r }: Disc, look: GlobeLook): void {
  const g = geometryOf(r);
  const { cloud, mist } = getTerrain();
  const veil = theme().cloud;
  const hasFog = look.fog?.some((f) => f > 0.01) ?? false;
  const image = pen.getImageData(cx - r, cy - r, g.size, g.size);
  const { data } = image;
  const shift = (look.turn - Math.floor(look.turn)) * TEX_W;
  const cloudTurn = look.turn + look.time * 0.006 + 0.3;
  const cloudShift = (cloudTurn - Math.floor(cloudTurn)) * TEX_W;
  const rings = (look.ripples ?? []).map(({ place, born, rgb }) => {
    const front = (look.time - born) * RIPPLE_SPEED;
    return { at: project(place, look.turn), near: Math.cos(Math.max(0, front - RIPPLE_WIDTH)), far: Math.cos(Math.min(Math.PI, front)), rgb };
  });
  for (let i = 0; i < g.shade.length; i += 1) {
    const level = g.shade[i]!;
    if (level < 0) continue;
    const texel = g.row[i]! + (Math.floor(g.column[i]! + shift) % TEX_W);
    const isCloud = look.hasClouds !== false && cloud[g.row[i]! + (Math.floor(g.column[i]! + cloudShift) % TEX_W)] === 1;
    const shade = SHADES[level]!;
    let [red, green, blue] = isCloud ? veil : [globe.rgb[texel * 3]!, globe.rgb[texel * 3 + 1]!, globe.rgb[texel * 3 + 2]!];
    const strength = hasFog && !isCloud ? look.fog![globe.owner[texel]!] ?? 0 : 0;
    if (strength > 0.01) {
      const drifted = g.row[i]! + (Math.floor(g.column[i]! + shift + look.time * 0.8) % TEX_W);
      if (mist[drifted]! < strength * FOG_COVER) {
        red += (FOG[0] - red) * FOG_BLEND; green += (FOG[1] - green) * FOG_BLEND; blue += (FOG[2] - blue) * FOG_BLEND;
      }
    }
    red *= shade; green *= shade; blue *= shade;
    for (const ring of rings) {
      const dot = ring.at.x * g.x[i]! + ring.at.y * g.y[i]! + ring.at.z * g.z[i]!;
      if (dot > ring.near || dot < ring.far) continue;
      red = (red + ring.rgb[0] * 2 + 120) / 3.2; green = (green + ring.rgb[1] * 2 + 120) / 3.2; blue = (blue + ring.rgb[2] * 2 + 120) / 3.2;
    }
    data[i * 4] = red; data[i * 4 + 1] = green; data[i * 4 + 2] = blue; data[i * 4 + 3] = 255;
  }
  pen.putImageData(image, cx - r, cy - r);
}

export function spotOnDisc(place: Place, disc: Disc, turn: number): { x: number; y: number; isFront: boolean } {
  const p = project(place, turn);
  return { x: Math.round(disc.cx + p.x * disc.r), y: Math.round(disc.cy + p.y * disc.r), isFront: p.z > 0.12 };
}

/** Middle of a landmark's body and how far it reaches. For a plain light, the light itself. */
export function bodyOf(spot: Spot, at: { readonly x: number; readonly y: number }): { x: number; y: number; reach: number } {
  if (!spot.sprite) return { x: at.x, y: at.y, reach: 0 };
  const { width, height } = spriteSize(spot.sprite);
  return { x: at.x, y: at.y - Math.floor(height / 2) + 1, reach: Math.ceil(Math.max(width, height) / 2) };
}

export interface LandmarkLook { readonly turn: number; readonly time: number; rgbOf(skill: string): RGB; fogOf(skill: string): number }

/** Buildings stand upright, the nearer ones in front, and slide behind the edge of the planet. */
export function paintLandmarks(pen: CanvasRenderingContext2D, spots: readonly Spot[], disc: Disc, look: LandmarkLook): void {
  const halfAt = (y: number): number => Math.sqrt(Math.max(-1, (disc.r + 0.5) ** 2 - (y - disc.cy) ** 2));
  spots
    .map((spot) => ({ spot, at: spotOnDisc(spot, disc, look.turn), p: project(spot, look.turn) }))
    .filter(({ at }) => at.isFront)
    .sort((a, b) => a.at.y - b.at.y)
    .forEach(({ spot, at, p }) => {
      const sun = -p.x * 0.55 - p.y * 0.5 + p.z * 0.67;
      paintSprite(pen, spot.sprite!, at.x, at.y, {
        rgb: look.rgbOf(spot.skill), fog: look.fogOf(spot.skill), light: clamp(0.7 + sun * 0.5, NIGHT, 1),
        time: look.time + spot.lon * 10, clip: { cx: disc.cx, halfAt },
      });
    });
}

/** Deeds glow like settlements; the deeper the effort, the bigger the town. */
export function paintSpots(pen: CanvasRenderingContext2D, spots: readonly Spot[], disc: Disc, turn: number, time: number): void {
  spots.forEach((spot, i) => {
    if (spot.sprite) return;
    const { x, y, isFront } = spotOnDisc(spot, disc, turn);
    if (!isFront) return;
    const wide = spot.depth >= 3 ? 2 : 1;
    const tall = spot.depth >= 4 ? 2 : 1;
    pen.fillStyle = LAMP_BASE;
    pen.fillRect(x - 1, y - tall, wide + 2, tall + 2);
    pen.fillStyle = Math.sin(time * 2.2 + i * 1.7) > -0.75 ? LAMP : '#C99A4B';
    pen.fillRect(x, y - tall + 1, wide, tall);
  });
}

export function paintBrackets(pen: CanvasRenderingContext2D, cx: number, cy: number, d: number, arm: number): void {
  pen.fillStyle = theme().ink;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      pen.fillRect(sx < 0 ? cx - d : cx + d - arm + 1, cy + sy * d, arm, 1);
      pen.fillRect(cx + sx * d, sy < 0 ? cy - d : cy + d - arm + 1, 1, arm);
    }
  }
}

/** A small shaded ball in the skill's colour. */
export function paintMoon(pen: CanvasRenderingContext2D, cx: number, cy: number, r: number, rgb: RGB): void {
  for (let y = -r; y <= r; y += 1) {
    for (let x = -r; x <= r; x += 1) {
      if (x * x + y * y > r * r + r * 0.6) continue;
      const light = (-x * 0.6 - y * 0.6) / r + (BAYER[((y + 32) % 4) * 4 + ((x + 32) % 4)]! / 16 - 0.5) * 0.5;
      const tone = light > 0.35 ? 1.18 : light > -0.3 ? 0.9 : 0.52;
      pen.fillStyle = `rgb(${rgb.map((c) => Math.round(clamp(c * tone, 0, 255))).join()})`;
      pen.fillRect(cx + x, cy + y, 1, 1);
    }
  }
}

/** A still picture for the strip of days. */
export function paintStill(canvas: HTMLCanvasElement, globe: Globe, r: number, turn: number, fog?: readonly number[]): void {
  const size = r * 2 + 3;
  canvas.width = size;
  canvas.height = size;
  const pen = canvas.getContext('2d');
  if (!pen) return;
  const disc = { cx: r + 1, cy: r + 1, r };
  paintGlobe(pen, globe, disc, { turn, time: 0, hasClouds: false, fog });
  // Landmarks come first in the list and must not be covered by lights.
  for (const spot of [...globe.spots].reverse()) {
    const { x, y, isFront } = spotOnDisc(spot, disc, turn);
    if (!isFront) continue;
    pen.fillStyle = spot.sprite ? LANDMARK : LAMP;
    pen.fillRect(x, spot.sprite ? y - 1 : y, 1, spot.sprite ? 2 : 1);
  }
}

export const skillAtPlace = (globe: Globe, place: Place): string | null => globe.skills[globe.owner[texelOf(place)]!] ?? null;
