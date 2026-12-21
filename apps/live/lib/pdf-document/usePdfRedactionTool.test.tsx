// @vitest-environment jsdom
// docs/specs/035-pdf-documents/redaction-and-protection.md "Marking", "A redaction mark": Mark for redaction marks the
// selection at once, else is taken in hand; a drag's text or area marked, one step of undo; Editing's alone;
// "Telemetry and observability".
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import { Mark, PageName, PdfLiveChanges, type PageInfo, type Quad } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { REDACT_MARK } from './pdf-menus';
import { REDACTION_LOOK } from './pdf-redaction-mark';
import { pdfUndo } from './pdf-undo';
import type { PdfPageTool } from './usePdfMarkTools';
import { usePdfRedactionTool } from './usePdfRedactionTool';
import type { PdfTextSelected } from './usePdfTextSelection';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const PAGES: PageInfo[] = [
  { name: PageName.ofObject(3), width: 612, height: 792, rotation: 0, label: null },
];
const QUAD: Quad = [72, 716, 300, 716, 72, 700, 300, 700];
const SELECTED: PdfTextSelected = {
  page: 0,
  spans: [],
  quads: [QUAD],
  text: 'Ada Lovelace',
  touch: false,
};

function toolHook({
  offered = true,
  selected = null,
}: { offered?: boolean; selected?: PdfTextSelected | null } = {}) {
  const doc = PdfLiveChanges.load();
  const undo = pdfUndo(doc);
  const ready = {
    pages: PAGES,
    storedPages: PAGES.map(({ name }) => name),
    storedFile: 'a'.repeat(64) as BlobKey,
    binding: { doc } as never,
    undo,
  };
  const picked: PdfPageTool[] = [];
  const clearSelection = vi.fn();
  const onProblem = vi.fn();
  const hook = renderHook(() =>
    usePdfRedactionTool({
      ready,
      offered,
      author: 'Ada',
      authorKey: 'k-ada',
      look: REDACTION_LOOK,
      selected,
      clearSelection,
      inHand: 'select',
      pickTool: (tool) => picked.push(tool),
      onProblem,
    }),
  );
  const marks = () => PdfLiveChanges.marks(doc);
  return { hook, doc, undo, picked, clearSelection, onProblem, marks };
}

beforeEach(() => {
  vi.mocked(track).mockClear();
  vi.mocked(debugLog).mockClear();
});

describe('usePdfRedactionTool', () => {
  it('marks the selection at once, in its first look, and leaves the tool in hand as it was', () => {
    const { hook, picked, clearSelection, marks } = toolHook({ selected: SELECTED });
    act(() => hook.result.current.actions[REDACT_MARK]!.run());
    expect(picked).toEqual([]);
    expect(clearSelection).toHaveBeenCalledOnce();
    expect(marks()).toEqual([
      expect.objectContaining({
        kind: 'redaction',
        quads: [QUAD],
        text: 'Ada Lovelace',
        colour: REDACTION_LOOK.colour,
        fill: '#000000',
        author: 'Ada',
        authorKey: 'k-ada',
      }),
    ]);
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'RedactionMark.Text');
    expect(debugLog).toHaveBeenCalledWith('[pdf] mark-added kind=redaction how=text');
  });

  it('takes the tool in hand with nothing selected', () => {
    const { hook, picked, marks } = toolHook();
    act(() => hook.result.current.take());
    expect(picked).toEqual(['redaction']);
    expect(marks()).toEqual([]);
  });

  it('marks a drag’s text and a drag’s area, each one step of undo', () => {
    const { hook, undo, marks } = toolHook();
    act(() => hook.result.current.markText(0, { quads: [QUAD], text: 'Lovelace' }));
    const area = Mark.quadOf([300, 400, 420, 460]);
    act(() => hook.result.current.markArea(0, { quads: [area], text: '' }));
    expect(marks()).toHaveLength(2);
    expect(marks().map((mark) => [mark.kind, 'quads' in mark ? mark.quads : null])).toEqual(
      expect.arrayContaining([
        ['redaction', [QUAD]],
        ['redaction', [area]],
      ]),
    );
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'RedactionMark.Area');
    act(() => undo.undo());
    expect(marks()).toHaveLength(1);
  });

  it('offers nothing and marks nothing outside Editing, or for a session that does not edit', () => {
    const { hook, picked, marks } = toolHook({ offered: false, selected: SELECTED });
    expect(hook.result.current.actions).toEqual({});
    act(() => hook.result.current.take());
    act(() => hook.result.current.markText(0, { quads: [QUAD], text: 'x' }));
    expect(picked).toEqual([]);
    expect(marks()).toEqual([]);
  });
});
