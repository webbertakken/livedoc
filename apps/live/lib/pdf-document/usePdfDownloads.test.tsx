// @vitest-environment jsdom
// docs/specs/035-pdf-documents/files-print-and-sync.md "Downloading": File > Download's items, offered only with a
// stored file; PDF without comments asks about recognised words as PDF does; PDF, pages… and Pages as pictures… open
// their dialogs; Pictures and Text read the pages as they stand, and one that cannot be made is said.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PdfChange,
  PdfLiveChanges,
  RecognisedPage,
  type PageBitmap,
  type PageInfo,
  type PageText,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { downloadBlob } from '@/lib/download-blob';
import { track } from '@/lib/telemetry';
import {
  DOWNLOAD_PDF,
  DOWNLOAD_PDF_FLATTENED,
  DOWNLOAD_PDF_PAGES,
  DOWNLOAD_PDF_WITHOUT_COMMENTS,
  DOWNLOAD_PICTURES,
  DOWNLOAD_TEXT,
} from './pdf-menus';
import { pdfMarksStore } from './pdf-marks-store';
import { DOWNLOAD_FAILED_COPY, usePdfDownloads } from './usePdfDownloads';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/lib/download-blob', () => ({ downloadBlob: vi.fn() }));
// The browser's canvas encodes a picture; jsdom has none, so the encoding is proven in a browser.
vi.mock('./pdf-thumbnail-canvas', () => ({
  encodePdfThumbnail: vi.fn(async () => Uint8Array.of(9)),
}));

const STORED = Uint8Array.of(37, 80, 68, 70);
const KEPT = Uint8Array.of(37, 80, 68, 70, 7);
const BITMAP = { width: 1, height: 1, rgba: new Uint8ClampedArray(4), toView: [1, 0, 0, 1, 0, 0] };
const PAGES = [
  { name: 'p:1', label: null, width: 612, height: 792 },
  { name: 'p:2', label: 'ii', width: 612, height: 792 },
] as unknown as PageInfo[];

const engineOf = () => ({
  bake: vi.fn(async () => ({ ok: false as const, refusal: 'unreadable' as const })),
  flatten: vi.fn(async () => null),
  mergeLayers: vi.fn(async (bytes: Uint8Array) => new Uint8Array(bytes)),
  withoutComments: vi.fn(async () => KEPT),
  keepPages: vi.fn(async () => KEPT),
  drawPage: vi.fn(async () => BITMAP as unknown as PageBitmap),
});

const reading = {
  pageText: vi.fn(async (index: number) => ({ text: `Words ${index + 1}` }) as PageText),
};

function downloading({
  doc = PdfLiveChanges.load(),
  readStored = async () => STORED,
  shown = true,
  engine = engineOf(),
}: {
  doc?: ReturnType<typeof PdfLiveChanges.load>;
  readStored?: (() => Promise<Uint8Array<ArrayBuffer>>) | null;
  shown?: boolean;
  engine?: ReturnType<typeof engineOf>;
} = {}) {
  const onProblem = vi.fn();
  const { result } = renderHook(() =>
    usePdfDownloads({
      engine,
      doc,
      shown: shown ? { pages: PAGES, reading } : null,
      marks: pdfMarksStore(doc),
      documentName: 'Lease',
      readStored,
      onProblem,
    }),
  );
  const run = (id: string) => act(async () => result.current.actions[id]!.run());
  return { result, run, engine, onProblem };
}

const words = RecognisedPage.of(
  [{ text: 'Scanned', box: [72, 700, 140, 714], confidence: 0.9, line: true }],
  ['eng'],
  150,
)!;

beforeEach(() => vi.clearAllMocks());

describe('usePdfDownloads', () => {
  it('offers nothing without a stored file, and the PDFs alone until the pages are ready', () => {
    expect(downloading({ readStored: null }).result.current.actions).toEqual({});
    expect(Object.keys(downloading({ shown: false }).result.current.actions)).toEqual([
      DOWNLOAD_PDF,
      DOWNLOAD_PDF_FLATTENED,
      DOWNLOAD_PDF_WITHOUT_COMMENTS,
    ]);
  });

  it('downloads the PDF without comments at once where no page holds recognised words', async () => {
    const { run, engine } = downloading();
    await run(DOWNLOAD_PDF_WITHOUT_COMMENTS);
    expect(engine.withoutComments).toHaveBeenCalledWith(STORED);
    expect(track).toHaveBeenCalledWith('Pdf', 'Exported', 'WithoutComments');
  });

  it('asks about recognised words before a PDF without comments where pages hold some', async () => {
    const doc = PdfLiveChanges.load();
    PdfChange.apply(doc, PdfChange.recognise('p:1', words));
    const { result, run } = downloading({ doc });
    await run(DOWNLOAD_PDF_WITHOUT_COMMENTS);
    expect(result.current.recognised.asking).toBe('without-comments');
  });

  it('opens PDF, pages… and downloads the pages chosen, every page for all', async () => {
    const { result, run, engine } = downloading();
    await run(DOWNLOAD_PDF_PAGES);
    expect(result.current.pages).toMatchObject({ open: true, recognisedOffered: false });
    await act(async () => result.current.pages.onDownload([1], false));
    expect(result.current.pages.open).toBe(false);
    expect(engine.keepPages).toHaveBeenLastCalledWith(STORED, [1]);
    await act(async () => result.current.pages.onDownload(null, false));
    expect(engine.keepPages).toHaveBeenLastCalledWith(STORED, [0, 1]);
    expect(track).toHaveBeenCalledWith('Pdf', 'Exported', 'Pages');
  });

  it('offers recognised text in PDF, pages… where pages hold recognised words', async () => {
    const doc = PdfLiveChanges.load();
    PdfChange.apply(doc, PdfChange.recognise('p:2', words));
    const { result, run } = downloading({ doc });
    await run(DOWNLOAD_PDF_PAGES);
    expect(result.current.pages.recognisedOffered).toBe(true);
    act(() => result.current.pages.onClose());
    expect(result.current.pages.open).toBe(false);
  });

  it('opens Pages as pictures… and downloads the pictures drawn, counted and logged', async () => {
    const { result, run, engine } = downloading();
    await run(DOWNLOAD_PICTURES);
    expect(result.current.pictures.open).toBe(true);
    await act(async () =>
      result.current.pictures.onDownload({ pages: [0], format: 'png', dpi: 72 }),
    );
    expect(result.current.pictures.open).toBe(false);
    expect(engine.drawPage).toHaveBeenCalledWith(0, 1);
    const [blob, name] = vi.mocked(downloadBlob).mock.calls[0]!;
    expect(name).toBe('Lease.png');
    expect(blob.type).toBe('image/png');
    expect(track).toHaveBeenCalledWith('Pdf', 'Exported', 'Pictures');
    expect(vi.mocked(debugLog).mock.calls.map(([line]) => line)).toContainEqual(
      expect.stringMatching(/^\[pdf\] download as=pictures ms=\d+$/),
    );
  });

  it('says pictures that cannot be drawn, and saves nothing', async () => {
    const engine = engineOf();
    engine.drawPage.mockResolvedValue(null as unknown as PageBitmap);
    const { result, onProblem } = downloading({ engine });
    await act(async () =>
      result.current.pictures.onDownload({ pages: null, format: 'jpeg', dpi: 72 }),
    );
    expect(onProblem).toHaveBeenLastCalledWith(DOWNLOAD_FAILED_COPY);
    engine.drawPage.mockRejectedValue(new Error('stopped'));
    await act(async () =>
      result.current.pictures.onDownload({ pages: null, format: 'jpeg', dpi: 72 }),
    );
    expect(onProblem).toHaveBeenLastCalledWith(DOWNLOAD_FAILED_COPY);
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it('downloads the text of every page as read, named as the document', async () => {
    const { run } = downloading();
    await run(DOWNLOAD_TEXT);
    const [blob, name] = vi.mocked(downloadBlob).mock.calls[0]!;
    expect(name).toBe('Lease.txt');
    expect(await blob.text()).toBe('Page 1\nWords 1\n\nPage 2 (ii)\nWords 2\n');
    expect(track).toHaveBeenCalledWith('Pdf', 'Exported', 'Text');
  });

  it('says text that cannot be read, and saves nothing', async () => {
    reading.pageText.mockRejectedValueOnce(new Error('stopped'));
    const { run, onProblem } = downloading();
    await run(DOWNLOAD_TEXT);
    expect(onProblem).toHaveBeenLastCalledWith(DOWNLOAD_FAILED_COPY);
    expect(downloadBlob).not.toHaveBeenCalled();
  });
});
