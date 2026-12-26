// @vitest-environment jsdom
// docs/specs/035-pdf-documents/performance.md "The first pages"; opening.md "While it opens": the name and the pages
// show before the workspace's code is in; the workspace is asked for once the file is open, mounts under them on
// the engine they opened, and takes their place, the person's place and the keyboard's focus with it.
import { Component, useEffect, type ReactNode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import {
  PageName,
  PdfLiveChanges,
  type PageBitmap,
  type PageInfo,
  type PdfOpened,
} from '@livedoc/pdf-documents';
import { plainDocument } from '@livedoc/pdf-documents/testing';
import { debugLog } from '@/lib/debug-log';
import { writeOfficePanelWidth, writeOpenPanels } from '@/lib/office/office-panel-store';
import { KeptPdfViews } from '@/lib/pdf-document/kept-pdf-views';
import type { PdfDocumentDeps } from '@/lib/pdf-document/pdf-document-deps';
import { PDF_FIRST_PAGE_WAIT_MS } from '@/lib/pdf-document/usePdfFirstPages';
import { PdfFirstPages } from './PdfFirstPages';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
const logged = () =>
  vi.mocked(debugLog).mock.calls.map(([line]) => String(line).replace(/ ms=\d+/, ''));

const code = vi.hoisted(() => ({
  loaded: null as unknown,
  load: null as unknown as (component: unknown) => void,
  fail: null as unknown as (error: unknown) => void,
  asked: vi.fn(),
}));
vi.mock('@/lib/surface-code', () => ({
  loadedPdfWorkspace: () => code.loaded,
  loadPdfWorkspace: () =>
    new Promise((resolve, reject) => {
      code.asked();
      code.load = resolve;
      code.fail = reject;
    }),
}));
const reads = vi.hoisted(() => ({ loadState: vi.fn(), readBlob: vi.fn(), thisBrowser: vi.fn() }));
vi.mock('@/lib/pdf-document/pdf-room-reads', () => ({
  PDF_ROOM_READS: { loadState: reads.loadState, readBlob: reads.readBlob },
}));
vi.mock('@/lib/pdf-document/pdf-home', () => ({ pdfReadsOf: reads.thisBrowser }));
const engine = vi.hoisted(() => ({
  open: vi.fn(),
  drawPage: vi.fn(),
  heldBytes: vi.fn(async () => 0),
  givePixels: vi.fn(async () => {}),
  drawTile: vi.fn(),
  terminate: vi.fn(),
  stopped: false,
}));
const starts = vi.hoisted(() => ({ engine: vi.fn() }));
vi.mock('@/lib/pdf-document/pdf-engine-client', () => ({ startPdfEngineWorker: starts.engine }));

const KEY = 'ab'.repeat(32) as BlobKey;
const PAGES: readonly PageInfo[] = [1, 2, 3].map((object) => ({
  name: PageName.ofObject(object),
  width: 612,
  height: 792,
  rotation: 0,
  label: null,
}));
const OPENED: PdfOpened = { ok: true, pages: PAGES, document: plainDocument };
const PICTURE = { rgba: new Uint8ClampedArray(4), width: 1, height: 1 } as unknown as PageBitmap;
const read = (update: Uint8Array) => ({
  update,
  stateVector: new Uint8Array(),
  storedFile: KEY,
});

/** The workspace as the first pages see it: how it opens the PDF, and the pages it draws. */
const workspace = { deps: null as PdfDocumentDeps | null, kept: null as unknown };
function Workspace({ early = null }: { early?: PdfDocumentDeps | null }) {
  useEffect(() => {
    workspace.deps = early;
    workspace.kept = KeptPdfViews.of('t1');
  }, [early]);
  return (
    <div data-pdf-surface="ready" data-testid="workspace">
      <div data-pdf-pages="3" tabIndex={0}>
        <div data-pdf-page="1" data-pdf-page-drawn="false" />
      </div>
    </div>
  );
}

const props = {
  scope: { ownerId: 'ada', documentId: 'D', tabId: 't1', shareCode: null },
  documentName: 'Lease',
  level: 'edit' as const,
  canReview: true,
  author: 'Ada',
  authorKey: 'key',
  chrome: null,
  present: true,
  sequence: async () => true,
  offer: async () => 'taken' as const,
};

/** Everything under way answered, up to what still waits: a render's effects may ask for more. */
const settle = async () => {
  for (let turn = 0; turn < 4; turn += 1) await act(() => vi.advanceTimersByTimeAsync(0));
};

let answerDraw: (picture: PageBitmap | null) => void = () => {};
let answerOpen: (opened: PdfOpened) => void = () => {};

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  localStorage.clear();
  KeptPdfViews.clear();
  Object.assign(code, { loaded: null });
  Object.assign(workspace, { deps: null, kept: null });
  engine.stopped = false;
  starts.engine.mockReturnValue(engine);
  engine.open.mockImplementation(() => new Promise((resolve) => (answerOpen = resolve)));
  engine.drawPage.mockImplementation(() => new Promise((resolve) => (answerDraw = resolve)));
  reads.loadState.mockResolvedValue(read(PdfLiveChanges.merge([])));
  reads.readBlob.mockImplementation(async () => new Uint8Array(5));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      private readonly report: () => void;
      constructor(report: () => void) {
        this.report = report;
      }
      observe() {
        this.report();
      }
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(800);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const first = () => document.querySelector<HTMLElement>('[data-pdf-first-pages]');
const pageOne = () => document.querySelector<HTMLElement>('[data-pdf-first-page="1"]');

/** The first pages with the file open, page one asked for. */
async function opened(more: Partial<Parameters<typeof PdfFirstPages>[0]> = {}) {
  const shown = render(<PdfFirstPages {...props} {...more} />);
  await settle();
  answerOpen(OPENED);
  await settle();
  return shown;
}

/** Page one drawn, and the workspace in, mounted under it. */
async function underway() {
  const shown = await opened();
  answerDraw(PICTURE);
  await settle();
  code.load(Workspace);
  await settle();
  return shown;
}

/** The workspace's page one on its canvas. */
async function takeOver() {
  document.querySelector<HTMLElement>('[data-pdf-page="1"]')!.dataset.pdfPageDrawn = 'true';
  await settle();
}

describe('a PDF before its workspace', () => {
  it('shows its name and that it is opening at once, the engine starting beside the reads', async () => {
    render(<PdfFirstPages {...props} />);

    expect(screen.queryByRole('heading', { name: 'Lease' })).not.toBeNull();
    expect(screen.queryByText('PDF')).not.toBeNull();
    expect(screen.getByRole('status').textContent).toBe('Opening this PDF…');
    expect(starts.engine).toHaveBeenCalledOnce();
    expect(code.asked).not.toHaveBeenCalled();
    await settle();
  });

  it('draws its first page, and asks for the workspace once the file is open', async () => {
    await opened();
    expect(code.asked).toHaveBeenCalledOnce();
    expect(pageOne()?.dataset.pdfFirstPageDrawn).toBe('false');

    answerDraw(PICTURE);
    await settle();

    expect(pageOne()?.dataset.pdfFirstPageDrawn).toBe('true');
    expect(screen.queryByTestId('workspace')).toBeNull();
    expect(logged()).toEqual(
      expect.arrayContaining([
        '[pdf] first-pages shown=yes why=open',
        '[pdf] first-page-drawn page=1',
      ]),
    );
  });

  it('draws the pages in view alone, and the next as it is scrolled to', async () => {
    await opened();
    expect(document.querySelectorAll('[data-pdf-first-page]')).toHaveLength(1);

    const pages = screen.getByRole('region', { name: 'Pages' });
    pages.scrollTop = 900;
    fireEvent.scroll(pages);
    await settle();

    expect(document.querySelector('[data-pdf-first-page="2"]')).not.toBeNull();
  });

  it('says once that its pages are drawn, whichever is first', async () => {
    await opened();
    answerDraw(PICTURE);
    await settle();
    const pages = screen.getByRole('region', { name: 'Pages' });
    pages.scrollTop = 900;
    fireEvent.scroll(pages);
    await settle();
    answerDraw(PICTURE);
    await settle();

    expect(document.querySelectorAll('[data-pdf-first-page-drawn="true"]')).toHaveLength(2);
    expect(logged().filter((line) => line.startsWith('[pdf] first-page-drawn'))).toHaveLength(1);
  });

  it('still reads as opening to assistive technology, its pages scrolled by keyboard', async () => {
    await opened();

    expect(screen.getByRole('status').textContent).toBe('Opening this PDF…');
    expect(screen.getByRole('region', { name: 'Pages' }).tabIndex).toBe(0);
  });

  it('keeps the places of the panels remembered open', async () => {
    writeOpenPanels('PdfDocument', { left: 'thumbnails', right: 'comments' });
    writeOfficePanelWidth(400);
    render(<PdfFirstPages {...props} />);

    const widths = [...first()!.querySelectorAll<HTMLElement>('[style*="width"]')].map(
      (place) => place.style.width,
    );
    expect(widths).toEqual(['260px', '400px']);
    await settle();
  });

  it('reads a PDF in This Browser from this browser', async () => {
    const readBlob = vi.fn(async () => new Uint8Array(3));
    const loadState = vi.fn(async () => read(PdfLiveChanges.merge([])));
    reads.thisBrowser.mockReturnValue({ loadState, readBlob });
    await opened({ home: 'this-browser' });

    expect(reads.thisBrowser).toHaveBeenCalledWith('this-browser');
    expect(readBlob).toHaveBeenCalledWith(props.scope, KEY);
    expect(reads.loadState).not.toHaveBeenCalled();
    expect(pageOne()).not.toBeNull();
  });

  it.each([
    ['while the live changes are read', 0],
    ['while the workspace’s code loads', 1],
  ])('leaves nothing behind when the tab is left %s', async (_when, step) => {
    const { unmount } = step === 0 ? render(<PdfFirstPages {...props} />) : await opened();
    unmount();
    if (step === 1) code.load(Workspace);
    await settle();

    expect(code.asked).toHaveBeenCalledTimes(step);
    expect(screen.queryByTestId('workspace')).toBeNull();
    expect(logged()).toContain('[pdf] early-open-dropped reason=unused');
  });

  it('is no failure of a tab that was left', async () => {
    const { unmount } = await opened();
    unmount();
    code.fail(new Error('Loading chunk 12 failed.'));

    await expect(settle()).resolves.toBeUndefined();
  });

  it('ends its engine when the tab is left before the workspace took it', async () => {
    const { unmount } = await opened();
    unmount();

    expect(engine.terminate).toHaveBeenCalledOnce();
  });
});

describe('the workspace', () => {
  it('mounts under the first pages once page one is drawn, on the engine that has the file open', async () => {
    await underway();

    expect(screen.queryByTestId('workspace')).not.toBeNull();
    expect(first()?.hasAttribute('inert')).toBe(true);
    expect(logged()).toContain('[pdf] workspace-mounted by=drawn');
    const file = await workspace.deps!.readFile(props.scope, KEY);
    expect(file.open(vi.fn()).engine).toBe(engine);
    expect(reads.readBlob).toHaveBeenCalledOnce();
  });

  it('takes the first pages’ place once its own page is drawn', async () => {
    await underway();
    await takeOver();

    expect(first()).toBeNull();
    expect(screen.queryByTestId('workspace')).not.toBeNull();
    expect(logged()).toContain('[pdf] first-pages-gone by=drawn kept=no');
  });

  it('is not kept waiting by a page that takes long to draw', async () => {
    await opened();
    code.load(Workspace);
    await settle();
    expect(screen.queryByTestId('workspace')).toBeNull();

    await act(() => vi.advanceTimersByTimeAsync(PDF_FIRST_PAGE_WAIT_MS));

    expect(screen.queryByTestId('workspace')).not.toBeNull();
    expect(logged()).toContain('[pdf] workspace-mounted by=wait');

    // Page one, drawn at last, mounts nothing a second time.
    answerDraw(PICTURE);
    await settle();
    expect(logged().filter((line) => line.includes('workspace-mounted'))).toHaveLength(1);
  });

  it('is not kept waiting by a page that cannot be drawn', async () => {
    await opened();
    code.load(Workspace);
    answerDraw(null);
    await settle();

    expect(screen.queryByTestId('workspace')).not.toBeNull();
    expect(pageOne()?.dataset.pdfFirstPageDrawn).toBe('false');
  });

  it('opens where the person had scrolled to', async () => {
    await opened();
    answerDraw(PICTURE);
    await settle();
    const pages = screen.getByRole('region', { name: 'Pages' });
    pages.scrollTop = 900;
    fireEvent.scroll(pages);
    code.load(Workspace);
    await settle();
    await takeOver();

    expect(workspace.kept).toMatchObject({ place: { index: 0 } });
    expect(logged()).toContain('[pdf] first-pages-gone by=drawn kept=yes');
  });

  it('opens on the file’s own initial view where the person had not moved', async () => {
    await underway();

    expect(workspace.kept).toBeUndefined();
  });

  it('is handed the keyboard’s focus with the pages', async () => {
    await opened();
    screen.getByRole('region', { name: 'Pages' }).focus();
    answerDraw(PICTURE);
    code.load(Workspace);
    await settle();
    await takeOver();

    expect(document.activeElement?.hasAttribute('data-pdf-pages')).toBe(true);
  });

  it('is asked for as soon as a live change is read, and opens the PDF with nothing shown before it', async () => {
    reads.loadState.mockResolvedValue(read(new Uint8Array([1, 1, 2, 3])));
    render(<PdfFirstPages {...props} />);
    await settle();
    expect(code.asked).toHaveBeenCalledOnce();
    code.load(Workspace);
    await settle();

    expect(screen.queryByTestId('workspace')).not.toBeNull();
    expect(first()).toBeNull();
    expect(logged()).toEqual(
      expect.arrayContaining([
        '[pdf] first-pages shown=no why=changed',
        '[pdf] workspace-mounted by=nothing-to-show',
      ]),
    );
  });

  it('opens a second PDF by itself, its code in already', () => {
    code.loaded = Workspace;
    render(<PdfFirstPages {...props} />);

    expect(screen.queryByTestId('workspace')).not.toBeNull();
    expect(starts.engine).not.toHaveBeenCalled();
    expect(workspace.deps).toBeNull();
  });

  // The session's read may settle after a PDF kept in This Browser has opened, and with it whose request this is.
  describe('when who the person is becomes known late', () => {
    const known = { ...props, scope: { ...props.scope, ownerId: 'ada-account' } };
    const mounts = () => logged().filter((line) => line.includes('workspace-mounted'));

    it('stays, with nothing opened before it again, once it took the first pages’ place', async () => {
      reads.loadState.mockResolvedValue(read(new Uint8Array([1, 1, 2, 3])));
      const { rerender } = render(<PdfFirstPages {...props} />);
      await settle();
      code.load(Workspace);
      await settle();
      const [shown, deps] = [screen.getByTestId('workspace'), workspace.deps];

      rerender(<PdfFirstPages {...known} />);
      await settle();
      code.load(Workspace);
      await settle();

      expect(screen.getByTestId('workspace')).toBe(shown);
      expect(workspace.deps).toBe(deps);
      expect(first()).toBeNull();
      expect(starts.engine).toHaveBeenCalledOnce();
      expect(mounts()).toHaveLength(1);
    });

    it('mounts once on the PDF opened for that person, where its code was still to come', async () => {
      const { rerender } = await opened();
      const before = code.load;
      rerender(<PdfFirstPages {...known} />);
      await settle();
      before(Workspace);
      await settle();
      expect(screen.queryByTestId('workspace')).toBeNull();

      answerOpen(OPENED);
      await settle();
      code.load(Workspace);
      await act(() => vi.advanceTimersByTimeAsync(PDF_FIRST_PAGE_WAIT_MS));

      expect(reads.loadState.mock.calls).toEqual([[props.scope], [known.scope]]);
      expect(screen.queryByTestId('workspace')).not.toBeNull();
      expect(mounts()).toHaveLength(1);
    });

    it('mounts once with nothing to show, where its code was in and page one was not drawn', async () => {
      const { rerender } = await opened();
      code.load(Workspace);
      await settle();
      reads.loadState.mockResolvedValue(read(new Uint8Array([1, 1, 2, 3])));
      rerender(<PdfFirstPages {...known} />);
      await settle();
      code.load(Workspace);
      await settle();

      expect(first()).toBeNull();
      expect(screen.queryByTestId('workspace')).not.toBeNull();
      expect(mounts()).toEqual(['[pdf] workspace-mounted by=nothing-to-show']);
    });
  });

  it('hands its own code that cannot load to the host', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const failed = vi.fn();
    class Host extends Component<{ children: ReactNode }> {
      override state = { failed: false };
      static getDerivedStateFromError = () => ({ failed: true });
      override componentDidCatch(error: unknown) {
        failed(error);
      }
      override render() {
        return this.state.failed ? 'This tab couldn’t load.' : this.props.children;
      }
    }
    render(
      <Host>
        <PdfFirstPages {...props} />
      </Host>,
    );
    await settle();
    answerOpen(OPENED);
    await settle();
    const error = new Error('Loading chunk 12 failed.');
    code.fail(error);
    await settle();

    expect(failed).toHaveBeenCalledWith(error);
    expect(engine.terminate).toHaveBeenCalled();
  });
});
