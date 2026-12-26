import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { changesThreadsAlone } from './threads-alone';

// docs/specs/006-document/locked-tabs.md "What a lock leaves": an update is judged by the roots it lands in.

const updateOf = (change: (doc: Y.Doc) => void, base?: Uint8Array): Uint8Array => {
  const doc = new Y.Doc();
  if (base) Y.applyUpdate(doc, base);
  const before = Y.encodeStateVector(doc);
  change(doc);
  return Y.encodeStateAsUpdate(doc, before);
};
const docOf = (state?: Uint8Array): Y.Doc => {
  const doc = new Y.Doc();
  for (const root of ['threads', 'marks']) doc.getMap(root);
  if (state) Y.applyUpdate(doc, state);
  return doc;
};
const thread = updateOf((doc) => doc.getMap('threads').set('t', 1));

describe('changesThreadsAlone', () => {
  it('is true of a thread, and of an update that changes nothing', () => {
    expect(changesThreadsAlone(docOf(), thread, 'threads')).toBe(true);
    expect(changesThreadsAlone(docOf(thread), thread, 'threads')).toBe(true);
  });

  it('is false of anything beside a thread, whatever comes with it', () => {
    const both = updateOf((doc) => {
      doc.getMap('threads').set('t', 1);
      doc.getMap('marks').set('m', 1);
    });
    expect(changesThreadsAlone(docOf(), both, 'threads')).toBe(false);
  });

  it('lets a root through that is allowed beside them', () => {
    const mark = updateOf((doc) => doc.getMap('marks').set('m', 1));
    expect(changesThreadsAlone(docOf(), mark, 'threads', (root) => root === 'marks')).toBe(true);
  });

  it('cannot read an update that stands on changes the state lacks', () => {
    const later = updateOf((doc) => doc.getMap('threads').delete('t'), thread);
    expect(changesThreadsAlone(docOf(), later, 'threads')).toBe('unreadable');
  });
});
