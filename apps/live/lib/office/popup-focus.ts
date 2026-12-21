// Move focus to popup (docs/specs/004-interface-design/office-shell.md "Shortcut layer"): the card showing beside the
// caret or the active cell (a link's, a bookmark's) takes the focus on its first control; Escape gives it back where
// it was, the card staying. Every kind binds it under the registry row's id.
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from './office-catalogue';

/** What a card that may take the focus is marked with. */
export const OFFICE_CARD = '[data-office-card]';

/** The registry row's id, in every kind. */
export const MOVE_FOCUS_TO_POPUP = 'move-focus-to-popup';

const FOCUSABLE = 'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/** Focus moved to the shown card's first control; false, nothing moved, when no card shows. */
export function moveFocusToCard(): boolean {
  const card = document.querySelector<HTMLElement>(OFFICE_CARD);
  const first = card?.querySelector<HTMLElement>(FOCUSABLE);
  if (!card || !first) {
    debugLog('[office] move focus to popup', { card: !!card });
    return false;
  }
  const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    card.removeEventListener('keydown', onKeyDown);
    back?.focus();
  };
  card.addEventListener('keydown', onKeyDown);
  first.focus();
  debugLog('[office] move focus to popup', { card: true });
  return true;
}

export const POPUP_FOCUS_ACTIONS: OfficeActions = {
  [MOVE_FOCUS_TO_POPUP]: { run: () => void moveFocusToCard() },
};
