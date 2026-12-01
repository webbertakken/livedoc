// @vitest-environment jsdom
// docs/specs/029-sheets/files-and-print.md "Download", Web Page (D702): the zip downloads as `<spreadsheet>.zip`,
// said while it is made; a workbook too large for it and a failure are said, and nothing downloads.
import { act, cleanup } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { listZip } from '@livedoc/office-packages';
import {
  makeSheet,
  renderSheet,
  stubResizeObserver,
  type SheetParts,
} from '@/components/sheets/sheet-ui-test-utils';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { SpreadsheetPrintContext } from './print/spreadsheet-print-context';
import {
  DOWNLOAD_HTML_ITEM,
  useSpreadsheetWebPage,
  WEB_PAGE_FAILED,
  WEB_PAGE_MAKING,
  WEB_PAGE_TOO_LARGE,
  type WebPageHand,
} from './useSpreadsheetWebPage';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
import { track } from '@/lib/telemetry';
vi.mock('@/lib/spreadsheet/web-page-download', async (real) => {
  const made = await real<typeof import('@/lib/spreadsheet/web-page-download')>();
  return { ...made, webPageZip: vi.fn(made.webPageZip) };
});
import { webPageZip } from '@/lib/spreadsheet/web-page-download';

beforeAll(stubResizeObserver);
beforeEach(() => vi.mocked(track).mockClear());
afterEach(cleanup);

const ACCESS = { ownerId: 'owner1', documentId: 'doc1', shareCode: null };

async function setup(hand: WebPageHand) {
  const h = await makeSheet({ rows: 4, cols: 3, cells: { A1: 'Rent', B1: '12' } });
  let actions: OfficeActions = {};
  const { toast } = h;
  function WebPage({ c }: { c: SheetParts['c'] }) {
    actions = useSpreadsheetWebPage(c, ACCESS, hand).actions;
    return null;
  }
  renderSheet(
    h,
    (p) => (
      <SpreadsheetPrintContext.Provider value={{ name: 'Budget', tabOrder: [] }}>
        <WebPage c={p.c} />
      </SpreadsheetPrintContext.Provider>
    ),
    { canEdit: true },
  );
  return { run: () => act(async () => actions[DOWNLOAD_HTML_ITEM]!.run()), toast };
}

describe('useSpreadsheetWebPage', () => {
  it('downloads the zip of the pages as <spreadsheet>.zip, said while made', async () => {
    const download = vi.fn();
    const { run, toast } = await setup({ image: () => async () => undefined, download });
    await run();
    expect(toast).toHaveBeenCalledWith(WEB_PAGE_MAKING);
    expect(download).toHaveBeenCalledTimes(1);
    const [blob, name] = download.mock.calls[0]! as [Blob, string];
    expect(name).toBe('Budget.zip');
    const listed = listZip(new Uint8Array(await blob.arrayBuffer()));
    expect(listed.ok && listed.entries.map((e) => e.name)).toEqual([
      'Sheet 1.html',
      'resources/sheet.css',
    ]);
    expect(track).toHaveBeenCalledWith('Spreadsheet', 'Exported', 'Html');
  });

  it('says a workbook too large for a web page, and downloads nothing', async () => {
    vi.mocked(webPageZip).mockResolvedValueOnce({ ok: false, cells: 600_000 });
    const download = vi.fn();
    const { run, toast } = await setup({ image: () => async () => undefined, download });
    await run();
    expect(download).not.toHaveBeenCalled();
    expect(toast).toHaveBeenLastCalledWith(WEB_PAGE_TOO_LARGE);
    expect(track).not.toHaveBeenCalled();
  });

  it('says a failure, and downloads nothing', async () => {
    const download = vi.fn(() => {
      throw new Error('no');
    });
    const { run, toast } = await setup({ image: () => async () => undefined, download });
    await run();
    expect(toast).toHaveBeenLastCalledWith(WEB_PAGE_FAILED);
    expect(track).not.toHaveBeenCalled();
  });
});
