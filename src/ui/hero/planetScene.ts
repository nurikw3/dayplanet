import { AwardRing } from './awardRing';
import { bestTurn, placeAt, project, toRgb, turnTo, wrap, type Globe, type Place, type RGB, type Spot } from './globe';
import { RIPPLE_S, bodyOf, paintBrackets, paintGlobe, paintLandmarks, paintMoon, paintSpots, skillAtPlace, spotOnDisc, type Disc, type Ripple } from './paint';
import { noise, type HeroSkill } from './scene';
import type { SpriteName } from './sprites';
import { paintSky, type Sky } from './streakSky';
import { theme } from '../palette';

export const PIXEL = 4;
/** Below this width the text sits under the picture instead of beside it. */
export const NARROW = 720;
export type Composition = 'overview' | 'orbit' | 'pair' | 'awards';

/** How far above the planet's middle the upper moons stand, as a share of the orbit's height (five skills). */
const TOP_MOONS = 0.81;
const ORBIT_TILT = 1.5;
/** Room in scene pixels for the level above the upper moons and for the name under the lowest one. */
const SKY_TOP = 39;
const SKY_BOTTOM = 18;
const SPEED = 0.035;
const HOVER_PACE = 0.4;
const TYPING_PACE = 2.5;
const MAX_FLING = 0.9;
const HIT_RADIUS = 6;
const COMET_S = 0.55;
const COMET_GAP_S = 0.5;
const MAX_COMETS = 6;
/** A landmark answers a little outside its body too. */
const LANDMARK_SLACK = 2;
const SPARKS = 14;
const OCEAN = '#5B8BD6';
const FOG_SPEED = 0.9;
const FOG_RGB = [150, 140, 158] as const;

/** `deed` is the id of the touched light or building, `sprite` what the building looks like on this very planet. */
export interface Hit { readonly globe: number; readonly deed: string | null; readonly sprite?: SpriteName; readonly skill: string | null; readonly place: Place }
export interface Planet { readonly globe: Globe; readonly skills: readonly HeroSkill[]; /** Streaks around the planet. */ readonly sky?: Sky }
/** Until it lands, the planet shows what stood there before: nothing, or an earlier `was`. */
interface Comet { readonly place: Spot; readonly was: Spot | null; readonly born: number; readonly color: string }
interface Splash { readonly ripple: Ripple; readonly globe: number; readonly color: string }

/** Skill stations around the planet, in CSS pixels. Fixed, because a moving target is hard to click. */
export function stations(width: number, height: number, count: number): { x: number; y: number }[] {
  const { cx, cy, r } = discs('orbit', width / PIXEL, height / PIXEL)[0]!;
  const [rx, ry] = orbitRadii(width / PIXEL, height / PIXEL, r);
  return Array.from({ length: count }, (_, i) => {
    const a = -Math.PI / 2 + ((i + 0.5) / count) * Math.PI * 2;
    return { x: (cx + Math.cos(a) * rx) * PIXEL, y: (cy + Math.sin(a) * ry) * PIXEL };
  });
}
/** Half the width of a skill's moon, in scene pixels: it grows with the level. */
export const moonRadius = (level: number): number => Math.min(9, 3 + level);
const orbitRadii = (w: number, h: number, r: number): [number, number] => [Math.min(w / 2 - 17, r * 2.15), Math.min(h / 2 - 20, r * ORBIT_TILT)];

/** The planet of the orbit, in scene pixels: as big as the moons around it can be without leaving the sky. */
export function orbitDisc(w: number, h: number): Disc {
  const r = Math.min(h * 0.25, w * 0.2, (h - SKY_TOP - SKY_BOTTOM) / (1 + TOP_MOONS) / ORBIT_TILT);
  const ry = r * ORBIT_TILT;
  const cy = Math.min(Math.max(h * 0.52, SKY_TOP + ry * TOP_MOONS), h - SKY_BOTTOM - ry);
  return { cx: Math.floor(w / 2), cy: Math.floor(cy), r: Math.max(8, Math.floor(r)) };
}

function discs(composition: Composition, w: number, h: number): Disc[] {
  const isNarrow = w * PIXEL < NARROW;
  const at = (x: number, y: number, r: number): Disc => ({ cx: Math.floor(x), cy: Math.floor(y), r: Math.max(8, Math.floor(r)) });
  if (composition === 'orbit') return [orbitDisc(w, h)];
  if (composition === 'awards') return [at(w / 2, h * 0.47, isNarrow ? Math.min(w * 0.19, h * 0.24) : Math.min(h * 0.3, w * 0.15))];
  if (composition === 'pair') {
    const r = isNarrow ? Math.min(w * 0.17, 34) : Math.min(h * 0.3, w * 0.113); // with the rings it ends where the text begins
    const y = isNarrow ? r + 24 : h * 0.47;
    return [at(w * (isNarrow ? 0.26 : 0.175), y, r), at(w * (isNarrow ? 0.74 : 0.825), y, r)];
  }
  const r = isNarrow ? Math.min(w * 0.24, 34) : Math.min(h * 0.3, w * 0.17);
  return [at(w * (isNarrow ? 0.5 : 0.25), isNarrow ? r + 26 : h * 0.43, r)];
}

const veil = (rgb: RGB, fog: number): RGB => rgb.map((c, i) => c + (FOG_RGB[i]! - c) * fog * 0.65) as unknown as RGB;

/** The living picture: one or two planets that share a turn, their lights, comets and ripples. */
export class PlanetScene {
  private globes: readonly Globe[] = [];
  private skies: readonly (Sky | undefined)[] = [];
  private skills: readonly HeroSkill[] = [];
  /** Per planet and skill: what is drawn now, and where it is heading. */
  private fog: readonly (readonly number[])[] = [];
  private fogGoal: readonly (readonly number[])[] = [];
  private turn = 0;
  private time = 0;
  private pace = SPEED;
  private aim: number | null = null;
  private selected: string | null = null;
  private focus = '';
  private splashes: readonly Splash[] = [];
  private comets: readonly Comet[] = [];
  private view: Disc[] = [];
  private readonly low = document.createElement('canvas');
  /** Awards around the planet, when it is their page. */
  readonly ring = new AwardRing();
  isHeld = false;
  isHovered = false;
  isTyping = false;

  constructor(private readonly composition: Composition) {}

  /** Movement that follows the hand needs more frames than an idle turn. */
  get fps(): number { return this.isHeld || (this.aim !== null && Math.abs(wrap(this.aim - this.turn)) > 0.001) || this.splashes.length || this.comets.length || this.ring.isMoving ? 30 : 18; }

  /** With `celebrate`, deeds that were not there before arrive as comets. */
  setGlobes(planets: readonly Planet[], celebrate: boolean): void {
    const globes = planets.map((p) => p.globe);
    const skills = planets.at(-1)?.skills ?? [];
    this.fogGoal = planets.map((p) => p.skills.map((s) => s.fog));
    if (!celebrate || this.fog[0]?.length !== skills.length) this.fog = this.fogGoal;
    const now = globes.at(-1);
    const old = this.globes.at(-1);
    // The same planet is set again on every click, and that must not stop a comet on its way.
    if (celebrate && old && now && old !== now) {
      const known = new Map(old.spots.map((s) => [s.id, s]));
      const fresh = now.spots.filter((s) => !known.has(s.id) || (s.sprite && s.sprite !== known.get(s.id)!.sprite)).slice(0, MAX_COMETS);
      this.comets = fresh.map((s, i) => ({ place: s, was: known.get(s.id) ?? null, born: this.time + 0.3 + i * COMET_GAP_S, color: this.colorOf(s.skill, skills) }));
      if (fresh[0]) this.aim = turnTo(fresh[0]);
    }
    if (!old && now) this.turn = bestTurn(now);
    this.globes = globes;
    this.skies = planets.map((p) => p.sky);
    this.skills = skills;
  }

  /** Turns the chosen deed to the viewer and keeps it there until it is let go. */
  select(deed: string | null, focus: string): void {
    this.focus = focus;
    if (deed === this.selected) return;
    this.selected = deed;
    const spot = this.globes.at(-1)?.spots.find((s) => s.id === deed);
    this.aim = spot ? turnTo(spot) : null;
  }

  splash({ globe, skill, place }: Hit): void {
    const color = skill ? this.colorOf(skill) : OCEAN;
    this.splashes = [...this.splashes.slice(-1), { globe, color, ripple: { place, born: this.time, rgb: toRgb(color) } }];
  }

  dragBy(dx: number, seconds: number): void {
    const delta = -dx / (Math.PI * 2 * (this.view[0]?.r ?? 40) * PIXEL);
    this.aim = null;
    this.turn += delta;
    this.pace = Math.max(-MAX_FLING, Math.min(MAX_FLING, delta / Math.max(0.008, seconds)));
  }

  step(dt: number): void {
    this.time += dt;
    this.ring.step(dt);
    this.splashes = this.splashes.filter((s) => this.time - s.ripple.born < RIPPLE_S);
    this.land();
    const ease = 1 - Math.exp(-dt * FOG_SPEED);
    this.fog = this.fog.map((row, p) => row.map((f, i) => f + ((this.fogGoal[p]?.[i] ?? f) - f) * ease));
    if (this.isHeld) return;
    if (this.aim !== null) {
      const left = wrap(this.aim - this.turn);
      this.turn += left * (1 - Math.exp(-dt * 6));
      this.pace = 0;
      if (Math.abs(left) < 0.0005 && !this.selected && !this.comets.length) this.aim = null;
      return;
    }
    const rest = SPEED * (this.isTyping ? TYPING_PACE : this.isHovered ? HOVER_PACE : 1);
    this.pace += (rest - this.pace) * (1 - Math.exp(-dt * 1.8));
    this.turn += this.pace * dt;
  }

  /** Without animation: jump to where the motion would have ended. */
  settle(): void {
    if (this.aim !== null) this.turn = this.aim;
    this.splashes = [];
    this.comets = [];
    this.fog = this.fogGoal;
    this.ring.settle();
  }

  draw(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    const [w, h] = [Math.ceil(width / PIXEL), Math.ceil(height / PIXEL)];
    if (this.low.width !== w || this.low.height !== h) { this.low.width = w; this.low.height = h; }
    const pen = this.low.getContext('2d', { willReadFrequently: true });
    if (!pen) return;
    pen.fillStyle = theme().bg;
    pen.fillRect(0, 0, w, h);
    this.paintStars(pen, w, h);
    this.view = discs(this.composition, width / PIXEL, height / PIXEL);
    if (this.composition === 'orbit') this.paintOrbit(pen, width, height);
    const isMoonNear = Math.sin(this.time * 0.35) > 0;
    // Among satellites it would pass for one more streak.
    const hasMoon = this.composition === 'overview' && this.skies[0]?.look !== 'satellites';
    if (hasMoon && !isMoonNear) this.paintCompanion(pen);
    this.globes.forEach((globe, i) => this.paintPlanet(pen, globe, i));
    if (hasMoon && isMoonNear) this.paintCompanion(pen);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.low, 0, 0, w * PIXEL, h * PIXEL);
    const disc = this.view[0];
    if (this.composition === 'awards' && disc) this.ring.paint(ctx, { cx: (disc.cx + 0.5) * PIXEL, cy: (disc.cy + 0.5) * PIXEL, r: (disc.r + 0.5) * PIXEL }, width, height, this.time);
  }

  hit(x: number, y: number): Hit | null {
    for (const [index, disc] of this.view.entries()) {
      const globe = this.globes[index];
      const [px, py] = [x / PIXEL, y / PIXEL];
      const place = globe && placeAt((px - disc.cx) / disc.r, (py - disc.cy) / disc.r, this.turn);
      if (!globe || !place) continue;
      const near = this.standing(globe)
        .map((spot) => ({ spot, at: spotOnDisc(spot, disc, this.turn) }))
        .filter(({ at }) => at.isFront)
        .map(({ spot, at }) => ({ spot, body: bodyOf(spot, at) }))
        .map(({ spot, body }) => ({ spot, away: Math.hypot(body.x - px, body.y - py), radius: spot.sprite ? body.reach + LANDMARK_SLACK : HIT_RADIUS }))
        .filter(({ away, radius }) => away <= radius)
        .sort((a, b) => Number(Boolean(b.spot.sprite)) - Number(Boolean(a.spot.sprite)) || a.away - b.away)[0];
      if (near) return { globe: index, deed: near.spot.id, sprite: near.spot.sprite, skill: near.spot.skill, place: near.spot };
      return { globe: index, deed: null, skill: skillAtPlace(globe, place), place };
    }
    return null;
  }

  private colorOf(id: string, skills = this.skills): string { return skills.find((s) => s.id === id)?.color ?? OCEAN; }

  /** What can be seen now: a deed that is still flying has not built anything yet. */
  private standing(globe: Globe): readonly Spot[] {
    if (!this.comets.length || globe !== this.globes.at(-1)) return globe.spots;
    const flying = new Map(this.comets.map((c) => [c.place.id, c.was]));
    return globe.spots.flatMap((s) => (flying.has(s.id) ? flying.get(s.id) ?? [] : s));
  }

  /** Comets that have arrived turn into ripples. */
  private land(): void {
    const landed = this.comets.filter((c) => this.time >= c.born + COMET_S);
    if (!landed.length) return;
    this.comets = this.comets.filter((c) => !landed.includes(c));
    for (const { place, color } of landed) {
      this.splashes = [...this.splashes.slice(-2), { globe: this.globes.length - 1, color, ripple: { place, born: this.time, rgb: toRgb(color) } }];
    }
    const next = this.comets[0];
    if (next) this.aim = turnTo(next.place);
  }

  private paintStars(pen: CanvasRenderingContext2D, w: number, h: number): void {
    const { dim, mid, ink } = theme();
    for (let i = 0; i < 90; i += 1) {
      const isLit = noise(i, Math.floor(this.time * 0.8 + noise(i, 8) * 9)) > 0.25;
      pen.fillStyle = isLit ? (i % 7 ? mid : ink) : dim;
      pen.fillRect(Math.floor(noise(i, 1) * w), Math.floor(noise(i, 2) * h), 1, 1);
    }
  }

  private paintPlanet(pen: CanvasRenderingContext2D, globe: Globe, index: number): void {
    const disc = this.view[index];
    if (!disc) return;
    const isLast = index === this.globes.length - 1;
    const splashes = this.splashes.filter((s) => s.globe === index);
    const sky = this.skies[index];
    if (sky) paintSky(pen, sky, disc, this.time, true);
    paintGlobe(pen, globe, disc, { turn: this.turn, time: this.time, ripples: splashes.map((s) => s.ripple), fog: this.fog[index] });
    const spots = this.standing(globe);
    paintSpots(pen, spots, disc, this.turn, this.time);
    paintLandmarks(pen, spots.filter((s) => s.sprite), disc, {
      turn: this.turn, time: this.time,
      rgbOf: (skill) => toRgb(this.colorOf(skill)), fogOf: (skill) => this.fog[index]?.[globe.skills.indexOf(skill)] ?? 0,
    });
    if (sky) paintSky(pen, sky, disc, this.time, false);
    splashes.forEach((s) => this.paintSparks(pen, s, disc));
    if (isLast) {
      this.comets.forEach((c) => this.paintComet(pen, c, disc));
      if (this.composition !== 'orbit' && this.composition !== 'awards') paintBrackets(pen, disc.cx, disc.cy, disc.r + 6, 6);
    }
    const chosen = spots.find((s) => s.id === this.selected);
    const at = chosen && spotOnDisc(chosen, disc, this.turn);
    const body = chosen && at?.isFront && bodyOf(chosen, at);
    if (body) paintBrackets(pen, body.x, body.y, (body.reach ? body.reach + 2 : 5) + (Math.sin(this.time * 4) > 0 ? 1 : 0), 3);
  }

  private paintSparks(pen: CanvasRenderingContext2D, { ripple, color }: Splash, disc: Disc): void {
    const age = this.time - ripple.born;
    const at = spotOnDisc(ripple.place, disc, this.turn);
    if (!at.isFront || age > 0.8) return;
    for (let i = 0; i < SPARKS; i += 1) {
      const angle = (i / SPARKS) * Math.PI * 2 + noise(i, 3);
      const speed = 22 + noise(i, 4) * 30;
      if (age > 0.35 + noise(i, 5) * 0.45) continue;
      pen.fillStyle = i % 3 ? color : theme().ink;
      pen.fillRect(Math.round(at.x + Math.cos(angle) * speed * age), Math.round(at.y + Math.sin(angle) * speed * age + 40 * age * age), 1, 1);
    }
  }

  private paintComet(pen: CanvasRenderingContext2D, { place, born, color }: Comet, disc: Disc): void {
    const t = (this.time - born) / COMET_S;
    if (t < 0 || t > 1) return;
    const at = project(place, this.turn);
    const [x, y] = [disc.cx + at.x * disc.r, disc.cy + at.y * disc.r];
    for (let i = 0; i < 16; i += 1) {
      const away = (1 - t) * 80 + i * 1.6;
      pen.fillStyle = i < 3 ? theme().ink : i < 9 ? color : theme().mute;
      pen.fillRect(Math.round(x + away * 0.8), Math.round(y - away * 0.6), i < 4 ? 2 : 1, i < 4 ? 2 : 1);
    }
  }

  private paintCompanion(pen: CanvasRenderingContext2D): void {
    const disc = this.view[0];
    if (!disc) return;
    const a = this.time * 0.35;
    paintMoon(pen, Math.round(disc.cx + Math.cos(a) * disc.r * 1.36), Math.round(disc.cy + Math.sin(a) * disc.r * 0.34 - disc.r * 0.1), 3, [207, 196, 176]);
  }

  /** Every skill is a moon; its size is the level. The chosen one is tied to its place on the planet. */
  private paintOrbit(pen: CanvasRenderingContext2D, width: number, height: number): void {
    const disc = this.view[0]!;
    const [rx, ry] = orbitRadii(width / PIXEL, height / PIXEL, disc.r);
    pen.fillStyle = theme().haze;
    const dots = Math.round((rx + ry) * 1.1);
    for (let i = 0; i < dots; i += 1) {
      const a = ((i + this.time * 0.6) / dots) * Math.PI * 2;
      pen.fillRect(Math.round(disc.cx + Math.cos(a) * rx), Math.round(disc.cy + Math.sin(a) * ry), 1, 1);
    }
    stations(width, height, this.skills.length).forEach(({ x, y }, i) => {
      const skill = this.skills[i]!;
      const [mx, my] = [Math.round(x / PIXEL), Math.round(y / PIXEL)];
      const size = moonRadius(skill.level);
      if (skill.id === this.focus) {
        pen.fillStyle = skill.color;
        const [dx, dy] = [disc.cx - mx, disc.cy - my];
        const length = Math.hypot(dx, dy);
        for (let d = size + 3; d < length - disc.r - 2; d += 3) pen.fillRect(Math.round(mx + (dx / length) * d), Math.round(my + (dy / length) * d), 1, 1);
      }
      pen.fillStyle = theme().bg;
      pen.fillRect(mx - size - 2, my - size - 2, size * 2 + 5, size * 2 + 5);
      paintMoon(pen, mx, my, size, skill.xp ? veil(toRgb(skill.color), skill.fog) : [90, 80, 100]);
      if (skill.id === this.focus) paintBrackets(pen, mx, my, size + 3, 3);
    });
  }
}
