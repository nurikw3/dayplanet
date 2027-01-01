import { language } from '../i18n';

/**
 * Comes first in every answer: a model that has named the language of the diary keeps to it. A rule in the
 * prompt alone was not enough, English entries got Russian reviews on a computer set to both languages.
 */
export const languageField = (source: string): Record<string, unknown> => (language() === 'ru' ? {} : {
  language: { type: 'string', description: `The language ${source} is written in. Every other text field is written in it.` },
});
