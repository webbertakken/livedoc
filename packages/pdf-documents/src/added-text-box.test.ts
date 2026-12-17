import { describe, expect, it } from 'vitest';
import { ADDED_LOOK, AddedName, AddedTextBox } from './added-text-box';
import { PDF_TEXT_BOX_MAX_CHARS } from './limits';
import { ObjectKey, PageTextEntry } from './text-box-entry';

// live-editing-and-storage.md "The layout": an added text box is put under a fresh object name (`n:<id>`), holding
// where it stands, its width, size and family, and its runs in the box's own look; editing-text.md "Boxes as
// objects": Add.

const LOOK = { at: { x: 72, y: 700 }, width: 200, size: 12, font: 'Arimo' };

describe('AddedName', () => {
  it('is fresh each time, and read back', () => {
    const one = AddedName.fresh();
    expect(one).not.toBe(AddedName.fresh());
    expect(AddedName.parse(one)).toBe(one);
    for (const value of ['n:', 'o:1', 'n:a/b', `n:${'a'.repeat(65)}`, 3])
      expect(AddedName.parse(value)).toBeNull();
  });

  it('keys an added box’s edit by its page', () => {
    expect(ObjectKey.parse('p:4/n:abc')).toEqual({ page: 'p:4', object: 'n:abc' });
  });
});

describe('AddedTextBox', () => {
  it('holds its own look and its runs, and gives the engine its edit', () => {
    const entry = AddedTextBox.of(
      LOOK,
      [
        { text: 'Hello ', look: ADDED_LOOK },
        { text: 'there', look: ADDED_LOOK, format: { bold: true } },
      ],
      { turn: 15 },
    );
    expect(entry).toEqual({
      kind: 'added',
      at: [72, 700],
      width: 200,
      size: 12,
      font: 'Arimo',
      runs: [{ text: 'Hello ' }, { text: 'there', format: { bold: true } }],
      format: { turn: 15 },
    });
    expect(AddedTextBox.parse(JSON.parse(JSON.stringify(entry)))).toEqual(entry);
    expect(PageTextEntry.parse('n:x', entry)).toEqual(entry);
    expect(PageTextEntry.edit(3, entry)).toEqual({
      page: 3,
      lines: [],
      text: [
        { text: 'Hello ', look: ADDED_LOOK },
        { text: 'there', look: ADDED_LOOK, format: { bold: true } },
      ],
      format: { turn: 15 },
      added: LOOK,
    });
  });

  it('takes a served family of the Font control’s', () => {
    expect(AddedTextBox.parse({ ...AddedTextBox.of(LOOK, []), font: 'lora' })?.font).toBe('Lora');
  });

  it('refuses one outside its limits or malformed', () => {
    const entry = AddedTextBox.of(LOOK, [{ text: 'a', look: ADDED_LOOK }]);
    for (const value of [
      { ...entry, at: [72] },
      { ...entry, at: [72, 1e9] },
      { ...entry, width: 2 },
      { ...entry, size: 0 },
      { ...entry, font: 'Comic Sans' },
      { ...entry, runs: [{ text: '' }] },
      { ...entry, runs: [{ text: 'a', format: { size: 9999 } }] },
      { ...entry, runs: [{ text: 'a'.repeat(PDF_TEXT_BOX_MAX_CHARS + 1) }] },
      { ...entry, runs: 'a' },
      { ...entry, format: { turn: 0 } },
      { ...entry, kind: 'text' },
      null,
    ])
      expect(AddedTextBox.parse(value), JSON.stringify(value)).toBeNull();
    // An added box's entry is read only under an added name.
    expect(PageTextEntry.parse('o:3', entry)).toBeNull();
  });
});

describe('an added box as Editing shows it', () => {
  it('is outlined round its first line as added, upright, with no fragments', () => {
    const box = AddedTextBox.box('n:a', LOOK, [{ text: 'Hi', look: ADDED_LOOK }]);
    expect(box).toMatchObject({ fragments: [], lines: [], angle: 0, text: 'Hi', readable: true });
    expect(box.added).toEqual({ name: 'n:a', look: LOOK });
    expect(box.corners[0]).toEqual({ x: 72, y: 700 - 0.2 * 12 });
    expect(box.corners[2]).toEqual({ x: 272, y: 700 + 0.8 * 12 });
  });
});
