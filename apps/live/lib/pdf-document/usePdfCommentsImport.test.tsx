// @vitest-environment jsdom
// docs/specs/035-pdf-documents/comments.md "Import comments", "Errors", "Telemetry and observability": the file read by
// the engine, its marks and threads put in as one change no undo tracks; it says how it went, counts and logs; a file
// past the cap is never read; one holding nothing LiveDoc reads, or whose comments are here already, says so.
import { act, renderHook } from '@testing-library/react';
import type * as Y from 'yjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  Mark,
  PageName,
  PDF_IMPORT_COMMENTS_MAX_BYTES,
  PdfLiveChanges,
  PdfThreads,
  type CommentsImported,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { FILE_AUTHOR_COLOUR } from '@livedoc/document';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import {
  ALREADY_HERE_COPY,
  formatOf,
  importedCopy,
  NO_COMMENTS_COPY,
  TOO_LARGE_COPY,
  usePdfCommentsImport,
} from './usePdfCommentsImport';

const toast = { success: vi.fn(), info: vi.fn(), error: vi.fn() };
vi.mock('@/hooks/ui/useToast', () => ({ useToast: () => toast }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const PAGE = PageName.ofObject(3);
const square = (id: string) =>
  Mark.shape('rectangle', {
    page: PAGE,
    colour: '#ff0000',
    opacity: 1,
    author: 'Kim',
    createdAt: 1,
    id,
    rect: [10, 10, 50, 50],
    width: 1,
  })!;
const comment = (id: string, text: string) => ({
  comment: {
    id,
    text,
    at: 1,
    author: { name: 'Kim', colour: FILE_AUTHOR_COLOUR, fromFile: true as const },
  },
  written: false,
});
const read = (more: Partial<Extract<CommentsImported, { ok: true }>> = {}): CommentsImported => ({
  ok: true,
  marks: [square('a')],
  threads: [
    {
      mark: 'a',
      page: PAGE,
      resolved: false,
      comments: [comment('a', 'Why?'), comment('r', 'Fixed')],
      states: [],
    },
  ],
  skippedPages: 0,
  already: 0,
  skipped: 0,
  ...more,
});

function importing(answer: CommentsImported | Error) {
  const doc = PdfLiveChanges.load();
  const importComments = vi.fn<PdfEngine['importComments']>(async () => {
    if (answer instanceof Error) throw answer;
    return answer;
  });
  const hook = renderHook(() => usePdfCommentsImport({ engine: { importComments }, doc }));
  return { hook, doc, importComments };
}

const file = (text: string, name = 'c.xfdf') => new File([text], name);

beforeEach(() => vi.clearAllMocks());

describe('usePdfCommentsImport', () => {
  it('puts the marks and threads in, says how many, counts and logs', async () => {
    const { hook, doc, importComments } = importing(read());
    const changes = vi.fn<(transaction: Y.Transaction) => void>();
    doc.on('afterTransaction', changes);
    await act(() => hook.result.current(file('<xfdf/>')));
    expect(importComments).toHaveBeenCalledWith(expect.any(Uint8Array), 'xfdf');
    expect(PdfLiveChanges.marks(doc).map((m) => m.id)).toEqual(['a']);
    expect(PdfThreads.read(doc)[0]!.comments.map((c) => c.text)).toEqual(['Why?', 'Fixed']);
    expect(changes.mock.calls.map(([t]): unknown => t.origin)).toEqual(['pdf-threads']);
    expect(toast.success).toHaveBeenCalledWith('2 comments imported.');
    expect(track).toHaveBeenCalledWith('Pdf', 'Imported', 'Comments');
    expect(debugLog).toHaveBeenCalledWith('[pdf] comments-imported count=2 skipped=0');
  });

  it('says how many were for pages this PDF lacks, and reads an FDF file as FDF', async () => {
    const { hook, importComments } = importing(read({ skippedPages: 3, skipped: 1 }));
    await act(() => hook.result.current(file('  %FDF-1.2\n', 'c.fdf')));
    expect(importComments).toHaveBeenCalledWith(expect.any(Uint8Array), 'fdf');
    expect(toast.success).toHaveBeenCalledWith(
      "2 comments imported. 3 were for pages this PDF doesn't have.",
    );
    expect(debugLog).toHaveBeenCalledWith('[pdf] comments-imported count=2 skipped=4');
  });

  it('says its comments are here already where it adds none, uncounted', async () => {
    const { hook } = importing(read({ marks: [], threads: [], already: 2 }));
    await act(() => hook.result.current(file('<xfdf/>')));
    expect(toast.info).toHaveBeenCalledWith(ALREADY_HERE_COPY);
    expect(track).not.toHaveBeenCalled();
  });

  it.each([
    ['not a comments file', { ok: false, refusal: 'format' } as const, 'format', NO_COMMENTS_COPY],
    ['empty', { ok: false, refusal: 'empty' } as const, 'empty', NO_COMMENTS_COPY],
    [
      'holding no mark LiveDoc makes',
      read({ marks: [], threads: [], skipped: 2 }),
      'empty',
      NO_COMMENTS_COPY,
    ],
  ])('refuses a file %s, saying so', async (_, answer, reason, copy) => {
    const { hook, doc } = importing(answer);
    await act(() => hook.result.current(file('x')));
    expect(toast.error).toHaveBeenCalledWith(copy);
    expect(debugLog).toHaveBeenCalledWith(`[pdf] comments-import-refused reason=${reason}`);
    expect(PdfLiveChanges.marks(doc)).toEqual([]);
  });

  it('never reads a file past the cap', async () => {
    const { hook, importComments } = importing(read());
    const big = new File([new Uint8Array(PDF_IMPORT_COMMENTS_MAX_BYTES + 1)], 'big.xfdf');
    await act(() => hook.result.current(big));
    expect(importComments).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(TOO_LARGE_COPY);
    expect(debugLog).toHaveBeenCalledWith('[pdf] comments-import-refused reason=size');
  });

  it('says the file holds nothing it reads where the engine fails', async () => {
    const { hook } = importing(new Error('stopped'));
    await act(() => hook.result.current(file('<xfdf/>')));
    expect(toast.error).toHaveBeenCalledWith(NO_COMMENTS_COPY);
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] comments-import-refused reason=format',
      'Error: stopped',
    );
  });

  it('does nothing while no PDF is open', async () => {
    const hook = renderHook(() => usePdfCommentsImport({ engine: null, doc: null }));
    await act(() => hook.result.current(file('<xfdf/>')));
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('importedCopy', () => {
  it('words one and many', () => {
    expect(importedCopy(1, 0)).toBe('1 comment imported.');
    expect(importedCopy(12, 1)).toBe(
      "12 comments imported. 1 was for a page this PDF doesn't have.",
    );
  });
});

describe('formatOf', () => {
  it('reads FDF by its header, anything else as XFDF', async () => {
    expect(await formatOf(new Blob(['%FDF-1.2']))).toBe('fdf');
    expect(await formatOf(new Blob(['<?xml']))).toBe('xfdf');
  });
});
