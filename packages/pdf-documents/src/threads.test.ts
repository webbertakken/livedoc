// A PDF's threads (docs/specs/035-pdf-documents/comments.md "How a thread is kept"): one a mark, by its id, in the
// live kinds' one shape; a thread outlives its mark.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import type { OfficeComment } from '@livedoc/document';
import { PdfLiveChanges } from './live-changes';
import { PdfThreads } from './threads';

const comment = (id: string, at: number): OfficeComment => ({
  id,
  text: `words ${id}`,
  at,
  author: { key: 'k-ada', name: 'Ada', colour: '#112233' },
});

describe('PdfThreads', () => {
  it('begins one thread a mark and reads them by their first comment’s time', () => {
    const doc = PdfLiveChanges.load();
    expect(PdfThreads.begin(doc, 'm2', comment('a', 2), null)).toBe(true);
    expect(PdfThreads.begin(doc, 'm1', comment('b', 1), null)).toBe(true);
    expect(PdfThreads.begin(doc, 'm1', comment('c', 3), null)).toBe(false);
    doc.getMap('threads').set('hollow', new Y.Map());
    expect(PdfThreads.read(doc).map((t) => t.mark)).toEqual(['m1', 'm2']);
    expect(PdfThreads.read(doc)[0]).toEqual({
      mark: 'm1',
      resolved: false,
      comments: [comment('b', 1)],
    });
  });

  it('replies, edits, reacts, resolves and removes by the mark’s id', () => {
    const doc = PdfLiveChanges.load();
    PdfThreads.begin(doc, 'm1', comment('a', 1), null);
    expect(PdfThreads.reply(doc, 'm1', comment('b', 2), null)).toBe(true);
    expect(PdfThreads.edit(doc, 'm1', 'b', { text: 'new', at: 5 }, null)).toBe(true);
    expect(PdfThreads.react(doc, 'm1', 'a', { emoji: '👍', key: 'k-bob', on: true }, null)).toBe(
      true,
    );
    expect(PdfThreads.resolve(doc, 'm1', true, null)).toBe(true);
    const [thread] = PdfThreads.read(doc);
    expect(thread!.resolved).toBe(true);
    expect(thread!.comments[1]).toMatchObject({ text: 'new', edited: 5 });
    expect(thread!.comments[0]!.reactions).toEqual({ '👍': ['k-bob'] });
    expect(PdfThreads.remove(doc, 'm1', 'b', null)).toBe(true);
    expect(PdfThreads.remove(doc, 'm1', 'a', null)).toBe(true);
    expect(PdfThreads.read(doc)).toEqual([]);
  });
});

// live-editing-and-storage.md "Replacing the stored file": the threads made again on the new state, whole.
describe('PdfThreads.copy', () => {
  it('makes every thread again, its comments, reactions and state, and leaves one the target holds', () => {
    const from = PdfLiveChanges.load();
    PdfThreads.begin(from, 'm1', comment('a', 1), null);
    PdfThreads.reply(from, 'm1', comment('b', 2), null);
    PdfThreads.react(from, 'm1', 'a', { emoji: '👍', key: 'k-bo', on: true }, null);
    PdfThreads.resolve(from, 'm1', true, null);
    PdfThreads.begin(from, 'm2', comment('c', 3), null);
    const to = PdfLiveChanges.load();
    PdfThreads.begin(to, 'm2', comment('own', 9), null);
    PdfThreads.copy(from, to, null);
    expect(PdfThreads.read(to)).toEqual([
      PdfThreads.read(from)[0],
      { mark: 'm2', resolved: false, comments: [comment('own', 9)] },
    ]);
  });
});

// comments.md "The comments panel": Resolve all and Delete all, each one change for everyone.
describe('PdfThreads.resolveAll and removeAll', () => {
  const three = () => {
    const doc = PdfLiveChanges.load();
    PdfThreads.begin(doc, 'm1', comment('a', 1), null);
    PdfThreads.begin(doc, 'm2', comment('b', 2), null);
    PdfThreads.reply(doc, 'm2', comment('c', 3), null);
    PdfThreads.begin(doc, 'm3', comment('d', 4), null);
    PdfThreads.resolve(doc, 'm3', true, null);
    return doc;
  };

  it('resolves every open thread named, in one update, passing over one resolved or absent', () => {
    const doc = three();
    let updates = 0;
    doc.on('update', () => (updates += 1));
    expect(PdfThreads.resolveAll(doc, ['m1', 'm2', 'm3', 'file-only'], 'o')).toBe(2);
    expect(updates).toBe(1);
    expect(PdfThreads.read(doc).map((t) => t.resolved)).toEqual([true, true, true]);
    expect(PdfThreads.resolveAll(doc, ['m1'], 'o')).toBe(0);
  });

  it('removes every thread named with its replies, in one update, passing over one absent', () => {
    const doc = three();
    let updates = 0;
    doc.on('update', () => (updates += 1));
    expect(PdfThreads.removeAll(doc, ['m2', 'm3', 'file-only'], 'o')).toBe(2);
    expect(updates).toBe(1);
    expect(PdfThreads.read(doc).map((t) => t.mark)).toEqual(['m1']);
    expect(PdfThreads.removeAll(doc, [], 'o')).toBe(0);
  });
});
