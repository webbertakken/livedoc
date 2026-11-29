import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readTextDocumentFile } from '../files';
import { readLiveDocument } from '../live/live-read';
import { TextDocument } from '../model/text-document';
import { TextDocumentState } from '../text-document-state';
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
    // Its formatting merges too: only the table is left.
    expect(merged.unapplied).toEqual([{ kind: 'a table', paragraph: 5 }]);
    expect(TextDocument.paragraphTexts(after)[1]).toBe('Hello bold world, edited.');
    expect(unappliedChanges(stateOf(after), stateOf(edited), format)).toEqual([
      { kind: 'a table', paragraph: 5 },
    ]);
  });
});
