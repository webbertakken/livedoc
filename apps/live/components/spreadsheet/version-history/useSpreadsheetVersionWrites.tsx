'use client';

// Naming and restoring a spreadsheet's versions (docs/specs/029-sheets/review.md "Version history"): a name given in
// place on a row or from File › Version History › Name Current Version, removed with an empty one; Restore this version
// asked once, then the room restores it in one write by the restorer, the mode closes, and the restorer's Undo restores
// the version taken just before it, Redo the version of the result (D550). Refusals are said, nothing changed: in the
// panel, or in the dialog that asked, which stays open. No Make a copy (D552).
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { SHEET_VERSION_NAME_MAX_CHARS } from '@livedoc/sheets';
import type { SheetVersionRestoreDto } from '@livedoc/api-schema';
import type { ItemUndoStep } from '@/hooks/editor/item-undo-journal';
import { lazyPart } from '@/lib/lazy-part';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import type { OfficeVersionWrites } from '@/components/office/review/OfficeVersionHistory';
import {
  CURRENT_VERSION,
  NAMED_VERSIONS_FULL,
  RESTORE_SPREADSHEET_VERSION_TEXT,
  VERSION_FAILED,
  versionTime,
} from '@/lib/office/office-version-list';
import { ApiError } from '@/lib/api/core';
import type { WorkbookScope } from '@/lib/api/workbook';
import {
  apiNameCurrentSpreadsheetVersion,
  apiNameSpreadsheetVersion,
  apiRestoreSpreadsheetVersion,
} from '@/lib/api/spreadsheet-versions';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';

// Drawn only when asked for: loaded on first use (performance.md "Loaded on first use").
const NameCurrentVersionDialog = lazyPart('NameCurrentVersionDialog', () =>
  import('@/components/office/review/OfficeVersionDialogs').then((m) => m.NameCurrentVersionDialog),
);
const RestoreVersionDialog = lazyPart('RestoreVersionDialog', () =>
  import('@/components/office/review/OfficeVersionDialogs').then((m) => m.RestoreVersionDialog),
);

/** File › Version History › Name Current Version. */
export const NAME_CURRENT_VERSION = 'name-current-version';
/** A restore refused while ranges are protected from the restorer (default copy, D551). */
export const RESTORE_PROTECTED =
  'You can’t restore this version while ranges are protected from you.';

const refusal = (error: unknown): string =>
  error instanceof ApiError && error.code === 'named_versions_full'
    ? NAMED_VERSIONS_FULL
    : error instanceof ApiError && error.code === 'restore_protected'
      ? RESTORE_PROTECTED
      : VERSION_FAILED;

export function useSpreadsheetVersionWrites({
  scope,
  local,
  say,
  onNamed,
  onRestored,
  pushUndo,
  now = () => Date.now(),
}: {
  scope: WorkbookScope;
  /** A spreadsheet in This Browser: no versions, the item dimmed as See Version History's. */
  local: { readonly note: string; readonly hint: string } | null;
  /** Says a refusal: in the panel while it is open, else where the title row says problems. */
  say: (status: string | null) => void;
  /** A name was given or removed: the list is read again. */
  onNamed: () => void;
  /** The spreadsheet was restored: the mode closes. */
  onRestored: () => void;
  /** The person's timeline, which takes the restore's undo step. */
  pushUndo: (step: ItemUndoStep) => void;
  now?: () => number;
}): {
  writes: OfficeVersionWrites;
  actions: OfficeActions;
  dialogs: ReactNode;
} {
  const [naming, setNaming] = useState<{ error: string | null; busy: boolean } | null>(null);
  const [restoring, setRestoring] = useState<{ id: string; busy: boolean } | null>(null);

  const write = useCallback(
    async (id: string, name: string) => {
      const started = performance.now();
      if (id === CURRENT_VERSION) await apiNameCurrentSpreadsheetVersion(scope, name);
      else await apiNameSpreadsheetVersion(scope, id, name);
      if (name) track('Spreadsheet', 'Changed', 'VersionNamed');
      debugLog('[sheet-history] version named', {
        id,
        named: name !== '',
        ms: Math.round(performance.now() - started),
      });
      onNamed();
    },
    [scope, onNamed],
  );

  const name = useCallback(
    (id: string, given: string) => {
      say(null);
      write(id, given).catch((error: unknown) => {
        say(refusal(error));
        debugLog('[sheet-history] version write failed', {
          reason: 'name',
          id,
          error: String(error),
        });
      });
    },
    [write, say],
  );

  // One restore, attributed to the restorer: answered with the version of the result and the one taken before it.
  const restoreOnce = useCallback(
    async (id: string, why: 'restore' | 'undo' | 'redo'): Promise<SheetVersionRestoreDto> => {
      const started = performance.now();
      const done = await apiRestoreSpreadsheetVersion(scope, id);
      track('Spreadsheet', 'Changed', 'VersionRestored');
      debugLog('[sheet-history] version restored', {
        id,
        why,
        ms: Math.round(performance.now() - started),
      });
      return done;
    },
    [scope],
  );

  // Undo restores the version taken just before the restore, Redo the version of its result (D550).
  const stepOf = useCallback(
    (done: SheetVersionRestoreDto): ItemUndoStep => {
      const again = (id: string, why: 'undo' | 'redo') =>
        void restoreOnce(id, why).catch((error: unknown) => {
          say(refusal(error));
          debugLog('[sheet-history] version write failed', {
            reason: why,
            id,
            error: String(error),
          });
        });
      return {
        undo: () => again(done.before.id, 'undo'),
        redo: () => again(done.version.id, 'redo'),
      };
    },
    [restoreOnce, say],
  );

  const restore = useCallback(
    async (id: string) => {
      setRestoring({ id, busy: true });
      try {
        const done = await restoreOnce(id, 'restore');
        setRestoring(null);
        pushUndo(stepOf(done));
        onRestored();
      } catch (error: unknown) {
        setRestoring(null);
        say(refusal(error));
        debugLog('[sheet-history] version write failed', {
          reason: 'restore',
          id,
          error: String(error),
        });
      }
    },
    [restoreOnce, pushUndo, stepOf, onRestored, say],
  );

  const nameCurrent = useCallback(
    async (given: string) => {
      setNaming({ error: null, busy: true });
      try {
        await write(CURRENT_VERSION, given);
        setNaming(null);
      } catch (error: unknown) {
        setNaming({ error: refusal(error), busy: false });
        debugLog('[sheet-history] version write failed', {
          reason: 'name-current',
          error: String(error),
        });
      }
    },
    [write],
  );

  const writes = useMemo<OfficeVersionWrites>(
    () => ({
      name,
      restore: (id: string) => setRestoring({ id, busy: false }),
      nameMax: SHEET_VERSION_NAME_MAX_CHARS,
    }),
    [name],
  );

  const actions = useMemo<OfficeActions>(
    () => ({
      [NAME_CURRENT_VERSION]: local
        ? { run: () => {}, disabled: true, note: local.note, hint: local.hint }
        : { run: () => setNaming({ error: null, busy: false }) },
    }),
    [local],
  );

  const dialogs = (
    <>
      {naming ? (
        <NameCurrentVersionDialog
          placeholder={versionTime(now())}
          maxLength={SHEET_VERSION_NAME_MAX_CHARS}
          error={naming.error}
          busy={naming.busy}
          onSave={(given) => void nameCurrent(given)}
          onClose={() => setNaming(null)}
        />
      ) : null}
      {restoring ? (
        <RestoreVersionDialog
          text={RESTORE_SPREADSHEET_VERSION_TEXT}
          busy={restoring.busy}
          onRestore={() => void restore(restoring.id)}
          onClose={() => setRestoring(null)}
        />
      ) : null}
    </>
  );
  return { writes, actions, dialogs };
}
