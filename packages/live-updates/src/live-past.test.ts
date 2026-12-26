// docs/specs/006-document/kinds-outside-the-canvas.md "What a reader receives of the past".
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { LivePast } from './live-past';

const load = (...updates: Uint8Array[]): Y.Doc => {
  const doc = new Y.Doc({ gc: false });
  for (const update of updates) Y.applyUpdate(doc, update);
  return doc;
};

const holds = (update: Uint8Array | null, words: string): boolean =>
  new TextDecoder('latin1').decode(update!).includes(words);

/** A document and the updates it makes, one a change, as a room's log keeps them. */
const writer = (client: number, ...from: Uint8Array[]) => {
  const doc = load(...from);
  doc.clientID = client;
  const log: Uint8Array[] = [];
  doc.on('update', (update: Uint8Array) => log.push(update));
  return { doc, log, text: doc.getText('body'), fields: doc.getMap<unknown>('fields') };
};

describe('LivePast.cleared', () => {
  it('drops what was deleted, and keeps what stands, its ids and its vector', () => {
    const w = writer(1);
    w.text.insert(0, 'standing SECRET words');
    w.text.delete(9, 7);
    const state = Y.mergeUpdates(w.log);

    const cleared = LivePast.cleared(state);

    expect(holds(state, 'SECRET')).toBe(true);
    expect(holds(cleared, 'SECRET')).toBe(false);
    expect(load(cleared).getText('body').toJSON()).toBe('standing words');
    expect(Y.encodeStateVectorFromUpdate(cleared)).toEqual(Y.encodeStateVectorFromUpdate(state));
  });

  it('drops a value that lost to one set at the same time, which no update says was deleted', () => {
    const a = writer(1);
    const b = writer(2);
    a.fields.set('salary', 'LOWER');
    b.fields.set('salary', 'HIGHER');
    const state = Y.mergeUpdates([...a.log, ...b.log]);

    const cleared = LivePast.cleared(state);

    expect(load(cleared).getMap('fields').toJSON()).toEqual({ salary: 'HIGHER' });
    expect(holds(cleared, 'LOWER')).toBe(false);
  });

  it('drops what was written into something deleted meanwhile', () => {
    const a = writer(1);
    const list = a.doc.getArray<Y.Text>('list');
    list.push([new Y.Text('SECRET paragraph')]);
    const b = writer(2, ...a.log);
    const seen = b.log.length;
    b.doc.getArray<Y.Text>('list').get(0).insert(0, 'MEANWHILE ');
    list.delete(0, 1);

    const cleared = LivePast.cleared(Y.mergeUpdates([...a.log, ...b.log.slice(seen)]));

    expect(holds(cleared, 'SECRET')).toBe(false);
    expect(holds(cleared, 'MEANWHILE')).toBe(false);
  });

  it('drops the past of the named roots alone', () => {
    const w = writer(1);
    const threads = w.doc.getMap<Y.Map<unknown>>('threads');
    w.fields.set('name', 'KEPT for the versions');
    w.fields.delete('name');
    threads.set('t1', new Y.Map([['text', 'REMARK deleted']]));
    threads.delete('t1');
    threads.set('t2', new Y.Map([['text', 'standing remark, FIRST wording']]));
    threads.get('t2')!.set('text', 'standing remark');

    const cleared = LivePast.cleared(Y.mergeUpdates(w.log), ['threads']);

    expect(holds(cleared, 'KEPT for the versions')).toBe(true);
    expect(holds(cleared, 'REMARK deleted')).toBe(false);
    expect(holds(cleared, 'FIRST wording')).toBe(false);
    expect(load(cleared).getMap('threads').toJSON()).toEqual({ t2: { text: 'standing remark' } });
  });
});

describe('LivePast.withoutRoots', () => {
  it('leaves out what stands in the named roots and what was deleted there, and the rest whole', () => {
    const w = writer(1);
    const threads = w.doc.getMap<Y.Map<unknown>>('threads');
    w.fields.set('name', 'EMPTIED since');
    w.fields.delete('name');
    threads.set('t1', new Y.Map([['text', 'REMARK standing']]));
    threads.set('t2', new Y.Map([['text', 'REMARK deleted']]));
    threads.delete('t2');

    const without = LivePast.withoutRoots(Y.mergeUpdates(w.log), ['threads']);

    expect(load(without).getMap('threads').size).toBe(0);
    expect(holds(without, 'REMARK')).toBe(false);
    expect(holds(without, 'EMPTIED since')).toBe(true);
  });
});

describe('LivePast.clearedUpdate', () => {
  it('hands on an update that takes nothing of its own back as it is', () => {
    const w = writer(1);
    w.text.insert(0, 'words');
    w.text.delete(0, 2);

    expect(LivePast.clearedUpdate(w.log[0]!)).toBe(w.log[0]);
    expect(LivePast.clearedUpdate(w.log[1]!)).toBe(w.log[1]);
  });

  it('drops what an update made offline typed and took back', () => {
    const reader = writer(9);
    const w = writer(1);
    w.text.insert(0, 'kept SECRET typed');
    w.text.delete(5, 7);
    const offline = Y.encodeStateAsUpdate(w.doc);

    const cleared = LivePast.clearedUpdate(offline);

    expect(holds(offline, 'SECRET')).toBe(true);
    expect(holds(cleared, 'SECRET')).toBe(false);
    Y.applyUpdate(reader.doc, cleared!);
    expect(reader.text.toJSON()).toBe('kept typed');
    expect(Y.encodeStateVector(reader.doc)).toEqual(Y.encodeStateVector(w.doc));
  });

  it('tells each writer’s own words apart in an update of several', () => {
    const w = writer(1);
    w.text.insert(0, 'kept');
    const other = writer(2, ...w.log);
    other.text.insert(4, ' SECRET');
    other.text.delete(4, 7);

    const cleared = LivePast.clearedUpdate(Y.encodeStateAsUpdate(other.doc));

    expect(holds(cleared, 'SECRET')).toBe(false);
    expect(load(cleared!).getText('body').toJSON()).toBe('kept');
  });

  it('answers null when it cannot be told apart unread: part of one piece was taken back', () => {
    const w = writer(1);
    w.text.insert(0, 'kept SECRET typed');
    w.text.delete(5, 7);

    expect(LivePast.clearedUpdate(Y.mergeUpdates(w.log))).toBeNull();
  });
});
