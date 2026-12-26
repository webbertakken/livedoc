// docs/specs/006-document/kinds-outside-the-canvas.md "What a reader receives of the past";
// docs/specs/034-text-documents/review.md "What a Viewer receives".
import { describe, expect, it } from 'vitest';
import { LIVE_TAB_KINDS } from '../live-tabs/live-tab-kinds';
import { lastStaleOnly, readerOpOf, type ReaderOps } from './room-reader-ops';

const none: ReaderOps = new WeakMap();

describe.each(LIVE_TAB_KINDS.map((kind) => kind.frame))('readerOpOf, an update of %s', (kind) => {
  const update = { kind, tabId: 't1', update: 'typed and taken back' };
  const told = { participate: { ...update, update: 'cleared' }, view: { ...update, update: 'v' } };
  const forReaders: ReaderOps = new WeakMap([[update, told]]);
  const stale = { kind, tabId: 't1', stale: true };

  it('is an Editor’s as it is, live and replayed', () => {
    expect(readerOpOf(update, 'edit', { forReaders })).toBe(update);
    expect(readerOpOf(update, 'edit', { forReaders, replayed: true })).toBe(update);
  });

  it('is what was made for everybody else’s level, live', () => {
    expect(readerOpOf(update, 'participate', { forReaders })).toBe(told.participate);
    expect(readerOpOf(update, 'view', { forReaders })).toBe(told.view);
    const nothing: ReaderOps = new WeakMap([[update, { ...told, view: null }]]);
    expect(readerOpOf(update, 'view', { forReaders: nothing })).toBeNull();
  });

  it.each(['participate', 'view'] as const)(
    'reaches a reader at %s as its tab’s stale when replayed, or with nothing made for them',
    (level) => {
      expect(readerOpOf(update, level, { forReaders, replayed: true })).toEqual(stale);
      expect(readerOpOf(update, level, { forReaders: none })).toEqual(stale);
      expect(readerOpOf({ kind, update: 'x' }, level, { forReaders: none })).toBeNull();
    },
  );

  it('passes a tab’s stale as it is', () => {
    expect(readerOpOf(stale, 'participate', { forReaders })).toBe(stale);
    expect(readerOpOf(stale, 'view', { forReaders, replayed: true })).toBe(stale);
  });
});

describe('readerOpOf', () => {
  it.each([
    ['caret', { kind: 'text-document-caret', tabId: 't1', anchor: 'AQID', head: 'AQID' }],
    // It names its author beside what they said of it.
    [
      'notice of an agent’s change to a text document',
      { kind: 'text-changeset', tabId: 't1', id: 'tc_1', author: { name: 'Ada' } },
    ],
    // docs/specs/029-sheets/review.md "Who may do what" (D655): a spreadsheet's threads never reach a Viewer.
    ['sheet thread', { kind: 'sheet-thread', sheetId: 's1', tabId: 't1', id: 'th1', thread: null }],
  ])('withholds every %s from a Viewer alone, live and replayed', (_, op) => {
    expect(readerOpOf(op, 'view', { forReaders: none })).toBeNull();
    expect(readerOpOf(op, 'view', { forReaders: none, replayed: true })).toBeNull();
    expect(readerOpOf(op, 'participate', { forReaders: none })).toBe(op);
  });

  it('passes every other op as it is', () => {
    const other = { kind: 'element-update', tabId: 'c' };
    expect(readerOpOf(other, 'view', { forReaders: none })).toBe(other);
    // A PDF's Viewers read its comments, so they are told of an agent's change to it too.
    const pdf = { kind: 'pdf-changeset', tabId: 't1', id: 'pc_1', author: { name: 'Ada' } };
    expect(readerOpOf(pdf, 'view', { forReaders: none })).toBe(pdf);
    expect(readerOpOf('ping', 'view', { forReaders: none })).toBe('ping');
    expect(readerOpOf(null, 'view', { forReaders: none })).toBeNull();
  });
});

describe('lastStaleOnly', () => {
  it('tells each tab’s stale once, by its last, and every other op in order', () => {
    const stale = (seq: number, tabId: string) => ({
      seq,
      op: { kind: 'pdf', tabId, stale: true },
    });
    const other = { seq: 2, op: { kind: 'element-update', tabId: 'c' } };
    expect(lastStaleOnly([stale(1, 'a'), other, stale(3, 'b'), stale(4, 'a')])).toEqual([
      other,
      stale(3, 'b'),
      stale(4, 'a'),
    ]);
  });

  it('passes an op that is no object as it is', () => {
    const ops = [{ op: null }, { op: undefined }, { op: 'ping' }];
    expect(lastStaleOnly(ops)).toEqual(ops);
  });
});
