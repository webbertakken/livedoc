// docs/specs/035-pdf-documents/live-editing-and-storage.md "What the servers make": a reading that cannot be made now
// is logged and not kept, so the next drain tries again; a kept row that does not parse is read again.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { textPdf } from '@livedoc/pdf-documents/testing';
import { testFilesBucket } from '../blob-store/test-files-bucket';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { makePdfDocument, storeBlob } from './pdf-room-test-kit';

const engine = vi.hoisted(() => ({ fail: false }));
vi.mock('./pdf-agent-views', async (actual) => {
  const real = await actual<typeof import('./pdf-agent-views')>();
  return {
    ...real,
    withAgentEngine: (work: Parameters<typeof real.withAgentEngine>[0]) =>
      engine.fail ? Promise.reject(new Error('trap')) : real.withAgentEngine(work),
  };
});

const { pdfFileReading } = await import('./pdf-search-text');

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
  engine.fail = false;
});
afterEach(() => vi.restoreAllMocks());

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

  it('keeps nothing when the engine fails, and reads it on the next drain', async () => {
    const file = await pdf();
    engine.fail = true;
    expect(await pdfFileReading(db.env, 'D', file)).toBeNull();
    expect(logs).toContain(
      `[pdf] file-read-failed blob=${file.blob.slice(0, 8)} reason=engine Error: trap`,
    );
    engine.fail = false;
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
