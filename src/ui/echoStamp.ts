import { turnTo, bestTurn, toRgb, type Globe } from './hero/globe';
import { paintStill, spotOnDisc } from './hero/paint';

const RADIUS = 19;
const STAMP_W = 53;
const STAMP_H = 59;
/** Room on the left for the postmark that runs over the edge. */
const MARK_W = 15;
const TOOTH = 4;
const PAPER = '#F0E6CD';
const SKY = '#1A1520';
const INK = 'rgba(179, 166, 181, .9)';
const INK_ON_PAPER = 'rgba(36, 29, 43, .55)';
const RING = 10;
const WAVES_W = 24;
const WAVE = [0, 0, 1, 1, 1, 0, 0, -1, -1, -1];

/** Paper with bitten edges, a night sky and the planet of that day, turned to the deed. */
export function echoStamp(globe: Globe, deed: string, color: string, label: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = MARK_W + STAMP_W;
  canvas.height = STAMP_H;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', label);
  const pen = canvas.getContext('2d');
  if (!pen) return canvas;
  pen.fillStyle = PAPER;
  pen.fillRect(MARK_W, 0, STAMP_W, STAMP_H);
  for (let x = 2; x < STAMP_W; x += TOOTH) for (const y of [0, STAMP_H - 1]) pen.clearRect(MARK_W + x, y, 2, 1);
  for (let y = 2; y < STAMP_H; y += TOOTH) for (const x of [0, STAMP_W - 1]) pen.clearRect(MARK_W + x, y, 1, 2);
  pen.fillStyle = SKY;
  pen.fillRect(MARK_W + 4, 4, STAMP_W - 8, STAMP_H - 14);
  pen.fillStyle = `rgb(${toRgb(color).join()})`;
  pen.fillRect(MARK_W + 4, STAMP_H - 8, STAMP_W - 8, 4);

  const spot = globe.spots.find((s) => s.id === deed);
  const turn = spot ? turnTo(spot) : bestTurn(globe);
  const planet = document.createElement('canvas');
  paintStill(planet, globe, RADIUS, turn);
  const [left, top] = [MARK_W + Math.floor((STAMP_W - planet.width) / 2), 6];
  pen.drawImage(planet, left, top);
  if (spot) {
    const { x, y } = spotOnDisc(spot, { cx: left + RADIUS + 1, cy: top + RADIUS + 1, r: RADIUS }, turn);
    pen.fillStyle = SKY;
    pen.fillRect(x - 1, y - 1, 4, 4);
    pen.fillStyle = PAPER;
    pen.fillRect(x, y, 2, 2);
  }
  postmark(pen);
  return canvas;
}

function postmark(pen: CanvasRenderingContext2D): void {
  const dot = (x: number, y: number): void => {
    pen.fillStyle = x < MARK_W ? INK : INK_ON_PAPER;
    pen.fillRect(x, y, 1, 1);
  };
  const [cx, cy] = [RING + 1, STAMP_H - RING - 3];
  for (let y = -RING; y <= RING; y += 1) {
    for (let x = -RING; x <= RING; x += 1) {
      const far = Math.round(Math.hypot(x, y));
      if (far === RING || far === RING - 3) dot(cx + x, cy + y);
    }
  }
  for (const row of [-5, 0, 5]) {
    for (let x = 0; x < WAVES_W; x += 1) dot(cx + RING + 2 + x, cy + row + WAVE[x % WAVE.length]!);
  }
}
