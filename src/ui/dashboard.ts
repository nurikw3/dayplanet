import { formatDay, isDate } from '../core/dates';
import { followDeed } from '../core/deeds';
import { unreadDays } from '../core/reading';
import { TITLE_JOB, type LayoutId, type LifeState } from '../core/types';
import type { Tip } from './charts';
import { contextData, type DashContext, type DashboardActions, type Layout, type UiState } from './context';
import { el, plural } from './dom';
import { GoalPanel } from './goalPanel';
import { createChronicle } from './layouts/chronicle';
import { createCompact } from './layouts/compact';
import { createOrbit } from './layouts/orbit';
import { createOverview } from './layouts/overview';
import { paintRoot } from './palette';
import { QuestPanel } from './questPanel';
import { ThemeMenu } from './themeMenu';
import { language, t } from '../i18n';

export type { DashboardActions } from './context';

const TYPING_MS = 1800;
/** The view that opens first. */
export const MAIN_LAYOUT: LayoutId = 'compact';
const layoutOptions = (): readonly (readonly [LayoutId, string, (ctx: DashContext) => Layout])[] => [
  ['compact', t('Компактно', 'Compact'), createCompact],
  ['overview', t('Обзор', 'Overview'), createOverview],
  ['orbit', t('Орбита', 'Orbit'), createOrbit],
  ['chronicle', t('Хроника', 'Chronicle'), createChronicle],
];
const layoutOf = (id: LayoutId): ReturnType<typeof layoutOptions>[number] => layoutOptions().find(([known]) => known === id) ?? layoutOptions()[0]!;

export class Dashboard {
  readonly root = el('div', { class: 'lx', lang: language() });
  private readonly status = el('p', { class: 'lx-status', role: 'status' });
  private readonly updater = el('button', { type: 'button', class: 'lx-small is-solid lx-update' });
  private readonly reader = el('div', { class: 'lx-reader' }, this.updater, this.status);
  private readonly switcher = el('div', { class: 'lx-switch', role: 'group', 'aria-label': t('Вид', 'View') });
  /** Folded in the main view, an open row of buttons in the others. */
  private readonly views = el('details', { class: 'lx-views', onfocusout: (e: FocusEvent) => this.foldViews(e.relatedTarget as Node | null) }, el('summary', {}, t('Виды', 'Views')), this.switcher);
  private readonly top = el('header', { class: 'lx-top' }, el('span', { class: 'lx-brand' }, 'DayPlanet'), this.views);
  private readonly themes: ThemeMenu;
  private readonly tipBox = el('div', { class: 'lx-tip', hidden: true });
  private readonly quests: QuestPanel;
  private readonly goalPanel: GoalPanel;
  private readonly resizer = new ResizeObserver(() => this.onResize());
  private readonly tip: Tip = {
    show: (x, y, rows) => this.showTip(x, y, rows),
    hide: () => { this.tipBox.hidden = true; },
  };
  private ui: UiState;
  private layout: Layout | null = null;
  private data: ReturnType<typeof contextData>;
  private typingTimer = 0;
  private width = 0;

  constructor(private state: LifeState, private readonly actions: DashboardActions) {
    this.data = contextData(state);
    this.ui = { focus: state.skills[0]?.id ?? '', range: 90, deed: null, tab: 'day', step: 'day', moment: null, span: 7, editing: null, chapter: null };
    this.quests = new QuestPanel(actions.quests);
    this.goalPanel = new GoalPanel(actions.goals);
    this.updater.addEventListener('click', () => (this.state.reader.busy ? this.actions.stop() : this.actions.update()));
    this.root.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (this.ui.deed) this.set({ deed: null });
      this.foldViews(null);
      this.themes.fold();
    });
    this.themes = new ThemeMenu(actions.setTheme);
    paintRoot(this.root);
    if (actions.openCalendar) this.top.append(el('button', { type: 'button', class: 'lx-link', 'data-key': 'calendar', onclick: () => actions.openCalendar?.() }, t('Календарь', 'Calendar')));
    this.top.append(this.themes.root);
    this.mount();
    this.resizer.observe(this.root);
  }

  update(state: LifeState): void {
    const isNewLayout = layoutOf(state.layout)[0] !== layoutOf(this.state.layout)[0];
    const before = this.data.deeds;
    this.state = state;
    this.data = contextData(state);
    this.follow(before);
    if (isNewLayout) this.mount();
    else this.render();
  }

  /** After a change of theme: the same page in other colours. */
  repaint(): void {
    paintRoot(this.root);
    this.themes.update();
    this.update(this.state);
  }

  notifyWriting(): void {
    this.layout?.setTyping(true);
    window.clearTimeout(this.typingTimer);
    this.typingTimer = window.setTimeout(() => this.layout?.setTyping(false), TYPING_MS);
  }

  destroy(): void {
    window.clearTimeout(this.typingTimer);
    this.resizer.disconnect();
    this.layout?.destroy();
    this.root.remove();
  }

  private foldViews(next: Node | null): void {
    if (this.root.dataset.layout === MAIN_LAYOUT && !this.views.contains(next)) this.views.open = false;
  }

  private mount(): void {
    const [id, , create] = layoutOf(this.state.layout);
    this.layout?.destroy();
    this.tip.hide();
    this.root.dataset.layout = id;
    this.views.open = id !== MAIN_LAYOUT;
    this.switcher.replaceChildren(...layoutOptions().map(([key, name]) =>
      el('button', { type: 'button', 'data-key': `layout-${key}`, 'aria-pressed': String(key === id), onclick: () => this.actions.setLayout(key) }, name)));
    this.layout = create(this.context());
    this.root.replaceChildren(this.layout.root, this.tipBox);
    this.render();
  }

  /** A corrected skill gives the chosen deed a new id: it stays chosen, and the skill in focus moves with it. */
  private follow(before: DashContext['deeds']): void {
    const deed = followDeed(this.ui.deed, before, this.data.deeds);
    if (deed && deed.id !== this.ui.deed) this.ui = { ...this.ui, deed: deed.id, focus: deed.gain.skill };
  }

  private set(patch: Partial<UiState>): void { this.ui = { ...this.ui, ...patch }; this.render(); }

  private context(): DashContext {
    const { data, ui, actions, tip, quests, goalPanel, reader, top } = this;
    const { skills } = data;
    return {
      ...data, ui: skills.some((s) => s.id === ui.focus) ? ui : { ...ui, focus: skills[0]?.id ?? '' }, actions, tip, quests, goalPanel, reader, top,
      set: (patch) => this.set(patch),
      colorOf: (id) => skills.find((s) => s.id === id)?.color ?? 'currentColor',
      openDay: (date, quote) => actions.openDay(date, quote),
      notify: (message) => { this.status.textContent = message; },
    };
  }

  private render(): void {
    const ctx = this.context();
    const focused = this.root.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : undefined;
    const drafts = [...this.root.querySelectorAll<HTMLInputElement>('[data-draft]')].filter((i) => i.value !== i.defaultValue).map((i) => [i.dataset.key!, i.value] as const);
    const isTableOpen = this.root.querySelector<HTMLDetailsElement>('.lx-table')?.open ?? false;
    this.renderStatus();
    this.quests.update(this.state, ctx.streaks.habits, ctx.colorOf);
    this.goalPanel.update(ctx);
    this.layout?.render(ctx);
    const table = this.root.querySelector<HTMLDetailsElement>('.lx-table');
    if (table) table.open = isTableOpen;
    this.layout?.measure(ctx);
    // Cards are rebuilt on every change; what is half typed stays, and the keyboard does not lose its place.
    for (const [key, value] of drafts) {
      const field = this.root.querySelector<HTMLInputElement>(`[data-draft][data-key="${CSS.escape(key)}"]`);
      if (field) field.value = value;
    }
    if (focused) this.root.querySelector<HTMLElement>(`[data-key="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  }

  /** The only way to start Claude: the day is over when the user says so. */
  private renderStatus(): void {
    const { entries, reader } = this.state;
    const unread = unreadDays(this.state);
    // Days are read one by one and can be stopped in between, a chapter is a single request.
    const isReadingDays = reader.busy !== null && isDate(reader.busy);
    this.updater.textContent = isReadingDays ? t('Остановить', 'Stop') : t('Обновить', 'Update');
    this.updater.disabled = !isReadingDays && (reader.busy !== null || unread.length === 0);
    this.status.classList.toggle('is-busy', reader.busy !== null);
    this.status.textContent = statusText(entries.length > 0, unread.map((e) => e.date), reader);
  }

  private onResize(): void {
    const width = Math.round(this.root.clientWidth);
    if (width && width !== this.width) { this.width = width; this.layout?.measure(this.context()); }
  }

  private showTip(x: number, y: number, rows: readonly Node[]): void {
    this.tipBox.replaceChildren(...rows);
    this.tipBox.hidden = false;
    const box = this.root.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = this.tipBox;
    const left = x - box.left + 16 + w > box.width ? x - box.left - w - 16 : x - box.left + 16;
    this.tipBox.style.transform = `translate(${Math.max(4, left)}px, ${Math.max(4, y - box.top - h / 2)}px)`;
  }
}

function statusText(hasEntries: boolean, unread: readonly string[], reader: LifeState['reader']): string {
  if (reader.busy?.startsWith(TITLE_JOB)) return t('Claude придумывает титул…', 'Claude is thinking of a title…');
  if (reader.busy && !isDate(reader.busy)) return t('Claude пишет главу…', 'Claude is writing the chapter…');
  if (reader.busy) return t(`Claude читает ${formatDay(reader.busy)}…`, `Claude is reading ${formatDay(reader.busy)}…`);
  if (reader.error) return t(`Не получилось: ${reader.error}`, `That did not work: ${reader.error}`);
  if (!hasEntries) return t('Пиши в обычной заметке с датой в названии, например 01.01.27, а потом нажми «Обновить».', 'Write an ordinary note with a date in its title, for example 2027-01-01, then press "Update".');
  if (unread.length === 0) return t('Всё прочитано', 'All caught up');
  if (unread.length <= 3) return t(`Новое: ${unread.map(formatDay).join(', ')}`, `New: ${unread.map(formatDay).join(', ')}`);
  return t(`Новое: ${unread.length} ${plural(unread.length, 'день', 'дня', 'дней')}`, `New: ${unread.length} days`);
}
