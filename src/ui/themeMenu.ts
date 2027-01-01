import { el } from './dom';
import { THEMES, themeId, themeNames, type ThemeId } from './palette';
import { t } from '../i18n';

const SWATCHES = 5;
const swatches = (colors: readonly string[]): HTMLElement => el('span', { class: 'lx-swatches', 'aria-hidden': 'true' }, ...colors.map((c) => el('i', { style: `background:${c}` })));

/** Six sets of colours behind one button. It stays open after a choice, so they can be tried one by one. */
export class ThemeMenu {
  private readonly list = el('div', { class: 'lx-theme-list', role: 'group', 'aria-label': t('Цвета', 'Colours') });
  private readonly sample = el('span', { class: 'lx-theme-sample' });
  readonly root = el('details', { class: 'lx-themes', onfocusout: (e: FocusEvent) => { if (!this.root.contains(e.relatedTarget as Node | null)) this.fold(); } },
    el('summary', { 'data-key': 'themes', title: t('Цвета', 'Colours'), 'aria-label': t('Цвета', 'Colours') }, this.sample), this.list);

  constructor(private readonly choose: (id: ThemeId) => void) {
    this.list.append(...themeNames().map(([id, name]) => {
      const { bg, skills } = THEMES[id];
      return el('button', { type: 'button', 'data-key': `theme-${id}`, 'data-theme': id, onclick: () => this.choose(id) },
        el('span', { class: 'lx-theme-card', style: `background:${bg}` }, swatches(skills.slice(0, SWATCHES))), name);
    }));
    this.update();
  }

  update(): void {
    this.sample.replaceChildren(swatches(THEMES[themeId()].skills.slice(0, 4)));
    this.list.querySelectorAll<HTMLElement>('[data-theme]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.theme === themeId())));
  }

  fold(): void { this.root.open = false; }
}
