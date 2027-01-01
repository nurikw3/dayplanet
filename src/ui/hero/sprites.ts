import type { Deed } from '../../core/deeds';
import { depthLabels } from '../../core/xp';
import { clamp, hashText, noise, type RGB } from './scene';
import { t } from '../../i18n';

const OUTLINE: RGB = [31, 22, 36];
const FOG: RGB = [158, 148, 168];
/** How far neutral materials lean towards the colour of the skill. */
const TINT = 0.14;
const FOG_DIM = 0.55;
/** Tones are rounded to this many steps, so that every sprite is prepared only a few times. */
const TONE_STEPS = 8;
const FRAME_S = 1.4;

/** One character is one pixel. A space is empty, `c` and `C` are the skill's own colour, light and dark. */
const MATERIALS: Readonly<Record<string, RGB>> = {
  w: [250, 246, 236], s: [222, 211, 190], d: [158, 143, 134], m: [104, 92, 100], k: [66, 52, 66],
  b: [156, 108, 72], B: [108, 72, 56], g: [126, 178, 84], G: [72, 122, 62], r: [218, 82, 66],
  y: [232, 178, 64], L: [255, 224, 138], l: [186, 134, 70],
};
const GLOWING = 'Ll';

export interface Sprite {
  /** What the landmark is called in tips and cards, in Russian and in English. */
  readonly title: readonly [ru: string, en: string];
  /** One picture, or several that take turns. The dark outline is added around them. */
  readonly frames: readonly (readonly string[])[];
}

/**
 * Everything that can stand on the planet. The bottom row touches the ground. A building with stages
 * is one entry per stage: a `Spot` keeps its place while its `sprite` changes.
 */
export const SPRITES = {
  mountain: { title: ['Гора', 'Mountain'], frames: [[
    '    w    ',
    '   wws   ',
    '   wws   ',
    '  wwwss  ',
    '  wdwsm  ',
    ' ddwdmsm ',
    ' dddddmm ',
    'dddddmmmm',
    'ddddddmmm',
  ]] },
  observatory: { title: ['Обсерватория', 'Observatory'], frames: [[
    '       ww',
    '  ccc ww ',
    ' ccckwwC ',
    ' cckkkCC ',
    'ccckkCCCC',
    'ccccCCCCC',
    ' sssssdd ',
    ' sLssdLd ',
    ' ssskkdd ',
  ]] },
  tower: { title: ['Башня', 'Tower'], frames: [[
    '   srr ',
    '   srrr',
    '   s   ',
    's s s d',
    'sssssdd',
    ' ssssd ',
    ' sLssd ',
    ' ssssd ',
    ' sskkd ',
    ' sskkd ',
  ], [
    '   srrr',
    '   srr ',
    '   s   ',
    's s s d',
    'sssssdd',
    ' ssssd ',
    ' sLssd ',
    ' ssssd ',
    ' sskkd ',
    ' sskkd ',
  ]] },
  lighthouse: { title: ['Маяк', 'Lighthouse'], frames: [[
    '  r  ',
    ' rrr ',
    ' LLL ',
    ' LLL ',
    'kkkkk',
    ' wwd ',
    ' rrr ',
    ' wwd ',
    ' rrr ',
    'wwwdd',
  ], [
    '  r  ',
    ' rrr ',
    ' lll ',
    ' lll ',
    'kkkkk',
    ' wwd ',
    ' rrr ',
    ' wwd ',
    ' rrr ',
    'wwwdd',
  ]] },
  tree: { title: ['Дерево', 'Tree'], frames: [[
    '   ggg   ',
    '  ggggG  ',
    ' ggwgggG ',
    'gggggcgGG',
    'ggcgggGGG',
    ' ggGgGGG ',
    '   bbG   ',
    '   bb    ',
    '  bbbb   ',
  ]] },
  arch: { title: ['Арка', 'Arch'], frames: [[
    ' ccccccC ',
    'sssssssdd',
    'sssssssdd',
    'sss   sdd',
    'ss     dd',
    'ss     dd',
    'ss     dd',
    'ss     dd',
  ]] },
  obelisk: { title: ['Обелиск', 'Obelisk'], frames: [[
    '  L  ',
    ' wsd ',
    ' wsd ',
    ' wkd ',
    ' wsd ',
    ' wkd ',
    ' wsd ',
    ' wsd ',
    'ccccC',
  ]] },
  // The sails never stand upright: a straight cross would turn the mill into a chapel.
  windmill: { title: ['Мельница', 'Windmill'], frames: [[
    ' w     w ',
    '  wcCCw  ',
    '  cwCwC  ',
    '   bwB   ',
    '  bwbwB  ',
    '  wbbBw  ',
    ' wbbbBBw ',
    '  bbLBB  ',
    '  bbkBB  ',
  ], [
    '   w     ',
    '   wCC   ',
    '  ccwCww ',
    '   www   ',
    ' wwbwBB  ',
    '  bbbwB  ',
    '  bbbwB  ',
    '  bbLBB  ',
    '  bbkBB  ',
  ]] },
  // A long goal, stage by stage. All five share a width, so the building grows on one spot.
  goal0: { title: ['Место под башню', 'Building site'], frames: [[
    '    scccC  ',
    '    scccCC ',
    '    scccC  ',
    '    s      ',
    '    s      ',
    'r   s     r',
    'w   s     w',
    'w bbbbbBB w',
    'BbbbBbbBBBB',
  ]] },
  goal1: { title: ['Фундамент', 'Foundation'], frames: [[
    ' m   m   m ',
    ' m   m   m ',
    ' m   m   m ',
    ' wsssssssd ',
    'wssdsssdsdd',
    'sdsssdsdddm',
  ]] },
  goal2: { title: ['Стены в лесах', 'Walls in scaffolding'], frames: [[
    'b         b',
    'bBBBBBBBBBb',
    'b ss      b',
    'b ssss    b',
    'bBssssdBBBb',
    'b sssssd  b',
    'b ssksddd b',
    'bBssksdddBb',
    'b wskksdd b',
    'bwwskksdddb',
  ]] },
  goal3: { title: ['Почти готово', 'Almost done'], frames: [[
    '  yyyyyyyyy',
    '    k    y ',
    '    k   yy ',
    '    C    y ',
    '   ccC   y ',
    '  cccCC  y ',
    '         y ',
    ' kkkkkkk y ',
    '  wwssd  y ',
    '  wkssd  y ',
    '  ccCCC  y ',
    ' wwwssdd y ',
    ' wwwkkdd y ',
    'wwwskksddyy',
  ]] },
  goal4: { title: ['Башня с огнём', 'Tower with a fire'], frames: [[
    '     y     ',
    '    cCC    ',
    '   cccCC   ',
    '  cccccCC  ',
    '   LLLLL   ',
    '   LLLLL   ',
    '  kkkkkkk  ',
    '   wwssd   ',
    '   wLssd   ',
    '   ccCCC   ',
    '  wwwssdd  ',
    '  wwsLsdd  ',
    ' wwwkkssdd ',
    'wwwwkksssdd',
  ], [
    '     y     ',
    '    cCC    ',
    '   cccCC   ',
    '  cccccCC  ',
    '   wLLLw   ',
    '   LLLLL   ',
    '  kkkkkkk  ',
    '   wwssd   ',
    '   wLssd   ',
    '   ccCCC   ',
    '  wwwssdd  ',
    '  wwsLsdd  ',
    ' wwwkkssdd ',
    'wwwwkksssdd',
  ]] },
  // Awards fly around the planet instead of standing on it, so they may be bigger.
  cup: { title: ['Кубок', 'Cup'], frames: [[
    '  wyyyyyyyl  ',
    'yyywyyyyylyyl',
    'y  wyyyyyl  l',
    'y  wyyyyyl  l',
    'yy wyyyyyl ll',
    ' yyyyyyyylll ',
    '   yyyyyll   ',
    '    yyyll    ',
    '     yll     ',
    '      l      ',
    '     yll     ',
    '   ccccCCC   ',
    '   cccCCCC   ',
  ]] },
  medal: { title: ['Медаль', 'Medal'], frames: [[
    'ccc     CCC',
    ' ccc   CCC ',
    ' cccc CCCC ',
    '  cccCCCC  ',
    '   ccCCC   ',
    '   yyyyl   ',
    '  ywyyyyl  ',
    ' ywyylyyyl ',
    ' yyylllyyl ',
    ' yyyylyyll ',
    '  yyyyyll  ',
    '   yylll   ',
  ]] },
  star: { title: ['Звезда', 'Star'], frames: [[
    '      w      ',
    '     wcc     ',
    '     ccc     ',
    '    wcccC    ',
    'wcccccccccccC',
    ' ccccccccccC ',
    '  ccccccccC  ',
    '   ccccccC   ',
    '  ccccccccC  ',
    '  ccccCcccC  ',
    ' cccC   ccCC ',
    ' cC       CC ',
  ]] },
  diploma: { title: ['Диплом', 'Diploma'], frames: [[
    '      c      ',
    '    ccccc    ',
    '  ccccccccc  ',
    'ccccccccccccC',
    '  cccccccCC y',
    '  CCcccCCC  y',
    '  ccCCCCCC  y',
    '  cccccCCC  y',
    '  ccccCCCC yy',
    '    ccCC   yl',
  ]] },
  rocket: { title: ['Ракета', 'Rocket'], frames: [[
    '     c     ',
    '    ccC    ',
    '    wws    ',
    '   wwwss   ',
    '   wkkss   ',
    '   wkkss   ',
    '   wwwss   ',
    '  cwwwssC  ',
    ' ccwwwssCC ',
    ' cc wss CC ',
    '    LLL    ',
    '     L     ',
    '           ',
  ], [
    '     c     ',
    '    ccC    ',
    '    wws    ',
    '   wwwss   ',
    '   wkkss   ',
    '   wkkss   ',
    '   wwwss   ',
    '  cwwwssC  ',
    ' ccwwwssCC ',
    ' cc wss CC ',
    '    LLL    ',
    '    yLy    ',
    '     y     ',
  ]] },
} as const satisfies Record<string, Sprite>;
export type SpriteName = keyof typeof SPRITES;
export function spriteTitle(name: SpriteName): string {
  const [ru, en] = (SPRITES[name] as Sprite).title;
  return t(ru, en);
}

/** How the building of a goal looks, by its stage. */
export const GOAL_SPRITES = ['goal0', 'goal1', 'goal2', 'goal3', 'goal4'] as const satisfies readonly SpriteName[];

/** What a breakthrough can turn into. */
export const LANDMARKS: readonly SpriteName[] = ['mountain', 'observatory', 'tower', 'lighthouse', 'tree', 'arch', 'obelisk', 'windmill'];
const BREAKTHROUGH = depthLabels().length;

/** Every deed ranks the landmarks its own way, so one more kind changes few of the buildings that already stand. */
export function landmarkOf({ id, gain }: Deed): SpriteName | null {
  if (gain.depth < BREAKTHROUGH) return null;
  const rank = (name: SpriteName): number => noise(hashText(id), hashText(name));
  return LANDMARKS.reduce((best, name) => (rank(name) > rank(best) ? name : best));
}
export function landmarkLabel(deed: Deed): string | null {
  const name = landmarkOf(deed);
  return name && t(`${spriteTitle(name)}: след прорыва`, `${spriteTitle(name)}: left by a breakthrough`);
}

/** Size with the outline, in pixels of the canvas. */
export function spriteSize(name: SpriteName): { readonly width: number; readonly height: number } {
  const rows: readonly string[] = SPRITES[name].frames[0];
  return { width: rows[0]!.length + 2, height: rows.length + 2 };
}

export interface SpriteLook {
  readonly rgb: RGB;
  /** 1 in full light, less on the night side. */
  readonly light: number;
  /** 0 clear, 1 covered. */
  readonly fog: number;
  readonly time: number;
  /** Half the width that may be painted in a row of the canvas, around `cx`. Lets the edge of the planet cut the sprite. */
  readonly clip?: { readonly cx: number; readonly halfAt: (y: number) => number };
}
/** A horizontal line of one colour, measured from the middle of the ground row. */
interface Run { readonly color: string; readonly x: number; readonly y: number; readonly length: number }

const prepared = new Map<string, readonly Run[]>();
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = (rgb: RGB): string => `rgb(${rgb.map((c) => Math.round(clamp(c, 0, 255))).join()})`;

function toneOf(char: string, rgb: RGB, light: number, fog: number): string {
  const own: RGB = char === 'c' ? mix(rgb, [255, 255, 255], 0.3) : char === 'C' ? mix(rgb, OUTLINE, 0.3)
    : char === '#' ? OUTLINE : mix(MATERIALS[char]!, rgb, GLOWING.includes(char) ? 0 : TINT);
  // Lamps shine through the night, and through the fog a little.
  if (GLOWING.includes(char)) return css(mix(own, FOG, fog * FOG_DIM * 0.6));
  return css(mix(own, FOG, fog * FOG_DIM).map((c) => c * light) as unknown as RGB);
}

function prepare(rows: readonly string[], rgb: RGB, light: number, fog: number): Run[] {
  const [width, height] = [rows[0]!.length, rows.length];
  const inside = (x: number, y: number): string => rows[y]?.[x] ?? ' ';
  const charAt = (x: number, y: number): string => {
    const own = inside(x, y);
    if (own !== ' ') return own;
    return [inside(x - 1, y), inside(x + 1, y), inside(x, y - 1), inside(x, y + 1)].some((c) => c !== ' ') ? '#' : ' ';
  };
  const runs: Run[] = [];
  for (let y = -1; y <= height; y += 1) {
    for (let x = -1; x <= width;) {
      const char = charAt(x, y);
      let length = 1;
      while (x + length <= width && charAt(x + length, y) === char) length += 1;
      if (char !== ' ') runs.push({ color: toneOf(char, rgb, light, fog), x: x - Math.floor(width / 2), y: y - height + 1, length });
      x += length;
    }
  }
  return runs.sort((a, b) => a.color.localeCompare(b.color));
}

const step = (value: number): number => Math.round(clamp(value, 0, 1) * TONE_STEPS) / TONE_STEPS;

/** Paints any sprite of the registry with the middle of its ground row at `x`, `y`. */
export function paintSprite(pen: CanvasRenderingContext2D, name: SpriteName, x: number, y: number, look: SpriteLook): void {
  const { frames } = SPRITES[name] as Sprite;
  const frame = Math.floor(look.time / FRAME_S) % frames.length;
  const [light, fog] = [step(look.light), step(look.fog)];
  const key = [name, frame, look.rgb.join(), light, fog].join('|');
  const runs = prepared.get(key) ?? prepare(frames[frame]!, look.rgb, light, fog);
  prepared.set(key, runs);
  let color = '';
  for (const run of runs) {
    const row = y + run.y;
    const half = look.clip ? look.clip.halfAt(row) : Infinity;
    const center = look.clip?.cx ?? x;
    const from = Math.max(x + run.x, Math.ceil(center - half));
    const to = Math.min(x + run.x + run.length - 1, Math.floor(center + half));
    if (to < from) continue;
    if (run.color !== color) { color = run.color; pen.fillStyle = color; }
    pen.fillRect(from, row, to - from + 1, 1);
  }
}
