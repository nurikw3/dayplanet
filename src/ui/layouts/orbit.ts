import { nextDeed } from '../../core/deeds';
import { deedCard, drawCharts, facts, growthCard, hoverTip, lastReview, levelBar, levelTitle, pick, reviewSection, streakSwitch } from '../cards';
import { chapterCard } from '../chapterCard';
import { GlobeCache, skyAt, type DashContext, type Layout, type SideTab } from '../context';
import { el, present } from '../dom';
import { echoCard } from '../echoCard';
import { goalsCard } from '../goalsCard';
import { moonRadius, PIXEL, stations } from '../hero/planetScene';
import { Stage } from '../hero/stage';
import { hoursCard } from '../hoursCard';
import { versusCard } from '../versusCard';
import { t } from '../../i18n';

const sideTabs = (): readonly (readonly [SideTab, string])[] => [['day', t('День', 'Day')], ['skill', t('Навык', 'Skill')], ['quests', t('Квесты', 'Quests')], ['chapter', t('Глава', 'Chapter')]];
const LABEL_GAP = 48;
/** A moon up to this radius in CSS pixels leaves its name alone, a bigger one pushes it down. */
const ROOM_FOR_MOON = 22;
const pushed = (level: number): number => Math.max(0, moonRadius(level) * PIXEL - ROOM_FOR_MOON);

/** One screen without scrolling: the planet is the menu, the side panel answers. */
export function createOrbit(first: DashContext): Layout {
  let ctx = first;
  const globes = new GlobeCache();
  const stage = new Stage('orbit', { onPick: (hit) => pick(ctx, hit), onHover: (hit, x, y) => hoverTip(ctx, hit, x, y) });
  const level = el('div', { class: 'lx-orbit-level' });
  const moons = el('div', { class: 'lx-moons', role: 'group', 'aria-label': t('Навыки', 'Skills') });
  const foot = el('div', { class: 'lx-orbit-foot' });
  const sky = el('section', { class: 'lx-sky' }, stage.canvas, ctx.top, level, moons);
  const tabs = el('div', { class: 'lx-switch', role: 'group', 'aria-label': t('Что показать', 'What to show') });
  const side = el('div', { class: 'lx-side-body' });
  stage.listenOn(sky);
  const resizer = new ResizeObserver(() => place());
  resizer.observe(sky);

  const content = (): readonly HTMLElement[] => {
    if (ctx.ui.tab === 'quests') return present(goalsCard(ctx), ctx.quests.root);
    if (ctx.ui.tab === 'chapter') return present(chapterCard(ctx));
    if (ctx.ui.tab === 'day') return present(versusCard(ctx.state, ctx.colorOf), echoCard(ctx), reviewSection(ctx, lastReview(ctx)));
    return present(deedCard(ctx), growthCard(ctx), hoursCard(ctx));
  };
  const place = (): void => {
    const spots = stations(sky.clientWidth, sky.clientHeight, ctx.skills.length);
    [...moons.children].forEach((node, i) => {
      const at = spots[i];
      if (at) (node as HTMLElement).style.transform = `translate(calc(${Math.round(at.x)}px - 50%), ${Math.round(at.y - LABEL_GAP + 4)}px)`;
    });
  };

  return {
    root: el('div', { class: 'lx-orbit' }, el('div', { class: 'lx-orbit-main' }, sky, foot), el('aside', { class: 'lx-side' }, tabs, side)),
    render(next) {
      const isSameTab = ctx.ui.tab === next.ui.tab && ctx.ui.deed === next.ui.deed;
      const scroll = side.scrollTop;
      ctx = next;
      const planet = globes.at(ctx);
      stage.setGlobes([{ ...planet, sky: skyAt(ctx) }], true);
      stage.select(ctx.ui.deed, ctx.ui.tab === 'skill' ? ctx.ui.focus : '');
      level.replaceChildren(levelTitle(ctx), levelBar(ctx));
      foot.replaceChildren(...present(ctx.reader, facts(ctx), streakSwitch(ctx)));
      moons.replaceChildren(...planet.skills.map((s) => el('button', {
        type: 'button', class: 'lx-moon', style: `--skill:${s.color};--pushed:${pushed(s.level)}px`, 'data-key': `moon-${s.id}`, 'aria-pressed': String(ctx.ui.tab === 'skill' && s.id === ctx.ui.focus),
        onclick: () => ctx.set({ tab: 'skill', focus: s.id, deed: nextDeed(ctx.deeds, s.id, ctx.ui.deed)?.id ?? null }),
      }, el('span', { class: 'lx-moon-name' }, s.name), el('span', { class: 'lx-moon-level' }, s.fog > 0 ? t(`ур ${s.level} · туман`, `lv ${s.level} · fog`) : t(`ур ${s.level}`, `lv ${s.level}`)))));
      tabs.replaceChildren(...sideTabs().map(([id, name]) => el('button', {
        type: 'button', 'data-key': `tab-${id}`, 'aria-pressed': String(id === ctx.ui.tab), onclick: () => ctx.set({ tab: id }),
      }, name)));
      side.replaceChildren(...content());
      side.scrollTop = isSameTab ? scroll : 0;
      place();
    },
    measure: (next) => drawCharts(next, side),
    setTyping: (isTyping) => stage.setTyping(isTyping),
    destroy: () => { resizer.disconnect(); stage.destroy(); },
  };
}
