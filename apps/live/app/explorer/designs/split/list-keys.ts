// The keys of Split's list (docs/specs/013-workspace/explorer-designs.md "Split"): up and down, right into what a row
// opens, left to the folder above, a letter to the next name that starts with it.
import type { KeyboardEvent } from 'react';
import { documentLink } from '../../entry-selection';

export const ROW = '[data-list-row]';
const LIST = '[data-list]';

/** Puts the focus on a row: a folder's button, a document's name. */
export const focusRow = (row: Element | null | undefined): boolean => {
  const target = row && (row.querySelector<HTMLElement>('[data-row-focus]') ?? documentLink(row));
  if (!target) return false;
  target.focus();
  row.scrollIntoView({ block: 'nearest' });
  return true;
};

export function listKeys(e: KeyboardEvent<HTMLElement>, onUp: () => void): void {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
  const target = e.target as HTMLElement;
  if (target.closest('input, [role="menu"]')) return;
  const row = target.closest(ROW);
  const list = target.closest(LIST);
  if (!row || !list) return;
  const rows = [...list.querySelectorAll(ROW)];
  const at = rows.indexOf(row);
  const go = (to: Element | null | undefined) => {
    if (focusRow(to)) e.preventDefault();
  };
  switch (e.key) {
    case 'ArrowDown':
      if (!e.shiftKey) go(rows[at + 1]);
      return;
    case 'ArrowUp':
      if (!e.shiftKey) go(rows[at - 1]);
      return;
    case 'Home':
      go(rows[0]);
      return;
    case 'End':
      go(rows.at(-1));
      return;
    case 'ArrowRight':
      if (e.shiftKey) return;
      e.preventDefault();
      if (row.hasAttribute('data-folder'))
        row.querySelector<HTMLElement>('[data-row-focus]')?.click();
      else document.querySelector<HTMLElement>('[data-preview-open]')?.focus();
      return;
    case 'ArrowLeft':
      if (e.shiftKey) return;
      e.preventDefault();
      onUp();
      return;
    default: {
      if (e.key.length !== 1 || e.key === ' ' || e.shiftKey || e.key === 'x') return;
      const letter = e.key.toLocaleLowerCase();
      const after = [...rows.slice(at + 1), ...rows.slice(0, at)];
      go(after.find((r) => r.getAttribute('data-name')?.toLocaleLowerCase().startsWith(letter)));
    }
  }
}
