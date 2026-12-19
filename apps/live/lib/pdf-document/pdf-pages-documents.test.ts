import { beforeEach, describe, expect, it, vi } from 'vitest';

// docs/specs/035-pdf-documents/organising-pages.md "Deleting, extracting and replacing": each document made is filed
// beside this one, as a duplicate is, and kept where this one is.

const { openPdfFile } = vi.hoisted(() => ({
  openPdfFile: vi.fn<typeof import('./open-pdf-file').openPdfFile>(),
}));
vi.mock('./open-pdf-file', async (actual) => ({
  ...(await actual<typeof import('./open-pdf-file')>()),
  openPdfFile,
}));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

import { pdfPagesStore } from './pdf-pages-documents';

const BYTES = new Uint8Array([37, 80, 68, 70]);

beforeEach(() => openPdfFile.mockReset());

describe('pdfPagesStore', () => {
  it('files the document beside this one, named as asked, kept with LiveDoc', async () => {
    openPdfFile.mockResolvedValue({
      ok: true,
      documentId: 'doc-2',
      held: false,
      tabId: 't',
      bytes: BYTES,
    });
    expect(await pdfPagesStore('ada', 'room', 'doc-1')('Contract part 1', BYTES)).toEqual({
      ok: true,
      documentId: 'doc-2',
    });
    const [owner, file, filing, where] = openPdfFile.mock.calls[0]!;
    if (!file) throw new Error('no file');
    expect([owner, file.name, file.size, filing, where]).toEqual([
      'ada',
      'Contract part 1.pdf',
      4,
      { beside: 'doc-1' },
      'livedoc',
    ]);
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(BYTES);
  });

  it('keeps it in This Browser where this one is, and answers a refusal by name', async () => {
    openPdfFile.mockResolvedValue({ ok: false, refusal: 'local_store_full' });
    expect(await pdfPagesStore('ada', 'this-browser', 'doc-1')('Part', BYTES)).toEqual({
      ok: false,
      refusal: 'local_store_full',
    });
    expect(openPdfFile.mock.calls[0]![3]).toBe('browser');
  });
});
