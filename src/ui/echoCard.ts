import { agoText, monthsAgoText } from '../core/ago';
import { formatDay } from '../core/dates';
import type { Deed } from '../core/deeds';
import { findEcho, type Echo } from '../core/echo';
import type { LifeState } from '../core/types';
import { depthLabels } from '../core/xp';
import { GlobeCache, type DashContext } from './context';
import { el, plural } from './dom';
import { echoStamp } from './echoStamp';
import { quoted, t } from '../i18n';

/** A name of a deed inside a sentence. Abbreviations and names in Latin keep their capitals. */
const inline = (what: string): string => what.trim().replace(/[.!…]+$/, '').replace(/^[А-ЯЁ](?=[а-яё])/, (c) => c.toLowerCase());
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** «практика ×2, фокус»: only the marks, because a lower one does not prove that it became easier. */
function marks(deeds: readonly Deed[]): string {
  return depthLabels()
    .map((name, i) => ({ name, count: deeds.filter((d) => d.gain.depth === i + 1).length }))
    .filter((m) => m.count > 0)
    .map(({ name, count }) => (count > 1 ? `${name} ×${count}` : name)).join(', ');
}

function sinceText({ kind, deed, later }: Echo, level: number): string {
  const [latest] = later;
  if (!latest) return t(`Сейчас здесь уровень ${level}.`, `This skill is now at level ${level}.`);
  if (kind === 'deeper') return t(`Похожих дел потом ${later.length}: ${marks(later)}. Последнее: ${inline(latest.gain.what)}.`, `${later.length} similar ${later.length === 1 ? 'deed' : 'deeds'} since: ${marks(later)}. The latest: ${inline(latest.gain.what)}.`);
  if (later.length === 1) return t(`С тех пор ещё одно дело: ${inline(latest.gain.what)}.`, `One more since then: ${inline(latest.gain.what)}.`);
  const best = later.reduce((a, b) => (b.gain.depth > a.gain.depth ? b : a));
  const example = best.gain.depth > deed.gain.depth ? t(`самое глубокое: ${inline(best.gain.what)}`, `the deepest: ${inline(best.gain.what)}`) : t(`последнее: ${inline(latest.gain.what)}`, `the latest: ${inline(latest.gain.what)}`);
  return t(`С тех пор ${later.length} ${plural(later.length, 'дело', 'дела', 'дел')}, ${example}.`, `${later.length} deeds since then, ${example}.`);
}

const whenText = ({ months, deed }: Echo, today: string): string => (months ? monthsAgoText(months) : agoText(deed.date, today));

/** The letter in one line, for a view where it is opened on demand. */
export function echoLine({ state }: DashContext): string | null {
  const echo = echoFor(state);
  return echo && `${whenText(echo, state.today)}, ${inline(echo.deed.gain.what)}`;
}

export function echoText(echo: Echo, now: { readonly name: string; readonly level: number }, today: string): { then: string; since: string } {
  const when = whenText(echo, today);
  const topic = quoted(now.name);
  const then = {
    first: t(`${capital(when)} это было первое дело в дневнике по теме ${topic}.`, `${capital(when)} this was the first deed in your diary about ${topic}.`),
    deeper: t(`${capital(when)} это далось через силу, тема ${topic}.`, `${capital(when)} this was a hard push, about ${topic}.`),
    anniversary: t(`${echo.isExact ? `Ровно ${when}` : capital(when)}, тема ${topic}.`, `${echo.isExact ? `Exactly ${when}` : capital(when)}, about ${topic}.`),
  }[echo.kind];
  return { then, since: sinceText(echo, now.level) };
}

/** Cards are rebuilt on every click, the past is not. */
const found = new WeakMap<LifeState, Echo | null>();
const globes = new GlobeCache();

function echoFor(state: LifeState): Echo | null {
  const known = found.get(state);
  if (known !== undefined) return known;
  // A note with last year's date in the title would pose as a memory.
  const wrong = new Set(state.misdated.map((m) => m.date));
  const echo = findEcho(state.reviews.filter((r) => !wrong.has(r.date)), state.skills, state.today);
  found.set(state, echo);
  return echo;
}

/** A letter from the past: one old deed in the user's own words. Null when there is nothing honest to show. */
export function echoCard(ctx: DashContext): HTMLElement | null {
  const echo = echoFor(ctx.state);
  const skill = ctx.skills.find((s) => s.id === echo?.deed.gain.skill);
  if (!echo || !skill) return null;
  const { date, gain, id } = echo.deed;
  const { then, since } = echoText(echo, skill, ctx.state.today);
  const day = `${formatDay(date)} ${date.slice(0, 4)}`;
  return el('section', { class: 'lx-card lx-echo', style: `--skill:${skill.color}` }, el('div', { class: 'lx-echo-sheet' },
    el('header', { class: 'lx-echo-head' }, el('h3', {}, t('Привет из прошлого', 'Hello from the past')), el('p', { class: 'lx-echo-then' }, then)),
    el('div', { class: 'lx-echo-post' },
      echoStamp(globes.at(ctx, date).globe, id, skill.color, t(`Твоя планета, ${day}`, `Your planet, ${day}`)),
      el('span', { class: 'lx-echo-day' }, day)),
    el('div', { class: 'lx-echo-letter' },
      el('q', { class: 'lx-echo-quote' }, gain.quote.trim()),
      el('p', { class: 'lx-echo-since' }, since),
      el('button', { type: 'button', class: 'lx-link', 'data-key': 'echo-open', onclick: () => ctx.openDay(date, gain.quote) }, t('К записи', 'Open entry')))));
}
