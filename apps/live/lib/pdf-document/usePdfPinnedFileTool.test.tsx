// @vitest-environment jsdom
// docs/specs/035-pdf-documents/marks.md "Making a mark": A Pinned file, its file chosen and sent before the tool is in
// hand; a press places it, one step of undo, Select again; another tool lets the file go; "Errors"; "Telemetry".
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import { PageName, PdfLiveChanges, type PageInfo, PageReading } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { TOOL_PINNED_FILE } from './pdf-menus';
import { PINNED_FILE_COPY, type ChosenFile } from './pdf-pinned-file';
import { pdfUndo } from './pdf-undo';
import type { PdfPageTool } from './usePdfMarkTools';
import { usePdfPinnedFileTool } from './usePdfPinnedFileTool';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
// jsdom's Web Crypto takes no bytes of Node's realm: the key is pdf-pinned-file.test's to prove.
vi.mock('@livedoc/document', async (actual) => ({
  ...(await actual<typeof import('@livedoc/document')>()),
  blobKeyOf: () => Promise.resolve('c'.repeat(64)),
}));

const PAGES: PageInfo[] = [
  { name: PageName.ofObject(3), width: 612, height: 792, rotation: 0, label: null },
];
const BOX: [number, number, number, number] = [0, 0, 612, 792];
const BYTES = new TextEncoder().encode('terms');
const file = (size = BYTES.byteLength): ChosenFile => ({
  name: 'terms.txt',
  type: 'text/plain',
  size,
  bytes: () => Promise.resolve(BYTES),
});

function toolHook({
  chosen = file(),
  send = vi.fn(() => Promise.resolve()),
}: {
  chosen?: ChosenFile | null;
  send?: (key: BlobKey, bytes: Uint8Array<ArrayBuffer>) => Promise<void>;
} = {}) {
  const doc = PdfLiveChanges.load();
  const undo = pdfUndo(doc);
  const ready = {
    pages: PAGES,
    storedPages: PAGES.map(({ name }) => name),
    storedFile: 'a'.repeat(64) as BlobKey,
    binding: { doc } as never,
    undo,
  };
  const onProblem = vi.fn();
  const picked: PdfPageTool[] = [];
  const hook = renderHook(
    ({ inHand }: { inHand: PdfPageTool }) =>
      usePdfPinnedFileTool({
        ready,
        author: 'Ada',
        authorKey: 'k-ada',
        home: { ownerId: 'o', keeps: 'livedoc', send },
        offered: true,
        inHand,
        pickTool: (tool) => {
          picked.push(tool);
          hook.rerender({ inHand: tool });
        },
        onProblem,
        choose: () => Promise.resolve(chosen),
      }),
    { initialProps: { inHand: 'select' as PdfPageTool } },
  );
  const take = () => act(async () => hook.result.current.actions[TOOL_PINNED_FILE]!.run());
  return { hook, doc, undo, onProblem, picked, take, send };
}

beforeEach(() => {
  vi.mocked(track).mockClear();
  vi.mocked(debugLog).mockClear();
});

describe('usePdfPinnedFileTool', () => {
  it('sends the chosen file, takes the tool, and a press places it as one step', async () => {
    const { hook, doc, undo, picked, take, send } = toolHook();
    await take();
    expect(send).toHaveBeenCalled();
    expect(picked).toEqual(['pinned']);
    expect(hook.result.current.actions[TOOL_PINNED_FILE]!.checked).toBe(true);
    let placed: Promise<string | null> = Promise.resolve(null);
    act(
      () =>
        void (placed = hook.result.current.stamping!.onStamp(
          0,
          { x: 100, y: 500 },
          PageReading.of(BOX, 0),
        )),
    );
    // accessibility.md "Keyboard alone": the press answers the mark it made.
    await expect(placed).resolves.toBe(PdfLiveChanges.marks(doc)[0]!.id);
    expect(PdfLiveChanges.marks(doc)).toEqual([
      expect.objectContaining({
        kind: 'pinned',
        file: expect.objectContaining({ name: 'terms.txt' }),
      }),
    ]);
    expect(picked).toEqual(['pinned', 'select']);
    expect(hook.result.current.stamping).toBeNull();
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'Mark.PinnedFile');
    expect(debugLog).toHaveBeenCalledWith('[pdf] mark-added kind=pinned');
    act(() => undo.undo());
    expect(PdfLiveChanges.marks(doc)).toEqual([]);
  });

  it('does nothing where no file was chosen', async () => {
    const { picked, take, send } = toolHook({ chosen: null });
    await take();
    expect(send).not.toHaveBeenCalled();
    expect(picked).toEqual([]);
  });

  it('says why where the file is too large or could not be sent, the tool not taken', async () => {
    const large = toolHook({ chosen: file(30_000_000) });
    await large.take();
    expect(large.onProblem).toHaveBeenCalledWith(PINNED_FILE_COPY.too_large);
    expect(large.picked).toEqual([]);
    const failing = toolHook({ send: () => Promise.reject(new Error('offline')) });
    await failing.take();
    expect(failing.onProblem).toHaveBeenCalledWith(PINNED_FILE_COPY.failed);
    expect(debugLog).toHaveBeenCalledWith('[pdf] pinned-file-refused reason=failed');
  });

  it('lets the file go when another tool is taken, nothing made', async () => {
    const { hook, doc, take } = toolHook();
    await take();
    act(() => hook.rerender({ inHand: 'select' }));
    expect(hook.result.current.stamping).toBeNull();
    act(() => hook.rerender({ inHand: 'pinned' }));
    expect(hook.result.current.stamping).toBeNull();
    expect(PdfLiveChanges.marks(doc)).toEqual([]);
    expect(debugLog).toHaveBeenCalledWith('[pdf] pinned-file-let-go');
  });
});
