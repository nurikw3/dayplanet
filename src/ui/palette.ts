import type { RGB } from './hero/scene';
import { t } from '../i18n';

export type ThemeId = 'plum' | 'graphite' | 'forest' | 'space' | 'sunset' | 'paper';

export interface Theme {
  readonly isLight?: boolean;
  readonly bg: string; readonly panel: string; readonly ink: string; readonly ink2: string; readonly line: string; readonly mute: string;
  /** Small stars and unlit marks, from the faintest to the brightest. */
  readonly dim: string; readonly haze: string; readonly mid: string;
  readonly shade: string;
  /** Progress and the «Обновить» button, and the same button at rest. */
  readonly heat: string; readonly rest: string; readonly alarm: string;
  readonly deep: RGB; readonly shallow: RGB; readonly cloud: RGB;
  /** Slot order is fixed: colour follows the skill's position in settings. Neighbours are told apart by colour-blind eyes too. */
  readonly skills: readonly string[];
}

const CREAM: RGB = [240, 230, 205];
export const THEMES: Readonly<Record<ThemeId, Theme>> = {
  plum: {
    bg: '#241D2B', panel: '#2D2536', ink: '#F0E6CD', ink2: '#B3A6B5', line: '#453A50', mute: '#6F6179',
    dim: '#4A4054', haze: '#5A4C68', mid: '#8C7F96', shade: '#1A1520', heat: '#8FCB62', rest: '#3C4437', alarm: '#FF8F7A',
    deep: [38, 46, 92], shallow: [58, 84, 140], cloud: CREAM,
    skills: ['#E57F39', '#40A4F5', '#1A9063', '#8264C8', '#CE5D8A', '#11B0C8', '#C34F4B', '#71B259'],
  },
  graphite: {
    bg: '#1C1D1F', panel: '#27292C', ink: '#ECEAE4', ink2: '#A9ABAF', line: '#3D4045', mute: '#6B6F76',
    dim: '#45484D', haze: '#55595F', mid: '#868A91', shade: '#141517', heat: '#7CC48D', rest: '#33423A', alarm: '#FF8F7A',
    deep: [30, 50, 76], shallow: [52, 92, 128], cloud: CREAM,
    skills: ['#E08341', '#2780C1', '#3E8D5E', '#A58AEB', '#C75C94', '#19B2C0', '#B45D55', '#71B161'],
  },
  forest: {
    bg: '#14201C', panel: '#1D2C27', ink: '#EFE7D0', ink2: '#A4B5A9', line: '#33483F', mute: '#5F786C',
    dim: '#395045', haze: '#48604F', mid: '#7F978A', shade: '#0D1613', heat: '#A6CF5B', rest: '#34462A', alarm: '#FF9A7A',
    deep: [20, 58, 70], shallow: [38, 104, 112], cloud: CREAM,
    skills: ['#DF843E', '#1583BD', '#4B8B5A', '#A58BEB', '#CA618A', '#00B2C1', '#AE615D', '#69A969'],
  },
  space: {
    bg: '#0D1424', panel: '#162038', ink: '#E8EEF8', ink2: '#9BAAC6', line: '#2B3B5E', mute: '#5A6C93',
    dim: '#2F4064', haze: '#44567E', mid: '#7F92B8', shade: '#070C17', heat: '#5FD0A0', rest: '#1F4440', alarm: '#FF8A85',
    deep: [24, 52, 118], shallow: [40, 92, 176], cloud: CREAM,
    skills: ['#F17526', '#2499FD', '#3BB780', '#895BD5', '#D9508D', '#00B1CE', '#E07B88', '#41A22A'],
  },
  sunset: {
    bg: '#251918', panel: '#33231F', ink: '#F8E7D0', ink2: '#C6A897', line: '#543C34', mute: '#87675C',
    dim: '#5A4139', haze: '#6B4F47', mid: '#A5857A', shade: '#180F0E', heat: '#E9B04A', rest: '#4C3A26', alarm: '#FF8C78',
    deep: [40, 52, 88], shallow: [74, 98, 138], cloud: CREAM,
    skills: ['#E38132', '#4082B9', '#2D8F5D', '#AD86EC', '#CE5D8A', '#28B0C4', '#B55F59', '#77AB63'],
  },
  paper: {
    isLight: true, bg: '#F2E9D6', panel: '#FBF6EA', ink: '#2C2533', ink2: '#665B6B', line: '#D9CCB4', mute: '#A39686',
    dim: '#D3C6AF', haze: '#C6B8A0', mid: '#B3A591', shade: '#DFD3BC', heat: '#3F8A46', rest: '#BFD0AE', alarm: '#B83A26',
    deep: [52, 92, 150], shallow: [98, 150, 196], cloud: [255, 255, 255],
    skills: ['#D7681D', '#3C86DB', '#409960', '#6744AC', '#B74176', '#059AB2', '#BF6971', '#396C2C'],
  },
};
export const DEFAULT_THEME: ThemeId = 'plum';
export const isTheme = (id: unknown): id is ThemeId => typeof id === 'string' && Object.hasOwn(THEMES, id);
export const themeNames = (): readonly (readonly [ThemeId, string])[] => [
  ['plum', t('Слива', 'Plum')],
  ['graphite', t('Графит', 'Graphite')],
  ['forest', t('Лес', 'Forest')],
  ['space', t('Космос', 'Space')],
  ['sunset', t('Закат', 'Sunset')],
  ['paper', t('Бумага', 'Paper')],
];

let current: ThemeId = DEFAULT_THEME;
/** Like the language, one theme is on everywhere. Ask for it when drawing, not when the file loads. */
export const setTheme = (id: unknown): void => { current = isTheme(id) ? id : DEFAULT_THEME; };
export const themeId = (): ThemeId => current;
export const theme = (): Theme => THEMES[current];
export const colorAt = (index: number): string => theme().skills[index % theme().skills.length]!;

/** Gives the styles of a window the colours of the theme. */
export function paintRoot(root: HTMLElement): void {
  const { isLight, bg, panel, ink, ink2, line, mute, shade, heat, rest, alarm } = theme();
  const colors = { '--bg': bg, '--panel': panel, '--ink': ink, '--ink-2': ink2, '--line': line, '--mute': mute, '--shade': shade, '--heat': heat, '--rest': rest, '--alarm': alarm, '--accent': ink, '--on-accent': bg };
  Object.entries(colors).forEach(([name, value]) => root.style.setProperty(name, value));
  root.style.colorScheme = isLight ? 'light' : 'dark';
}
