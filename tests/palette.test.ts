import { afterEach, expect, test } from 'vitest';
import { MAX_SKILLS } from '../src/core/skills';
import { THEMES, colorAt, setTheme, theme, themeId, themeNames } from '../src/ui/palette';

afterEach(() => setTheme('plum'));
const luminance = (hex: string): number => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i]!, 0);
const contrast = (a: string, b: string): number => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m) as [number, number]; return (x + 0.05) / (y + 0.05); };

test('every theme has a name and a colour for every skill', () => {
  expect(themeNames().map(([id]) => id).sort()).toEqual(Object.keys(THEMES).sort());
  Object.values(THEMES).forEach(({ skills }) => expect(new Set(skills).size).toBe(MAX_SKILLS));
});

test.each(Object.entries(THEMES))('%s can be read', (_id, { bg, panel, ink, ink2, alarm, skills }) => {
  for (const back of [bg, panel]) { expect(contrast(ink, back)).toBeGreaterThan(7); expect(contrast(ink2, back)).toBeGreaterThan(4.5); }
  expect(contrast(alarm, panel)).toBeGreaterThan(4.5);
  skills.forEach((color) => expect(contrast(color, panel)).toBeGreaterThan(3));
});

test('colours follow the chosen theme, and an unknown one falls back', () => {
  setTheme('space');
  expect([themeId(), colorAt(0), colorAt(MAX_SKILLS)]).toEqual(['space', THEMES.space.skills[0], THEMES.space.skills[0]]);
  setTheme('constructor');
  expect(theme()).toBe(THEMES.plum);
});
