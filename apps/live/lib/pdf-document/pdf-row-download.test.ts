import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TabSummary } from '@livedoc/api-schema';
import { BAKE_FAILED_COPY } from './download-pdf';
import type { CombineDocumentSource, CombineDocumentWritten } from './pdf-combine-documents';
import {
  pdfRowDownload,
  ROW_DOWNLOAD_PROTECTED_COPY,
  type PdfRowDownloadDeps,
} from './pdf-row-download';

// docs/specs/035-pdf-documents/starting-and-finding.md "Finding it": the row menu's Download saves the PDF as
// File > Download > PDF writes it (files-print-and-sync.md "Downloading").

const BYTES = new Uint8Array([37, 80, 68, 70]);
const tab = (id: string, kind?: string) =>
  ({ id, name: id, orderIndex: 0, ...(kind ? { kind } : {}) }) as TabSummary;
const doc = { id: 'd1', name: 'Contract' };

function deps(
  tabs: readonly TabSummary[] | null,
  written: CombineDocumentWritten = { ok: true, bytes: BYTES, waiting: null },
) {
  const write = vi.fn<(source: CombineDocumentSource) => Promise<CombineDocumentWritten>>(
    async () => written,
  );
  const value: PdfRowDownloadDeps = { loadTabs: async () => tabs, write };
  return { value, write };
}

const logged = vi.hoisted(() => ({ debugLog: vi.fn() }));
vi.mock('@/lib/debug-log', () => logged);

afterEach(() => logged.debugLog.mockClear());

describe('pdfRowDownload', () => {
  it("saves the document's first PDF tab, named as the document is", async () => {
    const { value, write } = deps([tab('canvas'), tab('p1', 'pdf'), tab('p2', 'pdf')]);
    const made = await pdfRowDownload(doc, 'me', value);
    expect(made).toEqual({ ok: true, bytes: BYTES, fileName: 'Contract.pdf' });
    expect(write).toHaveBeenCalledWith({ ownerId: 'me', documentId: 'd1', tab: tab('p1', 'pdf') });
  });

  it('logs the download, and each refusal, by its fingerprint', async () => {
    await pdfRowDownload(doc, 'me', deps([tab('p1', 'pdf')]).value);
    expect(logged.debugLog).toHaveBeenCalledWith(
      expect.stringMatching(/^\[pdf\] download as=pdf ms=\d+ where=row$/),
    );
    await pdfRowDownload(doc, 'me', deps(null).value);
    expect(logged.debugLog).toHaveBeenCalledWith(
      '[pdf] download failed as=pdf where=row reason=unread',
    );
  });

  it('says it could not be written where the document holds no PDF tab or cannot be read', async () => {
    expect(await pdfRowDownload(doc, 'me', deps([tab('canvas')]).value)).toEqual({
      ok: false,
      say: BAKE_FAILED_COPY,
    });
    expect(await pdfRowDownload(doc, 'me', deps(null).value)).toEqual({
      ok: false,
      say: BAKE_FAILED_COPY,
    });
    const thrown: PdfRowDownloadDeps = {
      loadTabs: async () => Promise.reject(new Error('offline')),
      write: async () => ({ ok: true, bytes: BYTES, waiting: null }),
    };
    expect(await pdfRowDownload(doc, 'me', thrown)).toEqual({ ok: false, say: BAKE_FAILED_COPY });
  });

  it('says it could not be written where the bake fails', async () => {
    const { value } = deps([tab('p1', 'pdf')], { ok: false, reason: 'unwritten' });
    expect(await pdfRowDownload(doc, 'me', value)).toEqual({ ok: false, say: BAKE_FAILED_COPY });
  });

  it('sends a protected PDF with changes to its open document, which asks for the password', async () => {
    const waiting = { stored: BYTES, update: new Uint8Array(), pictures: new Map() };
    const { value } = deps([tab('p1', 'pdf')], { ok: true, bytes: BYTES, waiting });
    expect(await pdfRowDownload(doc, 'me', value)).toEqual({
      ok: false,
      say: ROW_DOWNLOAD_PROTECTED_COPY,
    });
  });

  it('names an unnamed document as an untitled PDF', async () => {
    const made = await pdfRowDownload({ id: 'd1', name: '' }, 'me', deps([tab('p1', 'pdf')]).value);
    expect(made.ok && made.fileName).toMatch(/\.pdf$/);
  });
});
