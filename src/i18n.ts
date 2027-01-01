export type Language = 'en' | 'ru';
/** `auto` follows the language of Obsidian. */
export type LanguageChoice = Language | 'auto';

let current: Language = 'en';

export const setLanguage = (language: Language): void => { current = language; };
export const language = (): Language => current;
export const locale = (): string => (current === 'ru' ? 'ru-RU' : 'en-US');
/** Everyone who does not read Russian gets English. */
export const languageFrom = (choice: LanguageChoice, obsidian: string): Language => (choice === 'auto' ? (obsidian === 'ru' ? 'ru' : 'en') : choice);

export const quoted = (text: string): string => (current === 'ru' ? `«${text}»` : `“${text}”`);

/** Both texts stand side by side in the code, so neither can be forgotten when the other one changes. Call it when drawing, not when the file loads. */
export const t = <T>(ru: T, en: T): T => (current === 'ru' ? ru : en);
