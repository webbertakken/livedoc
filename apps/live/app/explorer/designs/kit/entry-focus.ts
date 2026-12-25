// The focus in a drawn design's list (docs/specs/013-workspace/explorer-designs.md "Peek", "Moving"): on a document's
// name, wherever the list draws it.
import { documentLink, entryToward } from '../../entry-selection';
import { ENTRY_ATTRIBUTE } from '../../useExplorerSelection';

export const entryOf = (id: string): Element | null =>
  document.querySelector(`[${ENTRY_ATTRIBUTE}="${CSS.escape(id)}"]`);

/** Focuses a listed document; true when it is there. */
export function focusEntry(id: string): boolean {
  const entry = entryOf(id);
  const link = entry && documentLink(entry);
  if (!link) return false;
  link.focus();
  return true;
}

/** Moves the focus from one entry to the next one a plain arrow points at; true when there was one. */
export function focusToward(from: Element, key: string): boolean {
  const next = entryToward(from, key);
  const link = next && documentLink(next);
  if (!link) return false;
  link.focus();
  next.scrollIntoView({ block: 'nearest' });
  return true;
}
