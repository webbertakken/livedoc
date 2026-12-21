// docs/specs/035-pdf-documents/version-history.md "Show changes": what a version changed since the one before it in its
// term, each with the write or the deletion that says who made it.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { FieldValue } from './field-value';
import { PdfLiveChanges } from './live-changes';
import { Mark, type Quad } from './mark';
import { PdfChange } from './pdf-change';
import { TextBoxEntry } from './text-box-entry';
import { PdfVersionChanges } from './version-changes';

const QUAD: Quad = [72, 716, 300, 716, 72, 700, 300, 700];
const highlight = (id: string, colour = '#fdf1a9') =>
  Mark.highlight({
    ...{ id, page: 'p:1', quads: [QUAD], text: 'words', colour, opacity: 1 },
    ...{ author: 'Ada', createdAt: 1_795_000_000_000 },
  })!;
const filled = (field: string, value: string) =>
  FieldValue.parse({ field, value, by: 'Ada', at: 1 })!;

const ADA = 11;
const BEN = 22;

/** Two people on one term's live changes: each writes in their own client, each write reaching the other. */
function room() {
  const ada = PdfLiveChanges.load();
  ada.clientID = ADA;
  const ben = PdfLiveChanges.load();
  ben.clientID = BEN;
  ada.on('update', (update: Uint8Array) => Y.applyUpdate(ben, update));
  ben.on('update', (update: Uint8Array) => Y.applyUpdate(ada, update));
  const version = () => Y.encodeSnapshot(Y.snapshot(ada));
  const changes = (snapshot: Uint8Array, previous: Uint8Array) =>
    PdfVersionChanges.between([PdfLiveChanges.encode(ada)], snapshot, previous);
  return { ada, ben, version, changes };
}

const EMPTY = Y.encodeSnapshot(Y.emptySnapshot);

describe('PdfVersionChanges', () => {
  it('names a mark added with its page, its top and its writer', () => {
    const { ada, version, changes } = room();
    const before = version();
    PdfLiveChanges.addMark(ada, highlight('m1'));
    expect(changes(version(), before)).toEqual([
      { kind: 'mark', id: 'm1', page: 'p:1', top: 716, deleted: false, writer: { client: ADA } },
    ]);
  });

  it('names only what changed in the span, never what stood before it', () => {
    const { ada, ben, version, changes } = room();
    PdfLiveChanges.addMark(ada, highlight('m1'));
    const before = version();
    PdfLiveChanges.addMark(ben, highlight('m2'));
    expect(changes(version(), before).map((c) => c.kind === 'mark' && c.id)).toEqual(['m2']);
  });

  it('gives a changed mark to whoever changed it, not to its maker', () => {
    const { ada, ben, version, changes } = room();
    PdfLiveChanges.addMark(ada, highlight('m1'));
    const before = version();
    PdfChange.apply(ben, PdfChange.changeMark('m1', { colour: '#aaccee' }));
    expect(changes(version(), before)).toEqual([
      expect.objectContaining({ kind: 'mark', id: 'm1', deleted: false, writer: { client: BEN } }),
    ]);
  });

  it('counts a mark deleted, with the item its deletion took away', () => {
    const { ada, ben, version, changes } = room();
    PdfLiveChanges.addMark(ada, highlight('m1'));
    const before = version();
    const item = ada.getMap('marks')._map.get('m1')!;
    PdfLiveChanges.removeMark(ben, 'm1');
    expect(changes(version(), before)).toEqual([
      expect.objectContaining({
        kind: 'mark',
        id: 'm1',
        deleted: true,
        writer: { deleted: item.id },
      }),
    ]);
  });

  it('names a text box edited, by its page and first fragment', () => {
    const { ada, version, changes } = room();
    const before = version();
    PdfChange.apply(
      ada,
      PdfChange.editTextBox('p:3', TextBoxEntry.of([[2]], [{ text: 'Hi', look: 2 }])),
    );
    expect(changes(version(), before)).toEqual([
      { kind: 'text-box', page: 'p:3', box: 'o:2', writer: { client: ADA } },
    ]);
  });

  it('leaves out a picture placed, which is no text box, and a key that names no object', () => {
    const { ada, version, changes } = room();
    const before = version();
    ada.getMap('objects').set('p:3/o:4', new Y.Map([['kind', 'object']]));
    ada.getMap('objects').set('nothing', 1);
    expect(changes(version(), before)).toEqual([]);
  });

  it('names a field filled, and one cleared with the value taken away', () => {
    const { ada, ben, version, changes } = room();
    PdfChange.apply(ada, PdfChange.fill(filled('name', 'Ada')));
    const before = version();
    const item = ada.getMap('fieldValues')._map.get('name')!;
    PdfChange.apply(ben, PdfChange.clearField('name'));
    PdfChange.apply(ben, PdfChange.fill(filled('city', 'Delft')));
    expect(changes(version(), before)).toEqual([
      { kind: 'field', field: 'city', writer: { client: BEN } },
      { kind: 'field', field: 'name', writer: { deleted: item.id } },
    ]);
  });

  it('names a page turned, and a page deleted as deleted', () => {
    const { ada, ben, version, changes } = room();
    const before = version();
    PdfChange.apply(ada, PdfChange.turnPage('p:1', null, 90)!);
    ben.getMap('pages').set('p:2', new Y.Map<unknown>([['deleted', true]]));
    expect(changes(version(), before)).toEqual([
      { kind: 'page', page: 'p:1', deleted: false, writer: { client: ADA } },
      { kind: 'page', page: 'p:2', deleted: true, writer: { client: BEN } },
    ]);
  });

  it('gives a property taken away to its deletion, and leaves out a key that is no page', () => {
    const { ada, ben, version, changes } = room();
    ada.getMap('pages').set(
      'p:1',
      new Y.Map<unknown>([
        ['rotation', 90],
        ['rank', 'a'],
      ]),
    );
    ada.getMap('pages').set('nothing', new Y.Map<unknown>([['rotation', 90]]));
    const before = version();
    const item = (ada.getMap('pages').get('p:1') as Y.Map<unknown>)._map.get('rank')!;
    (ben.getMap('pages').get('p:1') as Y.Map<unknown>).delete('rank');
    (ben.getMap('pages').get('nothing') as Y.Map<unknown>).delete('rotation');
    expect(changes(version(), before)).toEqual([
      { kind: 'page', page: 'p:1', deleted: false, writer: { deleted: item.id } },
    ]);
  });

  it('names no writer where a value outside a map changed before the span', () => {
    const { ada, version, changes } = room();
    ada.getMap('fieldValues').set('plain', 'x');
    const before = version();
    expect(changes(version(), before)).toEqual([]);
    expect(changes(before, EMPTY)).toEqual([
      { kind: 'field', field: 'plain', writer: { client: ADA } },
    ]);
  });

  it('leaves out an entry in the marks that is no mark', () => {
    const { ada, version, changes } = room();
    const before = version();
    ada.getMap('marks').set('x', 'a string');
    expect(changes(version(), before)).toEqual([]);
  });

  it("compares a term's first version with nothing before it", () => {
    const { ada, version, changes } = room();
    PdfLiveChanges.addMark(ada, highlight('m1'));
    expect(changes(version(), EMPTY).map((c) => c.kind)).toEqual(['mark']);
  });
});
