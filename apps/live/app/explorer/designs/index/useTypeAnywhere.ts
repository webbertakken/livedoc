'use client';

import { useEffect, type RefObject } from 'react';

const TYPES_ITSELF =
  'input, textarea, select, [contenteditable="true"], [role="menu"], [role="listbox"], [role="dialog"], [role="tree"]';

/**
 * Typing goes to the field from anywhere on the page (docs/specs/013-workspace/explorer-designs.md "Index"): a letter
 * pressed with no field of its own moves the caret there before it lands, so not even the first letter is lost.
 */
export function useTypeAnywhere(root: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || e.key === ' ') return;
      const target = e.target as Element | null;
      if (target?.closest?.(TYPES_ITSELF)) return;
      if (document.querySelector('[data-dialog-panel], [aria-modal="true"]')) return;
      const field = root.current?.querySelector<HTMLInputElement>('input[role="combobox"]');
      if (!field) return;
      field.focus();
      field.setSelectionRange(field.value.length, field.value.length);
    };
    // Ahead of the rows' own keys, so a letter is always a letter here.
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [root]);
}
