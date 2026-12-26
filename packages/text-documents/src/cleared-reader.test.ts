// docs/specs/006-document/kinds-outside-the-canvas.md "What a reader receives of the past": a Participant's page holds
// the state without what was deleted and goes on merging with the room, which keeps it all.
import { LivePast } from '@livedoc/live-updates';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { INSERTION_MARK } from './index';
import { textDocumentLevelAsked } from './level-asked';
import { LiveThreads } from './live/live-threads';
import { TextDocumentState } from './text-document-state';
import { restoreUpdate } from './versions/version-restore';

const PAT = { key: 'k-pat', name: 'Pat', colour: '#0284c7' };
const SECRET = 'SECRET ';

const textOf = (doc: Y.Doc) => TextDocumentState.paragraphs(doc).map((p) => p.text);
const holds = (update: Uint8Array, words: string) =>
  new TextDecoder('latin1').decode(update).includes(words);

const paragraph = (text: string): Y.XmlElement => {
  const element = new Y.XmlElement('paragraph');
  element.insert(0, [new Y.XmlText(text)]);
  return element;
};
const textAt = (doc: Y.Doc, at: number) =>
  (TextDocumentState.body(doc).get(at) as Y.XmlElement).get(0) as Y.XmlText;

/** The room as it stores and relays: every update kept whole, each reader sent what their level receives. */
function room(...paragraphs: string[]) {
  const stored: Uint8Array[] = [];
  const editor = TextDocumentState.load();
  editor.clientID = 1;
  const participants: Y.Doc[] = [];
  const state = () => TextDocumentState.merge(stored);
  const store = (update: Uint8Array) => {
    stored.push(update);
    const relayed = LivePast.clearedUpdate(update) ?? LivePast.cleared(state());
    for (const doc of participants) Y.applyUpdate(doc, relayed, 'room');
  };
  editor.on('update', (update: Uint8Array, origin: unknown) => {
    if (origin !== 'room') store(update);
  });
  const edit = (change: () => void) => editor.transact(change, 'editor');
  edit(() => {
    const body = TextDocumentState.body(editor);
    body.delete(0, body.length);
    body.insert(0, paragraphs.map(paragraph));
  });
  return {
    editor,
    edit,
    state,
    store,
    /** A Participant's page opening now, connected. */
    join: () => {
      const doc = TextDocumentState.load([LivePast.cleared(state())]);
      doc.clientID = 100 + participants.length;
      participants.push(doc);
      return doc;
    },
    leave: (doc: Y.Doc) => participants.splice(participants.indexOf(doc), 1),
    /** What a page the room does not hold yet sends, judged at a Participant's level and stored. */
    send: (doc: Y.Doc) => {
      const missing = Y.encodeStateAsUpdate(doc, Y.encodeStateVectorFromUpdate(state()));
      expect(textDocumentLevelAsked([state()], missing, PAT.key)).toBe('participate');
      store(missing);
      Y.applyUpdate(editor, missing, 'room');
    },
    /** The page catching up: what lies beyond its vector, by its level. */
    catchUp: (doc: Y.Doc) => {
      const beyond = Y.diffUpdate(LivePast.cleared(state()), Y.encodeStateVector(doc));
      Y.applyUpdate(doc, beyond, 'room');
      return beyond;
    },
    /** Everyone reads the same, and nothing is left to send. */
    agree: (doc: Y.Doc) => {
      const whole = TextDocumentState.load([state()]);
      expect(TextDocumentState.document(doc, 'odf')).toEqual(
        TextDocumentState.document(whole, 'odf'),
      );
      expect(TextDocumentState.document(editor, 'odf')).toEqual(
        TextDocumentState.document(whole, 'odf'),
      );
      expect(LiveThreads.read(doc)).toEqual(LiveThreads.read(whole));
      expect(Y.encodeStateVector(doc)).toEqual(Y.encodeStateVector(whole));
    },
  };
}

const suggest = (doc: Y.Doc, at: number, index: number, words: string, id = 's1') =>
  doc.transact(
    () => textAt(doc, at).insert(index, words, { [INSERTION_MARK]: { id, at: 1, author: PAT } }),
    'me',
  );

/** A page over a document whose secret words, and whose secret paragraph, were deleted before it came. */
function after() {
  const r = room(`Results are ${SECRET}good.`, `${SECRET}paragraph`, 'The end.');
  r.edit(() => textAt(r.editor, 0).delete(12, SECRET.length));
  r.edit(() => TextDocumentState.body(r.editor).delete(1, 1));
  const page = r.join();
  expect(holds(r.state(), SECRET)).toBe(true);
  expect(holds(TextDocumentState.encode(page), SECRET)).toBe(false);
  return { ...r, page };
}

describe('a Participant without the past', () => {
  it('suggests beside words that were deleted before', () => {
    const r = after();
    suggest(r.page, 0, 12, 'very ');
    r.send(r.page);

    expect(textOf(r.editor)[0]).toBe('Results are very good.');
    r.agree(r.page);
  });

  it('comments on a stretch across deleted words, and the thread stands where it was put', () => {
    const r = after();
    const text = textAt(r.page, 0);
    LiveThreads.begin(
      r.page,
      {
        id: 'th1',
        tab: 't.0',
        ...LiveThreads.anchorFor(text, 8, 16),
        quote: 'are good',
        comment: { id: 'c1', text: 'Sure?', at: 1, author: PAT },
      },
      'me',
    );
    r.send(r.page);

    const anchor = LiveThreads.anchor(r.editor, LiveThreads.read(r.editor)[0]!)!;
    expect([anchor.start.index, anchor.end.index]).toEqual([8, 16]);
    r.agree(r.page);
  });

  it('undoes and redoes their own suggestion', () => {
    const r = after();
    const undo = new Y.UndoManager(TextDocumentState.body(r.page), {
      trackedOrigins: new Set(['me']),
    });
    suggest(r.page, 0, 12, 'very ');
    r.send(r.page);
    undo.undo();
    r.send(r.page);
    expect(textOf(r.editor)[0]).toBe('Results are good.');
    r.agree(r.page);

    undo.redo();
    r.send(r.page);
    expect(textOf(r.editor)[0]).toBe('Results are very good.');
    r.agree(r.page);
  });

  it('writes in a paragraph that went meanwhile: it lands nowhere, for everyone alike', () => {
    const r = after();
    r.leave(r.page);
    suggest(r.page, 1, 0, 'Not yet ');
    r.edit(() => TextDocumentState.body(r.editor).delete(1, 1));
    // Somebody opens the document before the suggestion arrives in the paragraph their page knows nothing of.
    const later = r.join();
    expect(holds(r.catchUp(r.page), 'The end.')).toBe(false);
    r.send(r.page);

    expect(textOf(r.editor)).toEqual(['Results are good.']);
    r.agree(r.page);
    r.agree(later);
    expect(holds(LivePast.cleared(r.state()), 'Not yet')).toBe(false);
  });

  it('receives what an Editor undoes: the deleted words and paragraph, written again', () => {
    const r = room(`Results are ${SECRET}good.`, `${SECRET}paragraph`, 'The end.');
    const undo = new Y.UndoManager(TextDocumentState.body(r.editor), {
      trackedOrigins: new Set(['editor']),
      captureTimeout: 0,
    });
    r.edit(() => textAt(r.editor, 0).delete(12, SECRET.length));
    r.edit(() => TextDocumentState.body(r.editor).delete(1, 1));
    const page = r.join();
    expect(textOf(page)).toEqual(['Results are good.', 'The end.']);

    undo.undo();
    expect(textOf(page)).toEqual(['Results are good.', `${SECRET}paragraph`, 'The end.']);
    undo.undo();
    expect(textOf(page)[0]).toBe(`Results are ${SECRET}good.`);
    r.agree(page);
    suggest(page, 1, 0, 'Again: ');
    r.send(page);
    expect(textOf(r.editor)[1]).toBe(`Again: ${SECRET}paragraph`);
    r.agree(page);
  });

  it('receives a version restored', () => {
    const r = room(`Results are ${SECRET}good.`, `${SECRET}paragraph`);
    const version = Y.encodeSnapshot(Y.snapshot(TextDocumentState.load([r.state()])));
    r.edit(() => TextDocumentState.replaceBody(r.editor, [{ text: 'Written since' }]));
    const page = r.join();
    expect(textOf(page)).toEqual(['Written since']);

    const restored = restoreUpdate([r.state()], version)!;
    r.store(restored);
    Y.applyUpdate(r.editor, restored, 'room');

    expect(textOf(page)).toEqual([`Results are ${SECRET}good.`, `${SECRET}paragraph`]);
    r.agree(page);
  });

  it('merges whatever order the changes come in', () => {
    // A fixed sequence of pseudo-random changes, so a failure is found again.
    let seed = 7;
    const next = (below: number) => {
      seed = (seed * 48_271) % 2_147_483_647;
      return seed % below;
    };
    const r = room('alpha beta gamma', 'delta epsilon', 'zeta');
    let page = r.join();
    for (let i = 0; i < 60; i += 1) {
      const doc = next(2) === 0 ? r.editor : page;
      const at = next(TextDocumentState.body(doc).length);
      const text = textAt(doc, at);
      const index = next(text.length + 1);
      if (doc === page) {
        suggest(page, at, index, `p${i} `, `s${i}`);
        if (next(3) > 0) r.send(page);
      } else {
        r.edit(() => {
          if (next(8) === 0 && TextDocumentState.body(doc).length > 1)
            TextDocumentState.body(doc).delete(at, 1);
          else if (next(3) === 0) TextDocumentState.body(doc).insert(at, [paragraph(`e${i}`)]);
          else if (next(2) === 0) text.delete(0, Math.min(3, text.length));
          else text.insert(index, `e${i} `);
        });
      }
      if (next(10) === 0) {
        r.send(page);
        r.agree(page);
        r.leave(page);
        page = r.join();
      }
    }
    r.send(page);
    r.agree(page);
  });
});
