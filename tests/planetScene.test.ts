import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import type { Deed } from '../src/core/deeds';
import type { Stage } from '../src/core/goals';
import { DEFAULT_SKILLS } from './sampleSkills';
import { buildGlobe, type Globe, type Spot } from '../src/ui/hero/globe';
import { bodyOf } from '../src/ui/hero/paint';
import { PIXEL, PlanetScene, moonRadius, orbitDisc, stations, type Hit } from '../src/ui/hero/planetScene';
import type { HeroSkill } from '../src/ui/hero/scene';

const [WIDTH, HEIGHT] = [1200, 520];
const pen = {
  fillStyle: '', imageSmoothingEnabled: false, fillRect: () => undefined, drawImage: () => undefined, putImageData: () => undefined,
  getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
} as unknown as CanvasRenderingContext2D;
beforeAll(() => { vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => pen }) }); });
afterAll(() => { vi.unstubAllGlobals(); });

const skills: HeroSkill[] = DEFAULT_SKILLS.map((s) => ({ id: s.id, name: s.name, color: '#E0604C', level: 3, xp: 400, idle: 0, fog: 0 }));
const deed = (id: string, depth: number): Deed => ({ id, date: '2027-01-01', gain: { skill: 'dev', what: id, quote: 'q', depth, minutes: null } });
const now = buildGlobe(skills, [deed('прорыв', 5), deed('дело', 3)]);
const landmark = now.spots.find((s) => s.sprite)!;
/** Yesterday's planet, turned so that the new landmark will appear in front. */
const here: Spot = { ...landmark, id: 'повод повернуться' };
const before: Globe = { ...now, spots: now.spots.filter((s) => s !== landmark) };

/** The chosen deed is brought to the middle of the disc, so the disc's middle is where it stands. */
function sceneAt(globe: Globe, spot: Spot): { scene: PlanetScene; probe: (dx: number, dy: number) => Hit | null } {
  const scene = new PlanetScene('orbit');
  scene.setGlobes([{ globe: { ...globe, spots: [spot] }, skills }], false);
  scene.select(spot.id, '');
  scene.settle();
  scene.setGlobes([{ globe, skills }], false);
  scene.draw(pen, WIDTH, HEIGHT);
  const { cx, cy, r } = orbitDisc(WIDTH / PIXEL, HEIGHT / PIXEL);
  const flat = -Math.cos(spot.lat * Math.PI);
  const [x, y] = [Math.round(cx - flat * Math.sin(0.32) * r), Math.round(cy + flat * Math.cos(0.32) * r)];
  return { scene, probe: (dx, dy) => scene.hit((x + dx) * PIXEL, (y + dy) * PIXEL) };
}

describe('moons of the orbit', () => {
  const LEVEL_BAR_BOTTOM = 118;
  const NAME_UNDER_MOON = 34;
  const biggest = moonRadius(99) * PIXEL;
  test.each([[920, 705], [820, 540], [820, 600], [420, 560], [1260, 940]])('stay between the level and the bottom edge at %i×%i', (width, height) => {
    const spots = stations(width, height, 5);
    expect(Math.min(...spots.map((s) => s.y)) - biggest).toBeGreaterThanOrEqual(LEVEL_BAR_BOTTOM - PIXEL);
    expect(Math.max(...spots.map((s) => s.y)) + biggest + NAME_UNDER_MOON).toBeLessThanOrEqual(height + PIXEL);
  });
});

describe('landmarks under the hand', () => {
  test('the whole body answers, not only the ground under it', () => {
    const { probe } = sceneAt(now, landmark);
    const { y, reach } = bodyOf(landmark, { x: 0, y: 0 });
    expect(reach).toBeGreaterThan(4);
    expect(probe(0, y)?.deed).toBe('прорыв');
    expect(probe(reach, y)?.deed).toBe('прорыв');
    expect(probe(0, y - reach)?.deed).toBe('прорыв');
  });
  test('it wins over a light that is nearer to the pointer', () => {
    const light: Spot = { id: 'огонёк', skill: 'dev', depth: 2, lon: landmark.lon, lat: landmark.lat };
    const { probe } = sceneAt({ ...now, spots: [light, landmark] }, landmark);
    expect(probe(0, 0)?.deed).toBe('прорыв');
  });
  test('a fresh one is there only after its comet has landed', () => {
    const { scene, probe } = sceneAt(before, here);
    scene.setGlobes([{ globe: now, skills }], true);
    // Every click in the dashboard sets the same planet again.
    scene.setGlobes([{ globe: now, skills }], true);
    expect(probe(0, -4)?.deed).toBeNull();
    scene.step(0.5);
    expect(probe(0, -4)?.deed).toBeNull();
    scene.step(0.5);
    expect(probe(0, -4)?.deed).toBe('прорыв');
  });
  test('without motion it stands at once', () => {
    const { scene, probe } = sceneAt(before, here);
    scene.setGlobes([{ globe: now, skills }], true);
    scene.settle();
    expect(probe(0, -4)?.deed).toBe('прорыв');
  });
});

describe('the building of a goal under the hand', () => {
  const at = (stage: Stage): Globe => buildGlobe(skills, [], [{ id: 'goal:бот', skill: 'dev', stage, since: '2026-12-01' }]);
  const [walls, tower] = [at(2), at(4)];
  test('answers with its id and the way it looks on this planet', () => {
    const { probe } = sceneAt(walls, walls.spots[0]!);
    expect(probe(0, -5)).toMatchObject({ deed: 'goal:бот', skill: 'dev', sprite: 'goal2' });
  });
  test('a new stage arrives as a comet, and until then the old one stands', () => {
    const { scene, probe } = sceneAt(walls, walls.spots[0]!);
    scene.setGlobes([{ globe: tower, skills }], true);
    expect(probe(0, -5)?.sprite).toBe('goal2');
    scene.step(0.5);
    scene.step(0.5);
    expect(probe(0, -5)?.sprite).toBe('goal4');
  });
});
