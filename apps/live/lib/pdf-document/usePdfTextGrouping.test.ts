// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PdfCertifiedChanges,
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  type PageName,
  type TextBox,
  type TextBoxLaidOut,
} from '@livedoc/pdf-documents';
import { editsOf } from '@/components/pdf-document/PdfPageTextEditing.testing';
import { TEXT_JOIN_BOXES, TEXT_SPLIT_BOX } from './pdf-menus';
import { textEditKey } from './pdf-text-edit-changes';
import { pdfUndo } from './pdf-undo';
import { usePdfTextGrouping } from './usePdfTextGrouping';

const logged = vi.hoisted(() => ({ debugLog: vi.fn() }));
vi.mock('@/lib/debug-log', () => logged);
const tracked = vi.hoisted(() => ({ track: vi.fn() }));
vi.mock('@/lib/telemetry', () => tracked);
const toasts = vi.hoisted(() => ({ success: vi.fn() }));
vi.mock('@/hooks/ui/useToast', () => ({ useToast: () => toasts }));

beforeEach(() => vi.clearAllMocks());

// editing-text.md "Split and Join": Split box parts the caret's box at the caret, Join boxes makes the boxes chosen
// one; each a live change shared at once and one step of its maker's undo; only text as the file has it.

const PAGES: readonly { name: PageName }[] = [{ name: 'p:3' }, { name: 'p:6' }];
const LAID = {} as TextBoxLaidOut;

/** A box of two lines, `first` and the fragment after it, its words "First Second". */
const twoLines = (first: number): TextBox => ({
  fragments: [first, first + 1],
  lines: [[first], [first + 1]],
  corners: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ],
  angle: 0,
  text: 'First Second',
  runs: [
    { text: 'First ', look: first },
    { text: 'Second', look: first + 1 },
  ],
  readable: true,
});

function setUp(over: Parameters<typeof editsOf>[0] = {}) {
  const doc = PdfLiveChanges.load();
  const undo = pdfUndo(doc);
  const edits = editsOf(over);
  const view = renderHook(
    ({ editing }) => usePdfTextGrouping({ binding: { doc }, pages: PAGES, undo }, edits, editing),
    {
      initialProps: { editing: true },
    },
  );
  const action = (id: string) => view.result.current[id]!;
  return { doc, undo, edits, view, action };
}

describe('Split box', () => {
  it('parts the caret’s box where the caret is, one step of undo, counted and said', () => {
    const { doc, undo, edits, action } = setUp();
    const box = twoLines(4);
    act(() => edits.caret.set({ page: 1, box, start: 8, end: 8, laid: LAID }));
    expect(action(TEXT_SPLIT_BOX).disabled).toBe(false);
    act(() => action(TEXT_SPLIT_BOX).run());
    expect(edits.settle).toHaveBeenCalled();
    expect(PdfLiveChanges.textBoxGroups(doc)).toEqual([
      { page: 'p:6', lines: [[4]] },
      { page: 'p:6', lines: [[5]] },
    ]);
    expect(tracked.track).toHaveBeenCalledWith('Pdf', 'Changed', 'Text.Split');
    expect(logged.debugLog).toHaveBeenCalledWith('[pdf] text-group page=2 change=split boxes=2');
    expect(toasts.success).toHaveBeenCalledWith('Split into 2 text boxes.');
    act(() => undo.undo());
    expect(PdfLiveChanges.textBoxGroups(doc)).toEqual([]);
  });

  it('is unavailable with no caret, in a box of one fragment, an edited box, or out of Editing', () => {
    const box = twoLines(4);
    const edited = setUp({ texts: new Map([[textEditKey(1, box), box.runs]]) });
    act(() => edited.edits.caret.set({ page: 1, box, start: 8, end: 8, laid: LAID }));
    expect(edited.action(TEXT_SPLIT_BOX).disabled).toBe(true);
    const { edits, action, view } = setUp();
    expect(action(TEXT_SPLIT_BOX).disabled).toBe(true);
    const one = { ...box, fragments: [4], lines: [[4]], runs: [{ text: 'First', look: 4 }] };
    act(() => edits.caret.set({ page: 1, box: one, start: 2, end: 2, laid: LAID }));
    expect(action(TEXT_SPLIT_BOX).disabled).toBe(true);
    act(() => action(TEXT_SPLIT_BOX).run());
    view.rerender({ editing: false });
    expect(view.result.current[TEXT_SPLIT_BOX]).toBeUndefined();
  });

  it('is never refused by a certification: it changes no file', () => {
    const { doc, edits, action } = setUp();
    PdfCertifiedChanges.hold(doc, 'no-changes');
    act(() => edits.caret.set({ page: 1, box: twoLines(4), start: 8, end: 8, laid: LAID }));
    act(() => action(TEXT_SPLIT_BOX).run());
    expect(PdfLiveChanges.textBoxGroups(doc)).toHaveLength(2);
  });

  it('logs a refusal by its name, says nothing and keeps the choice', () => {
    const { doc, edits, action } = setUp();
    vi.spyOn(PdfChangeset, 'apply').mockReturnValueOnce({
      ok: false,
      refusal: 'pdf_certified',
      at: 0,
    });
    act(() => edits.caret.set({ page: 1, box: twoLines(4), start: 8, end: 8, laid: LAID }));
    act(() => action(TEXT_SPLIT_BOX).run());
    expect(logged.debugLog).toHaveBeenCalledWith(
      '[pdf] text-edit-failed page=2 reason=pdf_certified',
    );
    expect(toasts.success).not.toHaveBeenCalled();
    expect(PdfLiveChanges.textBoxGroups(doc)).toEqual([]);
  });
});

describe('Join boxes', () => {
  it('joins the boxes chosen and the caret’s, in the page’s order, taking their groupings away', () => {
    const { doc, undo, edits, action } = setUp();
    const [a, b, c] = [twoLines(1), twoLines(4), twoLines(8)];
    PdfChange.apply(doc, PdfChange.groupTextBox('p:6', [[8], [9]]));
    act(() => edits.join.toggle(1, c, [a, b, c]));
    expect(action(TEXT_JOIN_BOXES).disabled).toBe(true);
    act(() => edits.caret.set({ page: 1, box: a, start: 0, end: 0, laid: LAID }));
    expect(action(TEXT_JOIN_BOXES).disabled).toBe(false);
    act(() => action(TEXT_JOIN_BOXES).run());
    expect(PdfLiveChanges.textBoxGroups(doc)).toEqual([
      { page: 'p:6', lines: [[1], [2], [8], [9]] },
    ]);
    expect(edits.join.get()).toBeNull();
    expect(tracked.track).toHaveBeenCalledWith('Pdf', 'Changed', 'Text.Joined');
    expect(logged.debugLog).toHaveBeenCalledWith('[pdf] text-group page=2 change=joined boxes=2');
    expect(toasts.success).toHaveBeenCalledWith('Joined 2 text boxes.');
    act(() => undo.undo());
    expect(PdfLiveChanges.textBoxGroups(doc)).toEqual([{ page: 'p:6', lines: [[8], [9]] }]);
  });

  it('is unavailable for a box holding an edit, or with the caret on another page', () => {
    const [a, b] = [twoLines(1), twoLines(4)];
    const { edits, action } = setUp({ texts: new Map([[textEditKey(1, b), b.runs]]) });
    act(() => edits.join.toggle(1, a, [a, b]));
    act(() => edits.join.toggle(1, b, [a, b]));
    expect(action(TEXT_JOIN_BOXES).disabled).toBe(true);
    const other = setUp();
    act(() => other.edits.join.toggle(1, a, [a, b]));
    act(() => other.edits.caret.set({ page: 0, box: b, start: 0, end: 0, laid: LAID }));
    expect(other.action(TEXT_JOIN_BOXES).disabled).toBe(true);
    act(() => other.action(TEXT_JOIN_BOXES).run());
    expect(PdfLiveChanges.textBoxGroups(other.doc)).toEqual([]);
  });
});
