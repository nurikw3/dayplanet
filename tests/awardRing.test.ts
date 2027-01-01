import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { AwardRing, type AwardMoon } from '../src/ui/hero/awardRing';

const nothing = (): void => undefined;
const pen = { fillStyle: '', imageSmoothingEnabled: false, fillRect: nothing, drawImage: nothing, save: nothing, restore: nothing, beginPath: nothing, rect: nothing, arc: nothing, clip: nothing } as unknown as CanvasRenderingContext2D;
beforeAll(() => { vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => pen }) }); });
afterAll(() => { vi.unstubAllGlobals(); });

const moons: AwardMoon[] = ['a', 'b', 'c', 'd'].map((id) => ({ id, sprite: 'cup', color: '#E0604C' }));
const at = (ring: AwardRing, width = 1000) => { ring.paint(pen, { cx: width / 2, cy: 250, r: 130 }, width, 560, 0); return ring.points; };
const run = (ring: AwardRing, seconds: number): void => { for (let i = 0; i < seconds * 20; i += 1) ring.step(0.05); };

describe('awards around the planet', () => {
  test('the first one starts in front, and all of them keep moving', () => {
    const ring = new AwardRing();
    ring.set(moons, null);
    expect(at(ring).map((p) => Math.round(p.depth) + 0)).toEqual([1, 0, -1, 0]);
    run(ring, 5);
    expect(at(ring)[0]!.depth).toBeLessThan(0.99);
    expect(ring.isMoving).toBe(true);
  });
  test('a chosen one comes to the front and waits', () => {
    const ring = new AwardRing();
    ring.set(moons, 'c');
    run(ring, 3);
    expect(at(ring).find((p) => p.id === 'c')!.depth).toBeCloseTo(1, 3);
    expect(ring.isMoving).toBe(false);
  });
  test('without animation it is there at once', () => {
    const ring = new AwardRing();
    ring.set(moons, 'b');
    ring.settle();
    expect(at(ring).find((p) => p.id === 'b')!.depth).toBeCloseTo(1, 5);
  });
  test('held awards stop, and go on afterwards', () => {
    const ring = new AwardRing();
    ring.set(moons, null);
    ring.isHeld = true;
    run(ring, 2);
    const still = at(ring)[1]!.x;
    run(ring, 2);
    expect(at(ring)[1]!.x).toBeCloseTo(still, 1);
    ring.isHeld = false;
    run(ring, 2);
    expect(Math.abs(at(ring)[1]!.depth - 0)).toBeGreaterThan(0.01);
  });
  test('on a phone nothing flies off the screen, and an unknown choice does no harm', () => {
    const ring = new AwardRing();
    ring.set(moons, 'gone');
    run(ring, 1);
    at(ring, 500).forEach((p) => { expect(p.x).toBeGreaterThan(40); expect(p.x).toBeLessThan(460); });
    ring.set([], null);
    expect(at(ring)).toEqual([]);
  });
});
