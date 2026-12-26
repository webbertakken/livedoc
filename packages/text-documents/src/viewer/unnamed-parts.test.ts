// docs/specs/034-text-documents/review.md "What a Viewer receives", "What the document no longer names": what was
// deleted from a document is in no copy a Viewer reads and in no state a Participant reads, and comes back whole.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { readTextDocumentFile, writeTextDocumentFile } from '../files';
import { textDocumentLevelAsked } from '../level-asked';
import { FOOTNOTE, MEDIA_MAP, SOURCE_MAP } from '../live/live-names';
import { readLiveDocument } from '../live/live-read';
import { storyFragment } from '../live/live-stories';
import { LiveThreads } from '../live/live-threads';
import { writeLiveDocument } from '../live/live-write';
import { TextDocumentPast } from '../live/text-document-past';
import { withoutUnnamedParts } from '../live/unnamed-parts';
import { CONSTRUCTS } from '../testing/constructs';
import { MARK, OBJECT_FILES } from '../testing/object-files';
import { TextDocumentState } from '../text-document-state';
import type { TextDocument } from '../model/text-document';
import { ViewerCopy } from './viewer-copy';

const holdsMark = (state: Uint8Array) => Buffer.from(state).includes(MARK);

function live(document: TextDocument) {
  const doc = TextDocumentState.load();
  writeLiveDocument(doc, document);
  const updates: Uint8Array[] = [];
  doc.on('update', (update: Uint8Array) => updates.push(update));
  const undo = new Y.UndoManager(TextDocumentState.body(doc));
  return {
    doc,
    undo,
    state: () => Y.encodeStateAsUpdate(doc),
    drop: (at = 1) => doc.transact(() => TextDocumentState.body(doc).delete(at, 1)),
    /** What the document's room stored since it was last asked. */
    stored: () => updates.splice(0),
  };
}

async function opened(name: string) {
  const read = await readTextDocumentFile(OBJECT_FILES[name]!());
  if (!read.ok) throw new Error(read.rejection);
  return { ...live(read.document), format: read.document.format };
}

const CHART = 'a chart with its workbook and its style';

describe('a Viewer’s copy', () => {
  for (const name of Object.keys(OBJECT_FILES))
    it(`holds nothing of what was deleted before it was made: ${name}`, async () => {
      const room = await opened(name);
      // A Viewer never has a file put in whole: it may hold a review nobody here reads.
      const isWhole = name === 'a text from another file';
      expect(holdsMark(ViewerCopy.redacted([room.state()]))).toBe(!isWhole);
      room.drop();
      expect(holdsMark(ViewerCopy.redacted([room.state()]))).toBe(false);
    });

  it('loses an object’s parts as it is deleted, and has them again when that is undone', async () => {
    const room = await opened(CHART);
    const copy = ViewerCopy.build([room.state()]);
    const source = () => JSON.stringify(readLiveDocument(copy.doc, room.format));
    const before = source();
    room.drop();
    for (const update of room.stored()) copy.apply(update);
    expect(holdsMark(copy.state())).toBe(false);
    room.undo.undo();
    for (const update of room.stored()) copy.apply(update);
    expect(source()).toBe(before);
  });

  it('sends no part again that stays', async () => {
    const room = await opened('a field bound to custom XML');
    const copy = ViewerCopy.build([room.state()]);
    const kept = [...copy.doc.getMap(SOURCE_MAP).entries()];
    room.doc.transact(() => TextDocumentState.body(room.doc).delete(0, 1));
    for (const update of room.stored()) copy.apply(update);
    expect([...copy.doc.getMap(SOURCE_MAP).entries()]).toEqual(kept);
  });

  it('is taken up again without what was deleted', async () => {
    const room = await opened(CHART);
    room.drop();
    const copy = ViewerCopy.build([room.state()]);
    const again = ViewerCopy.restore([room.state()], [copy.state()], copy.client);
    expect(again.caughtUp).toBeNull();
    room.undo.undo();
    for (const update of room.stored()) again.copy.apply(update);
    expect(holdsMark(again.copy.state())).toBe(true);
  });

  it('holds no picture that was deleted', () => {
    const { headers: _, ...section } = CONSTRUCTS.pictures!('odf').section;
    const document = { ...CONSTRUCTS.pictures!('odf'), section };
    const room = live(document);
    const media = () => [
      ...TextDocumentState.load([ViewerCopy.redacted([room.state()])])
        .getMap(MEDIA_MAP)
        .keys(),
    ];
    expect(media()).not.toEqual([]);
    const body = TextDocumentState.body(room.doc);
    room.doc.transact(() => body.delete(0, body.length));
    expect(media()).toEqual([]);
  });

  it('holds no footnote whose mark was deleted, and has it again when that is undone', () => {
    const room = live(CONSTRUCTS.footnotes!('ooxml'));
    const [mark] = [
      ...TextDocumentState.body(room.doc).createTreeWalker(
        (n) => n instanceof Y.XmlElement && n.nodeName === FOOTNOTE,
      ),
    ] as Y.XmlElement[];
    const id = String(mark!.getAttribute('story'));
    const copy = ViewerCopy.build([room.state()]);
    const words = () => JSON.stringify(storyFragment(copy.doc, id).toArray());
    const before = words();
    expect(before).not.toBe('[]');
    const parent = mark!.parent as Y.XmlElement;
    room.doc.transact(() => parent.delete(parent.toArray().indexOf(mark!), 1));
    for (const update of room.stored()) copy.apply(update);
    expect(words()).toBe('[]');
    const again = ViewerCopy.restore([room.state()], [copy.state()], copy.client);
    expect(again.caughtUp).toBeNull();
    room.undo.undo();
    for (const update of room.stored()) again.copy.apply(update);
    expect(JSON.stringify(storyFragment(again.copy.doc, id).toArray())).toBe(before);
  });
});

describe('withoutUnnamedParts', () => {
  for (const name of Object.keys(OBJECT_FILES))
    it(`leaves out what was deleted: ${name}`, async () => {
      const room = await opened(name);
      const gone = (state: Uint8Array) => {
        const document = readLiveDocument(TextDocumentState.loadStanding([state]), room.format);
        return !holdsMark(
          new Uint8Array(
            Buffer.from(
              JSON.stringify(document.source, (_k, v: unknown) =>
                v instanceof Uint8Array
                  ? Buffer.from(v).toString('latin1')
                  : v instanceof Map
                    ? [...v]
                    : v,
              ),
            ),
          ),
        );
      };
      room.drop();
      expect(gone(room.state())).toBe(false);
      expect(gone(withoutUnnamedParts(room.state()))).toBe(true);
    });

  it('is the state itself when everything is named', async () => {
    const state = (await opened(CHART)).state();
    expect(withoutUnnamedParts(state)).toBe(state);
    const plain = Y.encodeStateAsUpdate(live(CONSTRUCTS.text!('odf')).doc);
    expect(withoutUnnamedParts(plain)).toBe(plain);
  });

  it('writes the same file as the whole state', async () => {
    const room = await opened(CHART);
    room.drop();
    const file = (state: Uint8Array) =>
      writeTextDocumentFile(
        readLiveDocument(TextDocumentState.loadStanding([state]), 'ooxml'),
        'docx',
      ).bytes;
    expect(file(withoutUnnamedParts(room.state()))).toEqual(file(room.state()));
  });

  it('takes nothing from the room when its reader sends all he has', async () => {
    const room = await opened(CHART);
    room.drop();
    const reader = TextDocumentState.load([withoutUnnamedParts(room.state())]);
    expect(Y.encodeStateVector(reader)).toEqual(Y.encodeStateVector(room.doc));
    reader.transact(() =>
      TextDocumentState.body(reader).insert(0, [new Y.XmlElement('paragraph')]),
    );
    Y.applyUpdate(room.doc, Y.encodeStateAsUpdate(reader));
    Y.applyUpdate(room.doc, Y.encodeStateAsUpdate(reader, Y.encodeStateVector(room.doc)));
    room.undo.undo();
    const file = writeTextDocumentFile(readLiveDocument(room.doc, 'ooxml'), 'docx').bytes;
    expect(Buffer.from(file).includes('word/embeddings/Sheet1.xlsx')).toBe(true);
    expect(holdsMark(room.state())).toBe(true);
  });

  it('asks no more of its reader’s comment, sent alone or with all they have', async () => {
    const room = await opened(CHART);
    room.drop();
    const reader = TextDocumentState.load([withoutUnnamedParts(room.state())]);
    const before = Y.encodeStateVector(reader);
    const [run] = [
      ...TextDocumentState.body(reader).createTreeWalker((n) => n instanceof Y.XmlText),
    ] as Y.XmlText[];
    const author = { key: 'k-ada', name: 'Ada', colour: '#0284c7' };
    LiveThreads.begin(
      reader,
      {
        id: 'ada',
        tab: 't.0',
        ...LiveThreads.anchorFor(run!, 0, 1),
        quote: 'a',
        comment: { id: 'a1', text: 'a thought', at: 1, author },
      },
      'me',
    );
    for (const update of [Y.encodeStateAsUpdate(reader, before), Y.encodeStateAsUpdate(reader)])
      expect(textDocumentLevelAsked([room.state()], update, author.key)).toBe('participate');
  });
});

// kinds-outside-the-canvas.md "What a reader receives of the past".
describe('TextDocumentPast.cleared', () => {
  it('leaves out what nothing names, but for a reader who sees the versions', async () => {
    const room = await opened(CHART);
    room.drop();
    expect(holdsMark(TextDocumentPast.cleared(room.state()))).toBe(false);
    expect(holdsMark(TextDocumentPast.cleared(room.state(), ['threads']))).toBe(true);
  });
});
