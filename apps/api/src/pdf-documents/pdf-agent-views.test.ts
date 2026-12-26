// docs/specs/035-pdf-documents/agents.md "What a view reads": the stored file read whole only within the server's cap,
// its bytes checked against the key the tab names, the bake read where the room can make it, else the stored file with
// the reason said; a file the engine cannot open refused by name.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Mark, PdfChange, PdfLiveChanges } from '@livedoc/pdf-documents';
import { blankPagePdf, protectedPdf } from '@livedoc/pdf-documents/testing';
import { testFilesBucket, type TestFilesBucket } from '../blob-store/test-files-bucket';
import { appendLiveTabUpdate } from '../live-tabs/live-tab-store';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { readPdfTabForAgent } from './pdf-agent-views';
import { PDF_LIVE_TAB } from './pdf-live-tab';
import { makePdfDocument, storeBlob } from './pdf-room-test-kit';

let db: SqliteD1;
let files: TestFilesBucket;

const onePage = blankPagePdf;

async function pdfDocument(bytes: Uint8Array<ArrayBuffer>) {
  const key = await storeBlob(db.env, bytes);
  expect(await makePdfDocument(db.env, key, bytes.byteLength)).toBe(201);
}

async function marked() {
  const live = PdfLiveChanges.load();
  const mark = Mark.parse({
    id: 'mark-ada-1',
    page: 'p:3',
    kind: 'rectangle',
    colour: '#d93025',
    opacity: 1,
    author: 'Ada',
    createdAt: 1,
    modifiedAt: 1,
    rect: [100, 100, 200, 150],
    width: 2,
  });
  expect(PdfChange.apply(live, PdfChange.addMark(mark!))).toBeNull();
  await appendLiveTabUpdate(db.env, PDF_LIVE_TAB, 't1', PdfLiveChanges.encode(live));
}

beforeEach(() => {
  db = sqliteD1();
  files = testFilesBucket();
  db.env.FILES = files;
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('readPdfTabForAgent', () => {
  it('reads the bake where the room makes one, its marks LiveDoc’s', async () => {
    await pdfDocument(onePage());
    await marked();
    const read = await readPdfTabForAgent(db.env, 'D', 't1', 'network:test');
    expect(read.ok && read.notBaked).toBeNull();
    expect(read.ok && read.reading.marks.map((mark) => [mark.id, mark.fromFile])).toEqual([
      ['mark-ada-1', false],
    ]);
  });

  it('reads the stored file, saying why, where the room cannot bake', async () => {
    await pdfDocument(
      await protectedPdf({ ownerPassword: 'owner', permissions: { modify: false } }),
    );
    await marked();
    const read = await readPdfTabForAgent(db.env, 'D', 't1', 'network:test');
    expect(read.ok && read.notBaked).toBe('protected');
  });

  it('refuses a tab whose bytes are missing, or are not the ones its key names', async () => {
    await pdfDocument(onePage());
    const [name] = [...files.objects.keys()];
    files.objects.set(name!, new TextEncoder().encode('other bytes'));
    expect(await readPdfTabForAgent(db.env, 'D', 't1', 'network:test')).toEqual({
      ok: false,
      refusal: 'pdf_unreadable',
    });
    files.objects.clear();
    expect(await readPdfTabForAgent(db.env, 'D', 't1', 'network:test')).toEqual({
      ok: false,
      refusal: 'pdf_unreadable',
    });
    expect(console.warn).toHaveBeenCalledWith(
      '[pdf] view-refused name=pdf_unreadable found=stored-file-missing',
    );
  });

  it('refuses a tab whose file the document’s owner no longer holds', async () => {
    await pdfDocument(onePage());
    await db.env.DB.prepare('DELETE FROM blobs').run();
    expect(await readPdfTabForAgent(db.env, 'D', 't1', 'network:test')).toEqual({
      ok: false,
      refusal: 'pdf_unreadable',
    });
    expect(console.warn).toHaveBeenCalledWith(
      '[pdf] view-refused name=pdf_unreadable found=stored-file-missing',
    );
  });

  it('refuses a file the engine cannot open, and a host with no file storage', async () => {
    await pdfDocument(new Uint8Array(new TextEncoder().encode('%PDF-1.7\nnot really\n%%EOF\n')));
    expect(await readPdfTabForAgent(db.env, 'D', 't1', 'network:test')).toEqual({
      ok: false,
      refusal: 'pdf_unreadable',
    });
    expect(
      await readPdfTabForAgent({ ...db.env, FILES: undefined }, 'D', 't1', 'network:test'),
    ).toEqual({
      ok: false,
      refusal: 'files_unavailable',
    });
  });
});
