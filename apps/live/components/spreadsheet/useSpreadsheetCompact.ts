'use client';

// Hide the Menus in a spreadsheet (docs/specs/029-sheets/surface.md "Layout", D808): the title row and the menu bar
// fold away and the toolbar stays, as a text document's compact mode. The person's own, kept in their browser, off at
// first. The toolbar's chevron runs it, and both of Google's rows (Compact controls, Show or hide the menus).
import { useMemo } from 'react';
import { browserChoice } from '@/components/sheets/browser-choice';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';

/** The toolbar's chevron, whose shortcut is the Compact controls row. */
export const HIDE_THE_MENUS = 'hide-the-menus';
/** Google's second row for it (⌘⌥R on a Mac), bound under its own id. */
export const SHOW_OR_HIDE_THE_MENUS = 'show-or-hide-the-menus';

const choice = browserChoice('livedoc:v2:spreadsheet-compact', ['off', 'on'] as const, 'off');
// A hook by its own name: the React Compiler caches a member call (`choice.use()`) as a value and skips it later.
const useCompactChoice = choice.use;

function toggle(): void {
  const compact = choice.read() === 'off';
  // Counted before the change is kept, so showing the menus again is counted too.
  track('UI', 'Toggled', 'SpreadsheetCompact');
  debugLog('[spreadsheet] menus hidden', { compact });
  choice.set(compact ? 'on' : 'off');
}

export function useSpreadsheetCompact(): { compact: boolean; actions: OfficeActions } {
  const compact = useCompactChoice() === 'on';
  const actions = useMemo(
    (): OfficeActions => ({
      [HIDE_THE_MENUS]: { checked: compact, run: toggle },
      [SHOW_OR_HIDE_THE_MENUS]: { run: toggle },
    }),
    [compact],
  );
  return { compact, actions };
}

// For tests: forget the choice read so far.
export const resetSpreadsheetCompact = (): void => choice.reset();
