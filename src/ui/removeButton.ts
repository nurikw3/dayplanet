import { canRemove } from '../core/quests';
import type { Quest } from '../core/types';
import { el } from './dom';
import { t } from '../i18n';

const keyOf = (quest: Quest): string => `quest-remove|${quest.path}|${quest.raw}`;

/** One click is enough, because the removal can be undone right after it. */
export function removeButton(quest: Quest, remove: () => void): HTMLElement | null {
  if (!canRemove(quest)) return null;
  const onclick = (e: Event): void => {
    e.preventDefault();
    const button = e.currentTarget as HTMLElement;
    const all = [...(button.closest('.lx-quest-list, .lx-compact-quests')?.querySelectorAll<HTMLElement>('.lx-quest-remove') ?? [])];
    const at = all.indexOf(button);
    // The button vanishes with its row: the next one gets the focus.
    const next = all[at + 1] ?? all[at - 1];
    if (next?.dataset.key) button.dataset.key = next.dataset.key;
    remove();
  };
  return el('button', { type: 'button', class: 'lx-quest-remove', 'data-key': keyOf(quest), title: t('Удалить', 'Delete'), 'aria-label': t(`Удалить квест «${quest.text}»`, `Delete the quest "${quest.text}"`), onclick }, '×');
}
