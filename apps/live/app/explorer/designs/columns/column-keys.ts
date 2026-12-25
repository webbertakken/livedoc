// The keys of a column browser (docs/specs/013-workspace/explorer-designs.md "Columns"): up and down in a column, right
// into what the row opens, left to the row that opened the column, a letter to the next name that starts with it.
import type { KeyboardEvent } from 'react';
import { documentLink } from '../../entry-selection';

export const ROW = '[data-column-row]';
const COLUMN = '[data-column]';

/** The part of a row that takes the focus: a folder's button, a document's link. */
const focusRow = (row: Element | null | undefined): boolean => {
  const target = row && (row.querySelector<HTMLElement>('[data-row-focus]') ?? documentLink(row));
  if (!target) return false;
  target.focus();
  row.scrollIntoView({ block: 'nearest' });
  return true;
};

export const focusFirstRow = (column: Element | null | undefined) =>
  focusRow(column?.querySelector(ROW));

export function columnKeys(e: KeyboardEvent<HTMLElement>, onLeave: () => void): void {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
  const target = e.target as HTMLElement;
  if (target.closest('input, [role="menu"]')) return;
  const row = target.closest(ROW);
  const column = target.closest<HTMLElement>(COLUMN);
  if (!row || !column) return;
  const rows = [...column.querySelectorAll(ROW)];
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
    case 'ArrowRight': {
      e.preventDefault();
      if (row.hasAttribute('data-folder'))
        row.querySelector<HTMLElement>('[data-row-focus]')?.click();
      else document.querySelector<HTMLElement>('[data-preview-open]')?.focus();
      return;
    }
    case 'ArrowLeft': {
      e.preventDefault();
      const columns = [...document.querySelectorAll(COLUMN)];
      const before = columns[columns.indexOf(column) - 1];
      if (before)
        focusRow(before.querySelector(`${ROW}[data-on-path="true"]`) ?? before.querySelector(ROW));
      else onLeave();
      return;
    }
    default: {
      if (e.key.length !== 1 || e.key === ' ' || e.shiftKey || e.key === 'x') return;
      const letter = e.key.toLocaleLowerCase();
      const after = [...rows.slice(at + 1), ...rows.slice(0, at)];
      go(after.find((r) => r.getAttribute('data-name')?.toLocaleLowerCase().startsWith(letter)));
    }
  }
}
