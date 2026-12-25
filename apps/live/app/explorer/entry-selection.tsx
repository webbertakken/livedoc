'use client';

// One row's or card's part in the Explorer selection (docs/specs/013-workspace/explorer-selection.md "Selecting"): its
// check box, a click on its selection area, Ctrl/Cmd- and Shift-clicks on its name, Space on its name, and
// Shift+arrows to the next document.
import type { KeyboardEvent, MouseEvent } from 'react';
import type { SelectionVia } from './useExplorerSelection';
import type { DraggedDocument } from '@/components/panels/explorer-drag-mime';
import { ENTRY_ATTRIBUTE, PANE_ATTRIBUTE } from './useExplorerSelection';

/** What one entry can do to the selection. */
export type EntrySelection = {
  selected: boolean;
  /** Whether anything at all is selected: every check box then shows. */
  anySelected: boolean;
  only: () => void;
  toggle: (via: SelectionVia) => void;
  range: (via: SelectionVia) => void;
  /** Extends the range to another listed document, by id. */
  rangeTo: (id: string, via: SelectionVia) => void;
  /** What a drag of it carries along: the selection, when it is selected and every one may move; else none. */
  together: readonly DraggedDocument[];
};

// Controls inside a row that act on their own: a click on one is no click on the selection area.
const OWN_CONTROLS = 'a, button, input, select, textarea, [role="menu"], [role="menuitem"]';

/**
 * The document's own link in an entry, its name: what every move of the focus lands on. Its picture may be a link
 * before it, for the pointer alone and hidden from assistive technology, which never takes the focus.
 */
export const documentLink = (entry: Element) =>
  entry.querySelector<HTMLElement>('a[href^="/document/"]:not([aria-hidden="true"])');

/**
 * The entry a Shift+arrow moves to from `from`: the next or previous one in list order for a row, or by the
 * key's direction in a grid of cards, the nearest one below or above in its column.
 */
export function entryToward(from: Element, key: string): Element | null {
  const pane = from.closest(`[${PANE_ATTRIBUTE}]`) ?? from.ownerDocument;
  const entries = [...pane.querySelectorAll(`[${ENTRY_ATTRIBUTE}]`)];
  const at = entries.indexOf(from);
  const here = from.getBoundingClientRect();
  const vertical = key === 'ArrowDown' || key === 'ArrowUp';
  const sameRow = (e: Element) => Math.abs(e.getBoundingClientRect().top - here.top) < 1;
  // A list stacks its rows: every move is to the next or previous one. Cards share a row with their neighbours.
  const grid = entries.some((e) => e !== from && sameRow(e));
  if (!vertical || !grid) {
    const step = key === 'ArrowDown' || key === 'ArrowRight' ? 1 : -1;
    return entries[at + step] ?? null;
  }
  const below = key === 'ArrowDown';
  const candidates = entries.filter((e) => {
    const top = e.getBoundingClientRect().top;
    return below ? top > here.top + 1 : top < here.top - 1;
  });
  if (candidates.length === 0) return null;
  const rowTop = (below ? Math.min : Math.max)(
    ...candidates.map((e) => e.getBoundingClientRect().top),
  );
  const row = candidates.filter((e) => Math.abs(e.getBoundingClientRect().top - rowTop) < 1);
  return row.reduce((best, e) =>
    Math.abs(e.getBoundingClientRect().left - here.left) <
    Math.abs(best.getBoundingClientRect().left - here.left)
      ? e
      : best,
  );
}

const ARROWS = new Set(['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight']);

/** The pointer and key handlers an entry spreads on its root. */
export function entrySelectionHandlers(selection: EntrySelection | undefined) {
  if (!selection) return {};
  return {
    onClick: (event: MouseEvent<HTMLElement>) => {
      const target = event.target as Element;
      const control = target.closest(OWN_CONTROLS);
      const toggles = event.ctrlKey || event.metaKey;
      if (control) {
        // The name and thumbnail open the document; with a modifier they select instead.
        if (!control.matches('a[href^="/document/"]') || !(toggles || event.shiftKey)) return;
        event.preventDefault();
      }
      if (event.shiftKey) selection.range('Pointer');
      else if (toggles) selection.toggle('Pointer');
      else selection.only();
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      const target = event.target as Element;
      if (event.key === ' ' && target.matches('a[href^="/document/"]')) {
        event.preventDefault();
        selection.toggle('Keyboard');
        return;
      }
      if (!event.shiftKey || !ARROWS.has(event.key)) return;
      const next = entryToward(event.currentTarget, event.key);
      const id = next?.getAttribute(ENTRY_ATTRIBUTE);
      if (!next || !id) return;
      event.preventDefault();
      documentLink(next)?.focus();
      selection.rangeTo(id, 'Keyboard');
    },
  };
}

/**
 * The entry's check box, named for its document: shown on hover, on focus within the entry, whenever anything is
 * selected, and always on touch. 24 px, 44 px on touch (WCAG 2.5.8).
 */
export function SelectionCheckbox({
  name,
  selection,
  className = '',
}: {
  name: string;
  selection: EntrySelection | undefined;
  /** Where a design puts it; over a picture it needs a ground of its own. */
  className?: string;
}) {
  if (!selection) return null;
  const shown = selection.anySelected
    ? 'opacity-100'
    : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100';
  return (
    // The label is the target: 24 px, 44 px on touch, the box inside it.
    <label
      className={`inline-flex size-chip shrink-0 cursor-pointer items-center justify-center pointer-coarse:size-11 ${shown} ${className}`}
    >
      <input
        type="checkbox"
        aria-label={`Select ${name}`}
        checked={selection.selected}
        // The row's own click handler reads the modifier: Shift extends the range, else the box toggles.
        onChange={() => {}}
        onClick={(event) => {
          event.stopPropagation();
          if (event.shiftKey) selection.range('Pointer');
          else selection.toggle('Pointer');
        }}
        className="size-icon-row cursor-pointer accent-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:accent-brand-400 dark:focus-visible:outline-brand-400"
      />
    </label>
  );
}
