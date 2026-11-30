'use client';

// Tools › Activity Dashboard (docs/specs/029-sheets/settings.md "Activity Dashboard"): an Editor's, bound by the title
// row for one alone; in This Browser there is no history to read, so the item is dimmed and says why (D585).
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { apiReadSpreadsheetActivity } from '@/lib/api/spreadsheet-versions';
import type { WorkbookScope } from '@/lib/api/workbook';
import { debugLog } from '@/lib/debug-log';
import { lazyPart } from '@/lib/lazy-part';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { VERSION_HISTORY_LOCAL_NOTE } from '../version-history/useSpreadsheetVersionHistory';

// Drawn only when asked for: loaded on first use (performance.md "Loaded on first use").
const SpreadsheetActivityDialog = lazyPart('SpreadsheetActivityDialog', () =>
  import('./SpreadsheetActivityDialog').then((m) => m.SpreadsheetActivityDialog),
);

/** The Tools menu's item. */
export const ACTIVITY_DASHBOARD = 'activity-dashboard';
/** What the dimmed item says in This Browser (default copy, D585). */
export const ACTIVITY_LOCAL_HINT = 'Sync this spreadsheet to see its activity.';

export function useSpreadsheetActivity({
  scope,
  local,
  onClosed,
}: {
  scope: WorkbookScope;
  /** A spreadsheet in This Browser, which keeps no history. */
  local: boolean;
  /** The dialog closed: the grid takes the keyboard again. */
  onClosed: () => void;
}): { actions: OfficeActions; dialog: ReactNode } {
  const [open, setOpen] = useState(false);
  const { ownerId, documentId, shareCode } = scope;
  const read = useCallback(
    () =>
      apiReadSpreadsheetActivity({ ownerId, documentId, shareCode }).then(
        (activity) => {
          debugLog('[spreadsheet] activity read', { editors: activity.editors.length });
          return activity;
        },
        (error: unknown) => {
          debugLog('[spreadsheet] activity failed', { error: String(error) });
          throw error;
        },
      ),
    [ownerId, documentId, shareCode],
  );
  const actions = useMemo<OfficeActions>(
    () => ({
      [ACTIVITY_DASHBOARD]: local
        ? {
            run: () => {},
            disabled: true,
            note: VERSION_HISTORY_LOCAL_NOTE,
            hint: ACTIVITY_LOCAL_HINT,
          }
        : {
            run: () => {
              track('Spreadsheet', 'Opened', 'ActivityDashboard');
              setOpen(true);
            },
          },
    }),
    [local],
  );
  const dialog = open ? (
    <SpreadsheetActivityDialog
      read={read}
      onClose={() => {
        setOpen(false);
        onClosed();
      }}
    />
  ) : null;
  return { actions, dialog };
}
