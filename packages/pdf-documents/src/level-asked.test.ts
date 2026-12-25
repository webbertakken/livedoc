import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import type { BlobKey, OfficeComment } from '@livedoc/document';
import { pdfLevelAsked, threadsOwn } from './level-asked';
import { PDF_MAX_MARKS } from './limits';
import { PdfLiveChanges, type PdfRoot } from './live-changes';
import { Mark, type Quad } from './mark';
import { PdfChange } from './pdf-change';
import { PageName } from './page-name';
import { RecognisedPage } from './recognised-page';
import { PdfThreads } from './threads';

// docs/specs/035-pdf-documents/live-editing-and-storage.md "The room's op kinds": the room checks what an update
// touches, never who its sender says they are.

const BLOB = 'a'.repeat(64) as BlobKey;
const OTHER = 'b'.repeat(64) as BlobKey;
const QUAD: Quad = [72, 716, 300, 716, 72, 700, 300, 700];
const PAGE = PageName.parse('p:4')!;
const READ: RecognisedPage = {
  words: [{ text: 'Offer', box: [72, 700, 120, 712], confidence: 0.9, line: false }],
  languages: ['eng'],
  dpi: 300,
};
const KEY = 'k-ada';
const ANOTHER = 'k-bob';
const highlight = (id: string, key: string | null = KEY) =>
  Mark.highlight({
    ...Mark.keyed(key),
    id,
    page: 'p:4',
    quads: [QUAD],
    text: 'words',
    colour: '#fdf1a9',
    opacity: 1,
    author: 'Ada',
    createdAt: 1_795_000_000_000,
  })!;

/** A comment by the holder of `key`. */
const said = (id: string, key: string, at = 1_795_000_000_000): OfficeComment => ({
  id,
  text: `words ${id}`,
  at,
  author: { key, name: key, colour: '#112233' },
});

/** What the room holds, and one person's document on it, whose changes are read as the updates it sends. */
function onState(stored: readonly Uint8Array[] = []) {
  const doc = PdfLiveChanges.load(stored);
  const sent: Uint8Array[] = [];
  doc.on('update', (update: Uint8Array) => sent.push(update));
  return { doc, sent, last: () => sent.at(-1)! };
}

/** The state after some changes, as the room would hold it. */
function stateOf(change: (doc: Y.Doc) => void): Uint8Array[] {
  const doc = PdfLiveChanges.load();
  change(doc);
  return [PdfLiveChanges.encode(doc)];
}

const named = (doc: Y.Doc) => PdfLiveChanges.setStored(doc, { blob: BLOB, pages: 9 });

describe('pdfLevelAsked', () => {
  it('asks a Participant for a mark, a field value and what Reviewing holds', () => {
    const person = onState();
    PdfLiveChanges.addMark(person.doc, highlight('m1'));
    expect(pdfLevelAsked([], person.last(), BLOB, KEY)).toBe('participate');
    PdfChange.apply(
      person.doc,
      PdfChange.fill({ field: 'name', value: 'Ada', by: 'Ada', at: 1_795_000_000_000 }),
    );
    expect(pdfLevelAsked([person.sent[0]!], person.last(), BLOB, KEY)).toBe('participate');
    PdfThreads.begin(person.doc, 'm1', said('c1', KEY), null);
    expect(pdfLevelAsked(person.sent.slice(0, 2), person.last(), BLOB, KEY)).toBe('participate');
    PdfChange.apply(person.doc, PdfChange.recognise(PAGE, READ));
    expect(pdfLevelAsked(person.sent.slice(0, 3), person.last(), BLOB, KEY)).toBe('participate');
  });

  it('asks a Participant for a change inside a mark and for a mark removed', () => {
    const stored = stateOf((doc) => PdfLiveChanges.addMark(doc, highlight('m1')));
    const person = onState(stored);
    PdfChange.apply(person.doc, PdfChange.changeMark('m1', { colour: '#aaccff' }));
    expect(pdfLevelAsked(stored, person.last(), BLOB, KEY)).toBe('participate');
    PdfLiveChanges.removeMark(person.doc, 'm1');
    expect(pdfLevelAsked([...stored, person.sent[0]!], person.last(), BLOB, KEY)).toBe(
      'participate',
    );
  });

  it.each(['pages', 'objects', 'boxes', 'fields', 'document'] as const)(
    'asks an Editor for a change to %s',
    (root) => {
      const person = onState();
      person.doc.getMap(root).set('p:4', new Y.Map([['rotation', 90]]));
      expect(pdfLevelAsked([], person.last(), BLOB, KEY)).toBe('edit');
    },
  );

  it('asks an Editor for a change deep inside an Editing root, and for a deletion in one', () => {
    const stored = stateOf((doc) => PdfChange.apply(doc, PdfChange.turnPage('p:4', null, 90)!));
    const deep = onState(stored);
    deep.doc.getMap<Y.Map<unknown>>('pages').get('p:4')!.set('rotation', 180);
    expect(pdfLevelAsked(stored, deep.last(), BLOB, KEY)).toBe('edit');
    const gone = onState(stored);
    gone.doc.getMap('pages').delete('p:4');
    expect(pdfLevelAsked(stored, gone.last(), BLOB, KEY)).toBe('edit');
  });

  it('asks an Editor for one update that changes a mark and a page together', () => {
    const person = onState();
    person.doc.transact(() => {
      PdfLiveChanges.addMark(person.doc, highlight('m1'));
      PdfChange.apply(person.doc, PdfChange.turnPage('p:4', null, 90)!);
    });
    expect(pdfLevelAsked([], person.last(), BLOB, KEY)).toBe('edit');
  });

  it('asks an Editor for a root the layout does not name', () => {
    const person = onState();
    person.doc.getMap('anything').set('x', 1);
    expect(pdfLevelAsked([], person.last(), BLOB, KEY)).toBe('edit');
  });

  it("refuses a Participant who changes, deletes or brings back the stored file's marks, as nobody's own", () => {
    const mark = onState();
    PdfChange.apply(mark.doc, PdfChange.removeFromFile('17', 'mark'));
    expect(pdfLevelAsked([], mark.last(), BLOB, KEY)).toBe('not_your_mark');
    // Changed: the file's mark taken as LiveDoc's, under its id, carrying the Participant's key still is not theirs.
    const adopted = onState();
    adopted.doc.transact(() => {
      PdfChange.apply(adopted.doc, PdfChange.removeFromFile('17', 'mark'));
      PdfLiveChanges.addMark(adopted.doc, highlight('17'));
    });
    expect(pdfLevelAsked([], adopted.last(), BLOB, KEY)).toBe('not_your_mark');
    const stored = stateOf((doc) => PdfChange.apply(doc, PdfChange.removeFromFile('17', 'mark')));
    const back = onState(stored);
    back.doc.getMap('removed').delete('17');
    expect(pdfLevelAsked(stored, back.last(), BLOB, KEY)).toBe('not_your_mark');
    const listed = onState();
    listed.doc.getMap('removed').set(
      '17',
      new Y.Map<unknown>([
        ['kind', 'mark'],
        ['pages', ['p:4']],
      ]),
    );
    expect(pdfLevelAsked([], listed.last(), BLOB, KEY)).toBe('not_your_mark');
  });

  it('asks an Editor for anything else of the stored file deleted or brought back', () => {
    const field = onState();
    PdfChange.apply(field.doc, PdfChange.removeFromFile('21', 'field'));
    expect(pdfLevelAsked([], field.last(), BLOB, KEY)).toBe('edit');

    // An Editor deleted a field of the file: a Participant neither brings it back nor renames what was deleted.
    const stored = stateOf((doc) => PdfChange.apply(doc, PdfChange.removeFromFile('21', 'field')));
    const back = onState(stored);
    back.doc.getMap('removed').delete('21');
    expect(pdfLevelAsked(stored, back.last(), BLOB, KEY)).toBe('edit');
    // One written again reads the same and is another: nobody but an Editor touches what the file lost.
    for (const entry of [new Y.Map([['kind', 'field']]), { kind: 'field' }]) {
      const again = onState(stored);
      again.doc.getMap('removed').set('21', entry);
      expect(pdfLevelAsked(stored, again.last(), BLOB, KEY)).toBe('edit');
    }
    const nothing = onState();
    nothing.doc.getMap('removed').set('17', null);
    expect(pdfLevelAsked([], nothing.last(), BLOB, KEY)).toBe('edit');
    const renamed = onState(stored);
    renamed.doc.getMap<Y.Map<unknown>>('removed').get('21')!.set('kind', 'mark');
    expect(pdfLevelAsked(stored, renamed.last(), BLOB, KEY)).toBe('edit');
  });

  it('lets a Participant add, change and delete only marks carrying their key', () => {
    const added = onState();
    PdfLiveChanges.addMark(added.doc, highlight('m1', ANOTHER));
    expect(pdfLevelAsked([], added.last(), BLOB, KEY)).toBe('not_your_mark');
    const keyless = onState();
    PdfLiveChanges.addMark(keyless.doc, highlight('m1', null));
    expect(pdfLevelAsked([], keyless.last(), BLOB, KEY)).toBe('not_your_mark');

    const stored = stateOf((doc) => {
      PdfLiveChanges.addMark(doc, highlight('theirs', ANOTHER));
      PdfLiveChanges.addMark(doc, highlight('before', null));
      PdfLiveChanges.addMark(doc, highlight('mine'));
    });
    for (const id of ['theirs', 'before']) {
      const changed = onState(stored);
      PdfChange.apply(changed.doc, PdfChange.changeMark(id, { colour: '#aaccff' }));
      expect(pdfLevelAsked(stored, changed.last(), BLOB, KEY)).toBe('not_your_mark');
      const deleted = onState(stored);
      PdfLiveChanges.removeMark(deleted.doc, id);
      expect(pdfLevelAsked(stored, deleted.last(), BLOB, KEY)).toBe('not_your_mark');
      // Claimed: the key put on a mark that did not carry it.
      const claimed = onState(stored);
      claimed.doc.getMap<Y.Map<unknown>>('marks').get(id)!.set('authorKey', KEY);
      expect(pdfLevelAsked(stored, claimed.last(), BLOB, KEY)).toBe('not_your_mark');
    }
    const given = onState(stored);
    given.doc.getMap<Y.Map<unknown>>('marks').get('mine')!.set('authorKey', ANOTHER);
    expect(pdfLevelAsked(stored, given.last(), BLOB, KEY)).toBe('not_your_mark');
    // The owner of a mark changes it; a session with no key owns nothing.
    const owner = onState(stored);
    PdfChange.apply(owner.doc, PdfChange.changeMark('theirs', { colour: '#aaccff' }));
    expect(pdfLevelAsked(stored, owner.last(), BLOB, ANOTHER)).toBe('participate');
    const nobody = onState();
    PdfLiveChanges.addMark(nobody.doc, highlight('m1', null));
    expect(pdfLevelAsked([], nobody.last(), BLOB, null)).toBe('not_your_mark');
  });

  it('asks an Editor for a redaction mark added, changed or deleted, their own or not (redaction-and-protection.md "A redaction mark")', () => {
    const redaction = (id: string, key: string | null) =>
      Mark.redaction({
        ...Mark.keyed(key),
        id,
        page: 'p:4',
        quads: [QUAD],
        text: 'words',
        colour: '#d93025',
        opacity: 1,
        author: 'Ada',
        createdAt: 1_795_000_000_000,
        fill: '#000000',
      })!;
    const added = onState();
    PdfLiveChanges.addMark(added.doc, redaction('r1', KEY));
    expect(pdfLevelAsked([], added.last(), BLOB, KEY)).toBe('edit');
    const stored = stateOf((doc) => PdfLiveChanges.addMark(doc, redaction('r1', KEY)));
    const changed = onState(stored);
    PdfChange.apply(changed.doc, PdfChange.changeMark('r1', { fill: '#ffffff' }));
    expect(pdfLevelAsked(stored, changed.last(), BLOB, KEY)).toBe('edit');
    const deleted = onState(stored);
    PdfLiveChanges.removeMark(deleted.doc, 'r1');
    expect(pdfLevelAsked(stored, deleted.last(), BLOB, KEY)).toBe('edit');
  });

  it('asks an Editor before a mark of another', () => {
    const person = onState();
    person.doc.transact(() => {
      PdfLiveChanges.addMark(person.doc, highlight('m1', ANOTHER));
      PdfChange.apply(person.doc, PdfChange.turnPage('p:4', null, 90)!);
    });
    expect(pdfLevelAsked([], person.last(), BLOB, KEY)).toBe('edit');
  });

  it('refuses what is not theirs written again with the same values, as a map or as values alone', () => {
    const redaction = { ...highlight('m3', KEY), kind: 'redaction' };
    const stored = stateOf((doc) => {
      PdfLiveChanges.addMark(doc, highlight('m1', ANOTHER));
      PdfLiveChanges.addMark(doc, highlight('m2', KEY));
      doc.getMap('marks').set('m3', new Y.Map(Object.entries(redaction)));
      PdfChange.apply(doc, PdfChange.removeFromFile('17', 'mark'));
    });
    const asked = (root: PdfRoot, id: string, as: (held: Y.Map<unknown>) => unknown) => {
      const person = onState(stored);
      const entries = person.doc.getMap<Y.Map<unknown>>(root);
      (entries as Y.Map<unknown>).set(id, as(entries.get(id)!));
      return pdfLevelAsked(stored, person.last(), BLOB, KEY);
    };
    const map = (held: Y.Map<unknown>) => held.clone();
    const values = (held: Y.Map<unknown>) => held.toJSON();
    for (const as of [map, values]) {
      expect(asked('marks', 'm1', as)).toBe('not_your_mark');
      expect(asked('marks', 'm3', as)).toBe('edit');
      expect(asked('removed', '17', as)).toBe('not_your_mark');
    }
    // Their own mark is theirs to write again, as the mark that every reader reads.
    expect(asked('marks', 'm2', map)).toBe('participate');
    expect(asked('marks', 'm2', values)).toBe('edit');
  });

  it('refuses an entry that no reader reads, or that says it is another', () => {
    const mark = { ...highlight('m1') };
    const value = { field: 'name', value: 'Ada', by: 'Ada', at: 1_795_000_000_000 };
    const asked = (root: PdfRoot, id: string, entry: unknown) => {
      const person = onState();
      person.doc.getMap<unknown>(root).set(id, entry);
      return pdfLevelAsked([], person.last(), BLOB, KEY);
    };
    const mapOf = (entry: object) => new Y.Map<unknown>(Object.entries(entry));
    expect(asked('marks', 'm1', mapOf(mark))).toBe('participate');
    expect(asked('marks', 'm1', mapOf({ ...mark, quads: 5 }))).toBe('edit');
    expect(asked('marks', 'm2', mapOf(mark))).toBe('edit');
    expect(asked('fieldValues', 'name', mapOf(value))).toBe('participate');
    expect(asked('fieldValues', 'amount', mapOf(value))).toBe('edit');
    expect(asked('fieldValues', 'name', mapOf({ ...value, at: 'noon' }))).toBe('edit');
    expect(asked('recognised', PAGE, mapOf(RecognisedPage.entry(READ)))).toBe('participate');
    expect(asked('recognised', 'no page', mapOf(RecognisedPage.entry(READ)))).toBe('edit');
    expect(asked('recognised', PAGE, new Y.Map())).toBe('edit');
    for (const odd of [5, null, 'x', value, [1], new Y.Text('x')])
      expect(asked('fieldValues', 'name', odd)).toBe('edit');
  });

  it('lets a Participant fill over any value, clear one, and write back what they filled over', () => {
    const filled = (value: string, byKey: string) =>
      PdfChange.fill({ field: 'name', value, by: byKey, at: 1_795_000_000_000, byKey });
    const stored = stateOf((doc) => PdfChange.apply(doc, filled('Bob', ANOTHER)));
    const person = onState(stored);
    PdfChange.apply(person.doc, filled('Ada', KEY));
    expect(pdfLevelAsked(stored, person.last(), BLOB, KEY)).toBe('participate');
    // An undo gives the field its last value back under the key of who filled it.
    PdfChange.apply(person.doc, filled('Bob', ANOTHER));
    expect(pdfLevelAsked([...stored, person.sent[0]!], person.last(), BLOB, KEY)).toBe(
      'participate',
    );
    PdfChange.apply(person.doc, PdfChange.clearField('name'));
    expect(pdfLevelAsked([...stored, ...person.sent.slice(0, 2)], person.last(), BLOB, KEY)).toBe(
      'participate',
    );
  });

  it('lets a Participant name the stored file once, as the tab names it', () => {
    const first = onState();
    first.doc.transact(() => {
      named(first.doc);
      PdfLiveChanges.addMark(first.doc, highlight('m1'));
    });
    expect(pdfLevelAsked([], first.last(), BLOB, KEY)).toBe('participate');
    expect(pdfLevelAsked([], first.last(), OTHER, KEY)).toBe('edit');
    expect(pdfLevelAsked([], first.last(), null, KEY)).toBe('edit');
  });

  it('lets two people name the stored file at once, and refuses a Participant who changes what it reads', () => {
    const stored = stateOf(named);
    // Someone who had not heard yet names it the same: it reads as it did.
    const same = onState();
    named(same.doc);
    expect(pdfLevelAsked(stored, same.last(), BLOB, KEY)).toBe('participate');
    const pages = onState(stored);
    pages.doc.getMap('stored').set('pages', 2);
    expect(pdfLevelAsked(stored, pages.last(), BLOB, KEY)).toBe('edit');
    const extra = onState();
    extra.doc.transact(() => {
      named(extra.doc);
      extra.doc.getMap('stored').set('owner', 'me');
    });
    expect(pdfLevelAsked([], extra.last(), BLOB, KEY)).toBe('edit');
    const noPages = onState();
    noPages.doc.getMap('stored').set('blob', BLOB);
    expect(pdfLevelAsked([], noPages.last(), BLOB, KEY)).toBe('edit');
  });

  it('cannot read an update that stands on changes the room lacks', () => {
    const person = onState();
    PdfLiveChanges.addMark(person.doc, highlight('m1'));
    PdfLiveChanges.addMark(person.doc, highlight('m2'));
    // The second change alone: its items follow the first's, which the room never stored.
    expect(pdfLevelAsked([], person.sent[1]!, BLOB, KEY)).toBe('unreadable');
    PdfLiveChanges.removeMark(person.doc, 'm1');
    // A deletion of items the room lacks.
    expect(pdfLevelAsked([], person.sent[2]!, BLOB, KEY)).toBe('unreadable');
    expect(pdfLevelAsked([], Uint8Array.of(9, 9, 9), BLOB, KEY)).toBe('unreadable');
  });

  it('still reads a Participant’s update when the room itself holds something it cannot place', () => {
    // An Editor's frame after one the room refused: stored, and pending in every reader.
    const editor = onState();
    PdfLiveChanges.addMark(editor.doc, highlight('e1'));
    PdfLiveChanges.addMark(editor.doc, highlight('e2'));
    const stored = [editor.sent[1]!];
    const person = onState(stored);
    PdfLiveChanges.addMark(person.doc, highlight('m1'));
    expect(pdfLevelAsked(stored, person.last(), BLOB, KEY)).toBe('participate');
  });

  describe('threads (comments.md "How a thread is kept")', () => {
    const begun = (key = ANOTHER) =>
      stateOf((doc) => {
        PdfLiveChanges.addMark(doc, highlight('m1', key));
        PdfThreads.begin(doc, 'm1', said('c1', key), null);
      });

    it('lets a Participant begin a thread of their own on any mark, and reply on another’s', () => {
      const stored = stateOf((doc) => PdfLiveChanges.addMark(doc, highlight('m1', ANOTHER)));
      const person = onState(stored);
      PdfThreads.begin(person.doc, 'm1', said('c1', KEY), null);
      expect(pdfLevelAsked(stored, person.last(), BLOB, KEY)).toBe('participate');
      const theirs = begun();
      const replier = onState(theirs);
      PdfThreads.reply(replier.doc, 'm1', said('c2', KEY), null);
      expect(pdfLevelAsked(theirs, replier.last(), BLOB, KEY)).toBe('participate');
    });

    it('lets a Participant resolve another’s thread and delete their own', () => {
      const theirs = begun();
      const person = onState(theirs);
      PdfThreads.resolve(person.doc, 'm1', true, null);
      expect(pdfLevelAsked(theirs, person.last(), BLOB, KEY)).toBe('participate');
      const mine = begun(KEY);
      const owner = onState(mine);
      PdfThreads.remove(owner.doc, 'm1', 'c1', null);
      expect(pdfLevelAsked(mine, owner.last(), BLOB, KEY)).toBe('participate');
    });

    it('refuses another’s thread or comment written again with the same words, and a mark said to be flattened', () => {
      const theirs = begun();
      const asked = (change: (thread: Y.Map<unknown>, threads: Y.Map<unknown>) => void) => {
        const person = onState(theirs);
        const threads = person.doc.getMap<unknown>('threads');
        change(threads.get('m1') as Y.Map<unknown>, threads);
        return pdfLevelAsked(theirs, person.last(), BLOB, KEY);
      };
      expect(asked((thread, threads) => threads.set('m1', thread.clone()))).toBe('edit');
      expect(asked((thread, threads) => threads.set('m1', thread.toJSON()))).toBe('edit');
      expect(
        asked((thread) => {
          const comments = thread.get('comments') as Y.Map<Y.Map<unknown>>;
          comments.set('c1', comments.get('c1')!.clone());
        }),
      ).toBe('edit');
      expect(asked((thread) => thread.set('flattened', true))).toBe('edit');
      expect(asked((_, threads) => threads.set('m9', 5))).toBe('edit');
    });

    it('lets a Participant give another’s thread a state of their own, never one in another’s name', () => {
      const theirs = begun();
      const person = onState(theirs);
      const state = { id: 's1', state: 'Accepted', at: 2, by: { name: 'Me', key: KEY } } as const;
      PdfThreads.give(person.doc, 'm1', state, null);
      expect(pdfLevelAsked(theirs, person.last(), BLOB, KEY)).toBe('participate');
      const forger = onState(theirs);
      PdfThreads.give(forger.doc, 'm1', { ...state, by: { name: 'Them', key: ANOTHER } }, null);
      expect(pdfLevelAsked(theirs, forger.last(), BLOB, KEY)).toBe('edit');
    });

    it('asks an Editor before another’s state is taken back', () => {
      const given = stateOf((doc) => {
        PdfLiveChanges.addMark(doc, highlight('m1', ANOTHER));
        PdfThreads.begin(doc, 'm1', said('c1', ANOTHER), null);
        PdfThreads.give(
          doc,
          'm1',
          { id: 's1', state: 'Rejected', at: 2, by: { name: 'Them', key: ANOTHER } },
          null,
        );
      });
      const person = onState(given);
      person.doc.transact(() => {
        const thread = person.doc.getMap<Y.Map<unknown>>('threads').get('m1')!;
        (thread.get('states') as Y.Array<unknown>).delete(0, 1);
      });
      expect(pdfLevelAsked(given, person.last(), BLOB, KEY)).toBe('edit');
    });

    it('asks an Editor before another’s comment is edited or deleted, or a thread begun in another’s name', () => {
      const theirs = begun();
      const editing = onState(theirs);
      PdfThreads.edit(editing.doc, 'm1', 'c1', { text: 'mine now', at: 2 }, null);
      expect(pdfLevelAsked(theirs, editing.last(), BLOB, KEY)).toBe('edit');
      const deleting = onState(theirs);
      PdfThreads.remove(deleting.doc, 'm1', 'c1', null);
      expect(pdfLevelAsked(theirs, deleting.last(), BLOB, KEY)).toBe('edit');
      const forging = onState();
      PdfThreads.begin(forging.doc, 'm2', said('c9', ANOTHER), null);
      expect(pdfLevelAsked([], forging.last(), BLOB, KEY)).toBe('edit');
    });

    it('asks an Editor for a thread on no mark’s id, an entry with no comment, or a session with no key', () => {
      const odd = onState();
      PdfThreads.begin(odd.doc, 'not a mark id!', said('c1', KEY), null);
      expect(pdfLevelAsked([], odd.last(), BLOB, KEY)).toBe('edit');
      const hollow = onState();
      hollow.doc.getMap('threads').set('m1', new Y.Map());
      expect(pdfLevelAsked([], hollow.last(), BLOB, KEY)).toBe('edit');
      const keyless = onState();
      PdfThreads.begin(keyless.doc, 'm1', said('c1', KEY), null);
      expect(pdfLevelAsked([], keyless.last(), BLOB, null)).toBe('edit');
    });

    it('asks an Editor once the threads outnumber the marks a PDF may hold', () => {
      const thread = { mark: 'm1', resolved: false, comments: [said('c1', KEY)], states: [] };
      expect(threadsOwn([], [thread], KEY)).toBe(true);
      expect(
        threadsOwn(
          [],
          Array.from({ length: PDF_MAX_MARKS + 1 }, () => thread),
          KEY,
        ),
      ).toBe(false);
    });
  });
});
