// docs/specs/035-pdf-documents/live-editing-and-storage.md "Copies, the Trash and versions"; docs/specs/034-text-documents/
// files-and-print.md "Make a copy": without Copy comments a copy holds no thread; with it, resolved threads only with
// Include resolved; both on, the state as it was. A thread left out leaves none of its words in the copy's bytes.
import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import type { OfficeComment } from '@livedoc/document';
import { CommentThreads } from './comment-threads';
import { CopiedThreads } from './copied-threads';

const comment = (id: string, text: string): OfficeComment => ({
  id,
  text,
  at: 1,
  author: { name: 'Ada', colour: '#0284c7' },
});

/** Two threads, one open and one resolved, beside a root of the kind's own. */
function source(): Uint8Array {
  const doc = new Y.Doc();
  const root = doc.getMap<Y.Map<unknown>>('threads');
  CommentThreads.begin(root, 'open', {}, comment('c1', 'Open remark'), null);
  CommentThreads.begin(root, 'done', {}, comment('c2', 'Settled remark'), null);
  CommentThreads.resolve(root, 'done', true, null);
  doc.getMap('marks').set('m1', 'kept');
  return Y.encodeStateAsUpdate(doc);
}

const read = (state: Uint8Array) => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, state);
  return { threads: [...doc.getMap('threads').keys()].sort(), marks: doc.getMap('marks').toJSON() };
};

const holds = (state: Uint8Array, words: string) => new TextDecoder().decode(state).includes(words);

describe('CopiedThreads', () => {
  it('hands the state on as it is when every thread is kept', () => {
    const state = source();
    expect(CopiedThreads.applied(state, { comments: true, resolved: true })).toBe(state);
  });

  it('keeps the open threads alone without Include resolved', () => {
    const copied = CopiedThreads.applied(source(), { comments: true, resolved: false });
    expect(read(copied)).toEqual({ threads: ['open'], marks: { m1: 'kept' } });
    expect(holds(copied, 'Settled remark')).toBe(false);
  });

  it('keeps no thread without Copy comments, and settles the kind’s own parts first', () => {
    const settle = vi.fn();
    const copied = CopiedThreads.applied(source(), { comments: false, resolved: false }, settle);
    expect(read(copied)).toEqual({ threads: [], marks: { m1: 'kept' } });
    expect(holds(copied, 'Open remark')).toBe(false);
    expect(settle).toHaveBeenCalledWith(expect.any(Y.Doc), { comments: false, resolved: false });
  });
});
