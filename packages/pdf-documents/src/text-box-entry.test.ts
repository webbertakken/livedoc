import { describe, expect, it } from 'vitest';
import { BoxText } from './box-text';
import { PDF_PAGE_FRAGMENTS_MAX, PDF_TEXT_BOX_MAX_CHARS } from './limits';
import { ObjectKey, ObjectName, TextBoxEntry } from './text-box-entry';

// live-editing-and-storage.md "The layout": an object is named by its index in the stored file's page (`o:<n>`), an
// object's edit keyed by its page name and its object name together, and an edited text box put whole: its lines'
// fragments and its runs, each run's look named by object name.

describe('ObjectName', () => {
  it('names an object by its index in the stored file’s page, and reads it back', () => {
    expect(ObjectName.of(0)).toBe('o:0');
    expect(ObjectName.index(ObjectName.of(41))).toBe(41);
    expect(ObjectName.parse('o:7')).toBe('o:7');
  });

  it('refuses what is not a name', () => {
    for (const value of ['o:', 'o:-1', 'o:01', 'o:1.5', 'p:1', 'o:12345678901', 7, null])
      expect(ObjectName.parse(value)).toBeNull();
  });
});

describe('ObjectKey', () => {
  it('joins a page name and an object name, and splits them again', () => {
    const key = ObjectKey.of('p:4', 'o:0');
    expect(key).toBe('p:4/o:0');
    expect(ObjectKey.parse(key)).toEqual({ page: 'p:4', object: 'o:0' });
  });

  it('refuses a key whose page or object is not a name', () => {
    for (const value of ['p:4', 'p:4/', '/o:1', 'p:0/o:1', 'p:4/o:x', 'p:4/o:1/o:2', 3])
      expect(ObjectKey.parse(value)).toBeNull();
  });
});

describe('TextBoxEntry', () => {
  const text = BoxText.of([
    { text: 'Hello ', look: 3 },
    { text: 'there', look: 5 },
  ]);

  it('holds a box’s lines and words by object name, and gives them back as the engine takes them', () => {
    const entry = TextBoxEntry.of([[3], [5, 6]], text);
    expect(entry).toEqual({
      kind: 'text',
      lines: [['o:3'], ['o:5', 'o:6']],
      runs: [
        { text: 'Hello ', look: 'o:3' },
        { text: 'there', look: 'o:5' },
      ],
    });
    expect(TextBoxEntry.lines(entry)).toEqual([[3], [5, 6]]);
    expect(TextBoxEntry.text(entry)).toEqual(text);
    expect(TextBoxEntry.parse(JSON.parse(JSON.stringify(entry)))).toEqual(entry);
  });

  it('is keyed by its page and its first fragment', () => {
    expect(TextBoxEntry.keyOf('p:9', TextBoxEntry.of([[3], [5]], text))).toBe('p:9/o:3');
  });

  it('holds a box emptied as no runs', () => {
    const entry = TextBoxEntry.of([[3]], []);
    expect(TextBoxEntry.parse(entry)).toEqual(entry);
  });

  it('reads a malformed entry as no edit', () => {
    const good = TextBoxEntry.of([[3], [5]], text);
    for (const value of [
      null,
      'text',
      { ...good, kind: 'picture' },
      { ...good, lines: [] },
      { ...good, lines: [[]] },
      { ...good, lines: [['o:3'], ['o:3']] },
      { ...good, lines: [['o:x']] },
      { ...good, runs: [{ text: '', look: 'o:3' }] },
      { ...good, runs: [{ text: 'a', look: 'o:4' }] },
      { ...good, runs: [{ text: 4, look: 'o:3' }] },
      { ...good, runs: 'Hello' },
    ])
      expect(TextBoxEntry.parse(value)).toBeNull();
  });

  it('reads an entry past its limits as no edit', () => {
    const long = {
      ...TextBoxEntry.of([[0]], []),
      runs: [{ text: 'x'.repeat(PDF_TEXT_BOX_MAX_CHARS + 1), look: 'o:0' }],
    };
    expect(TextBoxEntry.parse(long)).toBeNull();
    const many = {
      kind: 'text',
      lines: [Array.from({ length: PDF_PAGE_FRAGMENTS_MAX + 1 }, (_, at) => `o:${at}`)],
      runs: [],
    };
    expect(TextBoxEntry.parse(many)).toBeNull();
  });
});

// live-editing-and-storage.md "The layout": runs `{ text, look, format? }` and the box's own `format?`.
describe('TextBoxEntry formats', () => {
  const formatted = BoxText.format(
    [
      { text: 'Hello ', look: 3 },
      { text: 'there', look: 5 },
    ],
    0,
    5,
    { size: 18, colour: '#aa0000' },
  );

  it('carries each run’s format and the box’s, and gives them back', () => {
    const entry = TextBoxEntry.of([[3, 5]], formatted, { align: 'centre' });
    expect(entry.format).toEqual({ align: 'centre' });
    expect(entry.runs[0]).toEqual({
      text: 'Hello',
      look: 'o:3',
      format: { size: 18, colour: '#aa0000' },
    });
    expect(TextBoxEntry.parse(JSON.parse(JSON.stringify(entry)))).toEqual(entry);
    expect(TextBoxEntry.text(entry)).toEqual(formatted);
  });

  it('reads an entry holding a format outside its limits as no edit', () => {
    const entry = TextBoxEntry.of([[3, 5]], formatted);
    const sized = { ...entry, runs: [{ ...entry.runs[0], format: { size: 4000 } }] };
    expect(TextBoxEntry.parse(sized)).toBeNull();
    expect(TextBoxEntry.parse({ ...entry, format: { align: 'middle' } })).toBeNull();
  });
});
