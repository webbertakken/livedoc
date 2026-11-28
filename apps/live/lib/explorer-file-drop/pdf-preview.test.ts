// docs/specs/013-workspace/explorer-file-drop.md "After the drop": a dropped PDF's first page is drawn in this
// browser with the PDF engine and sent as its thumbnail, as an open surface sends one; a failure changes nothing.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sendDroppedPdfPreview, type PdfPreviewDeps } from './pdf-preview';

const browser = vi.hoisted(() => ({
  terminate: vi.fn(),
  send: vi.fn(async () => {}),
  forget: vi.fn(),
}));
vi.mock('@/lib/pdf-document/pdf-engine-client', () => ({
  startPdfEngineWorker: () => ({
    open: async () => ({ ok: true, pages: [{ width: 612, height: 792 }], document: {} }),
    drawPage: async () => ({
      width: 2,
      height: 2,
      rgba: new Uint8ClampedArray(16),
      toView: (p: unknown) => p,
    }),
    terminate: browser.terminate,
  }),
}));
vi.mock('@/lib/pdf-document/pdf-thumbnail-canvas', () => ({
  encodePdfThumbnail: async () => new Uint8Array([9]),
}));
vi.mock('@/lib/api/pdf-documents', () => ({ apiSendPdfThumbnail: browser.send }));
vi.mock('@/lib/thumbnail-cache', () => ({ forgetThumbnailsOf: browser.forget }));

const scope = { ownerId: 'ada', documentId: 'd1', tabId: 't1', shareCode: null };
const bytes = new Uint8Array([37, 80, 68, 70]);
const PAGE = { width: 612, height: 792 };
const bitmap = { width: 2, height: 2, rgba: new Uint8ClampedArray(16), toView: (p: unknown) => p };

function deps(over: Partial<PdfPreviewDeps> & { opened?: unknown; drawn?: unknown } = {}) {
  const terminate = vi.fn();
  const engine = {
    open: vi.fn(async () => over.opened ?? { ok: true, pages: [PAGE], document: {} }),
    drawPage: vi.fn(async () => ('drawn' in over ? over.drawn : bitmap)),
    terminate,
  };
  const d: PdfPreviewDeps = {
    start: async () => engine as never,
    encode: vi.fn(async () => new Uint8Array([1, 2, 3])),
    send: vi.fn(async () => {}),
    forget: vi.fn(),
    ...over,
  };
  return { d, engine, terminate };
}

afterEach(() => vi.restoreAllMocks());

describe('sendDroppedPdfPreview', () => {
  it('draws the first page, sends it as the thumbnail, and forgets the old one', async () => {
    const { d, engine, terminate } = deps();
    expect(await sendDroppedPdfPreview(scope, bytes, d)).toBe(true);
    expect(engine.open).toHaveBeenCalledWith(bytes);
    expect(engine.drawPage).toHaveBeenCalledWith(0, expect.any(Number));
    expect(d.send).toHaveBeenCalledWith(scope, new Uint8Array([1, 2, 3]));
    expect(d.forget).toHaveBeenCalledWith('d1');
    expect(terminate).toHaveBeenCalled();
  });

  it('sends none for a file that will not open, such as one behind a password', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { d, terminate } = deps({ opened: { ok: false, needsPassword: true } });
    expect(await sendDroppedPdfPreview(scope, bytes, d)).toBe(false);
    expect(d.send).not.toHaveBeenCalled();
    expect(terminate).toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith('[explorer-file-drop] preview-failed kind=pdf', {
      reason: 'unopened',
    });
  });

  it('sends none for a file of no pages, or a page it cannot draw', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const empty = deps({ opened: { ok: true, pages: [], document: {} } });
    expect(await sendDroppedPdfPreview(scope, bytes, empty.d)).toBe(false);
    const undrawn = deps({ drawn: null });
    expect(await sendDroppedPdfPreview(scope, bytes, undrawn.d)).toBe(false);
    expect(undrawn.d.send).not.toHaveBeenCalled();
  });

  it('logs a failure anywhere and answers false, never throwing', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { d, terminate } = deps({ send: vi.fn(async () => Promise.reject(new Error('down'))) });
    expect(await sendDroppedPdfPreview(scope, bytes, d)).toBe(false);
    expect(terminate).toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith('[explorer-file-drop] preview-failed kind=pdf', {
      reason: 'Error: down',
    });
    const noEngine = deps({ start: async () => Promise.reject(new Error('no worker')) });
    expect(await sendDroppedPdfPreview(scope, bytes, noEngine.d)).toBe(false);
  });

  it("loads the browser's engine, picture and call when none are given", async () => {
    expect(await sendDroppedPdfPreview(scope, bytes)).toBe(true);
    expect(browser.send).toHaveBeenCalledWith(scope, new Uint8Array([9]));
    expect(browser.forget).toHaveBeenCalledWith('d1');
    expect(browser.terminate).toHaveBeenCalled();
  });
});
