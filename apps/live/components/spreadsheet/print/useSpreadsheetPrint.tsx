'use client';

// File › Print, the toolbar's Print, Ctrl+P, Download › PDF and Keep a PDF copy in LiveDoc
// (docs/specs/029-sheets/files-and-print.md "Print", "Download", D594, D596): the print settings view on the open
// sheet's settings; Next, Export or Keep keeps what changed on the sheet for an Editor (one undo step), makes one PDF
// of the pages with LiveDoc's one writer, and hands it to the browser's print (its pages as pictures where the browser
// cannot print a PDF), downloads it, or stores it as a PDF document beside the spreadsheet. Set Custom Page Breaks
// drafts the open sheet's breaks in the break view (D598), kept with the rest.
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import {
  resolvePrint,
  storedPrint,
  type PrintArea,
  type PrintBreaks,
  type ResolvedPrint,
  type Sheet,
} from '@livedoc/sheets';
import type { SheetController } from '@/components/sheets/sheet-controller';
import { readWorkbook } from '@/components/sheets/read-workbook';
import { useToast } from '@/hooks/ui/useToast';
import { debugLog } from '@/lib/debug-log';
import { downloadBlob } from '@/lib/download-blob';
import {
  KEEP_PDF_COPY_ITEM,
  keepPdfCopy,
  keptCopy,
  pdfCopySubject,
  type PdfCopySource,
} from '@/lib/pdf-document/keep-pdf-copy';
import type { OpenedPdf } from '@/lib/pdf-document/open-pdf-file';
import { isOfflineId } from '@/lib/offline/offline-store';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import {
  printInFrame,
  type PdfPrintContent,
  type PrintOutcome,
} from '@/lib/pdf-document/print-frame';
import { startPdfEngineWorker } from '@/lib/pdf-document/pdf-engine-client';
import { pdfPagesAsPictures } from '@/lib/text-document/print/print-pictures';
import { printDocument, type PrintWhat } from '@/lib/spreadsheet/print/print-document';
import {
  browserObjectDrawing,
  canvasMeasure,
  writeSheetsPdf,
  type PrintImageAccess,
  type SheetsPdf,
} from '@/lib/spreadsheet/print/print-pdf';
import type { PrintMeasure } from '@/lib/spreadsheet/print/print-page-items';
import { track } from '@/lib/telemetry';
import { sheetBreaks } from '@/lib/spreadsheet/print/print-breaks';
import { sheetsInBarOrder } from '@/lib/spreadsheet/sheets-in-bar-order';
import { printPageItems } from '@/lib/spreadsheet/print/print-page-items';
import { PrintBreaksView } from './PrintBreaksView';
import { PrintImageAccessContext } from './PrintObjectView';
import { PrintSettingsPanel } from './PrintSettingsPanel';
import { PrintSettingsView, type PrintPurpose, type PrintSaid } from './PrintSettingsView';
import { useSpreadsheetPrintSource } from './spreadsheet-print-context';

export const PRINT_ITEM = 'print';
export const DOWNLOAD_PDF_ITEM = 'download-pdf';

/** What printing needs of the browser, injectable for tests. */
export type SheetsPrintHand = {
  readonly measure: PrintMeasure;
  readonly write: typeof writeSheetsPdf;
  /** How the PDF's charts and images are drawn, their gallery images read with the access. */
  readonly drawing: typeof browserObjectDrawing;
  readonly frame: (content: PdfPrintContent) => Promise<PrintOutcome>;
  readonly printsPdf: () => boolean;
  readonly pictures: (bytes: Uint8Array<ArrayBuffer>) => Promise<PdfPrintContent | null>;
  readonly download: (blob: Blob, name: string) => void;
  readonly now: () => Date;
  /** Stores a PDF as a PDF document beside the spreadsheet (Keep a PDF copy in LiveDoc). */
  readonly keep: (bytes: Uint8Array<ArrayBuffer>, source: PdfCopySource) => Promise<OpenedPdf>;
  /** Whether the spreadsheet is kept in This Browser, where its copy is kept too. */
  readonly local: (documentId: string) => Promise<boolean>;
  /** The site's address, the copy's Subject names the spreadsheet by. */
  readonly origin: () => string;
  /** Opens a document in a new browser tab. */
  readonly openTab: (documentId: string) => void;
};

const browserHand = (): SheetsPrintHand => ({
  measure: canvasMeasure(),
  write: writeSheetsPdf,
  drawing: browserObjectDrawing,
  frame: (content) => printInFrame(content),
  printsPdf: () => navigator.pdfViewerEnabled !== false,
  pictures: async (bytes) => {
    const pictures = await pdfPagesAsPictures(bytes, startPdfEngineWorker());
    return pictures ? { way: 'pictures', pictures } : null;
  },
  download: downloadBlob,
  now: () => new Date(),
  keep: (bytes, source) => keepPdfCopy(bytes, source),
  local: isOfflineId,
  origin: () => window.location.origin,
  openTab: (documentId) => void window.open(`/document/${documentId}`, '_blank', 'noopener'),
});

type Open = {
  readonly purpose: PrintPurpose;
  readonly draft: ResolvedPrint;
  readonly what: PrintWhat;
  readonly said: PrintSaid;
  /** The open sheet's custom page breaks, drafted (D598). */
  readonly breaks: PrintBreaks;
  /** The break view's own draft while it is open. */
  readonly breaking: PrintBreaks | null;
};

// The breaks with ids no longer on the sheet left out.
const breaksOn = (sheet: Sheet, breaks: PrintBreaks): PrintBreaks => {
  const rows = new Set(sheet.layout.rows);
  const cols = new Set(sheet.layout.cols);
  return {
    rows: (breaks.rows ?? []).filter((id) => rows.has(id)),
    cols: (breaks.cols ?? []).filter((id) => cols.has(id)),
  };
};
// A tile of the break view drawn as the sheet at the print's scale: no margins, header, footer or placing.
const TILE_MARGINS = { t: 0, r: 0, b: 0, l: 0 };
const NO_FIELDS = { title: '', sheet: '', date: '', time: '' };

/** The selection's range, when it covers more than one cell: what Selected Cells prints. */
function selectedArea(c: SheetController): PrintArea | null {
  const range = c.selection.ranges.at(-1);
  if (!range) return null;
  const area = {
    r1: Math.min(range.r1, range.r2),
    c1: Math.min(range.c1, range.c2),
    r2: Math.max(range.r1, range.r2),
    c2: Math.max(range.c1, range.c2),
  };
  return area.r1 === area.r2 && area.c1 === area.c2 ? null : area;
}

/** The sheets a print covers: the open one, or every sheet not hidden in the sheet bar's order. */
function sheetsOf(c: SheetController, what: PrintWhat, tabOrder: readonly string[]): Sheet[] {
  return what === 'workbook' ? sheetsInBarOrder(c.workbook, tabOrder) : [c.sheet];
}

export function useSpreadsheetPrint(
  c: SheetController,
  access: PrintImageAccess,
  hand: SheetsPrintHand | null = null,
): { readonly actions: OfficeActions; readonly view: ReactNode } {
  const [open, setOpen] = useState<Open | null>(null);
  const [browser] = useState(browserHand);
  const use = hand ?? browser;
  const { name, tabOrder } = useSpreadsheetPrintSource();
  const locale = c.workbook.locale;
  const font = c.font ?? 'Arial';
  const title = name || 'Untitled spreadsheet';

  const start = useCallback(
    (purpose: Open['purpose']) => {
      debugLog('[sheets-print] open', { purpose });
      setOpen({
        purpose,
        draft: resolvePrint(c.sheet.layout.print, locale),
        what: 'sheet',
        said: null,
        breaks: c.sheet.layout.print?.breaks ?? {},
        breaking: null,
      });
    },
    [c.sheet.layout.print, locale],
  );
  const actions = useMemo(
    (): OfficeActions => ({
      [PRINT_ITEM]: { run: () => start('print') },
      [DOWNLOAD_PDF_ITEM]: { run: () => start('export') },
      [KEEP_PDF_COPY_ITEM]: { run: () => start('keep') },
    }),
    [start],
  );

  // The selection read by value: a new range object over the same cells keeps the pages.
  const picked = selectedArea(c);
  const [r1, c1, r2, c2] = picked ? [picked.r1, picked.c1, picked.r2, picked.c2] : [-1, -1, -1, -1];
  const selection = useMemo(() => (r1 < 0 ? null : { r1, c1, r2, c2 }), [r1, c1, r2, c2]);
  const what = open?.what === 'selection' && !selection ? 'sheet' : (open?.what ?? 'sheet');
  const sheets = open ? sheetsOf(c, what, tabOrder) : [];
  const ids = sheets.map((sheet) => sheet.id).join(',');
  const stamp = open ? use.now() : null;
  const date = stamp?.toLocaleDateString(locale) ?? '';
  const time = stamp?.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) ?? '';
  const { version, workbook } = c;
  const draft = open?.draft ?? null;
  const { measure } = use;
  // Laying the pages out is cheap (each page is drawn only when shown or printed), so it follows every render.
  const printed = draft
    ? readWorkbook(version, () =>
        printDocument({
          wb: workbook,
          what,
          sheetIds: ids.split(','),
          selection,
          resolved: draft,
          breaks: { sheetId: c.sheet.id, breaks: open?.breaks ?? {} },
          font,
          title,
          date,
          time,
          measure,
        }),
      )
    : null;
  const loading = sheets.some((sheet) => c.store.loading(sheet.id));

  const close = useCallback(() => {
    setOpen(null);
    c.focusGrid();
  }, [c]);
  const say = (said: PrintSaid) => setOpen((now) => (now ? { ...now, said } : now));

  // An Editor's changed settings kept on the open sheet before the PDF is made (D596).
  const keep = (draft: ResolvedPrint, breaks: PrintBreaks) => {
    if (!c.canShape) return;
    const next = storedPrint(draft, locale, breaksOn(c.sheet, breaks));
    if (JSON.stringify(next ?? null) === JSON.stringify(c.sheet.layout.print ?? null)) return;
    if (
      c.write({ kind: 'layout', changes: [{ k: 'print', print: next ?? null }] }, 'PrintSettings')
    )
      debugLog('[sheets-print] kept', { sheetId: c.sheet.id });
  };

  const made = async (subject?: string): Promise<SheetsPdf> => {
    if (!printed?.ok) return { ok: false };
    say('making');
    const pdf = await use.write(printed, title, use.drawing(access), subject);
    if (!pdf.ok) say('failed');
    return pdf;
  };

  const exportPdf = async (bytes?: Uint8Array<ArrayBuffer>) => {
    const pdf = bytes ? { ok: true as const, bytes } : await made();
    if (!pdf.ok) return;
    use.download(new Blob([pdf.bytes], { type: 'application/pdf' }), `${title}.pdf`);
    track('Spreadsheet', 'Exported', 'Pdf');
    close();
  };

  const toast = useToast();
  // Keep a PDF copy in LiveDoc: the PDF Export would write, its Subject naming the spreadsheet, stored beside it.
  const keepCopy = async () => {
    const { ownerId, documentId } = access;
    const pdf = await made(pdfCopySubject(title, documentId, use.origin()));
    if (!pdf.ok) return;
    const kept = await use.keep(pdf.bytes, {
      ownerId,
      name: title,
      local: await use.local(documentId),
    });
    if (!kept.ok) {
      debugLog('[sheets-print] pdf copy refused', { refusal: kept.refusal });
      say('not-kept');
      return;
    }
    debugLog('[sheets-print] pdf copy kept', {
      documentId: kept.documentId,
      bytes: pdf.bytes.byteLength,
    });
    track('Spreadsheet', 'Exported', 'PdfCopy');
    close();
    const key = `pdf-copy-kept:${kept.documentId}`;
    toast.action({
      key,
      message: keptCopy(title),
      actions: [
        {
          label: 'Open',
          ariaLabel: `Open the PDF copy of “${title}”`,
          onSelect: () => {
            toast.dismissAction(key);
            use.openTab(kept.documentId);
          },
        },
      ],
    });
  };

  const [blocked, setBlocked] = useState<Uint8Array<ArrayBuffer> | null>(null);
  const confirm = async () => {
    if (!open) return;
    keep(open.draft, open.breaks);
    if (open.purpose === 'export') return exportPdf();
    if (open.purpose === 'keep') return keepCopy();
    const pdf = await made();
    if (!pdf.ok) return;
    const content: PdfPrintContent | null = use.printsPdf()
      ? { way: 'pdf', bytes: pdf.bytes }
      : await use.pictures(pdf.bytes);
    if (!content) {
      debugLog('[sheets-print] pdf failed', { step: 'pictures' });
      say('failed');
      return;
    }
    // The browser's own print dialog comes next: the view goes first, and comes back to say a blocked print.
    const was = open;
    close();
    const outcome = await use.frame(content);
    debugLog('[sheets-print] printed', { way: content.way, outcome });
    if (outcome === 'blocked') {
      setBlocked(pdf.bytes);
      setOpen({ ...was, said: 'blocked' });
      return;
    }
    track('Spreadsheet', 'Exported', 'Print');
  };

  // The break view: the open sheet laid out with the drafted breaks, each tile drawn at the print's scale.
  const sheetId = c.sheet.id;
  const breaking = open?.breaking ?? null;
  const laid = useMemo(
    () =>
      draft && breaking
        ? readWorkbook(version, () => sheetBreaks(workbook, sheetId, draft, font, breaking))
        : null,
    [version, workbook, sheetId, draft, font, breaking],
  );
  const scale = laid?.scale ?? 1;
  const drawTile = useCallback(
    (rows: readonly number[], cols: readonly number[]) =>
      readWorkbook(version, () =>
        printPageItems({
          wb: workbook,
          page: { sheetId, rows, cols, repeatRows: [], repeatCols: [], band: { r: 0, c: 0 } },
          resolved: {
            ...draft!,
            margins: TILE_MARGINS,
            head: {},
            foot: {},
            align: { h: 'l', v: 't' },
          },
          scale,
          font,
          number: 1,
          count: 1,
          fields: NO_FIELDS,
          measure,
        }),
      ),
    [version, workbook, sheetId, draft, scale, font, measure],
  );
  const setBreaking = (next: PrintBreaks | null) =>
    setOpen((now) => (now ? { ...now, breaking: next } : now));
  const breaksView =
    open && laid && breaking ? (
      <PrintBreaksView
        breaks={breaking}
        laid={laid}
        ids={{ rows: c.sheet.layout.rows, cols: c.sheet.layout.cols }}
        draw={drawTile}
        onBreaks={setBreaking}
        onCancel={() => setBreaking(null)}
        onReset={() => {
          debugLog('[sheets-print] breaks reset', { sheetId });
          setBreaking({});
        }}
        onConfirm={() => {
          const kept = breaksOn(c.sheet, breaking);
          debugLog('[sheets-print] breaks', {
            rows: kept.rows?.length ?? 0,
            cols: kept.cols?.length ?? 0,
          });
          setOpen({ ...open, breaks: kept, breaking: null, said: null });
        }}
      />
    ) : null;
  const custom = (open?.breaks.rows?.length ?? 0) + (open?.breaks.cols?.length ?? 0) > 0;
  const breaksOffered = what === 'sheet' && printed?.ok === true && (printed.count > 1 || custom);

  const frozen = {
    rows: (c.sheet.layout.frozenRows ?? 0) > 0,
    cols: (c.sheet.layout.frozenCols ?? 0) > 0,
  };
  const view =
    open && printed ? (
      <PrintSettingsView
        purpose={open.purpose}
        draft={open.draft}
        document={printed}
        said={open.said}
        loading={loading}
        onCancel={close}
        onConfirm={() => void confirm()}
        onExport={() => void exportPdf(blocked ?? undefined)}
        breaking={breaksView}
        panel={
          <PrintSettingsPanel
            draft={open.draft}
            onDraft={(draft) => setOpen({ ...open, draft, said: null })}
            what={what}
            onWhat={(next) => setOpen({ ...open, what: next, said: null })}
            selectionOffered={selection !== null}
            frozen={frozen}
            {...(breaksOffered ? { onSetBreaks: () => setBreaking(open.breaks) } : {})}
          />
        }
      />
    ) : null;
  return {
    actions,
    view: view ? (
      <PrintImageAccessContext.Provider value={access}>{view}</PrintImageAccessContext.Provider>
    ) : null,
  };
}
