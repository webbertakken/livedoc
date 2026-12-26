// docs/specs/013-workspace/empty-document-cleanup.md "Which documents": what a text document must hold to be kept.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { TextDocument } from '../model/text-document';
import { CONSTRUCTS } from '../testing/constructs';
import { TextDocumentState } from '../text-document-state';
import { liveDocumentHoldsContent } from './live-content';
import {
  BODY_BLOCKS,
  BOOKMARK,
  EQUATION,
  FIELD,
  FOOTNOTE,
  KEPT_INLINE,
  PARAGRAPH,
  PICTURE,
} from './live-names';
import { storyFragment } from './live-stories';

const live = (construct: string) =>
  TextDocumentState.load([TextDocumentState.fromDocument(CONSTRUCTS[construct]!('ooxml'))]);

/** A document whose body is one block of this name. */
const withBlock = (name: string): Y.Doc => {
  const doc = TextDocumentState.load();
  TextDocumentState.body(doc).insert(0, [new Y.XmlElement(name)]);
  return doc;
};

/** A document with this object alone in its one paragraph. */
const withInline = (name: string): Y.Doc => {
  const doc = TextDocumentState.load();
  (TextDocumentState.body(doc).get(0) as Y.XmlElement).insert(0, [new Y.XmlElement(name)]);
  return doc;
};

const withHeader = (...children: (Y.XmlElement | Y.XmlText)[]): Y.Doc => {
  const doc = TextDocumentState.load();
  const paragraph = new Y.XmlElement(PARAGRAPH);
  doc.getMap('document').set('section', { headers: { header: { default: { story: '1' } } } });
  storyFragment(doc, '1').insert(0, [paragraph]);
  paragraph.insert(0, children);
  return doc;
};

describe('liveDocumentHoldsContent', () => {
  it('reads empty paragraphs, whatever they are made of, as nothing', () => {
    expect(liveDocumentHoldsContent(TextDocumentState.load())).toBe(false);
    const doc = withBlock(PARAGRAPH);
    const paragraph = TextDocumentState.body(doc).get(0) as Y.XmlElement;
    paragraph.setAttribute('style', 'heading1');
    paragraph.insert(0, [new Y.XmlText()]);
    expect(liveDocumentHoldsContent(doc)).toBe(false);
  });

  it('reads a file with one empty page as nothing, in either format', () => {
    for (const format of ['odf', 'ooxml'] as const) {
      const doc = TextDocumentState.load([
        TextDocumentState.fromDocument(TextDocument.blank({ format })),
      ]);
      expect(liveDocumentHoldsContent(doc)).toBe(false);
    }
  });

  it('reads a character, a space too, as content', () => {
    const doc = TextDocumentState.load();
    TextDocumentState.replaceBody(doc, [{ text: '' }, { text: ' ' }]);
    expect(liveDocumentHoldsContent(doc)).toBe(true);
  });

  it.each(BODY_BLOCKS.filter((name) => name !== PARAGRAPH))('reads a %s as content', (name) => {
    expect(liveDocumentHoldsContent(withBlock(name))).toBe(true);
  });

  it.each([KEPT_INLINE, PICTURE, EQUATION, FIELD, FOOTNOTE, BOOKMARK])(
    'reads a %s in an empty paragraph as content',
    (name) => {
      expect(liveDocumentHoldsContent(withInline(name))).toBe(true);
    },
  );

  it('reads a block or an object no version of the product knows as content', () => {
    expect(liveDocumentHoldsContent(withBlock('invented_later'))).toBe(true);
    expect(liveDocumentHoldsContent(withInline('invented_later'))).toBe(true);
  });

  it('reads the words, pictures and kept content of a header, and an empty one as nothing', () => {
    expect(liveDocumentHoldsContent(withHeader(new Y.XmlText('The Oven')))).toBe(true);
    expect(liveDocumentHoldsContent(withHeader(new Y.XmlElement(PICTURE)))).toBe(true);
    expect(liveDocumentHoldsContent(withHeader(new Y.XmlElement(KEPT_INLINE)))).toBe(true);
    expect(liveDocumentHoldsContent(withHeader(new Y.XmlText()))).toBe(false);
  });

  it('reads every document tab, not the first alone', () => {
    const doc = TextDocumentState.load();
    doc.getMap('tabs').set('t.0', { name: 'One', order: 0 });
    doc.getMap('tabs').set('t.1', { name: 'Two', order: 1 });
    expect(liveDocumentHoldsContent(doc)).toBe(false);
    TextDocumentState.tabBody(doc, 't.1').insert(0, [new Y.XmlElement('kept_block')]);
    expect(liveDocumentHoldsContent(doc)).toBe(true);
  });

  it('reads a watermark, and a comment whose words have gone, as content', () => {
    const marked = live('watermark');
    TextDocumentState.replaceBody(marked, []);
    expect(liveDocumentHoldsContent(marked)).toBe(true);

    const commented = live('comments');
    TextDocumentState.replaceBody(commented, []);
    expect(liveDocumentHoldsContent(commented)).toBe(true);
  });
});

describe('TextDocumentState.everWritten', () => {
  const edited = (change: (doc: Y.Doc) => void) => {
    const doc = TextDocumentState.load();
    change(doc);
    return [TextDocumentState.encode(doc)];
  };

  it('is false for a document nobody wrote in, however it was formatted', () => {
    expect(TextDocumentState.everWritten([])).toBe(false);
    expect(TextDocumentState.everWritten([TextDocumentState.seed()])).toBe(false);
    const formatted = edited((doc) => {
      const [first] = TextDocumentState.body(doc).toArray() as Y.XmlElement[];
      first!.setAttribute('style', 'heading1');
      first!.setAttribute('style', 'title');
      TextDocumentState.body(doc).insert(1, [new Y.XmlElement(PARAGRAPH)]);
      TextDocumentState.body(doc).delete(1, 1);
      doc.getMap('document').set('metadata', { title: 'Untitled' });
      doc.getMap('source').set('bytes:0', new Uint8Array([1]));
    });
    expect(TextDocumentState.everWritten(formatted)).toBe(false);
    expect(
      TextDocumentState.everWritten([
        TextDocumentState.fromDocument(TextDocument.blank({ format: 'ooxml' })),
      ]),
    ).toBe(false);
  });

  it('is true once words, an object or a comment stood in it, taken out since', () => {
    const words = edited((doc) => {
      TextDocumentState.replaceBody(doc, [{ text: 'The whole report.' }]);
      TextDocumentState.replaceBody(doc, []);
    });
    expect(TextDocumentState.everWritten(words)).toBe(true);
    const object = edited((doc) => {
      const first = TextDocumentState.body(doc).get(0) as Y.XmlElement;
      first.insert(0, [new Y.XmlElement(KEPT_INLINE)]);
      first.delete(0, 1);
    });
    expect(TextDocumentState.everWritten(object)).toBe(true);
    const comment = edited((doc) => {
      doc.getMap('threads').set('a', new Y.Map());
      doc.getMap('threads').delete('a');
    });
    expect(TextDocumentState.everWritten(comment)).toBe(true);
  });

  it('is false again once the deleted words themselves are gone', () => {
    const doc = TextDocumentState.load();
    TextDocumentState.replaceBody(doc, [{ text: 'Gone' }]);
    TextDocumentState.replaceBody(doc, []);
    const standing = TextDocumentState.standing([TextDocumentState.encode(doc)]);
    expect(TextDocumentState.everWritten([standing])).toBe(false);
  });
});
