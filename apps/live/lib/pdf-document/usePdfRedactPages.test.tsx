// @vitest-environment jsdom
// docs/specs/035-pdf-documents/redaction-and-protection.md "A redaction mark": Mark pages, an Editor's in Editing, marks
// each page chosen as shown, with the text under it, one step of undo; "Telemetry and observability".
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import {
  Mark,
  PageName,
  PdfLiveChanges,
  type PageInfo,
  type PageMatrix,
  type PageText,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { REDACT_MARK_PAGES } from './pdf-menus';
import type { PdfPageTexts } from './pdf-page-texts';
import { pdfUndo } from './pdf-undo';
import { usePdfRedactPages } from './usePdfRedactPages';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const PAGES: PageInfo[] = [
  { name: PageName.ofObject(3), width: 612, height: 792, rotation: 0, label: null },
  { name: PageName.ofObject(5), width: 612, height: 792, rotation: 0, label: null },
  { name: PageName.ofObject(7), width: 612, height: 792, rotation: 0, label: null },
];
const UPRIGHT: PageMatrix = [1, 0, 0, -1, 0, 792];

// "Ada" on the first page, inside it; "x" off the page, outside its crop box.
const TEXT: PageText = {
  text: 'Adax',
  boxes: new Float32Array([
    72, 700, 80, 712, 80, 700, 88, 712, 88, 700, 96, 712, 900, 700, 910, 712,
  ]),
  unmapped: [],
  cut: false,
  marked: null,
};
const texts: PdfPageTexts = {
  read: async (index) => (index === 0 ? TEXT : null),
  tags: async () => null,
};

function pagesHook({ offered = true }: { offered?: boolean } = {}) {
  const doc = PdfLiveChanges.load();
  const undo = pdfUndo(doc);
  const ready = {
    pages: PAGES,
    storedPages: PAGES.map(({ name }) => name),
    storedFile: 'a'.repeat(64) as BlobKey,
    binding: { doc } as never,
    undo,
    engine: { pageMatrix: vi.fn(async () => UPRIGHT) },
  };
  const onProblem = vi.fn();
  const hook = renderHook(() =>
    usePdfRedactPages({ ready, offered, texts, author: 'Ada', authorKey: 'k-ada', onProblem }),
  );
  const marks = () => PdfLiveChanges.marks(doc);
  return { hook, undo, onProblem, marks };
}

beforeEach(() => {
  vi.mocked(track).mockClear();
  vi.mocked(debugLog).mockClear();
});

describe('usePdfRedactPages', () => {
  it('opens its dialog from Tools > Redact > Mark pages…', () => {
    const { hook } = pagesHook();
    expect(hook.result.current.redactingPages.asking).toBe(false);
    act(() => hook.result.current.actions[REDACT_MARK_PAGES]!.run());
    expect(hook.result.current.redactingPages.asking).toBe(true);
    act(() => hook.result.current.redactingPages.cancel());
    expect(hook.result.current.redactingPages.asking).toBe(false);
  });

  it('marks each page chosen as shown, with the text under it, as one step of undo', async () => {
    const { hook, undo, marks } = pagesHook();
    act(() => hook.result.current.actions[REDACT_MARK_PAGES]!.run());
    act(() => hook.result.current.redactingPages.mark([0, 2]));
    expect(hook.result.current.redactingPages.busy).toBe(true);
    await waitFor(() => expect(hook.result.current.redactingPages.busy).toBe(false));
    expect(hook.result.current.redactingPages.asking).toBe(false);
    expect(marks().map((mark) => [mark.page, 'text' in mark ? mark.text : null])).toEqual(
      expect.arrayContaining([
        [PAGES[0]!.name, 'Ada'],
        [PAGES[2]!.name, ''],
      ]),
    );
    expect(marks()).toHaveLength(2);
    expect(marks()[0]).toEqual(
      expect.objectContaining({ kind: 'redaction', quads: [Mark.quadOf([0, 0, 612, 792])] }),
    );
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'RedactionMark.Page');
    expect(debugLog).toHaveBeenCalledWith('[pdf] mark-added kind=redaction how=page pages=2');
    act(() => undo.undo());
    expect(marks()).toEqual([]);
  });

  it('marks every page for All', async () => {
    const { hook, marks } = pagesHook();
    act(() => hook.result.current.redactingPages.mark(null));
    await waitFor(() => expect(marks()).toHaveLength(3));
  });

  it('offers nothing and marks nothing outside Editing, or for a session that does not edit', async () => {
    const { hook, marks } = pagesHook({ offered: false });
    expect(hook.result.current.actions).toEqual({});
    act(() => hook.result.current.redactingPages.mark(null));
    await Promise.resolve();
    expect(hook.result.current.redactingPages.busy).toBe(false);
    expect(marks()).toEqual([]);
  });
});
