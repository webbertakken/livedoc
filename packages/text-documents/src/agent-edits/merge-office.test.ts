import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { readTextDocumentFile } from '../files';
import { readLiveDocument } from '../live/live-read';
import { LiveThreads } from '../live/live-threads';
import { TextDocument } from '../model/text-document';
import { TextDocumentState } from '../text-document-state';
import { applyFileChangeset } from './file-changeset';
import { mergeFileText } from './file-merge';
import { unappliedChanges } from './unapplied-changes';

// docs/specs/027-repositories/native-files.md "A text document", both moved: a file LiveDoc wrote, saved again in an
// office app, reads as it did, so its merge lists nothing; the same file with its words, a heading, a word's bold and
// a table's cell changed in the app lists exactly those (corpus/merge/, made by LibreOffice 24.2).

const MERGE = join(import.meta.dirname, '..', '..', 'corpus', 'merge');

async function read(name: string): Promise<TextDocument> {
  const read = await readTextDocumentFile(readFileSync(join(MERGE, name)));
  if (!read.ok) throw new Error(`${name}: ${read.rejection}`);
  return read.document;
}

const stateOf = (document: TextDocument) =>
  TextDocumentState.load([TextDocumentState.fromDocument(document)]);

function merge(written: TextDocument, file: TextDocument, format: 'odf' | 'ooxml') {
  let n = 0;
  const state = [TextDocumentState.fromDocument(written)];
  const merged = mergeFileText({
    state,
    format,
    file,
    base: written,
    path: 'docs/Plan',
    author: { key: 'k', name: 'Ada', colour: '#123456' },
    now: 0,
    newId: () => `id${++n}`,
  });
  const after = merged.update ? [...state, merged.update] : state;
  return { merged, after: readLiveDocument(TextDocumentState.load(after), format) };
}

describe.each([
  ['fodt', 'odf'],
  ['docx', 'ooxml'],
] as const)('a .%s saved again in LibreOffice', (type, format) => {
  it('lists nothing when only saved again', async () => {
    const [written, resaved] = [await read(`written.${type}`), await read(`resaved.${type}`)];
    expect(unappliedChanges(stateOf(written), stateOf(resaved), format)).toEqual([]);
    const { merged } = merge(written, resaved, format);
    expect(merged.results).toEqual(['nothing to merge']);
    expect(merged.conflicts).toEqual([]);
    expect(merged.unapplied).toEqual([]);
  });

  it('lists each change made in it, by kind, and merges its words', async () => {
    const [written, edited] = [await read(`written.${type}`), await read(`edited.${type}`)];
    expect(unappliedChanges(stateOf(written), stateOf(edited), format)).toEqual([
      { kind: 'formatting', paragraph: 1 },
      { kind: 'formatting', paragraph: 2 },
      { kind: 'a table', paragraph: 5 },
    ]);
    const { merged, after } = merge(written, edited, format);
    expect(merged.conflicts).toEqual([]);
    // Its formatting and its table merge too: nothing is left, and the tab now reads as the file.
    expect(merged.unapplied).toEqual([]);
    expect(TextDocument.paragraphTexts(after)[1]).toBe('Hello bold world, edited.');
    expect(unappliedChanges(stateOf(after), stateOf(edited), format)).toEqual([]);
  });
});

const PLACES = ['world', 'second', 'third'];

describe.each([
  ['fodt', 'odf'],
  ['docx', 'ooxml'],
] as const)('a .%s with comments saved again in LibreOffice', (type, format) => {
  it('merges to nothing when only saved again', async () => {
    const [written, resaved] = [
      await read(`comments-written.${type}`),
      await read(`comments-resaved.${type}`),
    ];
    const { merged } = merge(written, resaved, format);
    expect(merged.results).toEqual(['nothing to merge']);
    expect(merged.unapplied).toEqual([]);
  });

  it('merges a reply, a resolved thread and a new thread, keeping LiveDoc’s own reply', async () => {
    const [written, edited] = [
      await read(`comments-written.${type}`),
      await read(`comments-edited.${type}`),
    ];
    const doc = stateOf(written);
    const first = LiveThreads.read(doc)[0]!;
    LiveThreads.reply(
      doc,
      first.id,
      {
        id: 'live',
        text: 'From LiveDoc.',
        at: 2500,
        author: { key: 'e', name: 'Eve', colour: '#123456' },
      },
      null,
    );
    const state = [Y.encodeStateAsUpdate(doc)];
    let n = 0;
    const merged = mergeFileText({
      state,
      format,
      file: edited,
      base: written,
      path: 'docs/Plan',
      author: { key: 'k', name: 'Ada', colour: '#123456' },
      now: 0,
      newId: () => `id${++n}`,
    });
    expect(merged.unapplied).toEqual([]);
    expect(merged.conflicts).toEqual([]);
    const after = TextDocumentState.load([...state, merged.update!]);
    expect(
      LiveThreads.read(after)
        .map((t) => [t.quote, t.resolved, t.comments.map((c) => `${c.author.name}: ${c.text}`)])
        // A .docx keeps no times, so threads read in no order of the document's: sort them by their words' place.
        .sort((x, y) => PLACES.indexOf(x[0] as string) - PLACES.indexOf(y[0] as string)),
    ).toEqual([
      [
        'world',
        false,
        ['Ada: Which world?', 'Bob: This one.', 'Eve: From LiveDoc.', 'Cy: Agreed.'],
      ],
      ['second', true, ['Ada: Second?']],
      ['third', false, ['Dee: A third thought.']],
    ]);
    expect(TextDocument.paragraphTexts(readLiveDocument(after, format))[0]).toBe(
      'Hello world, edited in the file.',
    );
  });

  it('keeps every thread of a file saved with every comment stripped, resolved, by merge and by a whole send', async () => {
    const [written, stripped] = [
      await read(`comments-written.${type}`),
      await read(`comments-stripped.${type}`),
    ];
    const { merged, after } = merge(written, stripped, format);
    expect(merged.threadsResolved).toBe(2);
    expect(merged.unapplied).toEqual([]);
    expect(after.comments?.map((t) => [t.resolved, t.comments.length])).toEqual([
      [true, 3],
      [true, 2],
    ]);
    const sent = applyFileChangeset({
      state: [TextDocumentState.fromDocument(written)],
      document: stripped,
      imported: null,
      format,
      resolver: {
        path: 'docs/Plan',
        author: { key: 'k', name: 'Ada', colour: '#123456' },
        now: 0,
        newId: () => 'r',
      },
    });
    expect(sent.threadsResolved).toBe(2);
    expect(sent.threadsRemoved).toBe(0);
  });
});
