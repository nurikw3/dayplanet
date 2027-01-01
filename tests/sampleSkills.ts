import type { Skill } from '../src/core/types';

/** The skills that the notes in the tests are tagged with. */
export const DEFAULT_SKILLS: readonly Skill[] = [
  { id: 'ml', name: 'ML', hint: 'машинное обучение: статьи, обучение моделей, Kaggle' },
  { id: 'algo', name: 'Алгоритмы', hint: 'олимпиадные задачи, Codeforces, контесты' },
  { id: 'dev', name: 'Разработка', hint: 'проекты, код, релизы' },
  { id: 'mind', name: 'Разум и люди', hint: 'чтение, языки, общение' },
  { id: 'body', name: 'Тело', hint: 'спорт, прогулки, сон' },
];
