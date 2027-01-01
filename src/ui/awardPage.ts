import { AWARD_KINDS, ON_ORBIT, allAwards, flyingAwards, nextOrbit, type Award, type AwardInput, type AwardKind } from '../core/awards';
import { whenText } from '../core/dates';
import type { OwnAward } from '../core/types';
import type { DashContext, GlobeCache } from './context';
import { el, present } from './dom';
import { theme } from './palette';
import { goalKey } from './goalPanel';
import type { AwardPoint } from './hero/awardRing';
import { clamp, type RGB } from './hero/scene';
import { toRgb } from './hero/globe';
import { paintSprite, spriteTitle, type SpriteName } from './hero/sprites';
import { NARROW } from './hero/planetScene';
import { Stage } from './hero/stage';
import { t } from '../i18n';

export interface AwardActions {
  add(input: AwardInput): Promise<string>;
  remove(award: OwnAward): Promise<void>;
  /** Which awards fly around the planet. */
  choose(ids: readonly string[]): void;
  openFile(): void;
}

const [TILE_WIDTH, TILE_HEIGHT] = [17, 16];
/** Names fade out on the way behind the planet. In a narrow window only the nearest ones have room. */
const FADE = [-0.45, 0.1] as const;
const FADE_NARROW = [0.4, 0.75] as const;
const NAME_GAP = 6;

function picture(sprite: SpriteName, rgb: RGB): HTMLCanvasElement {
  const canvas = el('canvas', { width: TILE_WIDTH, height: TILE_HEIGHT, 'aria-hidden': 'true' });
  const pen = canvas.getContext('2d');
  if (pen) paintSprite(pen, sprite, Math.floor(TILE_WIDTH / 2), TILE_HEIGHT - 2, { rgb, light: 1, fog: 0, time: 1.4 });
  return canvas;
}

/** Awards around the planet, and a shelf with all of them by year. */
export class AwardPage {
  private readonly names = el('div', { class: 'lx-award-names' });
  private readonly answer = el('div', { class: 'lx-award-answer' });
  private readonly stage = new Stage('awards', { onPick: () => this.choose(null), onHover: () => undefined, onAwards: (points) => this.follow(points) });
  private readonly sky = el('div', { class: 'lx-award-sky' }, this.stage.canvas, this.names, this.answer);
  private readonly opener = el('button', { type: 'button', class: 'lx-link', 'data-key': 'award-new', onclick: () => this.toggleForm() }, t('Добавить', 'Add'));
  private readonly file = el('button', { type: 'button', class: 'lx-link', 'data-key': 'award-file', onclick: () => this.ctx.actions.awards.openFile() }, t('Открыть файл', 'Open file'));
  private readonly text = el('input', { type: 'text', 'aria-label': t('Достижение', 'Award'), 'data-key': 'award-text', placeholder: t('Kaggle Competitions Expert', 'First place at a hackathon'), enterkeyhint: 'done' });
  private readonly skill = el('select', { 'aria-label': t('Навык', 'Skill'), 'data-key': 'award-skill' });
  private readonly when = el('input', { type: 'month', 'aria-label': t('Когда', 'When'), 'data-key': 'award-when' });
  private readonly url = el('input', { type: 'text', inputmode: 'url', 'aria-label': t('Ссылка', 'Link'), 'data-key': 'award-url', placeholder: t('ссылка, если есть', 'link, if any') });
  private readonly kinds = el('div', { class: 'lx-award-kinds', role: 'group', 'aria-label': t('Вид', 'Kind') });
  private readonly note = el('p', { class: 'lx-note', role: 'status' });
  private readonly form = el('form', { class: 'lx-quest-form lx-award-form', onsubmit: (e: Event) => { e.preventDefault(); void this.add(); } },
    this.text, this.skill, this.when, this.url, this.kinds, el('button', { type: 'submit', class: 'lx-small is-solid', 'data-key': 'award-add' }, t('Добавить', 'Add')), this.note);
  private readonly shelf = el('div', { class: 'lx-trophies' });
  readonly root = el('section', { class: 'lx-awards' },
    el('header', { class: 'lx-award-head' }, el('h3', {}, t('Достижения', 'Awards')), el('div', { class: 'lx-goals-links' }, this.opener, this.file)),
    this.form, this.sky, this.shelf);
  private awards: readonly Award[] = [];
  private chosen: string | null = null;
  private kind: AwardKind = 'cup';
  private isAdding = false;
  private skillKey = '';

  constructor(private ctx: DashContext, private readonly globes: GlobeCache) {
    this.stage.listenOn(this.sky);
    const hold = (isHeld: boolean) => (): void => this.stage.holdAwards(isHeld);
    this.names.addEventListener('pointerover', hold(true));
    this.names.addEventListener('pointerout', hold(false));
    this.names.addEventListener('focusin', hold(true));
    this.names.addEventListener('focusout', hold(false));
  }

  render(ctx: DashContext): void {
    this.ctx = ctx;
    const { state } = ctx;
    this.awards = allAwards(state.awards, state.goals);
    if (!this.awards.some((a) => a.id === this.chosen)) this.chosen = null;
    this.updateForm();
    const flying = this.flying();
    const { globe, skills } = this.globes.at(ctx);
    this.stage.setGlobes([{ globe, skills }]);
    this.names.replaceChildren(...flying.map((a) => el('button', {
      type: 'button', class: 'lx-award-name', 'data-key': `award-name-${a.id}`, 'data-award': a.id, 'aria-pressed': String(a.id === this.chosen), onclick: () => this.choose(a.id),
    }, el('span', {}, a.name))));
    this.answer.replaceChildren(...present(this.card()));
    this.shelf.replaceChildren(...this.years());
    this.stage.setAwards(flying.map((a) => ({ id: a.id, sprite: a.sprite, color: this.colorOf(a) })), this.chosen);
  }

  setTyping(isTyping: boolean): void { this.stage.setTyping(isTyping); }
  destroy(): void { this.stage.destroy(); }

  private flying(): Award[] { return flyingAwards(this.awards, this.ctx.state.orbit); }
  private colorOf(award: Award): string { return this.ctx.skills.find((s) => s.id === award.skill)?.color ?? theme().ink; }

  /** Names are ordinary text over the picture: they stay sharp, can be clicked and read aloud. */
  private follow(points: readonly AwardPoint[]): void {
    const [gone, clear] = this.sky.clientWidth < NARROW ? FADE_NARROW : FADE;
    for (const { id, x, y, depth, half } of points) {
      const name = this.names.querySelector<HTMLElement>(`[data-award="${CSS.escape(id)}"]`);
      if (!name) continue;
      const seen = clamp((depth - gone) / (clear - gone), 0, 1);
      name.style.transform = `translate(-50%, 0) translate(${Math.round(x)}px, ${Math.round(y - half)}px)`;
      name.style.paddingTop = `${Math.round(half * 2 + NAME_GAP)}px`;
      name.style.opacity = String(seen);
      name.style.zIndex = String(Math.round((depth + 1) * 50));
      // Behind the planet there is nothing to click, but the keyboard still gets there.
      name.style.pointerEvents = seen < 0.3 ? 'none' : '';
    }
  }

  private choose(id: string | null, focus?: string): void {
    this.chosen = id === this.chosen ? null : id;
    this.ctx.set({});
    if (focus) this.root.querySelector<HTMLElement>(`[data-key="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
  }

  private card(): HTMLElement | null {
    const award = this.awards.find((a) => a.id === this.chosen);
    if (!award) return null;
    const { own, goal } = award;
    const { actions, state } = this.ctx;
    const isFlying = this.flying().includes(award);
    const skill = this.ctx.skills.find((s) => s.id === award.skill);
    const toGoal = (): void => this.ctx.reader.closest('.lx')?.querySelector<HTMLElement>(`[data-key="${CSS.escape(goalKey(goal!.id))}"]`)?.focus();
    return el('article', { class: 'lx-deed', 'aria-live': 'polite', style: `--skill:${this.colorOf(award)}` },
      el('button', { type: 'button', class: 'lx-close', 'data-key': 'award-close', 'aria-label': t('Закрыть', 'Close'), onclick: () => this.choose(null) }, '×'),
      el('p', { class: 'lx-deed-what' }, award.name),
      goal && el('p', { class: 'lx-deed-meta' }, t(`За цель: ${goal.text}`, `For the goal: ${goal.text}`)),
      el('p', { class: 'lx-deed-meta' }, [skill?.name, award.when && whenText(award.when)].filter(Boolean).join(' · ')),
      el('div', { class: 'lx-deed-foot' },
        award.url && el('a', { class: 'lx-link', href: award.url, target: '_blank', rel: 'noopener noreferrer', 'data-key': 'award-link' }, t('Открыть ссылку', 'Open link')),
        goal && el('button', { type: 'button', class: 'lx-link', 'data-key': 'award-goal', onclick: toGoal }, t('К цели', 'Go to goal')),
        this.awards.length > ON_ORBIT && el('button', { type: 'button', class: 'lx-link', 'data-key': 'award-orbit', onclick: () => actions.awards.choose(nextOrbit(this.awards, state.orbit, award.id)) },
          isFlying ? t('Убрать с орбиты', 'Take off the orbit') : t('На орбиту', 'Put on the orbit')),
        own && el('button', { type: 'button', class: 'lx-link', 'data-key': 'award-remove', onclick: () => void this.attempt(() => actions.awards.remove(own)) }, t('Удалить', 'Delete'))));
  }

  private years(): HTMLElement[] {
    const years = [...new Set(this.awards.map((a) => a.when?.slice(0, 4) ?? ''))];
    return years.map((year) => el('section', { class: 'lx-trophies-year' }, el('h4', {}, year || t('Без даты', 'No date')),
      el('div', { class: 'lx-trophies-row' }, ...this.awards.filter((a) => (a.when?.slice(0, 4) ?? '') === year).map((a) =>
        el('button', { type: 'button', class: 'lx-trophies-item', 'data-key': `award-shelf-${a.id}`, 'aria-pressed': String(a.id === this.chosen), title: spriteTitle(a.sprite), onclick: () => this.show(a.id) },
          picture(a.sprite, toRgb(this.colorOf(a))), el('span', {}, a.name))))));
  }

  /** The answer is in the sky, which may be above the screen. */
  private show(id: string): void {
    this.choose(id);
    if (this.chosen) this.sky.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }

  private updateForm(): void {
    const { skills, today } = this.ctx.state;
    const key = skills.map((s) => `${s.id}${s.name}`).join();
    if (key !== this.skillKey) {
      const kept = this.skill.value;
      this.skillKey = key;
      this.skill.replaceChildren(...skills.map((s) => el('option', { value: s.id }, s.name)), el('option', { value: '' }, t('без навыка', 'no skill')));
      if (skills.some((s) => s.id === kept)) this.skill.value = kept;
    }
    const isEmpty = this.awards.length === 0;
    this.when.max = today.slice(0, 7);
    this.form.hidden = !isEmpty && !this.isAdding;
    this.opener.hidden = isEmpty;
    this.file.hidden = isEmpty;
    this.opener.setAttribute('aria-expanded', String(!this.form.hidden));
    const rgb = toRgb(this.ctx.skills.find((s) => s.id === this.skill.value)?.color ?? theme().ink);
    this.kinds.replaceChildren(...AWARD_KINDS.map((kind) => el('button', {
      type: 'button', 'data-key': `award-kind-${kind}`, title: spriteTitle(kind), 'aria-label': spriteTitle(kind), 'aria-pressed': String(kind === this.kind), onclick: () => { this.kind = kind; this.ctx.set({}); },
    }, picture(kind, rgb))));
    this.skill.onchange = () => this.ctx.set({});
  }

  private toggleForm(): void {
    this.isAdding = !this.isAdding;
    this.note.textContent = '';
    this.ctx.set({});
    (this.isAdding ? this.text : this.opener).focus({ preventScroll: true });
  }

  /** A new award comes to the front at once. */
  private async add(): Promise<void> {
    await this.attempt(async () => {
      const id = await this.ctx.actions.awards.add({ text: this.text.value, kind: this.kind, skill: this.skill.value || null, when: this.when.value || null, url: this.url.value || null });
      [this.text, this.when, this.url].forEach((field) => { field.value = ''; });
      this.isAdding = false;
      this.chosen = id;
      this.ctx.set({});
    });
  }

  private async attempt(action: () => Promise<void>): Promise<void> {
    try { await action(); this.note.textContent = ''; } catch (error) {
      const problem = error instanceof Error ? error.message : String(error);
      if (this.form.hidden) this.ctx.notify(problem);
      else this.note.textContent = problem;
    }
  }
}
