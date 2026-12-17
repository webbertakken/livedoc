import { describe, expect, it } from 'vitest';
import { BoxList, PDF_TEXT_LIST_LEVELS, PDF_TEXT_TAB_EM } from './box-lists';
import { BoxText, type BoxRun } from './box-text';

// editing-text.md "Lists".
const words = (text: string, look = 1): BoxText => [{ text, look }];
const plain = (edit: { words: BoxText } | null) => (edit ? BoxText.plain(edit.words) : null);
/** The text with the selection marked: `|` a caret, `[` and `]` a selection. */
const marked = (edit: { words: BoxText; start: number; end: number }) => {
  const text = BoxText.plain(edit.words);
  return edit.start === edit.end
    ? `${text.slice(0, edit.start)}|${text.slice(edit.start)}`
    : `${text.slice(0, edit.start)}[${text.slice(edit.start, edit.end)}]${text.slice(edit.end)}`;
};

describe('BoxList.itemAt', () => {
  it('reads a paragraph starting with a bullet or a number and one space as a list item', () => {
    for (const bullet of ['•', '◦', '▪', '‣', '–', '-', '*'])
      expect(BoxList.itemAt(`${bullet} milk`, 0)?.marker).toEqual({ kind: 'bullet', bullet });
    expect(BoxList.itemAt('12. eggs', 0)?.marker).toEqual({
      kind: 'number',
      value: 12,
      form: 'digits',
      close: '.',
    });
    expect(BoxList.itemAt('b) eggs', 0)?.marker).toMatchObject({
      value: 2,
      form: 'lower',
      close: ')',
    });
    expect(BoxList.itemAt('C. eggs', 0)?.marker).toMatchObject({ value: 3, form: 'upper' });
  });

  it('reads no item without the space, past four digits, or from a word', () => {
    for (const text of ['•milk', '1.milk', '12345. milk', 'Mr. Smith', '', 'milk'])
      expect(BoxList.itemAt(text, 0)).toBeNull();
  });

  it('reads its level from its tabs, up to the last level', () => {
    const item = BoxList.itemAt('a\n\t\t• milk', 2)!;
    expect(item).toMatchObject({ start: 2, level: 2, markerStart: 4, textStart: 6 });
    expect(BoxList.itemAt(`${'\t'.repeat(PDF_TEXT_LIST_LEVELS)}• milk`, 0)).toBeNull();
  });
});

describe('BoxList.hangs and tabStop', () => {
  it('says where each item’s text starts, so its lines after its first hang there', () => {
    expect(BoxList.hangs('• milk\nplain\n\t2. eggs')).toEqual(
      new Map([
        [0, 2],
        [13, 17],
      ]),
    );
  });

  it('moves a tab to the next stop of the box’s size', () => {
    const step = PDF_TEXT_TAB_EM * 10;
    expect(BoxList.tabStop(0, 10)).toBe(step);
    expect(BoxList.tabStop(step - 1, 10)).toBe(step);
    expect(BoxList.tabStop(step, 10)).toBe(2 * step);
  });
});

describe('BoxList.enter', () => {
  it('starts the next item: the same bullet, at the same level', () => {
    const edit = BoxList.enter(words('\t• milk'), 7, 7)!;
    expect(marked(edit)).toBe('\t• milk\n\t• |');
    expect(edit.change).toBe('continued');
  });

  it('carries the words after the caret into the next item, and replaces a selection', () => {
    expect(marked(BoxList.enter(words('• milk eggs'), 6, 7)!)).toBe('• milk\n• |eggs');
  });

  it('numbers the next item one more in its form and renumbers the items below it', () => {
    const edit = BoxList.enter(words('a) one\nb) two\nc) three'), 6, 6)!;
    expect(marked(edit)).toBe('a) one\nb) |\nc) two\nd) three');
  });

  it('renumbers only its own level, and starts a new count under a shallower item', () => {
    const text = '1. one\n\t1. sub\n\t2. sub\n2. two\n\t1. sub';
    expect(plain(BoxList.enter(words(text), 14, 14))).toBe(
      '1. one\n\t1. sub\n\t2. \n\t3. sub\n2. two\n\t1. sub',
    );
  });

  it('ends the list from an item holding only its marker', () => {
    const edit = BoxList.enter(words('• milk\n\t• '), 10, 10)!;
    expect(marked(edit)).toBe('• milk\n|');
    expect(edit.change).toBe('ended');
  });

  it('breaks after the marker with the caret in it, and leaves a paragraph that is no item alone', () => {
    expect(marked(BoxList.enter(words('• milk'), 0, 0)!)).toBe('• \n• |milk');
    expect(BoxList.enter(words('milk'), 2, 2)).toBeNull();
    expect(BoxList.enter(words('• milk\n• eggs'), 3, 10)).toBeNull();
  });

  it('puts the new marker in the look of the text it stands before, or after it at the end', () => {
    const text: BoxRun[] = [
      { text: '• ', look: 1 },
      { text: 'milk', look: 2 },
    ];
    expect(BoxList.enter(text, 6, 6)!.words).toEqual([
      { text: '• ', look: 1 },
      { text: 'milk\n• ', look: 2 },
    ]);
    expect(BoxList.enter(text, 4, 4)!.words).toEqual([
      { text: '• ', look: 1 },
      { text: 'mi\n• lk', look: 2 },
    ]);
  });
});

describe('BoxList.indent', () => {
  it('indents and outdents each item the selection touches by a tab, the selection kept on its words', () => {
    const text = words('• one\n• two\nplain\n• three');
    const edit = BoxList.indent(text, 2, 10, 1)!;
    expect(marked(edit)).toBe('\t• [one\n\t• tw]o\nplain\n• three');
    expect(marked(BoxList.indent(edit.words, edit.start, edit.end, -1)!)).toBe(
      '• [one\n• tw]o\nplain\n• three',
    );
  });

  it('counts an indented number on at its new level, or from 1, and renumbers what it leaves', () => {
    const text = words('1. one\n2. two\n3. three');
    expect(plain(BoxList.indent(text, 10, 10, 1))).toBe('1. one\n\t1. two\n2. three');
    const nested = words('1. one\n\t1. sub\n2. two');
    expect(plain(BoxList.indent(nested, 17, 17, 1))).toBe('1. one\n\t1. sub\n\t2. two');
    expect(plain(BoxList.indent(nested, 10, 10, -1))).toBe('1. one\n2. sub\n3. two');
  });

  it('changes nothing past the levels, and answers null outside a list for ⇥ to leave the box', () => {
    expect(BoxList.indent(words('• one'), 0, 0, -1)).toMatchObject({ changed: false });
    const deepest = `${'\t'.repeat(PDF_TEXT_LIST_LEVELS - 1)}• one`;
    expect(BoxList.indent(words(deepest), 0, 0, 1)).toMatchObject({ changed: false });
    expect(BoxList.indent(words('plain'), 2, 2, 1)).toBeNull();
  });
});

describe('BoxList.set and kindOf', () => {
  it('bullets the paragraphs the selection touches, in place of a marker or before the text', () => {
    const edit = BoxList.set(words('one\n\t2) two\nthree'), 1, 10, 'bulleted');
    expect(marked(edit)).toBe('• o[ne\n\t• tw]o\nthree');
    expect(BoxList.kindOf(edit.words, edit.start, edit.end)).toBe('bulleted');
  });

  it('numbers them counting on from a numbered item before, and keeps a number as it is', () => {
    const text = words('1. one\ntwo\nthree');
    const edit = BoxList.set(text, 8, 12, 'numbered');
    expect(plain(edit)).toBe('1. one\n2. two\n3. three');
    expect(BoxList.kindOf(edit.words, 0, 20)).toBe('numbered');
    expect(BoxList.set(words('a. one'), 0, 0, 'numbered')).toMatchObject({ changed: false });
  });

  it('takes the marker and its tabs away for None', () => {
    expect(marked(BoxList.set(words('• one\n\t1. two'), 12, 12, 'none'))).toBe('• one\ntw|o');
    expect(BoxList.set(words('plain'), 0, 0, 'none')).toMatchObject({ changed: false });
  });

  it('reads None where no paragraph is an item, and nothing where they mix', () => {
    expect(BoxList.kindOf(words('one\ntwo'), 0, 5)).toBe('none');
    expect(BoxList.kindOf(words('• one\ntwo'), 0, 8)).toBeNull();
    expect(BoxList.kindOf(words('• one\n1. two'), 0, 8)).toBeNull();
  });
});
