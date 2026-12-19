import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/core';
import {
  insertBookmarkTitle,
  insertDocumentOf,
  insertFileOf,
  insertFilePages,
  insertFileUnlocked,
  insertFileUnread,
  keepInsertFile,
  type InsertFile,
} from './pdf-insert-from-pdf';

// docs/specs/035-pdf-documents/organising-pages.md "Inserting", "Errors", "Telemetry and observability".

const { debugLog } = vi.hoisted(() => ({ debugLog: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));

const PDF = new TextEncoder().encode('%PDF-1.7\n');
const FILE: InsertFile = { name: 'Scan.pdf', bytes: PDF, pages: 4, password: null, lock: null };

beforeEach(() => debugLog.mockClear());

describe('reading a file to insert', () => {
  it('says a file the engine cannot read, or the computer could not give, by its name', async () => {
    const engine = { fileFacts: vi.fn(async () => ({ kind: 'unreadable' as const })) };
    expect(await insertFileOf({ name: 'Scan.pdf', bytes: PDF }, engine)).toEqual({
      refused: "Scan.pdf couldn't be read.",
    });
    expect(insertFileUnread('Scan.pdf')).toEqual({ refused: "Scan.pdf couldn't be read." });
    expect(debugLog).toHaveBeenCalledWith('[pdf] insert-file-refused reason=unreadable');
  });

  it('asks the permissions password of a file that asks not to have its pages organised', async () => {
    const engine = {
      fileFacts: vi.fn(async () => ({ kind: 'locked' as const, asks: 'permissions' as const })),
    };
    expect(await insertFileOf({ name: 'Scan.pdf', bytes: PDF }, engine)).toMatchObject({
      pages: null,
      lock: { asks: 'permissions', wrong: false },
    });
  });
});

describe('insertFilePages', () => {
  it('chooses every page where the range is empty, those named otherwise, and none while locked', () => {
    expect(insertFilePages(FILE, ' ')).toEqual({ ok: true, pages: [0, 1, 2, 3] });
    expect(insertFilePages(FILE, '4, 2')).toEqual({ ok: true, pages: [1, 3] });
    expect(insertFilePages(FILE, '9')).toEqual({
      ok: false,
      problem: 'Pages like 1-3, 8, from 1 to 4.',
    });
    expect(insertFilePages({ ...FILE, pages: null }, '')).toBeNull();
  });
});

describe('keepInsertFile', () => {
  const engine = (plain: { bytes: Uint8Array<ArrayBuffer>; pages: number } | null) => ({
    plainFile: vi.fn(async () => plain),
  });

  it('says a file whose protection is not lifted could not be read', async () => {
    expect(await keepInsertFile(FILE, engine(null), vi.fn())).toEqual({
      ok: false,
      said: "Scan.pdf couldn't be read.",
    });
  });

  it('says a file the store finds too large, and any other refusal, by name', async () => {
    const tooLarge = vi.fn(async () => {
      throw new ApiError('store blob', 413, 'file_too_large');
    });
    expect(await keepInsertFile(FILE, engine({ bytes: PDF, pages: 4 }), tooLarge)).toEqual({
      ok: false,
      said: 'Scan.pdf is larger than 100 MB, the most LiveDoc holds for one file.',
    });
    const failed = vi.fn(async () => {
      throw new Error('offline');
    });
    expect(await keepInsertFile(FILE, engine({ bytes: PDF, pages: 4 }), failed)).toEqual({
      ok: false,
      said: "The PDF couldn't be kept. Try again.",
    });
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] insert-file-refused reason=failed',
      'Error: offline',
    );
  });
});

describe('a LiveDoc document to insert', () => {
  const read = { fileFacts: vi.fn(async () => ({ kind: 'read' as const, pages: 3 })) };

  it('says a document not read, or not written, by its name', async () => {
    expect(await insertDocumentOf('Roadmap', { ok: false, reason: 'unread' }, read)).toEqual({
      refused: "Roadmap couldn't be read.",
    });
    expect(await insertDocumentOf('Roadmap', { ok: false, reason: 'unwritten' }, read)).toEqual({
      refused: "Roadmap couldn't be written as a PDF.",
    });
    expect(debugLog).toHaveBeenCalledWith('[pdf] insert-file-refused reason=unwritten');
  });

  it('reads the PDF written, and bakes one waiting for its password once it is given', async () => {
    const waiting = { stored: PDF, update: new Uint8Array(1), pictures: new Map() };
    const locked = {
      fileFacts: vi.fn(async (_bytes: Uint8Array, password: string | null) =>
        password === null
          ? ({ kind: 'locked', asks: 'open' } as const)
          : ({ kind: 'read', pages: 3 } as const),
      ),
    };
    const file = await insertDocumentOf('Roadmap', { ok: true, bytes: PDF, waiting }, locked);
    if ('refused' in file) throw new Error('refused');
    expect(file).toMatchObject({ name: 'Roadmap', pages: null, document: { waiting } });
    const baked = new TextEncoder().encode('%PDF-1.7\n% baked\n');
    const bake = vi.fn(async (_waiting: unknown, password: string | null) =>
      password === 'open'
        ? ({ ok: true, bytes: baked } as const)
        : ({ ok: false, reason: 'password' } as const),
    );
    const wrong = await insertFileUnlocked(file, 'nope', read, bake);
    expect(wrong.lock).toEqual({ asks: 'open', wrong: true });
    const opened = await insertFileUnlocked(file, 'open', read, bake);
    expect(opened).toMatchObject({ bytes: baked, pages: 3, password: null, lock: null });
  });
});

// organising-pages.md "Inserting": Include bookmarks' title is the file's name as its row names it.
describe('insertBookmarkTitle', () => {
  it('is a PDF file’s name without its extension, and a document’s name as it is', () => {
    expect(insertBookmarkTitle('Scan.pdf', 'pdf')).toBe('Scan');
    expect(insertBookmarkTitle('Plan v1.2', 'document')).toBe('Plan v1.2');
    expect(insertBookmarkTitle('  ', 'document')).toBe('Untitled PDF');
  });
});
