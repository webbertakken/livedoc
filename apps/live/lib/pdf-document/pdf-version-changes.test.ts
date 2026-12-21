// docs/specs/035-pdf-documents/version-history.md "Show changes": each change in its writer's colour, deletions counted
// by their deleter, and the keys' order page by page.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import type { PdfVersionChange } from '@livedoc/pdf-documents';
import { base64OfBytes } from '@livedoc/text-documents';
import { VERSION_UNRECORDED_COLOUR } from '@/lib/text-document/text-document-version-authorship';
import { VERSION_SOMEONE } from '@/lib/office/office-version-list';
import {
  pdfVersionChangeSaid,
  pdfVersionChangesShown,
  pdfVersionDeletionsLine,
  pdfVersionDrawsChanges,
  pdfVersionStep,
  pdfVersionStops,
} from './pdf-version-changes';

const ADA = { key: 'k-ada', name: 'Ada', color: '#aa0000' };
const BEN = { key: 'k-ben', name: 'Ben', color: '#0000bb' };

/** A deletion set holding one item, as a version records a person's deletions. */
function deletionsOf(id: Y.ID): string {
  const ds = Y.createDeleteSet();
  ds.clients.set(id.client, [{ clock: id.clock, len: 1 }]);
  return base64OfBytes(Y.encodeSnapshot(Y.createSnapshot(ds, new Map())));
}

const GONE = Y.createID(1, 7);
const read = { clients: { '1': ADA, '2': BEN }, deletedBy: { [BEN.key]: deletionsOf(GONE) } };

const changes: PdfVersionChange[] = [
  { kind: 'mark', id: 'low', page: 'p:4', top: 100, deleted: false, writer: { client: 1 } },
  { kind: 'mark', id: 'high', page: 'p:4', top: 700, deleted: false, writer: { client: 2 } },
  { kind: 'mark', id: 'gone', page: 'p:4', top: 1, deleted: true, writer: { deleted: GONE } },
  { kind: 'text-box', page: 'p:4', box: 'n:added', writer: { client: 1 } },
  { kind: 'text-box', page: 'p:4', box: 'o:12', writer: { client: 1 } },
  { kind: 'text-box', page: 'p:4', box: 'o:3', writer: null },
  { kind: 'field', field: 'name', writer: { client: 9 } },
  { kind: 'field', field: 'lost', writer: { client: 2 } },
  { kind: 'page', page: 'p:9', deleted: false, writer: { client: 2 } },
  { kind: 'page', page: 'p:4', deleted: false, writer: { client: 1 } },
  { kind: 'page', page: 'p:7', deleted: true, writer: { client: 1 } },
  { kind: 'page', page: 'p:8', deleted: true, writer: null },
];

describe('pdfVersionChangesShown', () => {
  const shown = pdfVersionChangesShown(changes, read);

  it("draws each change in its writer's colour, and one nobody named in grey", () => {
    expect(shown.marks).toEqual(
      new Map([
        ['low', ADA.color],
        ['high', BEN.color],
      ]),
    );
    expect(shown.boxes.get('p:4/o:3')).toBe(VERSION_UNRECORDED_COLOUR);
    expect(shown.fields).toEqual(
      new Map([
        ['name', VERSION_UNRECORDED_COLOUR],
        ['lost', BEN.color],
      ]),
    );
    expect(shown.pages).toEqual(
      new Map([
        ['p:9', BEN.color],
        ['p:4', ADA.color],
      ]),
    );
    expect(shown.current).toBeNull();
  });

  it('counts what was deleted by whoever deleted it, never drawing it', () => {
    expect(shown.marks.has('gone')).toBe(false);
    expect(shown.deleted).toEqual([
      { name: 'Ben', colour: BEN.color, marks: 1, pages: 0 },
      { name: 'Ada', colour: ADA.color, marks: 0, pages: 1 },
      { name: VERSION_SOMEONE, colour: VERSION_UNRECORDED_COLOUR, marks: 0, pages: 1 },
    ]);
  });

  it("says each person's deletions in a line", () => {
    expect(pdfVersionDeletionsLine({ name: 'Ada', colour: '', marks: 2, pages: 1 })).toBe(
      'Ada deleted 2 marks and 1 page',
    );
    expect(pdfVersionDeletionsLine({ name: 'Ben', colour: '', marks: 1, pages: 3 })).toBe(
      'Ben deleted 1 mark and 3 pages',
    );
  });

  it('tells whether anything is drawn', () => {
    expect(pdfVersionDrawsChanges(shown)).toBe(true);
    expect(pdfVersionDrawsChanges(pdfVersionChangesShown([], read))).toBe(false);
  });
});

describe('pdfVersionStops', () => {
  const shown = pdfVersionChangesShown(changes, read);

  it('goes page by page: the page, its marks top down, its boxes, then its fields', () => {
    const stops = pdfVersionStops(shown, {
      order: ['p:4', 'p:9'],
      fieldPages: new Map([
        ['name', 0],
        ['lost', 1],
      ]),
    });
    expect(stops).toEqual([
      { key: 'page:p:4', page: 0 },
      { key: 'mark:high', page: 0 },
      { key: 'mark:low', page: 0 },
      { key: 'box:p:4/o:3', page: 0 },
      { key: 'box:p:4/o:12', page: 0 },
      { key: 'box:p:4/n:added', page: 0 },
      { key: 'field:name', page: 0 },
      { key: 'page:p:9', page: 1 },
      { key: 'field:lost', page: 1 },
    ]);
  });

  it('leaves out what stands on no page of the order', () => {
    expect(pdfVersionStops(shown, { order: ['p:9'], fieldPages: new Map() })).toEqual([
      { key: 'page:p:9', page: 0 },
    ]);
  });
});

describe('pdfVersionStep', () => {
  const stops = [
    { key: 'a', page: 0 },
    { key: 'b', page: 2 },
  ];

  it('starts at the first going on, and at the last going back', () => {
    expect(pdfVersionStep(stops, null, true)).toEqual({ stop: stops[0], index: 0 });
    expect(pdfVersionStep(stops, null, false)).toEqual({ stop: stops[1], index: 1 });
    expect(pdfVersionStep(stops, 'gone', true)).toEqual({ stop: stops[0], index: 0 });
  });

  it('moves one at a time and stays at either end', () => {
    expect(pdfVersionStep(stops, 'a', true)?.index).toBe(1);
    expect(pdfVersionStep(stops, 'b', true)?.index).toBe(1);
    expect(pdfVersionStep(stops, 'a', false)?.index).toBe(0);
  });

  it('finds nothing where nothing is drawn', () => {
    expect(pdfVersionStep([], null, true)).toBeNull();
  });

  it('says where it went', () => {
    expect(pdfVersionChangeSaid(1, 5, 2)).toBe('Change 2 of 5, page 3');
  });
});
