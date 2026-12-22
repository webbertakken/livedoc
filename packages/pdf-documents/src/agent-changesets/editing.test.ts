// agents.md "How a changeset is written": the Editing operations act as a person's in the surface does, an Editor's
// alone, refused on a file with a certificate signature unless the changeset allows it, and reverted whole.
import { describe, expect, it } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import { Bookmarks } from '../bookmarks';
import type { OutlineItem } from '../engine-contract';
import { PdfLiveChanges } from '../live-changes';
import { PageName } from '../page-name';
import { PageLabels } from '../page-labels';
import { PageSource } from '../page-source';
import { UndoSteps } from '@livedoc/live-updates';
import { applyPdfChangeset, revertPdfChangeset, type PdfChangesetInput } from './apply';
import { parsePdfOps } from './parse';

const P1 = PageName.ofObject(3);
const P2 = PageName.ofObject(9);
const P3 = PageName.ofObject(15);
const NAMES = [P1, P2, P3];
const OUTLINE: OutlineItem[] = [
  { title: 'Terms', depth: 0, target: null, id: 'o:20' },
  { title: 'Fees', depth: 1, target: null, id: 'o:21' },
  { title: 'Signing', depth: 0, target: null, id: 'o:22' },
];

let ids = 0;
const input = (text: string, over: Partial<PdfChangesetInput> = {}): PdfChangesetInput => {
  const read = parsePdfOps(text);
  if (!read.ok) throw new Error(read.message);
  return {
    state: [],
    stored: { blob: 'a'.repeat(64) as BlobKey, pages: 3 },
    pages: NAMES.map((name, at) => ({
      name,
      text: null,
      box: at === 1 ? [0, 0, 400, 600] : [0, 0, 612, 792],
      turn: 0 as const,
    })),
    fields: [],
    fileMarks: [],
    storedFile: { names: NAMES, turns: new Map([[P3, 90 as const]]) },
    outline: OUTLINE,
    fileLabels: null,
    signed: false,
    ops: read.ops,
    author: { key: 'k', name: 'Ada', colour: '#336699' },
    edits: true,
    now: 1,
    newId: () => `id${++ids}`,
    ...over,
  };
};

function applied(text: string, over: Partial<PdfChangesetInput> = {}) {
  const result = applyPdfChangeset(input(text, over));
  if (!result.ok) throw new Error(`${result.error}: ${result.message}`);
  return { ...result, doc: PdfLiveChanges.load(result.update ? [result.update] : []) };
}

function refusedBy(text: string, over: Partial<PdfChangesetInput> = {}) {
  const result = applyPdfChangeset(input(text, over));
  if (result.ok) throw new Error('applied');
  return result;
}

const order = (doc: ReturnType<typeof PdfLiveChanges.load>) => PdfLiveChanges.pageOrder(doc, NAMES);

describe('the page operations', () => {
  it('turns each page more, from its own turn or the one set here', () => {
    const { doc, results } = applied('pages rotate 2-3 90\npages rotate 3 -90');
    expect(results).toEqual(['rotated 2-3', 'rotated 3']);
    expect(PdfLiveChanges.pageTurns(doc).get(P2)).toBe(90);
    expect(PdfLiveChanges.pageTurns(doc).get(P3)).toBe(90);
    expect(PdfLiveChanges.stored(doc)?.blob).toBe('a'.repeat(64));
  });

  it('moves pages before or after another, counting pages as they stand', () => {
    expect(order(applied('pages move 3 before 1').doc)).toEqual([P3, P1, P2]);
    expect(order(applied('pages move 1 after 3').doc)).toEqual([P2, P3, P1]);
    expect(order(applied('pages move 1 after 3\npages move 3 before 1').doc)).toEqual([P1, P2, P3]);
    expect(applied('pages move 1 before 1').results).toEqual(['moved 1']);
  });

  it('deletes pages, passing on a label range that started on one, and keeps the last page', () => {
    const fileLabels = PageLabels.fileStarts(NAMES, [
      { at: 0, range: { style: 'i', prefix: '', start: 1 } },
      { at: 1, range: { style: '1', prefix: '', start: 1 } },
    ]);
    const { doc, results } = applied('pages delete 2', { fileLabels });
    expect(results).toEqual(['deleted 2']);
    expect(order(doc)).toEqual([P1, P3]);
    expect(PdfLiveChanges.pageLabels(doc).get(P3)).toMatchObject({ style: '1', start: 1 });
    expect(refusedBy('pages delete 1-3')).toMatchObject({ error: 'last_page', line: 1 });
    expect(refusedBy('pages delete 4')).toMatchObject({ error: 'page_not_found' });
  });

  it('inserts a blank page the size of the page before it as shown', () => {
    const { doc, results } = applied('pages insert-blank after 2\npages insert-blank before 1');
    expect(results).toEqual(['inserted page 3', 'inserted page 1']);
    const now = order(doc);
    expect(now).toHaveLength(5);
    const places = PdfLiveChanges.pagePlaces(doc);
    expect(places.get(now[3]!)?.from).toEqual(PageSource.blank(400, 600));
    expect(places.get(now[0]!)?.from).toEqual(PageSource.blank(612, 792));
    expect(refusedBy('pages insert-blank after 9')).toMatchObject({ error: 'page_not_found' });
  });

  // agents.md "How a changeset is written": insert-from puts every page of another PDF document's bake, kept as a blob.
  const KEPT = 'b'.repeat(64) as BlobKey;
  const insertFiles = new Map([['d-7', { file: KEPT, pages: 2 }]]);

  it('inserts every page of another PDF document under one copy number, beside the page named', () => {
    const { doc, results } = applied(
      'pages insert-blank after 3\npages insert-from d-7 after 1\npages insert-from d-7 before 1',
      { insertFiles },
    );
    expect(results).toEqual(['inserted page 4', 'inserted pages 2-3', 'inserted pages 1-2']);
    const now = order(doc);
    const places = PdfLiveChanges.pagePlaces(doc);
    expect(now).toHaveLength(8);
    expect(now.slice(0, 5).map((page) => places.get(page)?.from)).toEqual([
      { file: KEPT, index: 0 },
      { file: KEPT, index: 1 },
      undefined,
      { file: KEPT, index: 0 },
      { file: KEPT, index: 1 },
    ]);
    expect(now[2]).toBe(P1);
    const copies = new Set([now[3], now[4]].map((page) => places.get(page!)?.copy));
    expect(copies.size).toBe(1);
    expect(places.get(now[0]!)?.copy).toBe([...copies][0]! + 1);
  });

  it('inserts a one-page document as a page, and refuses a document not read, a page past the end and too many', () => {
    const one = new Map([['d-7', { file: KEPT, pages: 1 }]]);
    expect(applied('pages insert-from d-7 after 3', { insertFiles: one }).results).toEqual([
      'inserted page 4',
    ]);
    expect(refusedBy('pages insert-from d-8 after 1', { insertFiles })).toMatchObject({
      error: 'invalid_operation',
      message: 'the PDF document d-8 was not read',
    });
    expect(refusedBy('pages insert-from d-7 after 4', { insertFiles })).toMatchObject({
      error: 'page_not_found',
    });
    const huge = new Map([['d-7', { file: KEPT, pages: 100_000 }]]);
    expect(refusedBy('pages insert-from d-7 after 1', { insertFiles: huge })).toMatchObject({
      error: 'too_many_pages',
    });
  });
});

describe('the bookmark operations', () => {
  const shown = (doc: ReturnType<typeof PdfLiveChanges.load>) =>
    Bookmarks.shown(OUTLINE, PdfLiveChanges.bookmarks(doc)).map(({ title, depth }) => [
      title,
      depth,
    ]);

  it('adds a bookmark last, to the top of a page', () => {
    const { doc, results } = applied('bookmark add "Annex" page 2');
    expect(results).toEqual(['added bookmark "Annex"']);
    expect(shown(doc).at(-1)).toEqual(['Annex', 0]);
    const added = [...PdfLiveChanges.bookmarks(doc).values()][0];
    expect(added?.to).toEqual({ page: P2, top: 600, zoom: null });
  });

  it('renames, moves and deletes a bookmark named by its title, case ignored', () => {
    const { doc, results } = applied(
      'bookmark rename "fees" "Charges"\nbookmark move "Signing" inside "Terms"\nbookmark delete "Charges"',
    );
    expect(results).toEqual([
      'renamed bookmark "fees"',
      'moved bookmark "Signing"',
      'deleted bookmark "Charges"',
    ]);
    expect(shown(doc)).toEqual([
      ['Terms', 0],
      ['Signing', 1],
    ]);
  });

  it('names a title found nowhere, twice, or a move that cannot be made', () => {
    expect(refusedBy('bookmark delete "Nowhere"')).toMatchObject({ error: 'bookmark_not_found' });
    const twice = [...OUTLINE, { title: 'Fees', depth: 0, target: null, id: 'o:23' as const }];
    expect(refusedBy('bookmark delete "Fees"', { outline: twice })).toMatchObject({
      error: 'bookmark_ambiguous',
    });
    expect(refusedBy('bookmark move "Terms" inside "Fees"')).toMatchObject({
      error: 'bookmark_move_invalid',
    });
    expect(
      refusedBy('bookmark delete "Terms"', {
        outline: [{ title: 'Terms', depth: 0, target: null, id: null }],
      }),
    ).toMatchObject({ error: 'bookmark_not_found' });
    expect(refusedBy('bookmark add "X" page 4')).toMatchObject({ error: 'page_not_found' });
  });
});

describe('the properties', () => {
  it('sets a standard property, empty where asked', () => {
    const { doc, results } = applied('properties title "Lease"\nproperties keywords ""');
    expect(results).toEqual(['set title', 'set keywords']);
    expect(PdfLiveChanges.properties(doc).standard).toMatchObject({ title: 'Lease', keywords: '' });
  });
});

describe('who may edit', () => {
  it('refuses a Participant’s Editing operation, naming its line, before anything is applied', () => {
    expect(
      refusedBy('# review\nhighlight "x"\nproperties title "T"', { edits: false }),
    ).toMatchObject({
      error: 'level_too_low',
      line: 3,
    });
  });

  it('refuses an Editing operation on a signed file unless the changeset allows it', () => {
    expect(refusedBy('pages rotate 1 90', { signed: true })).toMatchObject({
      error: 'would_invalidate_signatures',
      line: 1,
    });
    expect(
      applied('allow-invalidating-signatures\npages rotate 1 90', { signed: true }).results,
    ).toEqual(['allowing invalidating signatures', 'rotated 1']);
  });
});

describe('reverting an Editing changeset', () => {
  it('takes back exactly its changes', () => {
    const first = applied('pages move 3 before 1\nproperties title "Lease"');
    // The page a person turns meanwhile is one the changeset did not touch.
    const later = applyPdfChangeset(input('pages rotate 3 90', { state: [first.update!] }));
    if (!later.ok) throw new Error(later.error);
    const state = [first.update!, later.update!];
    const back = revertPdfChangeset(state, first.step, [], {
      key: 'k',
      name: 'Ada',
      now: 2,
      newId: () => 'r1',
    });
    const doc = PdfLiveChanges.load([...state, back!]);
    expect(order(doc)).toEqual(NAMES);
    expect(PdfLiveChanges.properties(doc).standard.title).toBeUndefined();
    expect(PdfLiveChanges.pageTurns(doc).get(P2)).toBe(90);
    expect(UndoSteps.isEmpty(first.step)).toBe(false);
  });
});
