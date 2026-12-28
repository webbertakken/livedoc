import { ENTRY_ATTRIBUTE } from '../useExplorerSelection';

/** Carried by a list's column headers: buttons, but with nothing of their own under a right-click. */
export const COLUMN_HEADERS_ATTRIBUTE = 'data-column-headers';

// What keeps a right-click for itself: a row, whatever the browser has a menu for, and what stands beside the list.
const KEEPS_ITS_OWN = [
  `[${ENTRY_ATTRIBUTE}], li, tbody tr`,
  'a, button, input, select, textarea, label, img, video, [contenteditable]',
  '[role="menu"], [role="dialog"], [role="toolbar"]',
  'aside',
].join(', ');

// The words under the pointer are selected: the browser's menu copies them.
const isSelectedText = (target: Element): boolean => {
  const selection = target.ownerDocument.getSelection();
  if (!selection || selection.isCollapsed) return false;
  const range = selection.getRangeAt(0);
  return [...target.childNodes].some(
    (n) => n.nodeType === Node.TEXT_NODE && range.intersectsNode(n),
  );
};

/** Whether a right-click on `target`, inside `area`, is one on the place itself (folders.md "The place's own menu"). */
export function isPlaceMenuSpot(target: EventTarget | null, area: Element): boolean {
  // A dialog drawn from inside the area sends its events through React, not through the page.
  if (!(target instanceof Element) || !area.contains(target)) return false;
  if (target.closest(`[${COLUMN_HEADERS_ATTRIBUTE}]`)) return true;
  // In the pane, or on the page behind it: the room beside and under a list. The bars are neither.
  if (!target.closest('main') && !target.querySelector('main')) return false;
  return !target.closest(KEEPS_ITS_OWN) && !isSelectedText(target);
}
