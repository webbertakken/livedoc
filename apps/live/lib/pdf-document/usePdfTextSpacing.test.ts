// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { BoxFormat, BoxText, TextBox, TextBoxLaidOut } from '@livedoc/pdf-documents';
import { TEXT_SPACING } from './pdf-menus';
import { PdfTextCaretStore } from './pdf-text-caret-store';
import { PdfTextBoxTool } from './pdf-text-box-tool';
import { PdfTextJoinChoice } from './pdf-text-join-choice';
import { PdfTextBoxSelection } from './pdf-text-box-selection';
import { type PdfTextEdits } from './usePdfTextEdits';
import { textEditKey } from './pdf-text-edit-changes';
import { usePdfTextSpacing } from './usePdfTextSpacing';

const tracked = vi.hoisted(() => ({ track: vi.fn() }));
vi.mock('@/lib/telemetry', () => tracked);

// editing-text.md "The Spacing panel": Format > Spacing opens the side panel in Editing, following the caret; its
// fields change the box's line and paragraph spacing, and its characters' spacing and scale: the selection's, or the
// whole box's with none selected. Another panel taking the right closes it; closing it focuses the caret's field.

const WORDS: BoxText = [
  { text: 'Hello ', look: 3 },
  { text: 'there', look: 5, format: { spacing: 50 } },
];
const box = { fragments: [3, 5], lines: [[3, 5]], runs: WORDS } as unknown as TextBox;
const LAID = {
  sizes: { 3: 12, 5: 12 },
  shape: { align: 'left', size: 12 },
} as unknown as TextBoxLaidOut;

function setUp(format?: BoxFormat) {
  const caret = PdfTextCaretStore.create();
  const focus = vi.fn();
  caret.onRefocus(focus);
  const key = textEditKey(0, box);
  const edits = {
    drawings: new Map(),
    laid: new Map(),
    texts: new Map([[key, WORDS]]),
    formats: new Map(format ? [[key, format]] : []),
    caret,
    tool: PdfTextBoxTool.create(),
    join: PdfTextJoinChoice.create(),
    selection: PdfTextBoxSelection.create(),
    claims: new Map(),
    added: new Map(),
    edit: vi.fn(),
    restyle: vi.fn(),
    settle: vi.fn(),
    rewrite: vi.fn(() => null),
    addBoxes: vi.fn(() => null),
  } satisfies PdfTextEdits;
  const onOpen = vi.fn();
  const view = renderHook(
    ({ editing, covered }) => usePdfTextSpacing({ edits, editing, covered, onOpen }),
    { initialProps: { editing: true, covered: false } },
  );
  const place = (start: number, end = start) =>
    act(() => caret.set({ page: 0, box, start, end, laid: LAID }));
  const toggle = () => act(() => view.result.current.actions[TEXT_SPACING]!.run());
  return { edits, view, place, focus, onOpen, toggle };
}

describe('the Spacing panel', () => {
  it('is offered in Editing alone, and opens and closes from Format > Spacing', () => {
    const { view, onOpen, focus, toggle } = setUp();
    expect(view.result.current.open).toBe(false);
    toggle();
    expect(view.result.current.open).toBe(true);
    expect(view.result.current.actions[TEXT_SPACING]!.checked).toBe(true);
    expect(view.result.current.focusNonce).toBe(1);
    expect(onOpen).toHaveBeenCalledOnce();
    expect(tracked.track).toHaveBeenCalledWith('UI', 'Opened', 'PdfDocumentPanelSpacing');
    toggle();
    expect(view.result.current.open).toBe(false);
    expect(focus).toHaveBeenCalledOnce();
    view.rerender({ editing: false, covered: false });
    expect(view.result.current.actions).toEqual({});
  });

  it('hides outside Editing, and shows again on coming back', () => {
    const { view, toggle } = setUp();
    toggle();
    view.rerender({ editing: false, covered: false });
    expect(view.result.current.open).toBe(false);
    view.rerender({ editing: true, covered: false });
    expect(view.result.current.open).toBe(true);
  });

  it('closes when another panel takes the right, and stays closed when it goes', () => {
    const { view, toggle } = setUp();
    toggle();
    view.rerender({ editing: true, covered: true });
    expect(view.result.current.open).toBe(false);
    view.rerender({ editing: true, covered: false });
    expect(view.result.current.open).toBe(false);
  });

  it('shows nothing with no caret in a box, and changes nothing', () => {
    const { view, edits } = setUp();
    expect(view.result.current.shown).toBeNull();
    act(() => view.result.current.set('before', 6));
    expect(edits.restyle).not.toHaveBeenCalled();
  });

  it('reads the caret’s box, its characters before the caret', () => {
    const { view, place } = setUp({ lineSpacing: 1.5 });
    place(8);
    expect(view.result.current.shown).toEqual({
      lineSpacing: 1.5,
      before: 0,
      after: 0,
      spacing: 50,
      scale: 100,
    });
  });

  it('gives the whole box a line or paragraph spacing, its words as they are', () => {
    const { view, place, edits } = setUp({ lineSpacing: 1.5 });
    place(2, 4);
    act(() => view.result.current.set('before', 6));
    expect(edits.restyle).toHaveBeenLastCalledWith(0, box, WORDS, { lineSpacing: 1.5, before: 6 });
    act(() => view.result.current.set('lineSpacing', null));
    expect(edits.restyle).toHaveBeenLastCalledWith(0, box, WORDS, undefined);
    expect(tracked.track).toHaveBeenCalledWith('Pdf', 'Changed', 'Text.Formatted');
  });

  it('gives the selection a character spacing or scale, or the whole box with none selected', () => {
    const { view, place, edits } = setUp();
    place(0, 5);
    act(() => view.result.current.set('scale', 80));
    expect(edits.restyle).toHaveBeenLastCalledWith(
      0,
      box,
      [{ text: 'Hello', look: 3, format: { scale: 80 } }, { text: ' ', look: 3 }, WORDS[1]],
      undefined,
    );
    place(3);
    act(() => view.result.current.set('spacing', null));
    const [, , words] = edits.restyle.mock.lastCall!;
    expect((words as BoxText).map((run) => run.text).join('')).toBe('Hello there');
    expect((words as BoxText).every((run) => run.format === undefined)).toBe(true);
  });
});
