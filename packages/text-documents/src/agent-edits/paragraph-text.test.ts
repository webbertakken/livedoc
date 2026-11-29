import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { INSERTION_MARK } from '../live/live-names';
import { mergeUnitsOf, pairParagraphs, paragraphText } from './merge-side';
import { formatParagraphText, insertObject, replaceParagraphText } from './paragraph-text';

// docs/specs/027-repositories/native-files.md "A text document", both moved: a paragraph's characters changed in place,
// the new text taking the formatting of the text before it, objects never touched.

/** A paragraph of runs (`[text, attributes]`) and objects (`null`), in a document of its own. */
function paragraphOf(parts: readonly ([string, Record<string, unknown>] | null)[]) {
  const doc = new Y.Doc();
  const fragment = doc.getXmlFragment('body');
  const paragraph = new Y.XmlElement('paragraph');
  fragment.insert(0, [paragraph]);
  paragraph.insert(
    0,
    parts.map((part) => {
      if (!part) return new Y.XmlElement('field');
      const run = new Y.XmlText();
      run.insert(0, part[0], part[1]);
      return run;
    }),
  );
  return paragraph;
}

const delta = (paragraph: Y.XmlElement) =>
  paragraph
    .toArray()
    .map((n): unknown =>
      n instanceof Y.XmlText ? (n.toDelta() as unknown) : (n as Y.XmlElement).nodeName,
    );

describe('replaceParagraphText', () => {
  it('takes the formatting of the character before the change, never a suggestion’s mark', () => {
    const paragraph = paragraphOf([
      ['Hello world', { bold: { value: true }, [INSERTION_MARK]: { id: 's' } }],
    ]);
    replaceParagraphText(paragraph, 6, 11, 'there');
    expect(paragraphText(paragraph)).toBe('Hello there');
    expect(delta(paragraph)[0]).toEqual([
      { insert: 'Hello ', attributes: { bold: { value: true }, [INSERTION_MARK]: { id: 's' } } },
      { insert: 'there', attributes: { bold: { value: true } } },
    ]);
  });

  it('at a paragraph’s start takes the formatting of the first character', () => {
    const paragraph = paragraphOf([['world', { italic: { value: true } }]]);
    replaceParagraphText(paragraph, 0, 0, 'Hi ');
    expect(delta(paragraph)[0]).toEqual([
      { insert: 'Hi world', attributes: { italic: { value: true } } },
    ]);
  });

  it('removes text across runs, leaving objects between them', () => {
    const paragraph = paragraphOf([['Page ', {}], null, [' of it', {}]]);
    replaceParagraphText(paragraph, 6, 9, '');
    expect(paragraphText(paragraph)).toBe('Page \uFFFC it');
  });

  it('writes after an object into the run after it, or a new run when there is none', () => {
    const between = paragraphOf([null, ['end', {}]]);
    replaceParagraphText(between, 1, 1, 'the ');
    expect(paragraphText(between)).toBe('\uFFFCthe end');
    const alone = paragraphOf([null]);
    replaceParagraphText(alone, 1, 1, ' after');
    expect(paragraphText(alone)).toBe('\uFFFC after');
    expect(delta(alone)).toEqual(['field', [{ insert: ' after' }]]);
    const empty = paragraphOf([]);
    replaceParagraphText(empty, 0, 0, 'Words');
    expect(paragraphText(empty)).toBe('Words');
  });
  it('writes pieces carrying their own formatting, whatever is around them', () => {
    const paragraph = paragraphOf([['Hello world', { bold: { value: true } }]]);
    replaceParagraphText(paragraph, 6, 11, [
      { text: 'big ', attributes: { italic: { value: true } } },
      { text: 'planet', attributes: {} },
    ]);
    expect(delta(paragraph)[0]).toEqual([
      { insert: 'Hello ', attributes: { bold: { value: true } } },
      { insert: 'big ', attributes: { italic: { value: true } } },
      { insert: 'planet' },
    ]);
    const alone = paragraphOf([null]);
    replaceParagraphText(alone, 1, 1, [{ text: ' x', attributes: { bold: { value: true } } }]);
    expect(delta(alone)).toEqual([
      'field',
      [{ insert: ' x', attributes: { bold: { value: true } } }],
    ]);
  });
});

describe('formatParagraphText', () => {
  it('sets and removes marks across runs, leaving objects alone', () => {
    const paragraph = paragraphOf([['Page ', { bold: { value: true } }], null, [' of it', {}]]);
    formatParagraphText(paragraph, 2, 9, { bold: null, italic: { value: true } });
    expect(delta(paragraph)).toEqual([
      [
        { insert: 'Pa', attributes: { bold: { value: true } } },
        { insert: 'ge ', attributes: { italic: { value: true } } },
      ],
      'field',
      [{ insert: ' of', attributes: { italic: { value: true } } }, { insert: ' it' }],
    ]);
  });
});

describe('pairParagraphs', () => {
  const unitsOf = (texts: readonly string[]) => {
    const doc = new Y.Doc();
    const fragment = doc.getXmlFragment('body');
    fragment.insert(
      0,
      texts.map((text) => {
        const element = new Y.XmlElement(text === '|' ? 'table' : 'paragraph');
        if (text !== '|') {
          const run = new Y.XmlText();
          run.insert(0, text);
          element.insert(0, [run]);
        }
        return element;
      }),
    );
    return mergeUnitsOf(fragment);
  };

  it('pairs as many paragraphs each with its like, blocks left out', () => {
    expect(pairParagraphs(unitsOf(['a b', '|']), unitsOf(['x y', '|']))).toEqual([[0, 0]]);
  });

  it('pairs paragraphs alike in their words where the sides hold different numbers', () => {
    expect(
      pairParagraphs(
        unitsOf(['the quick brown fox', '|']),
        unitsOf(['new words', 'the quick brown cat']),
      ),
    ).toEqual([[0, 1]]);
    expect(pairParagraphs(unitsOf(['alpha', 'beta']), unitsOf(['gamma']))).toEqual([]);
  });
});

describe('objects in a line', () => {
  it('puts an object inside a run, splitting it and keeping both halves’ formatting', () => {
    const paragraph = paragraphOf([['Hello world', { bold: { value: true } }]]);
    insertObject(paragraph, 5, new Y.XmlElement('picture'));
    expect(paragraphText(paragraph)).toBe('Hello\uFFFC world');
    expect(delta(paragraph)).toEqual([
      [{ insert: 'Hello', attributes: { bold: { value: true } } }],
      'picture',
      [{ insert: ' world', attributes: { bold: { value: true } } }],
    ]);
  });

  it('puts an object between children at a run’s edge', () => {
    const paragraph = paragraphOf([['Hi', {}]]);
    insertObject(paragraph, 2, new Y.XmlElement('picture'));
    expect(delta(paragraph)).toEqual([[{ insert: 'Hi' }], 'picture']);
  });

  it('removes the objects inside a replaced stretch and writes objects among the pieces', () => {
    const paragraph = paragraphOf([['Page ', {}], null, [' of it', {}]]);
    replaceParagraphText(paragraph, 4, 7, [
      { text: '-', attributes: {} },
      { object: new Y.XmlElement('equation') },
    ]);
    expect(paragraphText(paragraph)).toBe('Page-\uFFFCof it');
    expect(delta(paragraph).filter((d) => typeof d === 'string')).toEqual(['equation']);
  });
});
