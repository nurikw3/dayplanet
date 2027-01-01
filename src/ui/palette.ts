/** Slot order is fixed: colour follows the skill's position in settings. Checked for colour blindness on the plum background. */
export const PALETTE = ['#E0604C', '#4C8FD9', '#B8911F', '#A874D1', '#3F9E5A', '#D45C94', '#7F9A1F', '#7C83E0'] as const;
export const colorAt = (index: number): string => PALETTE[index % PALETTE.length] ?? PALETTE[0];
