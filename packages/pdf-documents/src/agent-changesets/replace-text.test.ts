// agents.md "How a changeset is written": replace-text swaps the one occurrence of the old words in a page's own text
// boxes, found as Find and replace finds them, the box's edit put whole as a person's Replace puts it; an Editor's alone;
// a later operation finds what an earlier one wrote; reverted whole. The boxes are read from the stored file with a
// person's edits and groupings over them.
import { beforeAll, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import type { BlobKey } from '@livedoc/document';
import type { BoxText } from '../box-text';
import type { PdfEngine } from '../engine-contract';
import { createPdfEngine } from '../engine/index';
import { PDF_TEXT_BOX_MAX_CHARS } from '../limits';
import { PdfLiveChanges } from '../live-changes';
import { PageName } from '../page-name';
import { PdfChange, PdfChangeset } from '../pdf-change';
import { readerWasm, textPdf } from '../testing/fixtures';
import { ObjectKey, ObjectName, TextBoxEntry } from '../text-box-entry';
import { applyPdfChangeset, revertPdfChangeset, type PdfChangesetInput } from './apply';
import { parsePdfOps } from './parse';
import { readChangesetBoxes, type PdfChangesetBox } from './text-boxes-read';

const P1 = PageName.ofObject(3);
const P2 = PageName.ofObject(9);
const NAMES = [P1, P2];

const words = (text: string, look = 0): BoxText => [{ text, look }];
const box = (lines: number[][], text: string, readable = true): PdfChangesetBox => ({
  lines,
  words: words(text, lines[0]![0]),
  readable,
});
const BOXES = new Map<PageName, PdfChangesetBox[]>([
  [P1, [box([[0, 1]], 'The rent is 1200 a month.'), box([[2]], 'Paid on the first.')]],
  [P2, [box([[0]], 'Notice: two months.'), box([[4]], 'Signed in Delft.', false)]],
]);

let ids = 0;
const input = (text: string, over: Partial<PdfChangesetInput> = {}): PdfChangesetInput => {
  const read = parsePdfOps(text);
  if (!read.ok) throw new Error(read.message);
  return {
    state: [],
    stored: { blob: 'a'.repeat(64) as BlobKey, pages: 2 },
    pages: NAMES.map((name) => ({ name, text: null, box: [0, 0, 612, 792], turn: 0 as const })),
    fields: [],
    fileMarks: [],
    storedFile: { names: NAMES, turns: new Map() },
    outline: [],
    fileLabels: null,
    signed: false,
    boxes: BOXES,
    ops: read.ops,
    author: { key: 'k', name: 'Ada', colour: '#336699' },
    edits: true,
    now: 1,
    newId: () => `id${++ids}`,
    ...over,
  };
};

const edited = (doc: Y.Doc) =>
  PdfLiveChanges.textBoxEdits(doc).map(({ page, object, edit }) => [
    page,
    object,
    edit.kind === 'text' ? edit.runs.map((run) => run.text).join('') : '',
  ]);

function refusal(text: string, over: Partial<PdfChangesetInput> = {}) {
  const result = applyPdfChangeset(input(text, over));
  if (result.ok) throw new Error('applied');
  return result;
}

describe('replace-text', () => {
  it('parses its old and new words, and a page', () => {
    const read = parsePdfOps('replace-text "1200" "1300" --page 1');
    expect(read.ok && read.ops[0]!.op).toEqual({
      op: 'replace-text',
      target: { text: '1200', page: 1 },
      to: '1300',
    });
    const unquoted = parsePdfOps('replace-text "1200" 1300');
    expect(unquoted.ok).toBe(false);
  });

  it('swaps the one occurrence, the box put whole under its first fragment', () => {
    const result = applyPdfChangeset(input('replace-text "1200 a month" "1300 a month"'));
    if (!result.ok) throw new Error(result.message);
    expect(result.results).toEqual(['replaced page 1 "1200 a month"']);
    const doc = PdfLiveChanges.load([result.update!]);
    expect(edited(doc)).toEqual([[P1, 'o:0', 'The rent is 1300 a month.']]);
    expect(PdfLiveChanges.stored(doc)?.blob).toBe('a'.repeat(64));
  });

  it('finds as Find does: case ignored, and a later operation finds what an earlier one wrote', () => {
    const result = applyPdfChangeset(
      input('replace-text "THE RENT" "The fee"\nreplace-text "fee is 1200" "fee is 900"'),
    );
    if (!result.ok) throw new Error(result.message);
    const doc = PdfLiveChanges.load([result.update!]);
    expect(edited(doc)).toEqual([[P1, 'o:0', 'The fee is 900 a month.']]);
  });

  it('keeps to the page named, and names each page an ambiguous text is on', () => {
    expect(refusal('replace-text "the" "a"')).toMatchObject({
      error: 'text_ambiguous',
      occurrences: [
        { page: 1, line: 'The rent is 1200 a month.' },
        { page: 1, line: 'Paid on the first.' },
      ],
    });
    expect(refusal('replace-text "two months" "one" --page 1').error).toBe('text_not_found');
    expect(refusal('replace-text "x" "y" --page 3').error).toBe('page_not_found');
  });

  it('refuses a box whose font maps no characters, and words past a box’s limit', () => {
    expect(refusal('replace-text "Delft" "Leiden"').error).toBe('text_not_editable');
    const long = `replace-text "Notice" "${'n'.repeat(PDF_TEXT_BOX_MAX_CHARS)}"`;
    expect(refusal(long).error).toBe('text_too_long');
  });

  it('is an Editor’s, refused on a signed file unless allowed, and without its boxes read', () => {
    expect(refusal('replace-text "1200" "1300"', { edits: false }).error).toBe('level_too_low');
    expect(refusal('replace-text "1200" "1300"', { signed: true }).error).toBe(
      'would_invalidate_signatures',
    );
    const { boxes: _, ...unread } = input('replace-text "1200" "1300"');
    const result = applyPdfChangeset(unread);
    expect(result.ok || result.error).toBe('invalid_operation');
  });

  it('is reverted whole', () => {
    const result = applyPdfChangeset(input('replace-text "1200" "1300"'));
    if (!result.ok) throw new Error(result.message);
    const back = revertPdfChangeset([result.update!], result.step, [], {
      key: 'k',
      name: 'Ada',
      now: 2,
      newId: () => 'r',
    });
    const doc = PdfLiveChanges.load([result.update!, back!]);
    expect(edited(doc)).toEqual([]);
  });
});

describe('the boxes a changeset finds words in', () => {
  let engine: PdfEngine;
  beforeAll(async () => {
    engine = await createPdfEngine({ wasm: readerWasm(), log: () => {} });
  });

  it('reads each page’s own boxes, a person’s edit of one standing in its words', async () => {
    const opened = await engine.open(await textPdf(1));
    if (!opened.ok) throw new Error('not opened');
    const names = opened.pages.map((page) => page.name);
    const plain = await readChangesetBoxes(engine, PdfLiveChanges.load(), names);
    const [first] = plain.get(names[0]!)!;
    expect(first!.readable).toBe(true);
    expect(first!.words.map((run) => run.text).join('')).toContain('quick brown fox');

    const doc = PdfLiveChanges.load();
    const typed = TextBoxEntry.of(first!.lines, words('A slow green turtle.', first!.lines[0]![0]));
    PdfChangeset.apply(doc, [PdfChange.editTextBox(names[0]!, typed)], 'test');
    const after = await readChangesetBoxes(engine, doc, names);
    expect(
      after
        .get(names[0]!)![0]!
        .words.map((run) => run.text)
        .join(''),
    ).toBe('A slow green turtle.');
    expect(ObjectKey.of(names[0]!, ObjectName.of(first!.lines[0]![0]!))).toBeTruthy();
  });
});
