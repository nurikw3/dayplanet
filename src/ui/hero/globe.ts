import type { Deed } from '../../core/deeds';
import type { GoalSite } from '../../core/goals';
import { clamp, hashText, noise, type HeroSkill, type RGB } from './scene';
import { GOAL_SPRITES, landmarkOf, type SpriteName } from './sprites';
import { theme } from '../palette';

export const TEX_W = 256;
export const TEX_H = 128;
const TEXELS = TEX_W * TEX_H;
const TILT = 0.32;
const [TILT_COS, TILT_SIN] = [Math.cos(TILT), Math.sin(TILT)];
const MAX_SPOTS = 80;
const SPOT_TRIES = 1500;
/** Angle between two landmarks at which their sprites do not touch in the middle of the disc. */
export const LANDMARK_GAP = 0.32;
/** Closer to the top a building would lose its roof behind the edge of the planet. */
const LANDMARK_LAT = [0.29, 0.78] as const;
/** How much chance there is in the choice of a place, compared with standing deep inside the continent. */
const SCATTER = 0.3;
const FIT_STEPS = 40;
const FIT_STRIDE = 3;

export type { RGB } from './scene';

/** Longitude and latitude as fractions of the texture, 0..1. */
export interface Place { readonly lon: number; readonly lat: number }
/** Where a deed glows, or where a building stands when there is a `sprite`. */
export interface Spot extends Place { readonly id: string; readonly skill: string; readonly depth: number; readonly sprite?: SpriteName }
export interface Globe {
  readonly rgb: Uint8Array;
  /** Index into `skills`, -1 for the sea. */
  readonly owner: Int8Array;
  readonly skills: readonly string[];
  readonly spots: readonly Spot[];
  readonly landShare: number;
}
/** Position on the unit disc facing the viewer; `z` below zero is the far side. */
export interface ViewPoint { readonly x: number; readonly y: number; readonly z: number }

export const toRgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as RGB;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (t: number): number => t * t * (3 - 2 * t);
/** Shortest signed way around, -0.5..0.5 of a turn. */
export const wrap = (turn: number): number => turn - Math.round(turn);

function noise3(x: number, y: number, z: number, seed: number): number {
  const [xi, yi, zi] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const [u, v, w] = [smooth(x - xi), smooth(y - yi), smooth(z - zi)];
  const corner = (dx: number, dy: number, dz: number): number => noise(xi + dx + 100, (yi + dy + 100) * 311 + (zi + dz + 100), seed);
  const plane = (dz: number): number =>
    lerp(lerp(corner(0, 0, dz), corner(1, 0, dz), u), lerp(corner(0, 1, dz), corner(1, 1, dz), u), v);
  return lerp(plane(0), plane(1), w);
}

interface Terrain { readonly points: Float32Array; readonly height: Float32Array; readonly sorted: Float32Array; readonly cloud: Uint8Array; /** Evenly spread 0..1: fog of strength f covers texels below f. */ readonly mist: Float32Array }
let terrain: Terrain | null = null;

/** The same relief for every planet: only the sea level and the owners of the land change with progress. */
export function getTerrain(): Terrain {
  if (terrain) return terrain;
  const points = new Float32Array(TEXELS * 3);
  const height = new Float32Array(TEXELS);
  const cloud = new Uint8Array(TEXELS);
  for (let i = 0; i < TEXELS; i += 1) {
    const [tx, ty] = [i % TEX_W, Math.floor(i / TEX_W)];
    const lat = ((ty + 0.5) / TEX_H) * Math.PI;
    const lon = (tx / TEX_W) * Math.PI * 2;
    const [x, y, z] = [Math.sin(lat) * Math.cos(lon), Math.cos(lat), Math.sin(lat) * Math.sin(lon)];
    points.set([x, y, z], i * 3);
    height[i] = noise3(x * 2.3, y * 2.3, z * 2.3, 5) * 0.55 + noise3(x * 4, y * 4, z * 4, 5) * 0.3 + noise3(x * 9, y * 9, z * 9, 5) * 0.15;
    cloud[i] = noise3(x * 2.6, y * 8, z * 2.6, 31) > 0.72 ? 1 : 0;
  }
  const raw = Float32Array.from({ length: TEXELS }, (_, i) => noise3(points[i * 3]! * 5, points[i * 3 + 1]! * 9, points[i * 3 + 2]! * 5, 63));
  const mist = new Float32Array(TEXELS);
  Array.from(raw.keys()).sort((a, b) => raw[a]! - raw[b]!).forEach((texel, rank) => { mist[texel] = rank / TEXELS; });
  terrain = { points, height, sorted: Float32Array.from(height).sort(), cloud, mist };
  return terrain;
}

const borders = new Map<number, Float32Array>();
/** Ragged borders, one noise field per skill. */
function borderNoise(skill: number): Float32Array {
  const known = borders.get(skill);
  if (known) return known;
  const { points } = getTerrain();
  const field = Float32Array.from({ length: TEXELS }, (_, i) =>
    (noise3(points[i * 3]! * 4, points[i * 3 + 1]! * 4, points[i * 3 + 2]! * 4, 40 + skill) - 0.5) * 0.9);
  borders.set(skill, field);
  return field;
}

/** Share of land for a total XP. The first deed already raises an island, and there is always room to grow. */
export const landShareOf = (xp: number): number => (xp > 0 ? 0.14 + 0.5 * (1 - Math.exp(-xp / 1200)) : 0);

/** The point a skill grows out of. */
function homeOf(skill: number, count: number): RGB {
  const y = 0.55 * (1 - (2 * (skill + 0.5)) / count);
  const r = Math.sqrt(1 - y * y);
  return [Math.cos(skill * 2.39996) * r, y, Math.sin(skill * 2.39996) * r];
}

/**
 * Every skill has a fixed home on the globe and grows out of it, so yesterday's planet and today's
 * can be compared. Borders are shifted until the areas match the shares of XP.
 */
function divideLand(land: readonly number[], skills: readonly HeroSkill[], total: number): Int8Array {
  const { points } = getTerrain();
  const active = skills.map((s, i) => ({ i, share: s.xp / total })).filter((s) => s.share > 0)
    .map(({ i, share }) => ({ i, share, home: homeOf(i, skills.length), border: borderNoise(i) }));
  const weights = active.map(() => 0);
  const ownerOf = (texel: number): number => {
    let best = 0;
    let bestScore = -Infinity;
    for (let k = 0; k < active.length; k += 1) {
      const { home, border } = active[k]!;
      const score = home[0] * points[texel * 3]! + home[1] * points[texel * 3 + 1]! + home[2] * points[texel * 3 + 2]! + border[texel]! + weights[k]!;
      if (score > bestScore) { bestScore = score; best = k; }
    }
    return best;
  };
  const sample = land.filter((_, n) => n % FIT_STRIDE === 0);
  for (let step = 0; step < FIT_STEPS; step += 1) {
    const area = active.map(() => 0);
    let sum = 0;
    for (const texel of sample) {
      const size = Math.sin(((Math.floor(texel / TEX_W) + 0.5) / TEX_H) * Math.PI);
      area[ownerOf(texel)]! += size;
      sum += size;
    }
    active.forEach((s, k) => { weights[k]! += (s.share - area[k]! / sum) * 1.2; });
  }
  const owner = new Int8Array(TEXELS).fill(-1);
  for (const texel of land) owner[texel] = active[ownerOf(texel)]!.i;
  return owner;
}

/** A deed keeps its place as the land around it grows, unless the border moves over it. */
function settle(deeds: readonly Deed[], owner: Int8Array, skills: readonly string[]): Spot[] {
  return deeds.slice(0, MAX_SPOTS).flatMap(({ id, gain }) => {
    const seed = hashText(id);
    const home = skills.indexOf(gain.skill);
    for (let n = 0; n < SPOT_TRIES; n += 1) {
      const tx = Math.floor(noise(seed, n, 1) * TEX_W);
      const ty = Math.floor(lerp(0.16, 0.84, noise(seed, n, 2)) * TEX_H);
      if (owner[ty * TEX_W + tx] === home) return [{ id, skill: gain.skill, depth: gain.depth, ...centerOf(ty * TEX_W + tx) }];
    }
    return [];
  });
}

const cores = new Map<string, Float32Array>();
/**
 * How early a place becomes land of the skill and how late it is lost: it needs both height above the sea
 * and distance from the neighbours' homes. Depends on no XP, so the ranking of places never changes.
 */
function coreOf(skill: number, count: number): Float32Array {
  const known = cores.get(`${skill}/${count}`);
  if (known) return known;
  const { points, height } = getTerrain();
  const homes = Array.from({ length: count }, (_, i) => ({ home: homeOf(i, count), border: borderNoise(i) }));
  const field = Float32Array.from({ length: TEXELS }, (_, i) => {
    const pull = homes.map(({ home, border }) => home[0] * points[i * 3]! + home[1] * points[i * 3 + 1]! + home[2] * points[i * 3 + 2]! + border[i]!);
    const rival = pull.reduce((most, p, k) => (k === skill ? most : Math.max(most, p)), -2);
    return Math.min(pull[skill]! - rival, (height[i]! - 0.5) * 4);
  });
  cores.set(`${skill}/${count}`, field);
  return field;
}

/**
 * Landmarks take the innermost free land of their skill, so they stay put while the borders move.
 * Oldest first, because a later one must not push an earlier one away. When there is no free land
 * left, the distance shrinks: a landmark is never dropped.
 */
function build(landmarks: readonly Landmark[], owner: Int8Array, skills: readonly string[]): Spot[] {
  const { points } = getTerrain();
  /** Cosine of the angle to the nearest landmark. */
  const nearest = new Float32Array(TEXELS).fill(-1);
  return landmarks.flatMap((landmark) => {
    const own = skills.indexOf(landmark.skill);
    if (own < 0) return [];
    const [seed, core] = [hashText(landmark.id), coreOf(own, skills.length)];
    let best = -1;
    let bestScore = -Infinity;
    for (let i = 0; i < TEXELS; i += 1) {
      if (owner[i] !== own) continue;
      const isPolar = i < LANDMARK_LAT[0] * TEXELS || i > LANDMARK_LAT[1] * TEXELS;
      const crowded = Math.max(0, LANDMARK_GAP - Math.acos(clamp(nearest[i]!, -1, 1)));
      const score = core[i]! + noise(seed, i) * SCATTER - (isPolar ? 10 : 0) - (crowded ? 100 * (1 + crowded) : 0);
      if (score > bestScore) { bestScore = score; best = i; }
    }
    if (best < 0) return [];
    const [x, y, z] = [points[best * 3]!, points[best * 3 + 1]!, points[best * 3 + 2]!];
    for (let i = 0; i < TEXELS; i += 1) nearest[i] = Math.max(nearest[i]!, x * points[i * 3]! + y * points[i * 3 + 1]! + z * points[i * 3 + 2]!);
    return [{ ...landmark, ...centerOf(best) }];
  });
}

type Landmark = Omit<Spot, keyof Place>;

/**
 * Breakthroughs and goals in the order they came into being. A goal nobody has worked on yet has no date
 * and comes last. Its id does not change with the stage, so the building grows on one spot.
 */
function landmarksOf(deeds: readonly Deed[], goals: readonly GoalSite[]): Landmark[] {
  const breakthroughs = [...deeds].reverse().flatMap((deed) => {
    const sprite = landmarkOf(deed);
    return sprite ? [{ since: deed.date, landmark: { id: deed.id, skill: deed.gain.skill, depth: deed.gain.depth, sprite } }] : [];
  });
  const sites = goals.map(({ id, skill, stage, since }) => ({ since: since ?? '9999', landmark: { id, skill, depth: stage, sprite: GOAL_SPRITES[stage] } }));
  return [...breakthroughs, ...sites].sort((a, b) => a.since.localeCompare(b.since)).map((l) => l.landmark);
}

export function buildGlobe(skills: readonly HeroSkill[], deeds: readonly Deed[], goals: readonly GoalSite[] = []): Globe {
  const { height, sorted } = getTerrain();
  const total = skills.reduce((sum, s) => sum + s.xp, 0);
  const landShare = landShareOf(total);
  const sea = landShare ? sorted[Math.floor(TEXELS * (1 - landShare))]! : Infinity;
  const land = Array.from({ length: TEXELS }, (_, i) => i).filter((i) => height[i]! >= sea);
  const owner = land.length ? divideLand(land, skills, total) : new Int8Array(TEXELS).fill(-1);
  const colors = skills.map((s) => toRgb(s.color));
  const { shallow, deep } = theme();
  const rgb = new Uint8Array(TEXELS * 3);
  for (let i = 0; i < TEXELS; i += 1) {
    const above = height[i]! - sea;
    const own = owner[i]!;
    const tone = above < 0.012 ? 1.16 : above < 0.05 ? 0.98 : above < 0.1 ? 0.82 : 0.66;
    rgb.set(own < 0 ? (above > -0.03 ? shallow : deep) : colors[own]!.map((c) => clamp(c * tone, 0, 255)), i * 3);
  }
  const ids = skills.map((s) => s.id);
  const lights = settle(deeds.filter((d) => !landmarkOf(d)), owner, ids);
  return { rgb, owner, skills: ids, spots: [...build(landmarksOf(deeds, goals), owner, ids), ...lights], landShare };
}

/** From a place on the map to the disc on screen, for a planet turned by `turn`. */
export function project({ lon, lat }: Place, turn: number): ViewPoint {
  const across = (lon - 0.5 - turn) * Math.PI * 2;
  const ring = Math.sin(lat * Math.PI);
  const [x, y] = [ring * Math.sin(across), -Math.cos(lat * Math.PI)];
  return { x: x * TILT_COS - y * TILT_SIN, y: x * TILT_SIN + y * TILT_COS, z: ring * Math.cos(across) };
}

/** The reverse of `project`. Null outside the disc. */
export function placeAt(dx: number, dy: number, turn: number): Place | null {
  const flat = dx * dx + dy * dy;
  if (flat >= 1) return null;
  const x = dx * TILT_COS + dy * TILT_SIN;
  const y = -dx * TILT_SIN + dy * TILT_COS;
  const lon = Math.atan2(x, Math.sqrt(1 - flat)) / (Math.PI * 2) + 0.5 + turn;
  return { lon: lon - Math.floor(lon), lat: Math.acos(clamp(-y, -1, 1)) / Math.PI };
}

export const texelOf = ({ lon, lat }: Place): number =>
  Math.min(TEX_H - 1, Math.floor(lat * TEX_H)) * TEX_W + (Math.floor(lon * TEX_W) % TEX_W);

const centerOf = (texel: number): Place => ({ lon: ((texel % TEX_W) + 0.5) / TEX_W, lat: (Math.floor(texel / TEX_W) + 0.5) / TEX_H });

/** Angle between two places seen from the middle of the planet. */
export function angleBetween(a: Place, b: Place): number {
  const [p, q] = [a.lat * Math.PI, b.lat * Math.PI];
  return Math.acos(clamp(Math.cos(p) * Math.cos(q) + Math.sin(p) * Math.sin(q) * Math.cos((a.lon - b.lon) * Math.PI * 2), -1, 1));
}

/** The turn that brings a place to the middle. */
export const turnTo = (place: Place): number => place.lon - 0.5;

/** The side with the most land, for small still pictures. */
export function bestTurn(globe: Globe): number {
  const columns = new Float32Array(TEX_W);
  globe.owner.forEach((own, i) => { if (own >= 0) columns[i % TEX_W]! += Math.sin((Math.floor(i / TEX_W) / TEX_H) * Math.PI); });
  const landAround = (center: number): number =>
    columns.reduce((sum, land, tx) => sum + land * Math.max(0, Math.cos(((tx - center) / TEX_W) * Math.PI * 2)), 0);
  const centers = Array.from({ length: 32 }, (_, i) => i * 8);
  const best = centers.reduce((a, b) => (landAround(b) > landAround(a) ? b : a));
  return turnTo({ lon: best / TEX_W, lat: 0.5 });
}
