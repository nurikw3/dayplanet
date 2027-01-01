import type { AwardMoon, AwardPoint } from './awardRing';
import { PlanetScene, type Composition, type Hit, type Planet } from './planetScene';

const MAX_STEP_S = 0.1;
const CLICK_SLOP = 5;

export interface StageEvents {
  onPick(hit: Hit): void;
  onHover(hit: Hit | null, x: number, y: number): void;
  /** Where the awards are now, in CSS pixels: their names follow them. */
  onAwards?(points: readonly AwardPoint[]): void;
}

/** Owns the canvas: sizing, frame rate, pausing when unseen, reduced motion, and the hand on the planet. */
export class Stage {
  readonly canvas = document.createElement('canvas');
  private readonly ctx = this.canvas.getContext('2d')!;
  private readonly calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly resizer = new ResizeObserver(() => { this.redraw(); this.wake(); });
  /** Several changes may arrive at once, and only the newest one is true now. */
  private readonly watcher = new IntersectionObserver((changes) => { this.isVisible = changes.at(-1)?.isIntersecting ?? false; this.wake(); });
  private readonly scene: PlanetScene;
  private readonly listening = new AbortController();
  private isVisible = true;
  private frame = 0;
  private last = 0;
  private hand: { id: number; startX: number; x: number; time: number; isDrag: boolean } | null = null;

  constructor(composition: Composition, private readonly events: StageEvents) {
    this.canvas.setAttribute('aria-hidden', 'true');
    this.scene = new PlanetScene(composition);
    this.resizer.observe(this.canvas);
    this.watcher.observe(this.canvas);
  }

  /** Text lies over the canvas, so the whole hero listens and controls inside it are left alone. */
  listenOn(host: HTMLElement): void {
    const { signal } = this.listening;
    host.addEventListener('pointerdown', (e) => this.press(e), { signal });
    host.addEventListener('pointermove', (e) => this.move(e, host), { signal });
    host.addEventListener('pointerup', (e) => this.release(e), { signal });
    host.addEventListener('pointercancel', () => this.letGo(), { signal });
    host.addEventListener('pointerleave', () => { this.scene.isHovered = false; this.events.onHover(null, 0, 0); }, { signal });
  }

  setGlobes(planets: readonly Planet[], celebrate = false): void { this.scene.setGlobes(planets, celebrate && !this.calm.matches); this.redraw(); this.wake(); }
  select(deed: string | null, focus: string): void { this.scene.select(deed, focus); this.redraw(); this.wake(); }
  setAwards(moons: readonly AwardMoon[], chosen: string | null): void { this.scene.ring.set(moons, chosen); this.redraw(); this.wake(); }
  /** A moving name is hard to click. */
  holdAwards(isHeld: boolean): void { this.scene.ring.isHeld = isHeld; }
  setTyping(isTyping: boolean): void { this.scene.isTyping = isTyping; }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.isVisible = false;
    this.listening.abort();
    this.resizer.disconnect();
    this.watcher.disconnect();
  }

  private at(e: PointerEvent): Hit | null {
    if ((e.target as Element).closest('button, a, input, select, .lx-deed')) return null;
    const box = this.canvas.getBoundingClientRect();
    return this.scene.hit(e.clientX - box.left, e.clientY - box.top);
  }

  private press(e: PointerEvent): void {
    if (e.button !== 0 || !this.at(e)) return;
    this.hand = { id: e.pointerId, startX: e.clientX, x: e.clientX, time: e.timeStamp, isDrag: false };
  }

  private move(e: PointerEvent, host: HTMLElement): void {
    if (!this.hand || this.hand.id !== e.pointerId) {
      const hit = this.at(e);
      this.scene.isHovered = hit !== null;
      host.style.cursor = hit ? 'pointer' : '';
      this.events.onHover(hit, e.clientX, e.clientY);
      return;
    }
    const isDrag = this.hand.isDrag || Math.abs(e.clientX - this.hand.startX) > CLICK_SLOP;
    if (isDrag) {
      if (!this.hand.isDrag) { host.setPointerCapture(e.pointerId); host.style.cursor = 'grabbing'; this.scene.isHeld = true; this.events.onHover(null, 0, 0); }
      this.scene.dragBy(e.clientX - this.hand.x, (e.timeStamp - this.hand.time) / 1000);
      if (this.calm.matches) this.redraw();
    }
    this.hand = { ...this.hand, x: e.clientX, time: e.timeStamp, isDrag };
  }

  private release(e: PointerEvent): void {
    const wasClick = this.hand && !this.hand.isDrag;
    this.letGo();
    const hit = wasClick ? this.at(e) : null;
    if (!hit) return;
    this.scene.splash(hit);
    this.events.onPick(hit);
    this.wake();
  }

  private letGo(): void { this.hand = null; this.scene.isHeld = false; }

  private render(dt: number): void {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (!width || !height) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const [w, h] = [Math.round(width * ratio), Math.round(height * ratio)];
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.scene.step(dt);
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.scene.draw(this.ctx, width, height);
    this.events.onAwards?.(this.scene.ring.points);
  }

  private redraw(): void {
    if (this.calm.matches) this.scene.settle();
    this.render(0);
  }

  private wake(): void {
    if (this.frame || !this.isVisible || this.calm.matches) return;
    this.frame = requestAnimationFrame(this.tick);
  }

  private readonly tick = (now: number): void => {
    this.frame = 0;
    const elapsed = (now - this.last) / 1000;
    if (elapsed >= 1 / this.scene.fps - 0.004) { this.last = now; this.render(Math.min(elapsed, MAX_STEP_S)); }
    this.wake();
  };
}
