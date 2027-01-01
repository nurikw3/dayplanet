/** How far down the screen the next section has to come before it counts as the current one. */
const TURN_AT = 0.35;
const BOTTOM_SLACK = 2;

const scrollerOf = (node: HTMLElement): HTMLElement => {
  for (let up = node.parentElement; up && up !== document.body; up = up.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(up).overflowY)) return up;
  }
  return document.scrollingElement as HTMLElement;
};

/** Sections under a header that stays on screen. Scrolling turns the pages, a tab scrolls to its page. */
export class PageScroll<Id extends string> {
  private scroller: HTMLElement | null = null;
  private source: HTMLElement | Window | null = null;
  private kept: number | null = null;
  private current: Id | null = null;
  private readonly resizer = new ResizeObserver(() => this.attach());
  private readonly onScroll = (): void => this.spy();

  constructor(
    private readonly root: HTMLElement,
    private readonly head: HTMLElement,
    private readonly sections: readonly (readonly [Id, HTMLElement])[],
    private readonly onTurn: (id: Id) => void,
  ) { this.resizer.observe(root); }

  go(id: Id, isSmooth = true): void {
    const section = this.sections.find(([known]) => known === id)?.[1];
    if (!section || !this.scroller) return;
    const top = id === this.sections[0]![0] ? 0 : this.scroller.scrollTop + section.getBoundingClientRect().top - this.top();
    const isCalm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.scroller.scrollTo({ top, behavior: isSmooth && !isCalm ? 'smooth' : 'instant' });
  }

  /** Cards are rebuilt on every change and are shorter until their charts are drawn: the place on the page is kept over that. */
  keep(): void { this.kept = this.scroller?.scrollTop ?? null; }
  restore(): void {
    if (this.scroller && this.kept !== null && this.scroller.scrollTop !== this.kept) this.scroller.scrollTop = this.kept;
    this.kept = null;
  }

  destroy(): void {
    this.resizer.disconnect();
    this.source?.removeEventListener('scroll', this.onScroll);
  }

  /** The dashboard is put on screen only after it is built, so the scrolling box is found later. */
  private attach(): void {
    if (!this.root.isConnected) return;
    const scroller = scrollerOf(this.root);
    if (scroller !== this.scroller) {
      this.source?.removeEventListener('scroll', this.onScroll);
      this.scroller = scroller;
      this.source = scroller === document.scrollingElement ? window : scroller;
      this.source.addEventListener('scroll', this.onScroll, { passive: true });
      // The page itself changes its height from here on, and watching that would go in circles.
      this.resizer.unobserve(this.root);
      this.resizer.observe(scroller);
    }
    this.root.style.setProperty('--screen', `${Math.max(0, scroller.clientHeight - this.headHeight())}px`);
    this.spy();
  }

  private headHeight(): number { return getComputedStyle(this.head).position === 'sticky' ? this.head.offsetHeight : 0; }
  /** Where a section begins when it is fully on screen. */
  private top(): number {
    const box = this.source === window ? 0 : this.scroller!.getBoundingClientRect().top;
    return box + this.headHeight();
  }

  private spy(): void {
    const { scroller } = this;
    if (!scroller) return;
    const isEnd = scroller.scrollTop > 0 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - BOTTOM_SLACK;
    const line = this.top() + (scroller.clientHeight - this.headHeight()) * TURN_AT;
    const passed = isEnd ? this.sections : this.sections.filter(([, section]) => section.getBoundingClientRect().top <= line);
    const id = (passed.at(-1) ?? this.sections[0]!)[0];
    if (id === this.current) return;
    this.current = id;
    this.onTurn(id);
  }
}
