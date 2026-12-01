'use client';

// File › Version History › See Version History (docs/specs/029-sheets/review.md "Version history"): for an Editor of a
// spreadsheet stored in LiveDoc, the shell's version-history mode over the whole window, the versions listed and the
// chosen one drawn read only, its changes in their writers' colours. A version is the workbook now with what changed
// since put back (sheet-store.md "The history's api"), laid over a copy of the sheets read whole when the mode opens
// (default, D561), never the live ones; a sheet whose rev moved is read again first. In This Browser there is no
// history, so the items are dimmed and say why (D558). The list is read again as the room says the versions changed.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { SheetHistoryTrimDto, SheetVersionDto } from '@livedoc/api-schema';
import type { SheetJson, WorkbookRecord } from '@livedoc/sheets';
import type { ItemUndoStep } from '@/hooks/editor/item-undo-journal';
import { lazyPart } from '@/lib/lazy-part';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import type { WorkbookScope } from '@/lib/api/workbook';
import {
  apiListSpreadsheetVersions,
  apiReadSpreadsheetVersion,
  apiReadVersionBase,
} from '@/lib/api/spreadsheet-versions';
import { debugLog } from '@/lib/debug-log';
import { CURRENT_VERSION, VERSION_FAILED } from '@/lib/office/office-version-list';
import { sheetVersionsSignal } from '@/lib/spreadsheet/sheet-versions-signal';
import { SPREADSHEET_SHORTCUTS } from '@/lib/spreadsheet/spreadsheet-shortcuts';
import {
  versionChanges,
  versionSheets,
  versionWorkbookRecord,
} from '@/lib/spreadsheet/spreadsheet-version-workbook';
import { track } from '@/lib/telemetry';
import type { OfficeVersionChanges } from '@/components/office/review/OfficeVersionHistory';
import { NO_CHANGES_SHOWN, type VersionViewControl } from './SpreadsheetVersionView';
import { useSpreadsheetVersionWrites } from './useSpreadsheetVersionWrites';

// Drawn only when asked for: loaded on first use (performance.md "Loaded on first use").
const OfficeVersionHistory = lazyPart('OfficeVersionHistory', () =>
  import('@/components/office/review/OfficeVersionHistory').then((m) => m.OfficeVersionHistory),
);
const SpreadsheetVersionView = lazyPart('SpreadsheetVersionView', () =>
  import('./SpreadsheetVersionView').then((m) => m.SpreadsheetVersionView),
);

/** The File menu's item. */
export const SEE_VERSION_HISTORY = 'see-version-history';
/** What the dimmed items say in This Browser (default copy, D558). */
export const VERSION_HISTORY_LOCAL_NOTE = 'LiveDoc only';
export const VERSION_HISTORY_LOCAL_HINT = 'Sync this spreadsheet to keep its version history.';
/** The panel's last line when the history was trimmed (default copy, D555). */
export const TRIMMED_BY_CAP =
  'Older versions were removed to keep this spreadsheet’s history within its limit.';
export const trimmedByWrite = (at: number): string =>
  `Versions before ${new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' }).format(at)} were removed: a change then was too large to keep.`;
export const trimmedLine = (trim: SheetHistoryTrimDto | null): string | null =>
  trim === null ? null : trim.why === 'cap' ? TRIMMED_BY_CAP : trimmedByWrite(trim.at);

/** The registry rows of the keys between changes, answered inside the mode (review-surfaces.md "The keys"). */
export const VERSION_CHANGE_KEY_ROWS = {
  next: 'move-to-next-edit',
  previous: 'move-to-previous-edit',
} as const;
const keysOf = (id: string) => SPREADSHEET_SHORTCUTS.find((row) => row.id === id)!.keys;

type Drawing = {
  readonly sheets: readonly SheetJson[];
  readonly gone: readonly { id: string; title: string }[];
  readonly record: WorkbookRecord;
  readonly changes: ReadonlyMap<string, ReadonlyMap<string, string>> | null;
};

type Opened = {
  readonly versions: readonly SheetVersionDto[] | null;
  readonly trimmed: SheetHistoryTrimDto | null;
  readonly failed: boolean;
};

const CLOSED: Opened = { versions: null, trimmed: null, failed: false };

export function useSpreadsheetVersionHistory({
  scope,
  tabId,
  local,
  onClosed,
  pushUndo,
  now = () => Date.now(),
}: {
  scope: WorkbookScope;
  /** The tab open in the editor: its sheet is drawn first. */
  tabId: string;
  /** A spreadsheet in This Browser, which keeps no history. */
  local: boolean;
  /** The mode left: the grid takes the keyboard again. */
  onClosed: () => void;
  /** The person's timeline: a restore's undo step. */
  pushUndo: (step: ItemUndoStep) => void;
  now?: () => number;
}): { actions: OfficeActions; mode: ReactNode; open: boolean } {
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState<Opened>(CLOSED);
  const [selected, setSelected] = useState(CURRENT_VERSION);
  const [drawing, setDrawing] = useState<Drawing | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  // Show changes, on by default as Google's; kept while the mode is open.
  const [showChanges, setShowChanges] = useState(true);
  const view = useRef<VersionViewControl | null>(null);
  const [said, setSaid] = useState('');
  // The sheets as read whole, by id, and the workbook's record: what each version is laid over.
  const base = useRef<{ sheets: Map<string, SheetJson>; record: WorkbookRecord } | null>(null);
  // The newest ask wins: an answer to an older one is dropped.
  const asked = useRef(0);
  const { ownerId, documentId, shareCode } = scope;
  const where = useMemo(
    () => ({ ownerId, documentId, shareCode }),
    [ownerId, documentId, shareCode],
  );

  const currentDrawing = (): Drawing | null =>
    base.current
      ? {
          sheets: [...base.current.sheets.values()],
          gone: [],
          record: base.current.record,
          changes: null,
        }
      : null;

  const load = useCallback(() => {
    const ask = ++asked.current;
    const started = performance.now();
    setOpened(CLOSED);
    setSelected(CURRENT_VERSION);
    setDrawing(null);
    setStatus(null);
    Promise.all([apiListSpreadsheetVersions(where), apiReadVersionBase(where, 'all')])
      .then(([list, read]) => {
        if (ask !== asked.current) return;
        if (!read.workbook) throw new Error('version history: no workbook');
        base.current = {
          sheets: new Map(read.sheets.map((s) => [s.id, s])),
          record: read.workbook,
        };
        setOpened({ versions: list.versions, trimmed: list.trimmed, failed: false });
        setDrawing(currentDrawing());
        debugLog('[sheet-history] version history opened', {
          versions: list.versions.length,
          sheets: read.sheets.length,
          ms: Math.round(performance.now() - started),
        });
      })
      .catch((error: unknown) => {
        if (ask !== asked.current) return;
        setOpened({ ...CLOSED, failed: true });
        debugLog('[sheet-history] version history failed', {
          reason: 'load',
          error: String(error),
        });
      });
  }, [where]);

  // A name given or removed, or the room saying the versions changed: the list read again, the version shown kept.
  const reloadList = useCallback(() => {
    apiListSpreadsheetVersions(where).then(
      (list) =>
        setOpened((was) =>
          was.versions ? { versions: list.versions, trimmed: list.trimmed, failed: false } : was,
        ),
      (error: unknown) => {
        setStatus(VERSION_FAILED);
        debugLog('[sheet-history] version history failed', {
          reason: 'list',
          error: String(error),
        });
      },
    );
  }, [where]);

  useEffect(
    () => (open ? sheetVersionsSignal.subscribe(reloadList) : undefined),
    [open, reloadList],
  );

  const close = useCallback(() => {
    asked.current += 1;
    base.current = null;
    setOpen(false);
    setOpened(CLOSED);
    setDrawing(null);
    onClosed();
  }, [onClosed]);

  const select = useCallback(
    (id: string) => {
      setSelected(id);
      setStatus(null);
      const held = base.current;
      if (!held) return;
      const ask = ++asked.current;
      if (id === CURRENT_VERSION) {
        setDrawing(currentDrawing());
        return;
      }
      const started = performance.now();
      (async () => {
        const read = await apiReadSpreadsheetVersion(where, id);
        // A sheet the answer was read against at another rev is read again first; one deleted since comes whole.
        const stale = read.shape
          .map((s) => s.id)
          .filter((sid) => {
            const d = read.sheets[sid];
            return d && !d.gone && !d.stored && held.sheets.get(sid)?.rev !== d.rev;
          });
        if (stale.length) {
          const fresh = await apiReadVersionBase(where, stale);
          for (const s of fresh.sheets) held.sheets.set(s.id, s);
        }
        if (ask !== asked.current) return;
        const { sheets, gone } = versionSheets(held.sheets, read);
        setDrawing({
          sheets,
          gone: read.shape.filter((s) => gone.includes(s.id)),
          record: versionWorkbookRecord(held.record, read),
          changes: versionChanges(read),
        });
        debugLog('[sheet-history] version shown', {
          id,
          cells: Object.values(read.sheets).reduce((n, s) => n + s.cells.length, 0),
          reread: stale.length,
          ms: Math.round(performance.now() - started),
        });
      })().catch((error: unknown) => {
        if (ask !== asked.current) return;
        setStatus(VERSION_FAILED);
        debugLog('[sheet-history] version history failed', {
          reason: 'read',
          id,
          error: String(error),
        });
      });
    },
    [where],
  );

  const versionWrites = useSpreadsheetVersionWrites({
    scope: where,
    local: local ? { note: VERSION_HISTORY_LOCAL_NOTE, hint: VERSION_HISTORY_LOCAL_HINT } : null,
    say: setStatus,
    onNamed: reloadList,
    onRestored: close,
    pushUndo,
    now,
  });

  const openHistory = useCallback(() => {
    track('Spreadsheet', 'Opened', 'VersionHistory');
    setOpen(true);
    setShowChanges(true);
    load();
  }, [load]);

  const changes = useMemo<OfficeVersionChanges>(
    () => ({
      next: keysOf(VERSION_CHANGE_KEY_ROWS.next),
      previous: keysOf(VERSION_CHANGE_KEY_ROWS.previous),
      onStep: (forward) => {
        if (view.current) view.current.step(forward);
        else setSaid(NO_CHANGES_SHOWN);
      },
    }),
    [],
  );

  const actions = useMemo<OfficeActions>(
    () => ({
      [SEE_VERSION_HISTORY]: local
        ? {
            run: () => {},
            disabled: true,
            note: VERSION_HISTORY_LOCAL_NOTE,
            hint: VERSION_HISTORY_LOCAL_HINT,
          }
        : { run: openHistory },
      ...versionWrites.actions,
    }),
    [local, openHistory, versionWrites.actions],
  );

  // Drawn outside the surface, so the grid's shortcut layer never hears the keys pressed in it.
  const history = open
    ? createPortal(
        <OfficeVersionHistory
          versions={opened.versions}
          failed={opened.failed}
          selected={selected}
          now={now()}
          status={status}
          onSelect={select}
          onRetry={load}
          onClose={close}
          writes={opened.versions ? versionWrites.writes : null}
          changes={changes}
          said={said}
          note={trimmedLine(opened.trimmed)}
          showChanges={
            selected === CURRENT_VERSION ? null : { checked: showChanges, onChange: setShowChanges }
          }
        >
          {drawing ? (
            <SpreadsheetVersionView
              sheets={drawing.sheets}
              gone={drawing.gone}
              record={drawing.record}
              changes={showChanges ? drawing.changes : null}
              control={view}
              openTabId={tabId}
              onSay={setSaid}
            />
          ) : null}
        </OfficeVersionHistory>,
        document.body,
      )
    : null;
  const mode = (
    <>
      {history}
      {versionWrites.dialogs}
    </>
  );
  return { actions, mode, open };
}
