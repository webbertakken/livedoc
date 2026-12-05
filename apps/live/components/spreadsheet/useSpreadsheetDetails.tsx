'use client';

// File › Details (docs/specs/029-sheets/files-and-print.md "Copies, sharing and publishing"): the shell's dialog, read
// only, for every level. The shell's rows (owner, location, created, modified as the last save) come first, then the
// spreadsheet's own: its format in words and how many sheets it holds, hidden ones included, counted as it opens.
import { useCallback, useMemo, useState } from 'react';
import type { WorkbookFormat } from '@livedoc/sheets';
import { lazyPart } from '@/lib/lazy-part';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import {
  officeDetailsRows,
  type OfficeDetailsRow,
  type OfficeDocumentFacts,
  type OfficeWhen,
} from '@/lib/office/office-details';
import { track } from '@/lib/telemetry';

// Drawn only when asked for: loaded on first use (performance.md "Loaded on first use").
const OfficeDetailsDialog = lazyPart('OfficeDetailsDialog', () =>
  import('@/components/office/OfficeDetailsDialog').then((m) => m.OfficeDetailsDialog),
);

/** File › Details's item. */
export const DETAILS_ITEM = 'details';

const FORMAT_WORDS: Record<WorkbookFormat, string> = {
  ods: 'OpenDocument spreadsheet (.ods)',
  fods: 'Flat OpenDocument spreadsheet (.fods)',
  xlsx: 'Excel workbook (.xlsx)',
};

/** The spreadsheet's own rows: its format, and its sheets. */
export function spreadsheetDetailsRows(
  format: WorkbookFormat,
  sheets: number,
  locale?: string,
): OfficeDetailsRow[] {
  return [
    { label: 'Format', value: FORMAT_WORDS[format] },
    { label: 'Sheets', value: new Intl.NumberFormat(locale).format(sheets) },
  ];
}

export function useSpreadsheetDetails({
  facts,
  format,
  sheets,
  onDone,
  when,
}: {
  /** The shell's facts; null where the editor page hands none (the other pane of a split): no Details there. */
  facts: OfficeDocumentFacts | null;
  format: WorkbookFormat;
  /** How many sheets the workbook holds now, hidden ones included. */
  sheets: () => number;
  /** Hands the focus back to the grid. */
  onDone: () => void;
  when?: OfficeWhen;
}) {
  const [counted, setCounted] = useState<number | null>(null);

  const open = useCallback(() => {
    const count = sheets();
    track('UI', 'Used', 'SpreadsheetDetails');
    debugLog('[spreadsheet] details', { format, sheets: count });
    setCounted(count);
  }, [sheets, format]);

  const actions = useMemo(
    (): OfficeActions => (facts ? { [DETAILS_ITEM]: { run: open } } : {}),
    [facts, open],
  );

  const close = () => {
    setCounted(null);
    onDone();
  };
  const dialog =
    counted !== null && facts ? (
      <OfficeDetailsDialog
        rows={[
          ...officeDetailsRows(facts, null, when),
          ...spreadsheetDetailsRows(format, counted, when?.locale),
        ]}
        onClose={close}
      />
    ) : null;
  return { actions, dialog };
}
