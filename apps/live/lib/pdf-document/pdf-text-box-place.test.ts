import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoxFormat, BoxText, TextBox } from '@livedoc/pdf-documents';
import { deleteTextBox, isEmptied, placeTextBox } from './pdf-text-box-place';
import { textEditKey } from './pdf-text-edit-changes';

const logged = vi.hoisted(() => ({ debugLog: vi.fn() }));
vi.mock('@/lib/debug-log', () => logged);
const tracked = vi.hoisted(() => ({ track: vi.fn() }));
vi.mock('@/lib/telemetry', () => tracked);

// editing-text.md "Boxes as objects": a box moved, resized, turned or deleted is written at once, one step of undo,
// counted (`Pdf · Changed · Text.Moved`, `Pdf · Deleted · TextBox`) and logged `[pdf] text-place`.

const BOX: TextBox = {
  fragments: [4],
  lines: [[4]],
  corners: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ],
  angle: 0,
  text: 'Hello',
  runs: [{ text: 'Hello', look: 4 }],
  readable: true,
};

function editsOf(texts = new Map<string, BoxText>(), formats = new Map<string, BoxFormat>()) {
  return { texts, formats, restyle: vi.fn(), settle: vi.fn() };
}

beforeEach(() => vi.clearAllMocks());

describe('a text box placed', () => {
  it('is written with its words as they stand and its new format, at once', () => {
    const typed: BoxText = [{ text: 'Hi', look: 4 }];
    const edits = editsOf(new Map([[textEditKey(1, BOX), typed]]));
    expect(placeTextBox(edits, 1, BOX, { moveX: 3 }, 'moved')).toBe(true);
    expect(edits.restyle).toHaveBeenCalledWith(1, BOX, typed, { moveX: 3 });
    expect(edits.settle).toHaveBeenCalledOnce();
    expect(tracked.track).toHaveBeenCalledWith('Pdf', 'Changed', 'Text.Moved');
    expect(logged.debugLog).toHaveBeenCalledWith('[pdf] text-place page=2 change=moved');
  });

  it('takes its words as read where none were typed, and counts a resize and a turn', () => {
    const edits = editsOf();
    placeTextBox(edits, 0, BOX, { width: 40 }, 'resized');
    expect(edits.restyle).toHaveBeenCalledWith(0, BOX, BOX.runs, { width: 40 });
    placeTextBox(edits, 0, BOX, { turn: 15 }, 'rotated');
    expect(tracked.track).toHaveBeenCalledWith('Pdf', 'Changed', 'Text.Resized');
    expect(tracked.track).toHaveBeenCalledWith('Pdf', 'Changed', 'Text.Rotated');
  });

  it('changes nothing given the format it holds', () => {
    const edits = editsOf(new Map(), new Map([[textEditKey(0, BOX), { moveX: 3 }]]));
    expect(placeTextBox(edits, 0, BOX, { moveX: 3 }, 'moved')).toBe(false);
    expect(edits.restyle).not.toHaveBeenCalled();
    expect(tracked.track).not.toHaveBeenCalled();
  });
});

describe('a text box deleted', () => {
  it('is written with no words, its format kept, counted and logged', () => {
    const edits = editsOf(new Map(), new Map([[textEditKey(0, BOX), { turn: 15 }]]));
    deleteTextBox(edits, 0, BOX);
    expect(edits.restyle).toHaveBeenCalledWith(0, BOX, [], { turn: 15 });
    expect(edits.settle).toHaveBeenCalledOnce();
    expect(tracked.track).toHaveBeenCalledWith('Pdf', 'Deleted', 'TextBox');
    expect(logged.debugLog).toHaveBeenCalledWith('[pdf] text-place page=1 change=deleted');
  });

  it('reads as emptied once its words are none', () => {
    expect(isEmptied({ texts: new Map([[textEditKey(0, BOX), []]]) }, 0, BOX)).toBe(true);
    expect(isEmptied({ texts: new Map() }, 0, BOX)).toBe(false);
  });
});
