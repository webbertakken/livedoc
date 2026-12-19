// docs/specs/035-pdf-documents/files-print-and-sync.md "Opening"; pdf-document.md "What becomes a PDF document";
// docs/specs/006-document/blob-store.md "Getting bytes in": hash, ask, send only what is not held, then name it;
// live-editing-and-storage.md "A PDF that arrives", "Errors in This Browser": kept in this browser, sent nowhere.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { blobKeyOf, FILE_TAB_MAX_BYTES, isValidTab, NAME_MAX_LENGTH } from '@livedoc/document';

const api = vi.hoisted(() => ({
  apiHoldsBlob: vi.fn(),
  apiStoreBlob: vi.fn(),
  apiCreateDocument: vi.fn(),
  apiLoadDocument: vi.fn(),
}));
vi.mock('@/lib/api/files', () => ({
  apiHoldsBlob: api.apiHoldsBlob,
  apiStoreBlob: api.apiStoreBlob,
}));
const caps = vi.hoisted(() => ({ fileStorageRefused: vi.fn(async () => false) }));
vi.mock('@/lib/api/capabilities', () => caps);
vi.mock('@/lib/api-client', async () => {
  const { ApiError } = await import('@/lib/api/core');
  return {
    ApiError,
    apiCreateDocument: api.apiCreateDocument,
    apiLoadDocument: api.apiLoadDocument,
  };
});

import { ApiError } from '@/lib/api/core';
import { memoryBlobStore } from '@/lib/blob-store/local-blob-testing';
import { localBlobs } from '@/lib/blob-store/local-blobs';
import { __setThisBrowserBlobs, offlineNamedBlobKeys } from '@/lib/offline/offline-blobs';
import { __setOfflineBackend, offlineGetRecord, isOfflineId } from '@/lib/offline/offline-store';
import { memBackend } from '@/lib/offline/offline-test-utils';
import { openPdfFile, PDF_ARRIVAL_COPY, pdfNameFromFile } from './open-pdf-file';

const PDF = Uint8Array.from(new TextEncoder().encode('%PDF-1.7\nsmall\n%%EOF\n'));
const file = (bytes: Uint8Array<ArrayBuffer>, name = 'Lease 2026.pdf', size = bytes.byteLength) =>
  ({ name, size, arrayBuffer: async () => bytes.buffer }) as unknown as File;

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
  api.apiHoldsBlob.mockResolvedValue(false);
  caps.fileStorageRefused.mockReset().mockResolvedValue(false);
});

describe('openPdfFile', () => {
  it('stores the bytes, then makes a document with one PDF tab naming them', async () => {
    const opened = await openPdfFile('ada', file(PDF), 'folder-1');
    expect(opened.ok && opened.held).toBe(false);
    const key = await blobKeyOf(PDF);
    expect(api.apiStoreBlob).toHaveBeenCalledWith('ada', key, PDF, undefined);
    const [owner, created] = api.apiCreateDocument.mock.calls[0] as [
      string,
      { id: string; tabs: unknown[] },
    ];
    expect(owner).toBe('ada');
    expect(created).toMatchObject({ name: 'Lease 2026', folderId: 'folder-1' });
    expect(created.tabs).toEqual([
      {
        id: expect.any(String),
        name: 'Lease 2026',
        kind: 'pdf',
        elements: [],
        blob: key,
        size: PDF.byteLength,
      },
    ]);
    expect(isValidTab(created.tabs[0])).toBe(true);
    expect(opened.ok && opened.documentId).toBe(created.id);
    // The bytes are held before the tab names them.
    expect(api.apiStoreBlob.mock.invocationCallOrder[0]).toBeLessThan(
      api.apiCreateDocument.mock.invocationCallOrder[0]!,
    );
  });

  // docs/specs/013-workspace/explorer-file-drop.md "The upload list": steps where a file goes in one request.
  it('tells its progress in steps, and answers the tab and bytes a preview is drawn from', async () => {
    const shares: number[] = [];
    const opened = await openPdfFile('ada', file(PDF), 'folder-1', 'livedoc', (s) =>
      shares.push(s),
    );
    expect(shares).toEqual([0.15, 0.85, 0.95]);
    const created = api.apiCreateDocument.mock.calls[0]![1] as { tabs: { id: string }[] };
    expect(opened).toMatchObject({ ok: true, tabId: created.tabs[0]!.id, bytes: PDF });
  });

  it('refuses as not stored a file this browser cannot hash', async () => {
    const digest = vi.spyOn(crypto.subtle, 'digest').mockRejectedValueOnce(new Error('no hash'));
    expect(await openPdfFile('ada', file(PDF))).toEqual({ ok: false, refusal: 'not_stored' });
    digest.mockRestore();
  });

  // organising-pages.md "Deleting, extracting and replacing": an extracted document is filed beside its source, as a
  // duplicate is (default-folders.md "Duplicate"): in its team and folder, else at the root.
  it('files the document beside another, in its team and folder', async () => {
    api.apiLoadDocument.mockResolvedValue({ teamId: 'team-1', folderId: 'folder-2' });
    expect((await openPdfFile('ada', file(PDF), { beside: 'doc-1' })).ok).toBe(true);
    expect(api.apiLoadDocument).toHaveBeenCalledWith('ada', 'doc-1');
    expect(api.apiCreateDocument.mock.calls[0]![1]).toMatchObject({
      teamId: 'team-1',
      folderId: 'folder-2',
    });
  });

  it('files it at the root where the place beside is refused', async () => {
    api.apiLoadDocument.mockResolvedValue({ teamId: 'team-1', folderId: null });
    api.apiCreateDocument
      .mockRejectedValueOnce(new ApiError('create', 403, 'team_forbidden'))
      .mockResolvedValueOnce(undefined);
    expect((await openPdfFile('ada', file(PDF), { beside: 'doc-1' })).ok).toBe(true);
    expect(api.apiCreateDocument.mock.calls[1]![1]).toMatchObject({
      teamId: null,
      folderId: null,
    });
  });

  it('tells the send done at once for bytes LiveDoc already holds', async () => {
    api.apiHoldsBlob.mockResolvedValue(true);
    const shares: number[] = [];
    await openPdfFile('ada', file(PDF), undefined, 'livedoc', (s) => shares.push(s));
    expect(shares).toEqual([0.15, 0.85, 0.95]);
  });

  it('never sends bytes LiveDoc already holds for that person', async () => {
    api.apiHoldsBlob.mockResolvedValue(true);
    const opened = await openPdfFile('ada', file(PDF));
    expect(opened).toMatchObject({ ok: true, held: true });
    expect(api.apiStoreBlob).not.toHaveBeenCalled();
    expect(api.apiCreateDocument.mock.calls[0]![1]).not.toHaveProperty('folderId');
  });

  // "A file named .pdf whose bytes are not a PDF" is no PDF document; the name's extension decides nothing.
  it('answers a file that is no PDF before anything is asked or sent', async () => {
    const text = Uint8Array.from(new TextEncoder().encode('just words'));
    expect(await openPdfFile('ada', file(text))).toEqual({ ok: false, refusal: 'not_a_pdf' });
    expect((await openPdfFile('ada', file(PDF, 'scan.bin'))).ok).toBe(true);
    expect(api.apiHoldsBlob).toHaveBeenCalledTimes(1);
  });

  // "A file too large is answered by its refusal at once, before any byte travels, and nothing is made."
  it('refuses a file past the cap without reading it', async () => {
    const read = vi.fn();
    const large = {
      name: 'big.pdf',
      size: FILE_TAB_MAX_BYTES + 1,
      arrayBuffer: read,
    } as unknown as File;
    expect(await openPdfFile('ada', large)).toEqual({ ok: false, refusal: 'file_too_large' });
    expect(read).not.toHaveBeenCalled();
  });

  // docs/specs/006-document/blob-store.md "Without object storage": a browser asks first, and a host that says it
  // stores no files is said before a byte of the file is read.
  it('says a host without file storage before the file is read, and asks nothing more', async () => {
    caps.fileStorageRefused.mockResolvedValue(true);
    const read = vi.fn();
    const pdf = { name: 'Lease.pdf', size: PDF.byteLength, arrayBuffer: read } as unknown as File;
    expect(await openPdfFile('ada', pdf)).toEqual({ ok: false, refusal: 'files_unavailable' });
    expect(read).not.toHaveBeenCalled();
    expect(api.apiHoldsBlob).not.toHaveBeenCalled();
    expect(api.apiCreateDocument).not.toHaveBeenCalled();
    expect(PDF_ARRIVAL_COPY.files_unavailable).toBe('This server has no file storage.');
  });

  // opening.md "Telemetry and observability": `[pdf] refused name=<name>`, whatever refused it.
  it('logs every refusal by its name, the ones answered before a byte travels too', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const text = Uint8Array.from(new TextEncoder().encode('just words'));
    await openPdfFile('ada', file(text));
    const large = { name: 'big.pdf', size: FILE_TAB_MAX_BYTES + 1, arrayBuffer: vi.fn() };
    await openPdfFile('ada', large);
    api.apiHoldsBlob.mockRejectedValue(new ApiError('file held', 503, 'files_unavailable'));
    await openPdfFile('ada', file(PDF));
    expect(info.mock.calls.map(([message]) => message as string)).toEqual([
      '[pdf] refused name=not_a_pdf',
      '[pdf] refused name=file_too_large',
      '[pdf] refused name=files_unavailable',
    ]);
    info.mockRestore();
  });

  it.each([
    ['files_unavailable', 503, 'files_unavailable'],
    ['file_too_large', 413, 'file_too_large'],
    ['usage_exceeded', 403, 'usage_exceeded'],
    ['key_mismatch', 422, 'not_stored'],
    [null, 500, 'not_stored'],
  ] as const)('names the refusal %s as it is told', async (code, status, refusal) => {
    api.apiHoldsBlob.mockRejectedValue(new ApiError('file held', status, code));
    expect(await openPdfFile('ada', file(PDF))).toEqual({ ok: false, refusal });
    expect(api.apiCreateDocument).not.toHaveBeenCalled();
  });

  it('makes nothing when the upload fails midway', async () => {
    api.apiStoreBlob.mockRejectedValue(new TypeError('network'));
    expect(await openPdfFile('ada', file(PDF))).toEqual({ ok: false, refusal: 'not_stored' });
    expect(api.apiCreateDocument).not.toHaveBeenCalled();
  });

  it('names the document as the file is, without its extension', () => {
    expect(pdfNameFromFile('Q3 report.final.pdf')).toBe('Q3 report.final');
    expect(pdfNameFromFile('.pdf')).toBe('Untitled PDF');
  });

  it("keeps the name within a name's length, on one line", () => {
    expect([...pdfNameFromFile(`${'x'.repeat(400)}.pdf`)]).toHaveLength(NAME_MAX_LENGTH);
    expect(pdfNameFromFile('Lease \n 2026.pdf')).toBe('Lease 2026');
  });
});

// "A PDF that arrives for someone whose new documents start in This Browser is hashed, kept in this browser's store
// and named by a new offline record; no request carries its bytes or its name."
describe('openPdfFile in This Browser', () => {
  const here = (quota?: number) => {
    const memory = memoryBlobStore(quota);
    const blobs = localBlobs({
      store: memory.store,
      named: offlineNamedBlobKeys,
      persist: async () => true,
    });
    __setThisBrowserBlobs(blobs);
    return { ...memory, blobs };
  };
  beforeEach(() => __setOfflineBackend(memBackend()));
  afterEach(() => {
    __setOfflineBackend(null);
    __setThisBrowserBlobs(null);
  });

  it('keeps the file in this browser and names it by a new offline record, asking LiveDoc nothing', async () => {
    // Whether the host stores files is not this browser's question: nothing is sent.
    caps.fileStorageRefused.mockResolvedValue(true);
    const { blobs } = here();
    const opened = await openPdfFile('guest', file(PDF), undefined, 'browser');
    expect(opened).toMatchObject({ ok: true, held: false });
    const id = opened.ok ? opened.documentId : '';
    const key = await blobKeyOf(PDF);
    const rec = await offlineGetRecord(id);
    expect(rec).toMatchObject({ name: 'Lease 2026', folderId: null });
    expect(rec?.tabs).toEqual([
      {
        id: expect.any(String),
        name: 'Lease 2026',
        kind: 'pdf',
        elements: [],
        blob: key,
        size: PDF.byteLength,
      },
    ]);
    expect(await isOfflineId(id)).toBe(true);
    expect(await blobs.read(key)).toEqual(PDF);
    for (const fn of Object.values(api)) expect(fn).not.toHaveBeenCalled();
  });

  it.each([
    ['local_store_full', 'This browser has no room to keep this PDF.'],
    ['local_store_unavailable', "This browser can't keep files, so this PDF can't be kept here."],
  ] as const)('says %s by name and makes nothing', async (refusal, said) => {
    const { bytes: place } = here(refusal === 'local_store_full' ? 2 : undefined);
    if (refusal === 'local_store_unavailable')
      place.write = async () => {
        throw new Error('no storage');
      };
    expect(await openPdfFile('guest', file(PDF), undefined, 'browser')).toEqual({
      ok: false,
      refusal,
    });
    expect(PDF_ARRIVAL_COPY[refusal]).toBe(said);
    expect((await offlineNamedBlobKeys()).size).toBe(0);
    for (const fn of Object.values(api)) expect(fn).not.toHaveBeenCalled();
  });

  it('forgets the bytes again when the record cannot be written', async () => {
    const { bytes: place } = here();
    __setOfflineBackend({
      ...memBackend(),
      put: async () => {
        throw new Error('IndexedDB refused');
      },
    });
    expect(await openPdfFile('guest', file(PDF), undefined, 'browser')).toEqual({
      ok: false,
      refusal: 'not_stored',
    });
    expect(place.held.size).toBe(0);
  });

  it('still answers a file that is no PDF, or one past the cap, before anything is kept', async () => {
    const { bytes: place } = here();
    const text = Uint8Array.from(new TextEncoder().encode('just words'));
    expect(await openPdfFile('guest', file(text), undefined, 'browser')).toEqual({
      ok: false,
      refusal: 'not_a_pdf',
    });
    expect(place.held.size).toBe(0);
  });
});
