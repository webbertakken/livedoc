'use client';

// Preview while fields are built (docs/specs/035-pdf-documents/building-fields.md "The field tools": Preview): Tools >
// Preview fields and P show the pages as a person filling meets them, no building drawn over them, each field filled
// by a press; again, P, Escape or building turned off ends it, building staying on.
import { useCallback, useMemo, useState, type KeyboardEvent } from 'react';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { PREVIEW_FIELDS } from './pdf-menus';

/** The key that previews the fields while building (keyboard-shortcuts.md "Building fields"). */
export const PREVIEW_KEY = 'p';

/** Whether a key was pressed where text is typed or in a side panel. */
const typedIn = (event: KeyboardEvent<HTMLElement>): boolean =>
  event.target instanceof Element &&
  event.target.closest('aside[data-region], input, textarea, select, [contenteditable="true"]') !==
    null;

export function usePdfFieldPreview(building: boolean): {
  // Whether the pages show as they fill: building draws nothing over them.
  previewing: boolean;
  actions: OfficeActions;
  onKey: (event: KeyboardEvent<HTMLElement>) => boolean;
} {
  const [on, setOn] = useState(false);
  // Building turned off ends the preview: it starts again only when asked.
  if (!building && on) setOn(false);
  const previewing = building && on;

  const turn = useCallback((next: boolean) => {
    setOn(next);
    debugLog(`[pdf] field-preview state=${next ? 'on' : 'off'}`);
  }, []);

  const actions = useMemo(
    (): OfficeActions =>
      building ? { [PREVIEW_FIELDS]: { run: () => turn(!previewing), checked: previewing } } : {},
    [building, previewing, turn],
  );

  const onKey = (event: KeyboardEvent<HTMLElement>): boolean => {
    if (!building || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
    const key = event.key.toLowerCase();
    if (typedIn(event) || !(key === PREVIEW_KEY || (key === 'escape' && previewing))) return false;
    event.preventDefault();
    turn(key === PREVIEW_KEY ? !previewing : false);
    return true;
  };

  return { previewing, actions, onKey };
}
