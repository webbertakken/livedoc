// docs/specs/035-pdf-documents/live-editing-and-storage.md "What the servers make": a reading that cannot be made now
// is logged and not kept, so the next drain tries again; a kept row that does not parse is read again.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PDF_SERVER_ENGINE_VERSION } from '@livedoc/pdf-documents';
import { textPdf } from '@livedoc/pdf-documents/testing';
import { testFilesBucket } from '../blob-store/test-files-bucket';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import type { PdfReader } from '../pdf-reader/pdf-reader';
import { PDF_READER_TRIES_MAX } from '../pdf-reader/reader-tries';
import { pdfFileReading } from './pdf-search-text';
import { makePdfDocument, storeBlob } from './pdf-room-test-kit';

let db: SqliteD1;
let logs: string[];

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

/** A reader whose Worker ends with the file in its hands. */
const ends = () => Promise.reject(new Error('Worker exceeded memory limit.'));
const readerThat = (text: () => Promise<never>) => ({ text }) as unknown as PdfReader;

async function pdf() {
  const bytes = await textPdf(1);
  const blob = await storeBlob(db.env, bytes);
  expect(await makePdfDocument(db.env, blob, bytes.byteLength)).toBe(201);
  return { blob, size: bytes.byteLength };
}

describe('pdfFileReading, when it cannot read now', () => {
  it('keeps a file the engine cannot open as unreadable', async () => {
    const bytes = new Uint8Array(new TextEncoder().encode('%PDF-1.7 nothing more'));
    const blob = await storeBlob(db.env, bytes);
    expect(await makePdfDocument(db.env, blob, bytes.byteLength)).toBe(201);
    expect(await pdfFileReading(db.env, 'D', { blob, size: bytes.byteLength })).toEqual({
      state: 'unreadable',
    });
  });

  it('keeps nothing of a first failure, and reads it on the next drain', async () => {
    const file = await pdf();
    db.env.PDF_READER = readerThat(ends);
    expect(await pdfFileReading(db.env, 'D', file)).toBeNull();
    expect(logs).toContain(`[pdf] file-read-failed blob=${file.blob.slice(0, 8)} reason=ended`);
    delete db.env.PDF_READER;
    expect(await pdfFileReading(db.env, 'D', file)).toMatchObject({ state: 'read' });
  });

  it('leaves a file alone that ended the reader twice, in every document that holds it', async () => {
    const file = await pdf();
    const text = vi.fn(ends);
    db.env.PDF_READER = readerThat(text);
    const forgotten = () => db.env.DOCUMENT_DB.prepare('DELETE FROM pdf_file_readings').run();
    for (let time = 0; time < PDF_READER_TRIES_MAX; time += 1)
      expect(await pdfFileReading(db.env, 'D', file)).toBeNull();
    const alone = { state: 'left-alone', engine: PDF_SERVER_ENGINE_VERSION };
    for (let drain = 0; drain < 3; drain += 1)
      expect(await pdfFileReading(db.env, 'D', file)).toEqual(alone);
    // As the room of another document has it, which has read nothing of the file.
    await forgotten();
    expect(await pdfFileReading(db.env, 'D', file)).toEqual(alone);
    expect(text).toHaveBeenCalledTimes(PDF_READER_TRIES_MAX);
  });

  it('reads a file again that an engine before this one left alone', async () => {
    const file = await pdf();
    await db.env.DOCUMENT_DB.prepare(
      'INSERT INTO pdf_file_readings (blob, reading, read_at) VALUES (?, ?, 1)',
    )
      .bind(file.blob, '{"state":"left-alone","engine":"an earlier one"}')
      .run();
    expect(await pdfFileReading(db.env, 'D', file)).toMatchObject({ state: 'read' });
  });

  it('reads again a kept row that does not parse', async () => {
    const file = await pdf();
    await db.env.DOCUMENT_DB.prepare(
      'INSERT INTO pdf_file_readings (blob, reading, read_at) VALUES (?, ?, 1)',
    )
      .bind(file.blob, 'not json')
      .run();
    expect(await pdfFileReading(db.env, 'D', file)).toMatchObject({ state: 'read' });
    await db.env.DOCUMENT_DB.prepare('UPDATE pdf_file_readings SET reading = ? WHERE blob = ?')
      .bind('{"pages":3}', file.blob)
      .run();
    expect(await pdfFileReading(db.env, 'D', file)).toMatchObject({ state: 'read' });
  });
});
