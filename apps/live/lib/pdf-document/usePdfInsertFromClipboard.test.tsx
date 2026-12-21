// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PageName, PdfLiveChanges, type TextBoxEdit } from '@livedoc/pdf-documents';
import type { PictureDrawing } from './custom-stamp-picture';
import type { ClipboardReading } from './pdf-clipboard-pages';
import type { FieldPictureSend } from './pdf-field-picture';
import { PAGES_INSERT_CLIPBOARD } from './pdf-menus';
import { pdfUndo } from './pdf-undo';
import { usePdfInsertFromClipboard } from './usePdfInsertFromClipboard';
import { usePdfPageInserts } from './usePdfPageInserts';

// docs/specs/035-pdf-documents/organising-pages.md "Inserting" (Insert ▸ From the clipboard), "Errors", "Telemetry and
// observability".

const { debugLog, track } = vi.hoisted(() => ({ debugLog: vi.fn(), track: vi.fn() }));
vi.mock('@/hooks/ui/useToast', () => ({ useToast: () => ({ error: vi.fn(), info: vi.fn() }) }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));
vi.mock('@/lib/telemetry', () => ({ track }));

const NAMES = [3, 5, 8].map(PageName.ofObject);
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const drawing: PictureDrawing<unknown> = {
  read: async () => ({ width: 400, height: 200, held: 'picture' }),
  encode: async () => new Uint8Array(PNG),
  page: async () => null,
};

/** A layout of one line every 20 characters. */
const layTextBox = vi.fn(async (edit: TextBoxEdit) => {
  const text = edit.text.map(({ text: words }) => words).join('');
  const lines = [];
  for (let start = 0; start < text.length; start += 20)
    lines.push({ start, end: Math.min(start + 20, text.length), baseline: 0, size: 12, x: [] });
  return { layout: { angle: 0, lines } };
});

function setUp(clipboard: ClipboardReading) {
  const doc = PdfLiveChanges.load();
  const send = vi.fn<FieldPictureSend>(async () => {});
  const ready = {
    binding: { doc },
    undo: pdfUndo(doc),
    storedFile: `blob-${Math.random()}`,
    storedPages: NAMES,
    pages: NAMES.map((name) => ({ name, width: 612, height: 792 })),
    engine: { layTextBox },
  } as never;
  const onLanded = vi.fn();
  const hook = renderHook(() => {
    const inserts = usePdfPageInserts({ ready, editing: true, page: 1, onLanded });
    return {
      inserts,
      fromClipboard: usePdfInsertFromClipboard({
        ready,
        inserts,
        send,
        page: 1,
        clipboard,
        drawing,
      }),
    };
  });
  const order = () => PdfLiveChanges.pageOrder(doc, NAMES);
  return { doc, hook, order, send, onLanded };
}

beforeEach(() => {
  debugLog.mockClear();
  track.mockClear();
  layTextBox.mockClear();
});

describe('usePdfInsertFromClipboard', () => {
  it('asks where beside the page in view, then inserts copied text as pages, one step', async () => {
    const { doc, hook, order, onLanded } = setUp({ readText: async () => 'Copied words.' });
    act(() => hook.result.current.fromClipboard.actions[PAGES_INSERT_CLIPBOARD]!.run());
    expect(hook.result.current.fromClipboard.asking).toEqual({ page: 1 });
    await act(() => hook.result.current.fromClipboard.insert('after'));
    expect(order()).toHaveLength(4);
    const added = order()[2]!;
    expect(PdfLiveChanges.pagePlaces(doc).get(added)?.from).toEqual({ size: [612, 792] });
    const [box] = PdfLiveChanges.textBoxEdits(doc);
    expect(box).toMatchObject({ page: added, edit: { runs: [{ text: 'Copied words.' }] } });
    expect(layTextBox.mock.calls[0]![0].page).toBe(1);
    expect(hook.result.current.fromClipboard.asking).toBeNull();
    expect(hook.result.current.inserts.said).toBe('1 page of text inserted after page 2.');
    expect(onLanded).toHaveBeenCalledWith(added);
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'Pages.Clipboard');
    expect(debugLog).toHaveBeenCalledWith(
      expect.stringMatching(/^\[pdf\] clipboard-pages kind=text pages=1 chars=13 smaller=false /),
    );
  });

  it('inserts a copied picture on a page of its size, kept for the document', async () => {
    const item = {
      types: ['image/png'],
      getType: async () => new Blob([new Uint8Array(PNG)]),
    } as unknown as ClipboardItem;
    const { doc, hook, order, send } = setUp({
      read: async () => [item],
      readText: async () => '',
    });
    act(() => hook.result.current.fromClipboard.actions[PAGES_INSERT_CLIPBOARD]!.run());
    await act(() => hook.result.current.fromClipboard.insert('start'));
    expect(send).toHaveBeenCalledTimes(1);
    const added = order()[0]!;
    expect(PdfLiveChanges.pagePlaces(doc).get(added)?.from).toEqual({ size: [300, 150] });
    expect(PdfLiveChanges.pageContents(doc).get(added)).toMatchObject({ box: [0, 0, 300, 150] });
    expect(hook.result.current.inserts.said).toBe('Picture inserted at the start.');
  });

  it('says a clipboard with nothing to insert in the dialog, and inserts nothing', async () => {
    const { hook, order } = setUp({ readText: async () => '   ' });
    act(() => hook.result.current.fromClipboard.actions[PAGES_INSERT_CLIPBOARD]!.run());
    await act(() => hook.result.current.fromClipboard.insert('after'));
    expect(hook.result.current.fromClipboard.problem).toBe(
      'The clipboard holds no picture or text to insert.',
    );
    expect(hook.result.current.fromClipboard.asking).toEqual({ page: 1 });
    expect(hook.result.current.fromClipboard.busy).toBe(false);
    expect(debugLog).toHaveBeenCalledWith('[pdf] clipboard-pages-refused reason=empty');
    expect(order()).toHaveLength(3);
    act(() => hook.result.current.fromClipboard.cancel());
    expect(hook.result.current.fromClipboard.asking).toBeNull();
    expect(hook.result.current.fromClipboard.problem).toBeNull();
  });

  it('inserts nothing for an answer to a question closed while the clipboard was read', async () => {
    let give: (text: string) => void = () => {};
    const { hook, order } = setUp({ readText: () => new Promise((done) => (give = done)) });
    act(() => hook.result.current.fromClipboard.actions[PAGES_INSERT_CLIPBOARD]!.run());
    let inserting: Promise<void> = Promise.resolve();
    act(() => {
      inserting = hook.result.current.fromClipboard.insert('after');
    });
    expect(hook.result.current.fromClipboard.busy).toBe(true);
    act(() => hook.result.current.fromClipboard.cancel());
    await act(async () => {
      give('Late words');
      await inserting;
    });
    expect(order()).toHaveLength(3);
  });
});
