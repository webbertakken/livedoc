// docs/specs/034-text-documents/live-editing-and-storage.md "Thinning".
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { deletionsOfUpdate, VersionSnapshots, withoutDeletedContent } from '@livedoc/live-updates';
import { TextDocumentState } from '@livedoc/text-documents';
import { droppableDeletions, textNoLongerKept } from './deleted-text';

const holds = (update: Uint8Array, words: string): boolean =>
  new TextDecoder().decode(update).includes(words);

const write = (doc: Y.Doc, ...texts: string[]) =>
  TextDocumentState.replaceBody(
    doc,
    texts.map((text) => ({ text })),
  );

/** A version of the state as the room keeps one, over none before it. */
const versionOf = (doc: Y.Doc, term = 0) => {
  const { stateVector, deletions } = VersionSnapshots.stateOf(TextDocumentState.encode(doc));
  return { term, stateVector, deletions };
};

const read = (update: Uint8Array) =>
  TextDocumentState.paragraphs(TextDocumentState.load([update])).map((p) => p.text);

/** What a thinning of `doc` leaves, its chunks holding `settled`. */
function thinned(
  doc: Y.Doc,
  settled: Uint8Array,
  versions: ReturnType<typeof versionOf>[] = [],
  windows: Uint8Array[] = [],
) {
  const state = TextDocumentState.encode(doc);
  const drop = droppableDeletions({
    settled: deletionsOfUpdate(settled),
    versions,
    windows: windows.map(VersionSnapshots.decodeDeletions),
  });
  return withoutDeletedContent(state, drop);
}

describe('droppableDeletions', () => {
  it('drops what the compaction before already held deleted', () => {
    const doc = TextDocumentState.load();
    write(doc, 'an early draft');
    write(doc, 'as it stands');
    const settled = TextDocumentState.encode(doc);

    const after = thinned(doc, settled);

    expect(holds(after, 'early draft')).toBe(false);
    expect(read(after)).toEqual(['as it stands']);
  });

  it('keeps what was deleted since the compaction before', () => {
    const doc = TextDocumentState.load();
    write(doc, 'the first');
    const settled = TextDocumentState.encode(doc);
    write(doc, 'the second');

    expect(holds(thinned(doc, settled), 'the first')).toBe(true);
  });

  it('keeps what a kept version shows, and drops what none does', () => {
    const doc = TextDocumentState.load();
    write(doc, 'never in a version');
    write(doc, 'shown by the version');
    const version = versionOf(doc);
    write(doc, 'as it stands');

    const after = thinned(doc, TextDocumentState.encode(doc), [version]);

    expect(holds(after, 'never in a version')).toBe(false);
    expect(holds(after, 'shown by the version')).toBe(true);
    const shown = Y.createDocFromSnapshot(
      TextDocumentState.load([after]),
      Y.createSnapshot(
        VersionSnapshots.decodeDeletions(version.deletions),
        Y.decodeStateVector(version.stateVector),
      ),
    );
    expect(TextDocumentState.paragraphs(shown).map((p) => p.text)).toEqual([
      'shown by the version',
    ]);
  });

  // A version reads as its vector with its own and every earlier version's deletions (of its term).
  it('reads a later version with the deletions of the earlier ones', () => {
    const doc = TextDocumentState.load();
    write(doc, 'gone before both');
    write(doc, 'first version');
    const first = versionOf(doc);
    write(doc, 'second version');
    const whole = versionOf(doc);
    const added = VersionSnapshots.addedBytes(whole.deletions, [first.deletions]);
    const second = { ...whole, deletions: added };
    write(doc, 'as it stands');

    const after = thinned(doc, TextDocumentState.encode(doc), [first, second]);

    expect(holds(after, 'gone before both')).toBe(false);
    expect(holds(after, 'first version')).toBe(true);
    expect(holds(after, 'second version')).toBe(true);
  });

  it('keeps what was deleted since an open notification window began', () => {
    const doc = TextDocumentState.load();
    write(doc, 'deleted before the window');
    write(doc, 'deleted within the window');
    const opened = versionOf(doc).deletions;
    write(doc, 'as it stands');

    const after = thinned(doc, TextDocumentState.encode(doc), [], [opened]);

    expect(holds(after, 'deleted before the window')).toBe(false);
    expect(holds(after, 'deleted within the window')).toBe(true);
  });
});

describe('textNoLongerKept', () => {
  const change = () => {
    const doc = TextDocumentState.load();
    write(doc, 'what the change replaced');
    const before = Y.snapshot(doc);
    const state = TextDocumentState.encode(doc);
    write(doc, 'what it wrote');
    const after = Y.snapshot(doc);
    const insertions = VersionSnapshots.union([]);
    for (const [client, clock] of after.sv) {
      const from = before.sv.get(client) ?? 0;
      if (clock > from) insertions.clients.set(client, [{ clock: from, len: clock - from }]);
    }
    return {
      doc,
      state,
      step: { insertions, deletions: VersionSnapshots.minus(after.ds, before.ds) },
    };
  };

  it('is false while the state holds what the change deleted', () => {
    const { doc, step } = change();

    expect(textNoLongerKept(TextDocumentState.encode(doc), step)).toBe(false);
  });

  it('is true once a thinning dropped it', () => {
    const { doc, step } = change();
    const whole = TextDocumentState.encode(doc);

    expect(textNoLongerKept(thinned(doc, whole), step)).toBe(true);
  });

  it('is true where a later change took the paragraph the text stood in, and that was dropped', () => {
    const { doc, step } = change();
    write(doc, 'later still');

    expect(textNoLongerKept(thinned(doc, TextDocumentState.encode(doc)), step)).toBe(true);
  });

  it('is false for a change that deleted nothing of what stood before it', () => {
    const { doc } = change();
    const state = TextDocumentState.encode(doc);
    const nothing = {
      insertions: VersionSnapshots.union([]),
      deletions: VersionSnapshots.union([]),
    };

    expect(textNoLongerKept(state, nothing)).toBe(false);
  });
});
