// docs/specs/035-pdf-documents/agents.md "How a changeset is written": pages insert-from reads the other document in its
// own room: its first PDF tab baked, with its key and pages; each way it cannot be inserted refused by name.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { blobKeyOf } from '@livedoc/document';
import { PDF_INSERT_FROM_MAX_BYTES, PDF_SERVER_READ_MAX_BYTES } from '@livedoc/pdf-documents';
import { protectedPdf, textPdf } from '@livedoc/pdf-documents/testing';
import { testFilesBucket } from '../blob-store/test-files-bucket';
import { handleDocuments } from '../routes/documents';
import { makeTestRouteContext } from '../routes/test-route-context';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import type { PdfReader } from '../pdf-reader/pdf-reader';
import { readPdfForInsert } from './pdf-insert-read';
import { makePdfDocument, storeBlob } from './pdf-room-test-kit';

const ASKER = 'network:test';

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

async function pdfDocument(bytes: Uint8Array<ArrayBuffer>) {
  const blob = await storeBlob(db.env, bytes);
  expect(await makePdfDocument(db.env, blob, bytes.byteLength)).toBe(201);
}

describe('readPdfForInsert', () => {
  it('answers the first PDF tab’s file, its key and its pages', async () => {
    const bytes = await textPdf(2);
    await pdfDocument(bytes);
    const read = await readPdfForInsert(db.env, 'D', ASKER);
    expect(read).toEqual({ ok: true, bytes, key: await blobKeyOf(bytes), pages: 2 });
    expect(logs).toContain(`[pdf] insert-read document=D tab=t1 pages=2 bytes=${bytes.byteLength}`);
  });

  it('refuses a document without a PDF tab', async () => {
    const made = await handleDocuments(
      makeTestRouteContext('POST', '/api/documents', {
        env: db.env,
        owner: 'ada',
        body: {
          id: 'N',
          name: 'Notes',
          tabs: [{ id: 'n1', name: 'Notes', kind: 'text-document', elements: [] }],
        },
      }),
    );
    expect(made.status).toBe(201);
    expect(await readPdfForInsert(db.env, 'N', ASKER)).toEqual({
      ok: false,
      refusal: 'not_a_pdf_document',
    });
    expect(logs).toContain('[pdf] insert-read-refused name=not_a_pdf_document found=no-pdf-tab');
  });

  it('refuses a tab that names no file, and a file past what the server reads', async () => {
    await pdfDocument(await textPdf(1));
    const rowBecomes = (data: string) =>
      db.env.DOCUMENT_DB.prepare(
        `UPDATE tabs SET data = ${data}, rev = rev + 1 WHERE id = 't1'`,
      ).run();
    await rowBecomes(`json_set(data, '$.size', ${PDF_SERVER_READ_MAX_BYTES + 1})`);
    expect(await readPdfForInsert(db.env, 'D', ASKER)).toEqual({
      ok: false,
      refusal: 'pdf_too_large_for_server',
    });
    await rowBecomes(`json_remove(data, '$.blob')`);
    expect(await readPdfForInsert(db.env, 'D', ASKER)).toEqual({
      ok: false,
      refusal: 'not_a_pdf_document',
    });
    expect(logs).toContain('[pdf] insert-read-refused name=not_a_pdf_document found=load');
  });

  it('refuses where the server keeps no files', async () => {
    await pdfDocument(await textPdf(1));
    delete (db.env as { FILES?: unknown }).FILES;
    expect(await readPdfForInsert(db.env, 'D', ASKER)).toEqual({
      ok: false,
      refusal: 'files_unavailable',
    });
  });

  it('refuses a file that asks a password, and one the engine cannot read', async () => {
    await pdfDocument(await protectedPdf({ userPassword: 'secret', ownerPassword: 'owner' }));
    expect(await readPdfForInsert(db.env, 'D', ASKER)).toEqual({
      ok: false,
      refusal: 'pdf_protected',
    });
    expect(logs).toContain('[pdf] insert-read-refused name=pdf_protected found=asks-open');
    db = sqliteD1();
    db.env.FILES = testFilesBucket();
    await pdfDocument(new Uint8Array(new TextEncoder().encode('%PDF-1.7 nothing more')));
    expect(await readPdfForInsert(db.env, 'D', ASKER)).toEqual({
      ok: false,
      refusal: 'pdf_unreadable',
    });
  });

  it('refuses changes that cannot be baked in, and a bake past what one room call carries', async () => {
    await pdfDocument(await textPdf(1));
    const answers = (refusal: string, found: string) => {
      db.env.PDF_READER = {
        pages: async () => ({ ok: false, refusal, found }),
      } as unknown as PdfReader;
      return readPdfForInsert(db.env, 'D', ASKER);
    };
    expect(await answers('pdf_unreadable', 'not-baked-calculated')).toEqual({
      ok: false,
      refusal: 'pdf_unreadable',
    });
    expect(logs).toContain(
      '[pdf] insert-read-refused name=pdf_unreadable found=not-baked-calculated',
    );
    delete db.env.PDF_READER;
    db = sqliteD1();
    db.env.FILES = testFilesBucket();
    await pdfDocument(new Uint8Array(PDF_INSERT_FROM_MAX_BYTES + 1));
    expect(await readPdfForInsert(db.env, 'D', ASKER)).toEqual({
      ok: false,
      refusal: 'pdf_too_large_for_server',
    });
  });
});
