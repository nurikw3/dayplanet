import { compareCard, deedCard, drawCharts, facts, growthCard, hoverTip, lastReview, levelBar, levelTitle, pick, reviewSection, skillStrip, streakSwitch } from '../cards';
import { chapterCard } from '../chapterCard';
import { GlobeCache, skyAt, type DashContext, type Layout } from '../context';
import { el, present } from '../dom';
import { echoCard } from '../echoCard';
import { goalsCard } from '../goalsCard';
import { Stage } from '../hero/stage';
import { hoursCard } from '../hoursCard';
import { versusCard } from '../versusCard';
import { t } from '../../i18n';

/** Everything on one page: the planet above, details further down. */
export function createOverview(first: DashContext): Layout {
  let ctx = first;
  const globes = new GlobeCache();
  const stage = new Stage('overview', { onPick: (hit) => pick(ctx, hit), onHover: (hit, x, y) => hoverTip(ctx, hit, x, y) });
  const body = el('div', { class: 'lx-hero-body' });
  const note = el('div', { class: 'lx-hero-note' });
  const hero = el('section', { class: 'lx-hero' }, stage.canvas, ctx.top, body, note);
  const panels = el('div', { class: 'lx-panels' });
  stage.listenOn(hero);
  return {
    root: el('div', {}, hero, panels),
    render(next) {
      ctx = next;
      const planet = globes.at(ctx);
      stage.setGlobes([{ ...planet, sky: skyAt(ctx) }], true);
      stage.select(ctx.ui.deed, ctx.ui.focus);
      body.replaceChildren(...present(levelTitle(ctx), el('div', { class: 'lx-progress' }, levelBar(ctx), facts(ctx)), streakSwitch(ctx), ctx.reader));
      note.replaceChildren(deedCard(ctx) ?? el('p', { class: 'lx-caption' }, t('Каждый огонёк — твоё дело. Нажми на него или на материк, крути планету мышкой.', 'Every light is something you did. Click one or a continent, drag to spin the planet.')));
      panels.replaceChildren(...present(
        versusCard(ctx.state, ctx.colorOf), echoCard(ctx), skillStrip(ctx), goalsCard(ctx),
        el('div', { class: 'lx-row' }, growthCard(ctx), reviewSection(ctx, lastReview(ctx))),
        el('div', { class: 'lx-row is-even' }, ctx.quests.root, compareCard(ctx)),
        hoursCard(ctx), chapterCard(ctx)));
    },
    measure: (next) => drawCharts(next, panels),
    setTyping: (isTyping) => stage.setTyping(isTyping),
    destroy: () => stage.destroy(),
  };
}
