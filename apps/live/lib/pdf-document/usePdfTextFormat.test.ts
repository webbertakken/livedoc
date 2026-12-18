// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { BoxFormat, BoxText, TextBox, TextBoxLaidOut } from '@livedoc/pdf-documents';
import { PdfTextCaretStore } from './pdf-text-caret-store';
import { PdfTextBoxTool } from './pdf-text-box-tool';
import { PdfTextJoinChoice } from './pdf-text-join-choice';
import { PdfTextBoxSelection } from './pdf-text-box-selection';
import {
  TEXT_BOLD,
  TEXT_ITALIC,
  TEXT_SIZE_DOWN,
  TEXT_SIZE_UP,
  TEXT_STRIKETHROUGH,
  TEXT_SUPERSCRIPT,
  TEXT_UNDERLINE,
} from './pdf-menus';
import { TEXT_ALIGN_CONTROL, TEXT_COLOUR_CONTROL } from './pdf-toolbar';
import { type PdfTextEdits } from './usePdfTextEdits';
import { textEditKey } from './pdf-text-edit-changes';
import { usePdfTextFormat } from './usePdfTextFormat';

const tracked = vi.hoisted(() => ({ track: vi.fn() }));
vi.mock('@/lib/telemetry', () => tracked);
const faces = vi.hoisted(() => ({ addMarkFont: vi.fn() }));
vi.mock('./pdf-mark-faces', () => faces);

// editing-text.md "Formatting": a character format changes the selection, or the whole box with none selected; an
// alignment the whole box; the controls read the selection's format, or the character's before the caret, and nothing
// where it mixes two.

const WORDS: BoxText = [
  { text: 'Hello ', look: 3 },
  { text: 'there', look: 5, format: { underline: true, colour: '#aa0000' } },
];
const box = { fragments: [3, 5], lines: [[3, 5]], runs: WORDS } as unknown as TextBox;
const REGULAR = { bold: false, italic: false };
const LAID = {
  sizes: { 3: 12, 5: 12 },
  fonts: { 3: 'Helvetica', 5: 'Helvetica' },
  styles: { 3: REGULAR, 5: REGULAR },
  pageFonts: [
    { family: 'Helvetica', faces: [REGULAR] },
    { family: 'Garamond', glyphs: 38, faces: [REGULAR] },
  ],
  shape: { align: 'left', size: 12 },
} as unknown as TextBoxLaidOut;

function setUp(format?: BoxFormat, laid: TextBoxLaidOut = LAID) {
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
  const view = renderHook(({ editing }) => usePdfTextFormat(edits, editing), {
    initialProps: { editing: true },
  });
  const place = (start: number, end = start) =>
    act(() => caret.set({ page: 0, box, start, end, laid }));
  return { edits, view, place, focus };
}

describe('the caret’s box formatted', () => {
  it('offers nothing outside Editing or with no caret in a box', () => {
    const { view, place } = setUp();
    expect(view.result.current.fontSize).toBeNull();
    place(2);
    view.rerender({ editing: false });
    expect(view.result.current.actions).toEqual({});
  });

  it('underlines the selection alone, then focuses the caret’s field again', () => {
    const { edits, view, place, focus } = setUp({ lineSpacing: 2 });
    place(0, 5);
    act(() => view.result.current.actions[TEXT_UNDERLINE]!.run());
    expect(edits.restyle).toHaveBeenCalledWith(
      0,
      box,
      [{ text: 'Hello', look: 3, format: { underline: true } }, { text: ' ', look: 3 }, WORDS[1]],
      { lineSpacing: 2 },
    );
    expect(focus).toHaveBeenCalled();
    expect(tracked.track).toHaveBeenCalledWith('Pdf', 'Changed', 'Text.Formatted');
  });

  it('formats the whole box with nothing selected, reading the character before the caret', () => {
    const { edits, view, place } = setUp();
    place(8);
    expect(view.result.current.actions[TEXT_UNDERLINE]!.checked).toBe(true);
    act(() => view.result.current.actions[TEXT_STRIKETHROUGH]!.run());
    const [, , text] = edits.restyle.mock.calls[0]!;
    expect((text as BoxText).every((run) => run.format?.strike)).toBe(true);
    act(() => view.result.current.actions[TEXT_SUPERSCRIPT]!.run());
    expect(edits.restyle).toHaveBeenCalledTimes(2);
  });

  it('reads nothing where the selection mixes two, and the colour of one alike', () => {
    const { view, place } = setUp();
    place(4, 8);
    expect(view.result.current.actions[TEXT_UNDERLINE]!.checked).toBe(false);
    expect(view.result.current.colours![TEXT_COLOUR_CONTROL]!.read()).toBeNull();
    place(7, 9);
    expect(view.result.current.colours![TEXT_COLOUR_CONTROL]!.read()).toBe('#aa0000');
    place(0, 3);
    expect(view.result.current.colours![TEXT_COLOUR_CONTROL]!.read()).toBeUndefined();
  });

  it('reads a run’s own size and steps it a point', () => {
    const { edits, view, place } = setUp();
    place(2);
    expect(view.result.current.fontSize!.read()).toBe(12);
    act(() => view.result.current.actions[TEXT_SIZE_UP]!.run());
    expect((edits.restyle.mock.calls[0]![2] as BoxText)[0]!.format).toEqual({ size: 13 });
    act(() => view.result.current.actions[TEXT_SIZE_DOWN]!.run());
    expect((edits.restyle.mock.calls[1]![2] as BoxText)[0]!.format).toEqual({ size: 11 });
  });

  it('aligns the whole box, its words as they are, and reads the alignment measured until then', () => {
    const { edits, view, place } = setUp();
    place(2);
    const control = view.result.current.choices[TEXT_ALIGN_CONTROL]!;
    expect(control.read()).toBe('Left');
    act(() => control.actions['align-text-centre']!.run());
    expect(edits.restyle).toHaveBeenCalledWith(0, box, WORDS, { align: 'centre' });
  });

  // editing-text.md "Formatting" (Font): the selection's own font first, then the document fonts; choosing the own
  // font puts it back, so a run holds no font of its own.
  it('reads the file’s font, lists it first, sets a document font and puts the file’s back', () => {
    const { edits, view, place, focus } = setUp();
    place(0, 5);
    const font = view.result.current.fontFamily!;
    expect(font.read()).toBe('Helvetica');
    expect(font.families![0]).toBe('Helvetica');
    expect(font.families).toContain('Lora');
    expect(font.families).not.toContain('Arimo');
    font.onOpen!();
    expect(faces.addMarkFont).toHaveBeenCalledWith('Lora');
    act(() => font.set('Lora'));
    const [, , text] = edits.restyle.mock.calls[0]!;
    expect((text as BoxText)[0]).toEqual({ text: 'Hello', look: 3, format: { font: 'Lora' } });
    expect(focus).toHaveBeenCalled();
    edits.texts.set(textEditKey(0, box), text as BoxText);
    place(1);
    place(0, 5);
    expect(view.result.current.fontFamily!.read()).toBe('Lora');
    act(() => view.result.current.fontFamily!.set('Helvetica'));
    const [, , back] = edits.restyle.mock.calls[1]!;
    expect(back).toEqual(WORDS);
  });

  // editing-text.md "Formatting" (Font): the page's other fonts follow the own one, each saying its glyphs.
  it('lists the page’s other fonts after the own one, with their glyphs, and sets a run in one', () => {
    const { edits, view, place } = setUp();
    place(0, 5);
    const font = view.result.current.fontFamily!;
    expect(font.families!.slice(0, 2)).toEqual(['Helvetica', 'Garamond']);
    expect(font.layout).toEqual({ leading: 2, notes: { Garamond: '38 glyphs' } });
    act(() => font.set('Garamond'));
    const [, , text] = edits.restyle.mock.calls[0]!;
    expect((text as BoxText)[0]).toEqual({ text: 'Hello', look: 3, format: { font: 'Garamond' } });
  });

  it('reads a chosen font, and nothing where the selection mixes two', () => {
    const { view, place, edits } = setUp();
    edits.texts.set(textEditKey(0, box), [
      { text: 'Hello ', look: 3, format: { font: 'Lora' } },
      { text: 'there', look: 5 },
    ]);
    place(0, 3);
    expect(view.result.current.fontFamily!.read()).toBe('Lora');
    place(0, 9);
    expect(view.result.current.fontFamily!.read()).toBeNull();
  });

  // editing-text.md "Formatting" (Bold and italic): the family's own face of that weight and slant, never a faked one;
  // checked where every run read is bold, its format's or its fragment's own; set back to its own, it holds no format.
  it('sets the selection bold, checked after, and Bold puts it back to no format', () => {
    const { edits, view, place, focus } = setUp();
    place(0, 5);
    const bold = view.result.current.actions[TEXT_BOLD]!;
    expect(bold).toMatchObject({ checked: false, disabled: false });
    act(() => bold.run());
    const [, , text] = edits.restyle.mock.calls[0]!;
    expect((text as BoxText)[0]).toEqual({ text: 'Hello', look: 3, format: { bold: true } });
    expect(focus).toHaveBeenCalled();
    edits.texts.set(textEditKey(0, box), text as BoxText);
    place(1);
    place(0, 5);
    expect(view.result.current.actions[TEXT_BOLD]!.checked).toBe(true);
    act(() => view.result.current.actions[TEXT_BOLD]!.run());
    expect(edits.restyle.mock.calls[1]![2]).toEqual(WORDS);
  });

  it('makes a fragment bold of its own regular, and bold again with no format', () => {
    const own: TextBoxLaidOut = {
      ...LAID,
      styles: { 3: { bold: true, italic: false }, 5: REGULAR },
    };
    const { edits, view, place } = setUp(undefined, own);
    place(0, 5);
    expect(view.result.current.actions[TEXT_BOLD]!.checked).toBe(true);
    act(() => view.result.current.actions[TEXT_BOLD]!.run());
    const [, , text] = edits.restyle.mock.calls[0]!;
    expect((text as BoxText)[0]).toEqual({ text: 'Hello', look: 3, format: { bold: false } });
    edits.texts.set(textEditKey(0, box), text as BoxText);
    place(1);
    place(0, 5);
    act(() => view.result.current.actions[TEXT_BOLD]!.run());
    expect(edits.restyle.mock.calls[1]![2]).toEqual(WORDS);
  });

  it('sets the whole box italic with nothing selected, each run by its own', () => {
    const { edits, view, place } = setUp();
    place(2);
    act(() => view.result.current.actions[TEXT_ITALIC]!.run());
    const [, , text] = edits.restyle.mock.calls[0]!;
    expect((text as BoxText).every((run) => run.format?.italic === true)).toBe(true);
  });

  it('is unavailable where a run’s family has no face of that weight or slant', () => {
    const { view, place, edits } = setUp();
    edits.texts.set(textEditKey(0, box), [
      { text: 'Hello ', look: 3, format: { font: 'Garamond' } },
      { text: 'there', look: 5, format: { font: 'Lobster' } },
    ]);
    place(0, 3);
    expect(view.result.current.actions[TEXT_BOLD]!.disabled).toBe(true);
    place(7, 9);
    expect(view.result.current.actions[TEXT_ITALIC]!.disabled).toBe(true);
    place(2);
    expect(view.result.current.actions[TEXT_BOLD]!.disabled).toBe(true);
  });
});
