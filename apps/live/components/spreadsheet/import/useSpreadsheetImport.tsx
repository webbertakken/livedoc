'use client';

// File › Import on the open spreadsheet (docs/specs/029-sheets/files-and-print.md "Import", D589-D593): the dialog, and
// a file dropped on the grid opening it. A new spreadsheet is made as File › Open makes one; sheets join through the
// sheet bar (one undo step, with the format a replaced spreadsheet takes); cells land as a paste of the sheet's own.
// What the file left behind is reported here once the data is in. An Editor's alone.
import { useMemo, useState, type DragEvent, type ReactNode } from 'react';
import { WorkbookRecord } from '@livedoc/sheets';
import {
  cellsOnlyLoss,
  importedCells,
  sheetsToJoin,
  threadBatches,
  type CellsLocation,
  type FileLoss,
  type ImportLocation,
  type ImportStep,
} from '@livedoc/sheets/files';
import { WORKBOOK_SHEETS_MAX } from '@livedoc/sheets';
import { useSheetController } from '@/components/sheets/sheet-controller';
import type { SheetsBridge } from '@/hooks/sheets/useSheetsBridge';
import { useLatest } from '@/hooks/ui/useLatest';
import { apiConvertWorkbook } from '@/lib/api/workbook';
import { postSheetThreadsFromFile } from '@/lib/api/sheet-threads';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { saveLocationOfNewFrom } from '@/lib/new-document/new-document-location';
import { isOfflineIdSync } from '@/lib/offline/offline-store';
import {
  keepImportedReport,
  readImportFile,
  withPicturesStored,
} from '@/lib/spreadsheet/import-into-spreadsheet';
import {
  IMPORT_FAILED,
  IMPORT_LOCATION_TELEMETRY,
  IMPORT_NO_ROOM,
  importingNotice,
} from '@/lib/spreadsheet/import-words';
import {
  openSpreadsheetFile,
  spreadsheetNameFor,
  SPREADSHEET_FILE_TELEMETRY,
} from '@/lib/spreadsheet/open-spreadsheet-file';
import { track } from '@/lib/telemetry';

import { useSheetBarActionsContext } from '../useSheetBarActions';
import { ImportFileDialog, type ImportChoice } from './ImportFileDialog';

type Open = { file: File | null; busy: string | null; problem: string | null };

const CELLS: ReadonlySet<ImportLocation> = new Set([
  'replaceSheet',
  'appendRows',
  'atSelectedCell',
]);

export function useSpreadsheetImport({
  bridge,
  record: current,
  onWorkbook,
}: {
  bridge: SheetsBridge;
  // The spreadsheet's record: the format a Replace Spreadsheet goes back to on Undo.
  record: WorkbookRecord;
  onWorkbook: ((workbook: WorkbookRecord) => void) | undefined;
}): {
  actions: OfficeActions;
  dialog: ReactNode;
  drop: { onDragOver: (e: DragEvent) => void; onDrop: (e: DragEvent) => void } | null;
} {
  const c = useSheetController();
  const bar = useSheetBarActionsContext();
  const [open, setOpen] = useState<Open | null>(null);
  const can = c.canEdit && c.canShape && !!bar;
  const { scope } = bridge;
  const offline = isOfflineIdSync(scope.documentId);

  const say = (patch: Partial<Open>) => setOpen((o) => (o ? { ...o, ...patch } : o));
  const done = (location: ImportLocation, imported: keyof typeof SPREADSHEET_FILE_TELEMETRY) => {
    track('Spreadsheet', 'Imported', SPREADSHEET_FILE_TELEMETRY[imported]);
    track('Spreadsheet', 'Imported', IMPORT_LOCATION_TELEMETRY[location]);
    setOpen(null);
  };

  const asNew = async (file: File, choice: ImportChoice) => {
    const name = spreadsheetNameFor(file.name);
    const opened = await openSpreadsheetFile(
      scope.ownerId,
      file,
      await saveLocationOfNewFrom(scope.ownerId, scope.documentId),
      (share) => say({ busy: importingNotice(name, share) }),
      { text: choice.text },
    );
    if (!opened.ok) return say({ busy: null, problem: opened.message });
    track('Spreadsheet', 'Created', 'Import');
    done('newSpreadsheet', opened.imported);
    window.location.assign(`/document/${opened.documentId}`);
  };

  const run = async (file: File, choice: ImportChoice) => {
    const { location } = choice;
    const name = spreadsheetNameFor(file.name);
    say({ busy: importingNotice(name, 0), problem: null });
    if (location === 'newSpreadsheet') return asNew(file, choice);
    const read = await readImportFile(file, choice.text);
    if (!read.ok) return say({ busy: null, problem: read.message });
    const { made, imported, record } = read.read;
    if (CELLS.has(location)) {
      const at = c.selectionNow().active;
      const landed = importedCells(c.workbook, c.sheet.id, location as CellsLocation, at, made);
      const left = cellsOnlyLoss(made);
      if (landed && landed.edits.length > 0) {
        if (!c.writeAll(landed.edits, 'Import', { unchecked: true })) {
          debugLog('[workbook] import refused', { location, rejection: 'write_refused' });
          return say({ busy: null });
        }
        const r = landed.range;
        c.setSelection({ ranges: [r], active: { r: r.r1, c: r.c1 }, anchor: { r: r.r1, c: r.c1 } });
        if (landed.truncated)
          c.toast('A sheet holds up to its limits in rows and columns: the import was cut there');
      }
      debugLog('[workbook] import', {
        location,
        format: imported,
        cells: made.sheets[0]?.cells.length ?? 0,
      });
      keepImportedReport(scope.documentId, name, [...made.losses, ...(left ? [left] : [])]);
      done(location, imported);
      c.focusGrid();
      return;
    }
    const replacing = location === 'replaceSpreadsheet';
    const sheets = c.workbook.sheetList();
    const withPictures = await withPicturesStored(made, scope);
    const joining = sheetsToJoin(withPictures, {
      titles: replacing ? [] : sheets.map((s) => s.title),
      layouts: replacing ? [] : sheets.map((s) => s.layout),
      // A replaced spreadsheet keeps its open sheet until the file's are in (D592).
      room: replacing ? WORKBOOK_SHEETS_MAX - 1 : WORKBOOK_SHEETS_MAX - sheets.length,
      comments: !offline,
    });
    if (joining.sheets.length === 0) return say({ busy: null, problem: IMPORT_NO_ROOM });
    let placed;
    try {
      placed = await bar!.importSheets(joining.sheets, replacing, (share) =>
        say({ busy: importingNotice(name, share) }),
      );
    } catch (error) {
      debugLog('[workbook] import refused', { location, error: String(error) });
      return say({ busy: null, problem: IMPORT_FAILED });
    }
    const steps: ImportStep[] = [placed.step];
    // A replaced spreadsheet takes the file's format; a CSV or TSV leaves it as it is (D592).
    const from = current.format;
    const to = imported === 'csv' || imported === 'tsv' ? null : record.format;
    if (replacing && from && to && !WorkbookRecord.sameStandard(from, to)) {
      const flip = async (format: typeof to) =>
        onWorkbook?.((await apiConvertWorkbook(scope, format)).workbook);
      // An undo or a redo whose format did not change is said in the log; its sheets still moved.
      const replay = (format: typeof to) =>
        flip(format).catch((e: unknown) => {
          debugLog('[workbook] import convert not replayed', { format, error: String(e) });
          c.toast(IMPORT_FAILED);
        });
      try {
        await flip(to);
        steps.push({ undo: () => replay(from), redo: () => replay(to) });
      } catch (error) {
        debugLog('[workbook] import refused', {
          location,
          rejection: 'convert',
          error: String(error),
        });
        void placed.step.undo();
        return say({ busy: null, problem: IMPORT_FAILED });
      }
    }
    bridge.pushUndo({
      // One after another, so the format and the sheets never cross.
      undo: () => void [...steps].reverse().reduce((at, s) => at.then(s.undo), Promise.resolve()),
      redo: () => void steps.reduce((at, s) => at.then(s.redo), Promise.resolve()),
    });
    // Each sheet's comments, once its cells are there ("Comments in the file").
    const losses: FileLoss[] = [...withPictures.losses, ...joining.losses];
    for (const sheet of joining.sheets)
      for (const batch of threadBatches(sheet.threads ?? []))
        await postSheetThreadsFromFile({ ...scope, tabId: null }, sheet.id, batch).catch(
          (error: unknown) => {
            debugLog('[workbook] import threads refused', { error: String(error) });
            losses.push({ k: 'threads_left', sheet: sheet.title, count: batch.length });
          },
        );
    debugLog('[workbook] import', { location, format: imported, sheets: joining.sheets.length });
    keepImportedReport(scope.documentId, name, losses);
    done(location, imported);
  };

  const latest = useLatest({ run });
  const actions = useMemo<OfficeActions>(
    () =>
      can ? { import: { run: () => setOpen({ file: null, busy: null, problem: null }) } } : {},
    [can],
  );
  const drop = can
    ? {
        onDragOver: (e: DragEvent) => {
          if (!e.dataTransfer.types.includes('Files')) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
        },
        onDrop: (e: DragEvent) => {
          const file = e.dataTransfer.files[0];
          if (!file) return;
          e.preventDefault();
          setOpen({ file, busy: null, problem: null });
        },
      }
    : null;
  const dialog = open ? (
    <ImportFileDialog
      file={open.file}
      busy={open.busy}
      problem={open.problem}
      onFile={(file) => say({ file, problem: null })}
      onImport={(choice) => {
        if (open.file) void latest.current.run(open.file, choice);
      }}
      onClose={() => {
        if (open.busy) return;
        setOpen(null);
        c.focusGrid();
      }}
    />
  ) : null;
  return { actions, dialog, drop };
}
