import { beforeEach } from 'vitest';
import { setLanguage } from '../src/i18n';

/** Most tests check the Russian texts, `english.test.ts` switches to the other language. */
// Some texts are built while the tests are still being collected.
setLanguage('ru');
beforeEach(() => setLanguage('ru'));
