// @vitest-environment jsdom
// docs/specs/035-pdf-documents/comments.md "Export comments", "Errors", "Telemetry and observability": the listed rows'
// marks written from a bake of the open PDF, downloaded under the document's name with the format's extension and the
// PDF it is for named; counted and logged. One that cannot be made says so and downloads nothing.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { Mark, PageName, PdfLiveChanges, type BakeResult } from '@livedoc/pdf-documents';
import type { ReviewThreadRow } from '@/lib/office/review/comment-filters';
import { debugLog } from '@/lib/debug-log';
import { downloadBlob } from '@/lib/download-blob';
import { track } from '@/lib/telemetry';
import {
  EXPORT_FAILED_COPY,
  usePdfCommentsExport,
  type PdfCommentsExportSource,
} from './usePdfCommentsExport';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/lib/download-blob', () => ({ downloadBlob: vi.fn() }));

const STORED = Uint8Array.of(1);
const BAKED = Uint8Array.of(2);
const FILE = Uint8Array.of(3);

const row = (id: string): ReviewThreadRow => ({
  id,
  label: '',
  deleted: false,
  resolved: false,
  group: '',
  place: 1,
  comments: [],
});

function changedDoc(): Y.Doc {
  const doc = new Y.Doc();
  PdfLiveChanges.addMark(
    doc,
    Mark.highlight({
      id: 'm1',
      page: PageName.ofObject(3),
      quads: [[0, 0, 10, 0, 10, 10, 0, 10]],
      text: 'words',
      colour: '#fdf1a9',
      opacity: 1,
      author: 'Ada',
      createdAt: 1_795_000_000_000,
    })!,
  );
  return doc;
}

function exporting(source: Partial<PdfCommentsExportSource['engine']> = {}, doc = changedDoc()) {
  const engine = {
    bake: vi.fn<PdfCommentsExportSource['engine']['bake']>(async (): Promise<BakeResult> => ({
      ok: true,
      kind: 'addition',
      bytes: BAKED,
      anchorsLost: 0,
      fieldsLost: 0,
      boxFaces: [],
    })),
    exportComments: vi.fn<PdfCommentsExportSource['engine']['exportComments']>(async () => ({
      bytes: FILE,
      count: 4,
    })),
    ...source,
  };
  const onProblem = vi.fn();
  const given: PdfCommentsExportSource = {
    engine,
    doc,
    readStored: async () => STORED,
    readPicture: async () => Uint8Array.of(),
  };
  const hook = renderHook(() =>
    usePdfCommentsExport({ source: given, documentName: 'Q3: report', onProblem }),
  );
  return { hook, engine, onProblem };
}

beforeEach(() => vi.clearAllMocks());

describe('usePdfCommentsExport', () => {
  it('writes the listed marks from a bake and downloads the file, counted and logged', async () => {
    const { hook, engine, onProblem } = exporting();
    await act(() => hook.result.current([row('m1'), row('o:7')], 'xfdf'));
    expect(engine.exportComments).toHaveBeenCalledWith(
      BAKED,
      'xfdf',
      ['m1', 'o:7'],
      'Q3 report.pdf',
    );
    const [blob, name] = vi.mocked(downloadBlob).mock.calls[0]!;
    expect(name).toBe('Q3 report.xfdf');
    expect(blob.type).toBe('application/vnd.adobe.xfdf');
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(FILE);
    expect(onProblem.mock.calls).toEqual([[null]]);
    expect(debugLog).toHaveBeenCalledWith('[pdf] comments-exported as=xfdf count=4');
    expect(track).toHaveBeenCalledWith('Pdf', 'Exported', 'Comments');
  });

  it('writes from the stored file where nothing has changed, as FDF', async () => {
    const { hook, engine } = exporting({}, new Y.Doc());
    await act(() => hook.result.current([row('o:7')], 'fdf'));
    expect(engine.bake).not.toHaveBeenCalled();
    expect(engine.exportComments).toHaveBeenCalledWith(STORED, 'fdf', ['o:7'], 'Q3 report.pdf');
    expect(vi.mocked(downloadBlob).mock.calls[0]![1]).toBe('Q3 report.fdf');
  });

  it.each([
    [
      'the bake is refused',
      { bake: async (): Promise<BakeResult> => ({ ok: false, refusal: 'unreadable' }) },
      'bake refused: unreadable',
    ],
    ['the file cannot be read', { exportComments: async () => null }, 'unreadable'],
    [
      'the engine fails',
      { exportComments: async () => Promise.reject(new Error('stopped')) },
      'Error: stopped',
    ],
  ])('says so and downloads nothing where %s', async (_, engine, reason) => {
    const { hook, onProblem } = exporting(engine);
    await act(() => hook.result.current([row('m1')], 'xfdf'));
    expect(downloadBlob).not.toHaveBeenCalled();
    expect(onProblem.mock.calls).toEqual([[null], [EXPORT_FAILED_COPY]]);
    expect(debugLog).toHaveBeenCalledWith('[pdf] comments-export-failed', reason);
    expect(track).not.toHaveBeenCalled();
  });

  it('does nothing while no PDF is open', async () => {
    const onProblem = vi.fn();
    const hook = renderHook(() =>
      usePdfCommentsExport({ source: null, documentName: 'Q3', onProblem }),
    );
    await act(() => hook.result.current([row('m1')], 'xfdf'));
    expect(onProblem).not.toHaveBeenCalled();
    expect(downloadBlob).not.toHaveBeenCalled();
  });
});
