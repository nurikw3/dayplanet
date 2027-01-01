import type { Gain } from './types';

const MIN_STEM = 3;
const MIN_ROOT = 5;
/** Noun and adjective endings only: deeds are named with nouns, and verb endings would eat words like «материал». */
const ENDINGS = [
  'иями', 'ями', 'ами', 'ого', 'его', 'ому', 'ему', 'ыми', 'ими', 'иях', 'ией', 'ием', 'иям',
  'ый', 'ий', 'ой', 'ая', 'яя', 'ое', 'ее', 'ые', 'ие', 'ых', 'их', 'ую', 'юю', 'ым', 'им', 'ях', 'ах', 'ию', 'ия', 'ии', 'ью',
  'ов', 'ев', 'ей', 'ом', 'ем', 'ам', 'ям', 'ы', 'и', 'а', 'я', 'о', 'е', 'у', 'ю', 'ь', 'й',
];
/** What kind of deed it was, not what it was about: two lectures are not similar for being lectures. */
const FORMS = /^(задач|лекци|стат(ья|ьи|ью|ье|ей|ьям|ьях|ьями)$|глав[аыуе]?$|книг|урок|курс|видео|тренировк|тренировок|занят|разбор|разобр|практик|проект|упражнен|част[ьи]$|тем[аыуе]?$|дел[аоу]?$|работ|начал|закончил|сделал|решил|решен|прочита|чита|попробова|получил|посмотрел|изуч|написа|писа|перв|втор|трет|нов(ый|ая|ое|ые|ого|ой|ую|ых)$|одн|дв[аеу]|три$|четыр|пят|час|минут|день$|дня$|дней$|недел|сегодня|вчера|завтра|утр|вечер|раз(а|ы)?$|врем)/;
/** The same for English. */
const FORMS_EN = /^(task|problem|lecture|paper|article|chapter|book|lesson|course|video|workout|training|session|review|practice|project|exercise|part|topic|work|start|finish|done|did|made|make|solv|read|tried|got|watch|learn|stud|wrote|writ|first|second|third|new|one|two|three|four|five|hour|minute|day|week|today|yesterday|tomorrow|morning|evening|time)(s|ed|ing|y|ies)?$/;
const STOP = new Set(('без более больше был была были было быть вот все всё весь всю где даже для его ему если есть еще ещё или именно как какой когда который ли мне мой моя '
  + 'много можно надо над наконец нас нет них ничего но она они оно опять очень под после потом почти при про просто пока руками сам себя свой свои снова сразу так такой там теперь тоже '
  + 'только том тот тут уже чем через что чтобы чуть эта эти это этот the and for with from a an of to in on at by my me it its is was were be been have has had but or not no so just more less very some any all again still about after before into out up down over then than that this these those when what how own').split(' '));

const englishStem = (word: string): string => {
  const bare = word.replace(/(?:ies|ing|ed|es|s)$/, '');
  return bare.length >= MIN_STEM ? bare : word;
};

function stem(word: string): string {
  if (/^[a-z]/.test(word)) return englishStem(word);
  const ending = ENDINGS.find((e) => word.endsWith(e) && word.length - e.length >= MIN_STEM) ?? '';
  const bare = word.slice(0, word.length - ending.length).replace(/ь$/, '');
  // «пробежка» and «пробежек»: the vowel before «к» comes and goes.
  const root = bare.replace(/[оеё]?к$/, '');
  return root.length >= MIN_ROOT ? root : bare;
}

const stemsIn = (text: string): Set<string> => new Set(
  (text.toLowerCase().match(/[\p{L}\d]+/gu) ?? [])
    .filter((w) => w.length >= MIN_STEM && !/^\d+$/.test(w) && !STOP.has(w) && !FORMS.test(w) && !FORMS_EN.test(w))
    .map((w) => stem(w.replaceAll('ё', 'е'))));

export interface DeedStems { readonly what: ReadonlySet<string>; readonly all: ReadonlySet<string> }

export const stemsOf = ({ what, quote }: Pick<Gain, 'what' | 'quote'>): DeedStems => ({ what: stemsIn(what), all: stemsIn(`${what} ${quote}`) });

/**
 * Whether two deeds were about the same thing. Both names must share a word, and either that is all one
 * of them says, or another word confirms it. Misses are fine here, a false pair is not.
 */
export function isSimilar(a: DeedStems, b: DeedStems): boolean {
  const topic = [...a.what].filter((s) => b.what.has(s));
  if (!topic.length) return false;
  if (topic.length === Math.min(a.what.size, b.what.size)) return true;
  const shared = new Set([...topic, ...[...a.what].filter((s) => b.all.has(s)), ...[...b.what].filter((s) => a.all.has(s))]);
  return shared.size >= 2;
}
