import { describe, expect, it } from 'vitest';
import { AddedTextBox, type AddedTextBoxEntry } from './added-text-box';
import { PDF_PASTE_OFFSET_PT } from './limits';
import { ObjectClipboard, type ObjectClip } from './object-clipboard';
import { TextBoxClipboard, type ClipboardTextBox } from './text-box-clipboard';
import { PDF_TEXT_DEFAULT_FAMILY } from './text-format';

// editing-text.md "Boxes as objects": Copy, Paste, What travels.

const ENTRY: AddedTextBoxEntry = AddedTextBox.of(
  { at: { x: 100, y: 700 }, width: 200, size: 12, font: PDF_TEXT_DEFAULT_FAMILY },
  [
    { text: 'Hello ', look: -1 },
    { text: 'there', look: -1, format: { bold: true } },
  ],
  { align: 'centre', turn: 30 },
);
const BOX: ClipboardTextBox = TextBoxClipboard.of(ENTRY, [
  { x: 90, y: 690 },
  { x: 310, y: 690 },
  { x: 310, y: 760 },
  { x: 90, y: 760 },
]);
const LETTER = [0, 0, 612, 792] as const;
const DOWN = { x: 1, y: -1 };

const clip: ObjectClip = {
  id: 'copy-1',
  source: { tab: 'tab-1', page: 0 },
  cut: false,
  objects: [],
  marks: [],
  boxes: [BOX],
  fields: [],
  pictures: new Map(),
};

const envelope = (change: Record<string, unknown>) =>
  JSON.stringify({ ...JSON.parse(ObjectClipboard.text(clip).text), ...change });

describe('a text box on the clipboard', () => {
  it('holds the box around its outline as it stood', () => {
    expect(BOX.bounds).toEqual([90, 690, 310, 760]);
  });

  it('reads back alone as the box it was written from, words, look and format kept', () => {
    expect(ObjectClipboard.read(ObjectClipboard.text(clip).text)).toEqual({ kind: 'clip', clip });
  });

  it.each([
    ['no entry', { bounds: BOX.bounds }],
    ['an entry that is no added box', { entry: { ...ENTRY, kind: 'edited' }, bounds: BOX.bounds }],
    [
      'a family that is not served',
      { entry: { ...ENTRY, font: 'Comic Sans' }, bounds: BOX.bounds },
    ],
    ['bounds turned inside out', { entry: ENTRY, bounds: [310, 690, 90, 760] }],
    ['bounds off any page', { entry: ENTRY, bounds: [0, 0, 1e9, 1] }],
    ['bounds of three', { entry: ENTRY, bounds: [0, 0, 1] }],
    ['no record', 'box'],
  ])('is left out with %s', (_, value) => {
    expect(TextBoxClipboard.read(value)).toBeNull();
  });

  it('keeps only the entry’s own properties', () => {
    const read = TextBoxClipboard.read({ entry: { ...ENTRY, who: 'someone' }, bounds: BOX.bounds });
    expect(read).toEqual(BOX);
  });

  it('left out leaves a copy holding nothing else none of ours', () => {
    expect(ObjectClipboard.read(envelope({ boxes: [{ entry: {} }] }))).toBeNull();
  });

  it('refuses a copy whose boxes are no list', () => {
    expect(ObjectClipboard.read(envelope({ boxes: 'box' }))).toBeNull();
  });

  it('is none in a copy written before boxes travelled', () => {
    const shape = { kind: 'shape', shape: 'line', points: [0, 0, 10, 10], closed: false };
    const { boxes: _, ...older } = JSON.parse(envelope({ objects: [shape] })) as Record<
      string,
      unknown
    >;
    const read = ObjectClipboard.read(JSON.stringify(older));
    expect(read?.kind === 'clip' && read.clip.boxes).toEqual([]);
  });
});

describe('where a pasted text box lands', () => {
  it('moves a step right and down, its start and outline alike, its format kept', () => {
    const [moved] = ObjectClipboard.landedBoxes([BOX], 1, DOWN, LETTER);
    expect(moved!.entry.at).toEqual([100 + PDF_PASTE_OFFSET_PT, 700 - PDF_PASTE_OFFSET_PT]);
    expect(moved!.bounds).toEqual([100, 680, 320, 750]);
    expect(moved!.entry.format).toEqual(ENTRY.format);
    expect(moved!.entry.runs).toEqual(ENTRY.runs);
  });

  it('is held on the page by its outline, never sized', () => {
    const [moved] = ObjectClipboard.landedBoxes([BOX], 5, DOWN, [0, 0, 612, 700]);
    expect(moved!.bounds[3]).toBe(700);
    expect(moved!.bounds[2]).toBe(310 + 5 * PDF_PASTE_OFFSET_PT);
    expect(moved!.entry.width).toBe(200);
  });

  it('is nothing for nothing', () => {
    expect(ObjectClipboard.landedBoxes([], 1, DOWN, LETTER)).toEqual([]);
  });
});
