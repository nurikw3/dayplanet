import type { Skill } from './types';
import { t } from '../i18n';

/** Themes ship this many distinguishable colours; more skills would have to repeat them. */
export const MAX_SKILLS = 8;

/** A start for anybody. The user renames them, removes them and adds their own. */
export const defaultSkills = (): readonly Skill[] => [
  { id: 'learn', name: t('Учёба', 'Learning'), hint: t('курсы, книги, статьи, языки, практика нового', 'courses, books, papers, languages, practising something new') },
  { id: 'work', name: t('Дело', 'Craft'), hint: t('работа, проекты, код, тексты, творчество', 'work, projects, code, writing, making things') },
  { id: 'body', name: t('Тело', 'Body'), hint: t('спорт, прогулки, сон, питание, восстановление', 'sport, walks, sleep, food, recovery') },
  { id: 'mind', name: t('Разум', 'Mind'), hint: t('рефлексия, отдых, привычки, порядок в голове и дома', 'reflection, rest, habits, order at home and in the head') },
  { id: 'people', name: t('Люди', 'People'), hint: t('семья, друзья, разговоры, помощь другим', 'family, friends, conversations, helping others') },
];

/** Settings store skills one per line: `id | name | what counts`. */
export function parseSkills(text: string): Skill[] {
  const seen = new Set<string>();
  const skills: Skill[] = [];
  for (const line of text.split('\n').filter((l) => l.trim())) {
    const [id = '', name = '', hint = ''] = line.split('|').map((part) => part.trim());
    if (!/^[\p{L}\p{N}_-]+$/u.test(id)) throw new Error(t(`Некорректный тег навыка: «${id}»`, `Invalid skill tag: "${id}"`));
    if (seen.has(id)) throw new Error(t(`Тег «${id}» повторяется`, `The tag "${id}" is used twice`));
    seen.add(id);
    skills.push({ id, name: name || id, hint });
  }
  if (skills.length === 0) throw new Error(t('Нужен хотя бы один навык', 'At least one skill is needed'));
  if (skills.length > MAX_SKILLS) throw new Error(t(`Не больше ${MAX_SKILLS} навыков`, `No more than ${MAX_SKILLS} skills`));
  return skills;
}

export const formatSkills = (skills: readonly Skill[]): string =>
  skills.map((s) => `${s.id} | ${s.name} | ${s.hint}`).join('\n');

/** A skill made from its name alone: the tag is the name in small letters. */
export function withSkill(skills: readonly Skill[], rawName: string, rawHint = ''): { readonly skills: readonly Skill[]; readonly id: string } {
  const clean = (text: string): string => text.replace(/[|\s]+/g, ' ').trim();
  const name = clean(rawName);
  const id = name.toLowerCase().replace(/[^\p{L}\p{N}_]+/gu, '-').replace(/^-+|-+$/g, '');
  // Obsidian does not take a number for a tag.
  if (!/\p{L}/u.test(id)) throw new Error(t('Напиши название навыка', 'Write a name for the skill'));
  if (skills.length >= MAX_SKILLS) throw new Error(t(`Не больше ${MAX_SKILLS} навыков`, `No more than ${MAX_SKILLS} skills`));
  if (skills.some((s) => s.id === id || s.name.toLowerCase() === name.toLowerCase())) throw new Error(t(`Навык «${name}» уже есть`, `There is already a skill "${name}"`));
  return { skills: [...skills, { id, name, hint: clean(rawHint) }], id };
}
