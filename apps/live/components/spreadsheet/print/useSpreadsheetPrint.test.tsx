// @vitest-environment jsdom
// docs/specs/029-sheets/files-and-print.md "Print", "Download" (D594, D596): Print and Download › PDF open the print
// settings view on the open sheet's settings; Next prints and Export downloads one PDF of its pages; an Editor's
// changed settings are kept on the sheet; failures and a blocked print are said in the bar. Keep a PDF copy in LiveDoc
// stores the same PDF as a PDF document, its Subject naming the spreadsheet, said by a toast with Open.
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  makeSheet,
  renderSheet,
  stubResizeObserver,
  type SheetHarness,
  type SheetParts,
} from '@/components/sheets/sheet-ui-test-utils';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { ToastProvider } from '@/hooks/ui/useToast';
import { KEEP_PDF_COPY_ITEM, KEEP_PDF_FAILED_COPY } from '@/lib/pdf-document/keep-pdf-copy';
import type { OpenedPdf } from '@/lib/pdf-document/open-pdf-file';
import type { PdfPrintContent, PrintOutcome } from '@/lib/pdf-document/print-frame';
import type { ObjectDrawing } from '@/lib/spreadsheet/print/print-object-pictures';
import { SpreadsheetPrintContext } from './spreadsheet-print-context';
import {
  DOWNLOAD_PDF_ITEM,
  PRINT_ITEM,
  useSpreadsheetPrint,
  type SheetsPrintHand,
} from './useSpreadsheetPrint';
import {
  PRINT_BLOCKED,
  PRINT_FAILED,
  PRINT_SETTINGS_TITLE,
  PRINT_TOO_LONG,
} from './PrintSettingsView';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
import { track } from '@/lib/telemetry';

beforeAll(stubResizeObserver);
beforeEach(() => vi.mocked(track).mockClear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const BYTES = new Uint8Array([37, 80, 68, 70]);
const ACCESS = { ownerId: 'owner1', documentId: 'doc1', shareCode: null };
const DRAWING: ObjectDrawing = {
  image: async () => undefined,
  decode: () => Promise.reject(new Error('none')),
  canvas: () => {
    throw new Error('none');
  },
};

function fakeHand(
  opts: {
    written?: boolean;
    outcome?: PrintOutcome;
    printsPdf?: boolean;
    kept?: OpenedPdf;
    local?: boolean;
  } = {},
) {
  const frame = vi.fn(async (_content: PdfPrintContent) => opts.outcome ?? 'printed');
  const download = vi.fn();
  const write = vi.fn(
    async (
      doc: { count: number; page: (i: number) => unknown },
      _title?: string,
      _drawing?: ObjectDrawing,
      _subject?: string,
    ) => {
      for (let i = 0; i < doc.count; i++) doc.page(i);
      return opts.written === false
        ? ({ ok: false } as const)
        : ({ ok: true, bytes: BYTES } as const);
    },
  );
  const pictures = vi.fn(async () => ({ way: 'pictures' as const, pictures: [] }));
  const keep = vi.fn(
    async (): Promise<OpenedPdf> =>
      opts.kept ?? { ok: true, documentId: 'copy1', held: false, tabId: 't1', bytes: BYTES },
  );
  const openTab = vi.fn();
  const hand: SheetsPrintHand = {
    measure: (text, font) => text.length * font.px * 0.5,
    write,
    drawing: () => DRAWING,
    frame,
    printsPdf: () => opts.printsPdf ?? true,
    pictures,
    download,
    now: () => new Date(Date.UTC(2026, 10, 29, 12, 0)),
    keep,
    local: async () => opts.local ?? false,
    origin: () => 'https://docs.example',
    openTab,
  };
  return { hand, frame, download, write, pictures, keep, openTab };
}

async function setup(
  hand: SheetsPrintHand,
  opts: {
    canShape?: boolean;
    cells?: Record<string, string>;
    notes?: Record<string, string>;
    rows?: number;
    cols?: number;
  } = {},
) {
  const h: SheetHarness = await makeSheet({
    rows: opts.rows ?? 6,
    cols: opts.cols ?? 4,
    cells: opts.cells ?? { A1: 'Rent', B2: '12' },
    ...(opts.notes ? { notes: opts.notes } : {}),
  });
  let actions: OfficeActions = {};
  function Printing({ c }: { c: SheetParts['c'] }) {
    const print = useSpreadsheetPrint(c, ACCESS, hand);
    actions = print.actions;
    return print.view;
  }
  renderSheet(
    h,
    (p) => (
      <ToastProvider>
        <SpreadsheetPrintContext.Provider value={{ name: 'Budget', tabOrder: [] }}>
          <Printing c={p.c} />
        </SpreadsheetPrintContext.Provider>
      </ToastProvider>
    ),
    { canEdit: true, ...(opts.canShape === undefined ? {} : { canShape: opts.canShape }) },
  );
  return { h, actions: () => actions };
}

/** A browser whose view holds only the pages numbered here; jsdom has no observer, so there every page is drawn. */
function pagesInView(...numbers: number[]) {
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      private readonly report: (entries: { isIntersecting: boolean }[]) => void;
      constructor(report: (entries: { isIntersecting: boolean }[]) => void) {
        this.report = report;
      }
      observe(page: HTMLElement) {
        this.report([{ isIntersecting: numbers.includes(Number(page.dataset.printPage)) }]);
      }
      disconnect() {}
    },
  );
}

const view = () => screen.queryByRole('dialog', { name: PRINT_SETTINGS_TITLE });
const button = (name: string) => screen.getByRole('button', { name });

describe('the print settings view', () => {
  it('opens from Print with Next, previews the pages, and Next prints the PDF', async () => {
    const fake = fakeHand();
    const { actions } = await setup(fake.hand);
    act(() => actions()[PRINT_ITEM]!.run());
    expect(view()).not.toBeNull();
    expect(screen.getByRole('img', { name: 'Page 1 of 1' })).toBeTruthy();
    await act(async () => fireEvent.click(button('Next')));
    expect(fake.write).toHaveBeenCalledTimes(1);
    expect(fake.write.mock.calls[0]![2]).toBe(DRAWING);
    expect(fake.frame).toHaveBeenCalledWith({ way: 'pdf', bytes: BYTES });
    expect(view()).toBeNull();
    expect(track).toHaveBeenCalledWith('Spreadsheet', 'Exported', 'Print');
  });

  it('opens from Download › PDF with Export, which downloads the PDF by the spreadsheet’s name', async () => {
    const fake = fakeHand();
    const { actions } = await setup(fake.hand);
    act(() => actions()[DOWNLOAD_PDF_ITEM]!.run());
    await act(async () => fireEvent.click(button('Export')));
    expect(fake.download).toHaveBeenCalledWith(expect.any(Blob), 'Budget.pdf');
    expect(fake.frame).not.toHaveBeenCalled();
    expect(track).toHaveBeenCalledWith('Spreadsheet', 'Exported', 'Pdf');
    expect(view()).toBeNull();
  });

  it('opens from Keep a PDF copy with Keep, which stores the PDF beside the spreadsheet and says so with Open', async () => {
    const fake = fakeHand();
    const { actions } = await setup(fake.hand);
    act(() => actions()[KEEP_PDF_COPY_ITEM]!.run());
    await act(async () => fireEvent.click(button('Keep')));
    expect(fake.write.mock.calls[0]![3]).toBe(
      'Made from Budget (https://docs.example/document/doc1)',
    );
    expect(fake.keep).toHaveBeenCalledWith(BYTES, {
      ownerId: 'owner1',
      name: 'Budget',
      local: false,
    });
    expect(fake.download).not.toHaveBeenCalled();
    expect(view()).toBeNull();
    expect(track).toHaveBeenCalledWith('Spreadsheet', 'Exported', 'PdfCopy');
    expect(screen.getByText('Kept a PDF copy of “Budget”.')).toBeTruthy();
    fireEvent.click(button('Open the PDF copy of “Budget”'));
    expect(fake.openTab).toHaveBeenCalledWith('copy1');
  });

  it('keeps the copy in This Browser for a spreadsheet kept there', async () => {
    const fake = fakeHand({ local: true });
    const { actions } = await setup(fake.hand);
    act(() => actions()[KEEP_PDF_COPY_ITEM]!.run());
    await act(async () => fireEvent.click(button('Keep')));
    expect(fake.keep.mock.calls[0]).toEqual([BYTES, expect.objectContaining({ local: true })]);
  });

  it('says a copy that could not be kept, and stays open', async () => {
    const fake = fakeHand({ kept: { ok: false, refusal: 'files_unavailable' } });
    const { actions } = await setup(fake.hand);
    act(() => actions()[KEEP_PDF_COPY_ITEM]!.run());
    await act(async () => fireEvent.click(button('Keep')));
    expect(screen.getAllByRole('status').some((s) => s.textContent === KEEP_PDF_FAILED_COPY)).toBe(
      true,
    );
    expect(view()).not.toBeNull();
    expect(track).not.toHaveBeenCalledWith('Spreadsheet', 'Exported', 'PdfCopy');
  });

  it('keeps an Editor’s changed settings on the sheet, one change, and opens on them next time (D596)', async () => {
    const fake = fakeHand();
    const { h, actions } = await setup(fake.hand);
    act(() => actions()[PRINT_ITEM]!.run());
    fireEvent.click(screen.getByRole('radio', { name: 'Landscape' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Page Numbers' }));
    await act(async () => fireEvent.click(button('Next')));
    await act(() => h.store.settle());
    const printWrites = h.writes.filter(
      (w) => w.kind === 'layout' && w.changes.some((ch) => ch.k === 'print'),
    );
    expect(printWrites).toHaveLength(1);
    expect(h.ctl().sheet.layout.print).toEqual({
      landscape: true,
      foot: { r: '{page} of {pages}' },
    });
    act(() => actions()[PRINT_ITEM]!.run());
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Landscape' }).checked).toBe(true);
    // Unchanged settings write nothing.
    await act(async () => fireEvent.click(button('Next')));
    await act(() => h.store.settle());
    expect(h.writes.filter((w) => w.kind === 'layout')).toHaveLength(1);
  });

  it('keeps nothing for a Participant, whose changes are for that print alone', async () => {
    const fake = fakeHand();
    const { h, actions } = await setup(fake.hand, { canShape: false });
    act(() => actions()[PRINT_ITEM]!.run());
    fireEvent.click(screen.getByRole('radio', { name: 'Landscape' }));
    await act(async () => fireEvent.click(button('Next')));
    await act(() => h.store.settle());
    expect(h.writes).toHaveLength(0);
    expect(fake.frame).toHaveBeenCalled();
  });

  it('says a PDF that could not be made, and stays open', async () => {
    const fake = fakeHand({ written: false });
    const { actions } = await setup(fake.hand);
    act(() => actions()[PRINT_ITEM]!.run());
    await act(async () => fireEvent.click(button('Next')));
    expect(screen.getByRole('status').textContent).toBe(PRINT_FAILED);
    expect(view()).not.toBeNull();
    expect(fake.frame).not.toHaveBeenCalled();
  });

  it('says a blocked print and offers Export of the same PDF', async () => {
    const fake = fakeHand({ outcome: 'blocked' });
    const { actions } = await setup(fake.hand);
    act(() => actions()[PRINT_ITEM]!.run());
    await act(async () => fireEvent.click(button('Next')));
    expect(screen.getByRole('status').textContent).toBe(PRINT_BLOCKED);
    await act(async () => fireEvent.click(button('Export')));
    expect(fake.write).toHaveBeenCalledTimes(1);
    expect(fake.download).toHaveBeenCalledWith(expect.any(Blob), 'Budget.pdf');
  });

  it('prints the pages as pictures where the browser cannot print a PDF', async () => {
    const fake = fakeHand({ printsPdf: false });
    const { actions } = await setup(fake.hand);
    act(() => actions()[PRINT_ITEM]!.run());
    await act(async () => fireEvent.click(button('Next')));
    expect(fake.pictures).toHaveBeenCalledWith(BYTES);
    expect(fake.frame).toHaveBeenCalledWith({ way: 'pictures', pictures: [] });
  });

  it('offers Selected Cells only for a range, and prints just it', async () => {
    const fake = fakeHand();
    const { h, actions } = await setup(fake.hand);
    act(() => actions()[PRINT_ITEM]!.run());
    const print = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Print' });
    expect([...print.options].map((o) => o.text)).toEqual(['Current Sheet', 'Workbook']);
    fireEvent.click(button('Cancel'));
    act(() => h.select('A1:B2'));
    act(() => actions()[PRINT_ITEM]!.run());
    const again = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Print' });
    expect([...again.options].map((o) => o.text)).toContain('Selected Cells');
    fireEvent.change(again, { target: { value: 'selection' } });
    expect(screen.getAllByRole('img', { name: /^Page / })).toHaveLength(1);
  });

  it('draws only the pages near the view, the others empty sheets of their size', async () => {
    pagesInView(1);
    const fake = fakeHand();
    const { actions } = await setup(fake.hand, { cells: { A1: 'a', A90: 'z' }, rows: 90 });
    act(() => actions()[PRINT_ITEM]!.run());
    fireEvent.change(screen.getByRole('combobox', { name: 'Scale' }), {
      target: { value: 'normal' },
    });
    const pages = screen.getAllByRole('img', { name: /^Page / });
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.map((page) => page.querySelector('svg') !== null)).toEqual(
      pages.map((_, index) => index === 0),
    );
    expect(new Set(pages.map((page) => page.style.aspectRatio)).size).toBe(1);
  });

  it('holds Next back on a print past 1,000 pages', async () => {
    pagesInView();
    const fake = fakeHand();
    const { actions } = await setup(fake.hand, {
      cells: { A1: 'a', Z100: 'z' },
      rows: 100,
      cols: 26,
    });
    act(() => actions()[PRINT_ITEM]!.run());
    fireEvent.change(screen.getByRole('combobox', { name: 'Margins' }), {
      target: { value: 'custom' },
    });
    for (const side of ['Top (in)', 'Bottom (in)', 'Left (in)', 'Right (in)'])
      fireEvent.change(screen.getByRole('spinbutton', { name: side }), { target: { value: '3' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Paper Size' }), {
      target: { value: 'statement' },
    });
    // The scale last, so that no setting before it lays out hundreds of pages.
    fireEvent.change(screen.getByRole('combobox', { name: 'Scale' }), {
      target: { value: 'custom' },
    });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Percent' }), {
      target: { value: '400' },
    });
    // No width left: each column a page of its own, two rows down each, 1,300 pages.
    expect(screen.getByRole('status').textContent).toBe(PRINT_TOO_LONG);
    expect(button('Next')).toHaveProperty('disabled', true);
    expect(screen.queryAllByRole('img', { name: /^Page / })).toHaveLength(0);
  });

  it('cancels with Escape and gives the grid its keys back', async () => {
    const fake = fakeHand();
    const { actions } = await setup(fake.hand);
    act(() => actions()[PRINT_ITEM]!.run());
    fireEvent.keyDown(view()!, { key: 'Escape' });
    expect(view()).toBeNull();
    expect(fake.write).not.toHaveBeenCalled();
  });
});

// files-and-print.md "Set Custom Page Breaks" (D598).
describe('the break view', () => {
  const breaksOf = () => screen.getAllByRole('separator', { name: /^Page break before row/ });

  async function openBreaks(canShape = true) {
    const fake = fakeHand();
    const set = await setup(fake.hand, { cells: { A1: 'a', A90: 'z' }, rows: 90, canShape });
    act(() => set.actions()[PRINT_ITEM]!.run());
    fireEvent.change(screen.getByRole('combobox', { name: 'Scale' }), {
      target: { value: 'normal' },
    });
    fireEvent.click(button('Set Custom Page Breaks'));
    return { ...set, fake };
  }

  it('is offered only for the current sheet on more than one page', async () => {
    const fake = fakeHand();
    const { actions } = await setup(fake.hand);
    act(() => actions()[PRINT_ITEM]!.run());
    expect(screen.queryByRole('button', { name: 'Set Custom Page Breaks' })).toBeNull();
  });

  it('moves a break a row at a time, custom where it lands, and keeps it with Next', async () => {
    const { h } = await openBreaks();
    const [first] = breaksOf();
    expect(first!.getAttribute('aria-valuetext')).toMatch(/automatic$/);
    const was = Number(first!.getAttribute('aria-valuenow'));
    fireEvent.keyDown(first!, { key: 'ArrowUp' });
    const [moved] = breaksOf();
    expect(Number(moved!.getAttribute('aria-valuenow'))).toBe(was - 1);
    expect(moved!.getAttribute('aria-valuetext')).toBe(`row ${was - 1}, custom`);
    fireEvent.click(button('Confirm Breaks'));
    expect(screen.queryByRole('separator')).toBeNull();
    await act(async () => fireEvent.click(button('Next')));
    await act(() => h.store.settle());
    const { layout } = h.ctl().sheet;
    expect(layout.print?.breaks).toEqual({ rows: [layout.rows[was - 2]] });
  });

  it('drops every custom break with Reset Breaks, and Cancel and Escape leave the breaks as they were', async () => {
    const { h } = await openBreaks();
    fireEvent.keyDown(breaksOf()[0]!, { key: 'ArrowUp' });
    fireEvent.click(button('Reset Breaks'));
    expect(breaksOf()[0]!.getAttribute('aria-valuetext')).toMatch(/automatic$/);
    fireEvent.keyDown(breaksOf()[0]!, { key: 'ArrowUp' });
    fireEvent.keyDown(breaksOf()[0]!, { key: 'Escape' });
    expect(view()).not.toBeNull();
    expect(screen.queryByRole('separator')).toBeNull();
    fireEvent.click(button('Set Custom Page Breaks'));
    expect(breaksOf()[0]!.getAttribute('aria-valuetext')).toMatch(/automatic$/);
    fireEvent.click(button('Cancel'));
    await act(async () => fireEvent.click(button('Next')));
    await act(() => h.store.settle());
    expect(h.ctl().sheet.layout.print?.breaks).toBeUndefined();
  });
});

// files-and-print.md "Show Notes" (D599).
describe('Show Notes', () => {
  it('adds the notes’ pages after the cells, and keeps the choice', async () => {
    const fake = fakeHand();
    const { h, actions } = await setup(fake.hand, { notes: { A1: 'Ask Sam' } });
    act(() => actions()[PRINT_ITEM]!.run());
    expect(screen.getAllByRole('img', { name: /^Page / })).toHaveLength(1);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show Notes' }));
    expect(screen.getAllByRole('img', { name: /^Page / })).toHaveLength(2);
    await act(async () => fireEvent.click(button('Next')));
    await act(() => h.store.settle());
    expect(h.ctl().sheet.layout.print).toEqual({ notes: true });
  });
});
