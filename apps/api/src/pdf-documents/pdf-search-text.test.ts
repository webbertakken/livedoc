// docs/specs/035-pdf-documents/live-editing-and-storage.md "What the servers make" and docs/specs/013-workspace/
// content-search.md "What is searched": a PDF's stored file is read for search once, kept by the room, and laid out
// page by page with its live changes; a protected PDF is found by its name only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Mark, PdfLiveChanges, PDF_SEARCH_PAGE_BREAK as F } from '@livedoc/pdf-documents';
import { protectedPdf, textPdf } from '@livedoc/pdf-documents/testing';
import type { BlobKey } from '@livedoc/document';
import { testFilesBucket } from '../blob-store/test-files-bucket';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { pdfFileReading, pdfTabSearchText } from './pdf-search-text';
import { makePdfDocument, storeBlob } from './pdf-room-test-kit';

let db: SqliteD1;
let logs: string[];

async function pdfDocument(bytes: Uint8Array<ArrayBuffer>) {
  const blob = await storeBlob(db.env, bytes);
  expect(await makePdfDocument(db.env, blob, bytes.byteLength)).toBe(201);
  return { blob, size: bytes.byteLength };
}

const flat = (text: string) => text.replace(/[^\S\f]+/g, ' ');

beforeEach(() => {
  db = sqliteD1();
  db.env.FILES = testFilesBucket();
  logs = [];
  const capture = (...args: unknown[]) => void logs.push(args.map(String).join(' '));
  vi.spyOn(console, 'info').mockImplementation(capture);
  vi.spyOn(console, 'warn').mockImplementation(capture);
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('pdfTabSearchText', () => {
  it('gives each page its text and its marks, the file read once and kept', async () => {
    const file = await pdfDocument(await textPdf(2));
    const live = PdfLiveChanges.load();
    const read = await pdfFileReading(db.env, 'D', file);
    const second = read?.state === 'read' ? read.names[1]! : 'p:0';
    PdfLiveChanges.addMark(
      live,
      Mark.highlight({
        id: 'a',
        page: second,
        quads: [[72, 716, 300, 716, 72, 700, 300, 700]],
        text: 'trace trees',
        colour: '#fdf1a9',
        opacity: 1,
        author: 'Ada',
        createdAt: 1,
      })!,
    );
    const text = await pdfTabSearchText(db.env, 'D', 't1', file, live);
    expect(flat(text)).toBe(
      `${F}The quick brown fox jumps over the lazy dog. Page 1${F}The quick brown fox jumps over the lazy dog. Page 2 trace trees`,
    );
    expect(logs.filter((l) => l.startsWith('[pdf] file-read '))).toEqual([
      expect.stringMatching(/^\[pdf\] file-read blob=\w{8} state=read pages=2 ms=\d+$/),
    ]);
  });

  // live-editing-and-storage.md "What the servers make": a drain reads at most a slice, the tab owed until the last.
  it('reads a slice each drain, the pages read searchable meanwhile, the tab owed until the last', async () => {
    const file = await pdfDocument(await textPdf(3));
    const kept = async () =>
      JSON.parse(
        (await db.env.DOCUMENT_DB.prepare('SELECT reading FROM pdf_file_readings WHERE blob = ?')
          .bind(file.blob)
          .first<{ reading: string }>())!.reading,
      ) as { state: string; next?: number; texts?: string[] };
    const owed = async () =>
      (
        await db.env.DOCUMENT_DB.prepare(
          "SELECT id FROM outbox WHERE document_id = 'D' AND kind = 'tab' AND key = 't1'",
        ).all()
      ).results.length;
    const drained = () =>
      db.env.DOCUMENT_DB.prepare("DELETE FROM outbox WHERE document_id = 'D'").run();

    await drained();
    const first = await pdfTabSearchText(db.env, 'D', 't1', file, PdfLiveChanges.load(), 2);
    expect(flat(first)).toContain('Page 2');
    expect(flat(first)).not.toContain('Page 3');
    expect(await kept()).toMatchObject({ state: 'reading', next: 2 });
    expect((await kept()).texts).toHaveLength(2);
    expect(await owed()).toBe(1);
    const prefix = `[pdf] file-read blob=${file.blob.slice(0, 8)} state=reading pages=2 ms=`;
    expect(logs.some((line) => line.startsWith(prefix))).toBe(true);

    await drained();
    const read = await pdfTabSearchText(db.env, 'D', 't1', file, PdfLiveChanges.load(), 2);
    expect(flat(read)).toContain('Page 3');
    expect(await kept()).toMatchObject({ state: 'read' });
    expect((await kept()).texts).toHaveLength(3);
    expect(await owed()).toBe(0);
  });

  it('finds a protected PDF by its name only', async () => {
    const file = await pdfDocument(
      await protectedPdf({ userPassword: 'secret', ownerPassword: 'owner' }),
    );
    expect(await pdfTabSearchText(db.env, 'D', 't1', file, PdfLiveChanges.load())).toBe('');
    expect(await pdfFileReading(db.env, 'D', file)).toEqual({ state: 'protected' });
  });

  it('keeps no reading of a file it cannot reach now, and logs why', async () => {
    const missing = { blob: 'b'.repeat(64) as BlobKey, size: 9 };
    expect(await pdfFileReading(db.env, 'D', missing)).toBeNull();
    expect(logs).toContain(`[pdf] file-read-failed blob=bbbbbbbb reason=missing`);
    const { FILES: _files, ...noFiles } = db.env;
    expect(await pdfFileReading(noFiles as typeof db.env, 'D', missing)).toBeNull();
  });

  it("reads none of a file past the server's cap, and keeps that", async () => {
    const big = { blob: 'c'.repeat(64) as BlobKey, size: 64 * 1024 * 1024 };
    expect(await pdfFileReading(db.env, 'D', big)).toEqual({ state: 'too-large' });
  });
});
