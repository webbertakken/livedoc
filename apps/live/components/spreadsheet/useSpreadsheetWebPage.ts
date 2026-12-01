// File › Download › Web Page (.html, zipped) (docs/specs/029-sheets/files-and-print.md "Download", Web Page, D702):
// every sheet not hidden, in the sheet bar's order, as a page of a zip made in this browser, its gallery images read
// with the spreadsheet's access; said in a toast while it is made, when it is too large and when it fails.
import { useCallback, useMemo, useRef } from 'react';
import type { SheetController } from '@/components/sheets/sheet-controller';
import { debugLog } from '@/lib/debug-log';
import { downloadBlob } from '@/lib/download-blob';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { browserObjectDrawing, type PrintImageAccess } from '@/lib/spreadsheet/print/print-pdf';
import { sheetsInBarOrder } from '@/lib/spreadsheet/sheets-in-bar-order';
import { webPageZip } from '@/lib/spreadsheet/web-page-download';
import { track } from '@/lib/telemetry';
import { useSpreadsheetPrintSource } from './print/spreadsheet-print-context';

export const DOWNLOAD_HTML_ITEM = 'download-html';
export const WEB_PAGE_MAKING = 'Making the web page…';
export const WEB_PAGE_FAILED = 'The web page couldn’t be made. Try again.';
export const WEB_PAGE_TOO_LARGE =
  'This workbook is too large for a web page. Download it as Excel instead.';

/** What the download needs of the browser, injectable for tests. */
export type WebPageHand = {
  readonly image: (
    access: PrintImageAccess,
  ) => (imageId: string) => Promise<Uint8Array | undefined>;
  readonly download: (blob: Blob, name: string) => void;
};

const browserHand: WebPageHand = {
  image: (access) => browserObjectDrawing(access).image,
  download: downloadBlob,
};

export function useSpreadsheetWebPage(
  c: SheetController,
  access: PrintImageAccess,
  hand: WebPageHand = browserHand,
): { readonly actions: OfficeActions } {
  const { name, tabOrder } = useSpreadsheetPrintSource();
  const making = useRef(false);
  const title = name || 'Untitled spreadsheet';
  const run = useCallback(async () => {
    if (making.current) return;
    making.current = true;
    const started = performance.now();
    c.toast(WEB_PAGE_MAKING);
    try {
      const sheets = sheetsInBarOrder(c.workbook, tabOrder);
      const made = await webPageZip({
        wb: c.workbook,
        sheetIds: sheets.map((sheet) => sheet.id),
        font: c.font ?? 'Arial',
        image: hand.image(access),
      });
      if (!made.ok) {
        debugLog('[sheets-web-page] refused', { cells: made.cells });
        c.toast(WEB_PAGE_TOO_LARGE);
        return;
      }
      hand.download(new Blob([made.bytes], { type: 'application/zip' }), `${title}.zip`);
      track('Spreadsheet', 'Exported', 'Html');
      debugLog('[sheets-web-page] made', {
        sheets: sheets.length,
        bytes: made.bytes.byteLength,
        picturesLeftOut: made.picturesLeftOut,
        ms: Math.round(performance.now() - started),
      });
    } catch (error) {
      debugLog('[sheets-web-page] failed', { error: String(error) });
      c.toast(WEB_PAGE_FAILED);
    } finally {
      making.current = false;
    }
  }, [c, tabOrder, hand, access, title]);
  const actions = useMemo(
    (): OfficeActions => ({ [DOWNLOAD_HTML_ITEM]: { run: () => void run() } }),
    [run],
  );
  return { actions };
}
