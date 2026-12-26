// docs/specs/034-text-documents/review.md "How a suggestion is kept": what a Participant's update may not do beside
// their own suggestion, on text that Ben suggested in and the Editor formatted.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { textDocumentLevelAsked } from './level-asked';
import { LiveThreads } from './live/live-threads';

const ADA = { key: 'k-ada', name: 'Ada', colour: '#0284c7' };
const BEN = { key: 'k-ben', name: 'Ben', colour: '#16a34a' };
const mark = (id: string, author = ADA, extra = {}) => ({ id, at: 5, author, ...extra });
const BENS = mark('ben-1', BEN);

const paragraphOf = (text: string, attributes: Record<string, unknown> = {}) => {
  const paragraph = new Y.XmlElement('paragraph');
  for (const [name, value] of Object.entries(attributes))
    paragraph.setAttribute(name, value as string);
  paragraph.insert(0, [new Y.XmlText(text)]);
  return paragraph;
};
const runOf = (body: Y.XmlFragment, index: number) =>
  (body.get(index) as Y.XmlElement).get(0) as Y.XmlText;

/** The Editor's heading, a paragraph with Ben's suggested word in it, and one of Ada's own with Ben's deletion on it. */
function stored(): Uint8Array {
  const doc = new Y.Doc();
  const body = doc.getXmlFragment('body');
  body.insert(0, [
    paragraphOf('The offer', { style: 'Heading1', props: { align: 'center' } }),
    paragraphOf('We gladly pay in January'),
    paragraphOf('Ends', { style: 'Normal' }),
  ]);
  runOf(body, 1).format(3, 7, { insertion: BENS });
  runOf(body, 2).insert(4, ' soon enough', { insertion: mark('ada-0') });
  runOf(body, 2).format(5, 4, { deletion: mark('ben-2', BEN) });
  return Y.encodeStateAsUpdate(doc);
}

/** What the judge says of Ada's changes, each step an update of its own on what the ones before it left. */
function asked(...steps: ((body: Y.XmlFragment, doc: Y.Doc) => void)[]) {
  const updates = [stored()];
  const doc = new Y.Doc();
  Y.applyUpdate(doc, updates[0]!);
  return steps.map((step) => {
    const vector = Y.encodeStateVector(doc);
    doc.transact(() => step(doc.getXmlFragment('body'), doc));
    const update = Y.encodeStateAsUpdate(doc, vector);
    const level = textDocumentLevelAsked(updates, update, ADA.key);
    updates.push(update);
    return level;
  });
}
const one = (change: (body: Y.XmlFragment, doc: Y.Doc) => void) => asked(change)[0];

/** A split as an editor writes it: what follows is taken out of the paragraph and written in a new one after it. */
const split = (body: Y.XmlFragment, index: number, at: number, id = 'ada-1') => {
  const run = runOf(body, index);
  const after = new Y.XmlElement('paragraph');
  after.setAttribute('insertion', mark(id) as never);
  const rest = new Y.XmlText();
  after.insert(0, [rest]);
  body.insert(index + 1, [after]);
  let passed = 0;
  const moved = (run.toDelta() as { insert: string; attributes?: object }[]).flatMap((op) => {
    const from = Math.max(at - passed, 0);
    passed += op.insert.length;
    return from < op.insert.length ? [{ ...op, insert: op.insert.slice(from) }] : [];
  });
  run.delete(at, run.length - at);
  rest.applyDelta(moved);
};
/** The split withdrawn: the paragraph goes, its writing written anew at the end of the one before. */
const join = (body: Y.XmlFragment, index: number) => {
  const [run, rest] = [runOf(body, index), runOf(body, index + 1)];
  run.applyDelta([{ retain: run.length }, ...(rest.toDelta() as object[])]);
  body.delete(index + 1, 1);
};

describe('textDocumentLevelAsked on what is not the sender’s own', () => {
  describe('taken out and written again', () => {
    it('asks for Editing for a paragraph written anew that reads the same', () => {
      expect(
        one((body) => {
          const again = (body.get(0) as Y.XmlElement).clone();
          body.delete(0, 1);
          body.insert(0, [again]);
        }),
      ).toBe('edit');
    });

    it('asks for Editing for words written anew in their place', () => {
      expect(
        one((body) => {
          runOf(body, 0).delete(4, 5);
          runOf(body, 0).insert(4, 'offer');
        }),
      ).toBe('edit');
    });

    it('lets a Participant split a paragraph and withdraw it, words of Ben’s suggestion with it', () => {
      expect(
        asked(
          (body) => split(body, 1, 6),
          (body) => join(body, 1),
          (body) => split(body, 1, 0, 'ada-2'),
        ),
      ).toEqual(['participate', 'participate', 'participate']);
    });

    it('asks for Editing for another paragraph written anew beside a suggestion of their own', () => {
      expect(
        one((body) => {
          runOf(body, 1).insert(0, 'So ', { insertion: mark('ada-1') });
          runOf(body, 0).delete(4, 5);
          runOf(body, 0).insert(4, 'offer');
        }),
      ).toBe('edit');
    });
  });

  describe('somebody else’s suggestion', () => {
    it('asks for Editing to make it plain words, or to begin one in another’s name, by a format mark', () => {
      const by = (attributes: object, before: object) => (body: Y.XmlFragment) =>
        runOf(body, 1).format(3, 7, {
          ...attributes,
          format_change: mark('ada-1', ADA, { before }),
        });
      expect(one(by({ insertion: null }, { insertion: BENS }))).toBe('edit');
      expect(one(by({ deletion: mark('ben-9', BEN) }, { deletion: null }))).toBe('edit');
    });

    it('asks for Editing for words of one’s own under its id', () => {
      expect(
        one((body) => runOf(body, 1).insert(10, 'never ', { insertion: { ...BENS, author: ADA } })),
      ).toBe('edit');
    });

    it('asks for Editing to put its mark on one’s own words, to move it there or to take it off', () => {
      const bens = mark('ben-2', BEN);
      expect(one((body) => runOf(body, 2).format(9, 3, { deletion: bens }))).toBe('edit');
      expect(one((body) => runOf(body, 2).format(5, 4, { deletion: null }))).toBe('edit');
      expect(
        one((body) => {
          runOf(body, 2).format(5, 4, { deletion: null });
          runOf(body, 2).format(10, 4, { deletion: bens });
        }),
      ).toBe('edit');
      expect(
        one((body) =>
          runOf(body, 1).insert(0, 'Not ', {
            insertion: mark('ada-1'),
            deletion: mark('ben-3', BEN),
          }),
        ),
      ).toBe('edit');
    });

    it('lets a Participant withdraw their own words with the mark somebody put on them', () => {
      expect(one((body) => runOf(body, 2).delete(4, 12))).toBe('participate');
      expect(one((body) => runOf(body, 2).delete(5, 4))).toBe('participate');
    });
  });

  describe('what Reject does not put back', () => {
    const format =
      (attributes: Record<string, object | string>, before: object) => (body: Y.XmlFragment) => {
        const heading = body.get(0) as Y.XmlElement;
        for (const [name, value] of Object.entries(attributes))
          heading.setAttribute(name, value as never);
        heading.setAttribute('formatChange', mark('ada-1', ADA, { before }) as never);
      };
    const was = { style: 'Heading1', props: { align: 'center' }, list: null };

    it('lets a Participant suggest a paragraph’s format, naming all that stood before it', () => {
      expect(one(format({ style: 'Normal' }, was))).toBe('participate');
    });

    it('asks for Editing when Reject would leave the paragraph otherwise than it was', () => {
      expect(one(format({}, {}))).toBe('edit');
      expect(one(format({ style: 'Normal' }, { ...was, style: 'Title' }))).toBe('edit');
      expect(one(format({ text: { size: 1 } }, { ...was, text: null }))).toBe('edit');
      expect(one(format({ text: { size: 1 } }, was))).toBe('edit');
    });
  });

  describe('what the writing cannot hold', () => {
    const suggested = (name: string, attributes: Record<string, unknown> = {}) => {
      const element = new Y.XmlElement(name);
      for (const [key, value] of Object.entries({ insertion: mark('ada-1'), ...attributes }))
        element.setAttribute(key, value as never);
      return element;
    };

    it('asks for Editing for it in a suggestion of one’s own', () => {
      const setup = {
        width: 595,
        height: 842,
        orientation: 'portrait',
        margins: { top: 72, bottom: 72, left: 72, right: 72 },
      };
      const whole = () => suggested('section_break', { start: 'next-page', setup });
      expect(one((body) => body.insert(1, [whole()]))).toBe('participate');
      expect(one((body) => body.insert(1, [suggested('section_break')]))).toBe('edit');
      expect(one((body) => (body.get(0) as Y.XmlElement).insert(1, [whole()]))).toBe('edit');
      expect(one((body) => body.insert(1, [suggested('marquee')]))).toBe('edit');
      expect(one((body) => body.insert(1, [new Y.XmlHook('x')] as never))).toBe('edit');
      for (const attributes of [
        { sparkle: true },
        { bold: true },
        { format_change: mark('ada-1') },
      ])
        expect(
          one((body) =>
            runOf(body, 0).insert(0, 'New ', { insertion: mark('ada-1'), ...attributes }),
          ),
        ).toBe('edit');
    });

    it('lets a Participant suggest where the writing holds such a thing already', () => {
      const doc = new Y.Doc();
      const body = doc.getXmlFragment('body');
      body.insert(0, [paragraphOf('Old words')]);
      runOf(body, 0).format(0, 3, { sparkle: true });
      const before = Y.encodeStateAsUpdate(doc);
      const vector = Y.encodeStateVector(doc);
      split(body, 0, 2);
      const update = Y.encodeStateAsUpdate(doc, vector);
      expect(textDocumentLevelAsked([before], update, ADA.key)).toBe('participate');
    });
  });

  it('refuses another’s thread or comment written again with the same words', () => {
    const threadsOf = (doc: Y.Doc) => doc.getMap<Y.Map<unknown>>('threads');
    const begun = (doc: Y.Doc, key: string) => {
      const said = (id: string) => ({
        id,
        text: 'too much',
        at: 1,
        author: { key, name: key, colour: '#0284c7' },
      });
      const run = runOf(doc.getXmlFragment('body'), 1);
      const anchor = LiveThreads.anchorFor(run, 0, 2);
      const comment = said('c1');
      LiveThreads.begin(doc, { id: 't', tab: 't.0', ...anchor, quote: 'We', comment }, 'x');
      LiveThreads.reply(doc, 't', said('c2'), 'x');
      return doc;
    };
    const levelOf = (key: string, change: (doc: Y.Doc) => void) => {
      const doc = new Y.Doc();
      Y.applyUpdate(doc, stored());
      const before = Y.encodeStateAsUpdate(begun(doc, key));
      const vector = Y.encodeStateVector(doc);
      doc.transact(() => change(doc));
      return textDocumentLevelAsked([before], Y.encodeStateAsUpdate(doc, vector), ADA.key);
    };
    const thread = (doc: Y.Doc) => threadsOf(doc).set('t', threadsOf(doc).get('t')!.clone());
    const comment = (doc: Y.Doc) => {
      const comments = threadsOf(doc).get('t')!.get('comments') as Y.Map<Y.Map<unknown>>;
      comments.set('c1', comments.get('c1')!.clone());
    };
    const odd = (doc: Y.Doc) => threadsOf(doc).set('odd', 5 as unknown as Y.Map<unknown>);
    expect([thread, comment, odd].map((change) => levelOf(BEN.key, change))).toEqual([
      'edit',
      'edit',
      'edit',
    ]);
    expect([thread, comment].map((change) => levelOf(ADA.key, change))).toEqual([
      'participate',
      'participate',
    ]);
  });

  it('refuses a suggestion whose time no date can say', () => {
    const dated = (at: number) => (body: Y.XmlFragment) =>
      runOf(body, 1).insert(0, 'Maybe ', { insertion: { ...mark('ada-1'), at } });
    expect(one(dated(1_795_000_000_000))).toBe('participate');
    expect([1e300, -9e15, Number.NaN].map((at) => one(dated(at)))).toEqual([
      'edit',
      'edit',
      'edit',
    ]);
  });
});
