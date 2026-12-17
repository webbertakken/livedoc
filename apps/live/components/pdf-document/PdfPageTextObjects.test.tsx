// @vitest-environment jsdom
import { act, fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ADDED_LOOK, AddedTextBox, type BoxText } from '@livedoc/pdf-documents';
import { PdfTextBoxTool } from '@/lib/pdf-document/pdf-text-box-tool';
import { textEditKey } from '@/lib/pdf-document/pdf-text-edit-changes';
import { track } from '@/lib/telemetry';
import { box, editsOf, laidOf, press, shown, WORDS } from './PdfPageTextEditing.testing';

const logged = vi.hoisted(() => ({ debugLog: vi.fn() }));
vi.mock('@/lib/debug-log', () => logged);
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
const asked = vi.hoisted(() => ({ confirm: vi.fn(async () => true) }));
vi.mock('@/hooks/ui/useConfirm', () => ({ useConfirm: () => asked.confirm }));

// editing-text.md "Boxes as objects": a drag of a box's edge moves it, the side handles resize it and the rotate handle
// turns it, each written once let go; a selected box's arrow keys move it, ⌥← ⌥→ resize it and Delete deletes it; a
// box deleted is no longer outlined.

const LOOK_ADDED = { at: { x: 72, y: 300 }, width: 100, size: 12, font: 'Arimo' };

const settled = async () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)));

/** A drag on `target` from one place on the page to another, in points from its bottom left. */
async function drag(target: Element, [x0, y0]: number[], [x1, y1]: number[]) {
  fireEvent.pointerDown(target, { button: 0, clientX: x0, clientY: 792 - y0!, pointerId: 1 });
  fireEvent.pointerMove(target, { clientX: x1, clientY: 792 - y1!, pointerId: 1 });
  fireEvent.pointerUp(target, { clientX: x1, clientY: 792 - y1!, pointerId: 1 });
  await settled();
}

const edgeOf = (container: Element, first: number) =>
  container.querySelector(`[data-pdf-text-box-edge="${first}"]`)!;

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    width: 612,
    height: 792,
  } as DOMRect);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.mocked(track).mockClear();
  logged.debugLog.mockClear();
  asked.confirm.mockClear();
});

describe('a text box moved by its edge', () => {
  it('is written where the drag left it, once let go, and counted', async () => {
    const { view, edits } = await shown([box(3)]);
    // Only the band along its outline takes the pointer.
    expect((edgeOf(view.container, 3) as SVGElement).style.pointerEvents).toBe('stroke');
    // It lies under the box, so a press inside the outline is the box's.
    expect(
      edgeOf(view.container, 3).compareDocumentPosition(
        view.container.querySelector('[data-pdf-text-box="3"]')!,
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    await drag(edgeOf(view.container, 3), [100, 690], [130, 650]);
    expect(edits.restyle).toHaveBeenCalledWith(2, box(3), box(3).runs, { moveX: 30, moveY: -40 });
    expect(edits.settle).toHaveBeenCalled();
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Text.Moved');
    expect(logged.debugLog).toHaveBeenCalledWith('[pdf] text-place page=3 change=moved');
  });

  it('is a press in the box where the pointer never moves', async () => {
    const { view, engine, edits, field } = await shown([box(3)]);
    await drag(edgeOf(view.container, 3), [100, 690], [100, 690]);
    expect(engine.layTextBox).toHaveBeenCalledOnce();
    expect(edits.restyle).not.toHaveBeenCalled();
    expect(field.value).toBe(WORDS);
  });

  it('shows its outline where the drag has it, and puts it back at Escape', async () => {
    const { view, edits, outline } = await shown([box(3)]);
    const before = outline(3).getAttribute('points');
    const edge = edgeOf(view.container, 3);
    fireEvent.pointerDown(edge, { button: 0, clientX: 100, clientY: 102, pointerId: 1 });
    fireEvent.pointerMove(edge, { clientX: 120, clientY: 102, pointerId: 1 });
    await settled();
    expect(outline(3).getAttribute('points')).not.toBe(before);
    fireEvent.keyDown(window, { key: 'Escape' });
    await settled();
    expect(outline(3).getAttribute('points')).toBe(before);
    fireEvent.pointerUp(edge, { clientX: 120, clientY: 102, pointerId: 1 });
    await settled();
    expect(edits.restyle).not.toHaveBeenCalled();
  });

  it('has no edge where it can’t be edited as text', async () => {
    const { view } = await shown([box(9, false)]);
    expect(edgeOf(view.container, 9)).toBeNull();
  });

  it('asks before a box of Type 3 text is moved, and Cancel leaves it as written', async () => {
    asked.confirm.mockResolvedValueOnce(false);
    const { view, edits } = await shown([box(3)], editsOf(), { ...laidOf(WORDS), drawings: true });
    await drag(edgeOf(view.container, 3), [100, 690], [130, 650]);
    expect(asked.confirm).toHaveBeenCalledOnce();
    expect(edits.restyle).not.toHaveBeenCalled();
  });
});

describe('the handles of the box holding the caret', () => {
  it('resize it by a side and turn it by the rotate handle', async () => {
    const { view, edits, outline } = await shown([box(3)]);
    await press(outline(3), 121, 702);
    const handle = (name: string) =>
      view.container.querySelector(`[data-pdf-text-box-handle="${name}"]`)!;
    await drag(handle('right'), [150, 697], [170, 697]);
    expect(edits.restyle).toHaveBeenLastCalledWith(2, box(3), box(3).runs, { width: 70 });
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Text.Resized');
    await drag(handle('rotate'), [125, 740], [40, 694]);
    expect(edits.restyle).toHaveBeenLastCalledWith(2, box(3), box(3).runs, { turn: 90 });
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Text.Rotated');
  });
});

describe('a selected text box', () => {
  it('moves by the arrow keys, ⇧ by ten, and resizes by ⌥ with them', async () => {
    const { edits, outline } = await shown([box(3)]);
    outline(3).focus();
    fireEvent.keyDown(outline(3), { key: 'ArrowDown' });
    await settled();
    expect(edits.restyle).toHaveBeenLastCalledWith(2, box(3), box(3).runs, { moveY: -1 });
    fireEvent.keyDown(outline(3), { key: 'ArrowLeft', shiftKey: true });
    await settled();
    expect(edits.restyle).toHaveBeenLastCalledWith(2, box(3), box(3).runs, { moveX: -10 });
    fireEvent.keyDown(outline(3), { key: 'ArrowRight', altKey: true });
    await settled();
    expect(edits.restyle).toHaveBeenLastCalledWith(2, box(3), box(3).runs, { width: 51 });
  });

  it('is deleted by Delete, the next box given the keys', async () => {
    const { edits, outline } = await shown([box(3), box(5)]);
    outline(3).focus();
    fireEvent.keyDown(outline(3), { key: 'Delete' });
    expect(edits.restyle).toHaveBeenCalledWith(2, box(3), [], undefined);
    expect(track).toHaveBeenCalledWith('Pdf', 'Deleted', 'TextBox');
    expect(document.activeElement).toBe(outline(5));
  });

  it('is no longer outlined once deleted', async () => {
    const texts = new Map<string, BoxText>([[textEditKey(2, box(3)), []]]);
    const { outline } = await shown([box(3), box(5)], editsOf({ texts }));
    expect(outline(3)).toBeNull();
    expect(outline(5)).not.toBeNull();
  });

  it('leaves keys that are not its own to the page', async () => {
    const { edits, outline } = await shown([box(3)]);
    fireEvent.keyDown(outline(3), { key: 'ArrowUp', altKey: true });
    fireEvent.keyDown(outline(3), { key: 'a' });
    await settled();
    expect(edits.restyle).not.toHaveBeenCalled();
  });
});

// editing-text.md "Boxes as objects": The Text box tool. A drag sets a new box's left side and width, its first line's
// top where it starts; the box opens with the caret, the tool put down; typed text takes the box's own look.
describe('the Text box tool', () => {
  it('adds a box where it is dragged, opens it, and types in its own look', async () => {
    const tool = PdfTextBoxTool.create();
    tool.set(true);
    const { view, engine, edits, field } = await shown([box(3)], editsOf({ tool }));
    const draw = view.container.querySelector('[data-pdf-text-box-draw]')!;
    await drag(draw, [300, 500], [400, 480]);
    expect(tool.inHand()).toBe(false);
    expect(engine.layTextBox).toHaveBeenCalledWith({
      page: 2,
      lines: [],
      text: [],
      added: { at: { x: 300, y: 500 - 0.8 * 12 }, width: 100, size: 12, font: 'Arimo' },
    });
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: 'Hi' } });
    const [page, added, words] = vi.mocked(edits.edit).mock.calls.at(-1)!;
    expect(page).toBe(2);
    expect(added.added?.look.width).toBe(100);
    expect(words).toEqual([{ text: 'Hi', look: ADDED_LOOK }]);
    expect(view.container.querySelector('[data-pdf-text-box-draw]')).toBeNull();
  });

  it('is put down at Escape, adding nothing', async () => {
    const tool = PdfTextBoxTool.create();
    tool.set(true);
    const { view, engine } = await shown([box(3)], editsOf({ tool }));
    fireEvent.keyDown(window, { key: 'Escape' });
    await settled();
    expect(tool.inHand()).toBe(false);
    expect(view.container.querySelector('[data-pdf-text-box-draw]')).toBeNull();
    expect(engine.layTextBox).not.toHaveBeenCalled();
  });

  it('outlines the boxes added to the page after its own', async () => {
    const added = AddedTextBox.box('n:a', LOOK_ADDED, [{ text: 'New', look: ADDED_LOOK }]);
    const { outline } = await shown([box(3)], editsOf({ added: new Map([[2, [added]]]) }));
    expect(outline('n:a').getAttribute('aria-label')).toBe('New, page 3');
  });
});
