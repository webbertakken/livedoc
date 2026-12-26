// Comment threads in a live state (docs/specs/034-text-documents/review.md "How a comment is kept"; docs/specs/
// 035-pdf-documents/comments.md "How a thread is kept"): one shape for every live kind, its comments merged by id.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import type { OfficeComment } from '@livedoc/document';
import {
  byFirstComment,
  CommentThreads,
  REACTION_EMOJI_MAX,
  REACTIONS_MAX,
  type CommentThreadsRoot,
  type LiveThread,
} from './comment-threads';

const comment = (id: string, at: number, extra: Partial<OfficeComment> = {}): OfficeComment => ({
  id,
  text: `words ${id}`,
  at,
  author: { key: 'k1', name: 'Ada', colour: '#112233' },
  ...extra,
});

const rootOf = (doc = new Y.Doc()): CommentThreadsRoot => doc.getMap<LiveThread>('threads');

const bodyOf = (root: CommentThreadsRoot, id: string) => CommentThreads.body(root.get(id)!);

describe('CommentThreads', () => {
  it('begins a thread with its own fields, open, its first comment kept whole', () => {
    const root = rootOf();
    const first = comment('c1', 5, {
      edited: 6,
      mentions: [{ userId: 'u', name: 'Bo', handle: 'bo' }],
      assignee: { userId: 'u', name: 'Bo', handle: 'bo' },
      reactions: { '👍': ['k2', 'k1'] },
    });
    expect(CommentThreads.begin(root, 't1', { quote: 'q' }, first, 'me')).toBe(true);
    expect(root.get('t1')!.get('quote')).toBe('q');
    expect(bodyOf(root, 't1')).toEqual({
      resolved: false,
      comments: [{ ...first, reactions: { '👍': ['k1', 'k2'] } }],
    });
  });

  it('refuses a second thread with one id', () => {
    const root = rootOf();
    CommentThreads.begin(root, 't1', {}, comment('c1', 1), null);
    expect(CommentThreads.begin(root, 't1', {}, comment('c2', 2), null)).toBe(false);
  });

  it('writes with the origin given, as one transaction', () => {
    const doc = new Y.Doc();
    const origins: unknown[] = [];
    doc.on('afterTransaction', (t) => origins.push(t.origin));
    CommentThreads.begin(rootOf(doc), 't1', {}, comment('c1', 1), 'threads');
    expect(origins).toEqual(['threads']);
  });

  it('works on a root in no document yet', () => {
    const detached = new Y.Map<LiveThread>();
    expect(CommentThreads.begin(detached, 't1', {}, comment('c1', 1), null)).toBe(true);
    const doc = new Y.Doc();
    doc.getMap('holder').set('threads', detached);
    expect(CommentThreads.body(detached.get('t1')!)?.comments.map((c) => c.id)).toEqual(['c1']);
  });

  it('reads replies by time then id, the first comment first whatever the clocks said', () => {
    const root = rootOf();
    CommentThreads.begin(root, 't1', {}, comment('c1', 50), null);
    CommentThreads.reply(root, 't1', comment('b', 10), null);
    CommentThreads.reply(root, 't1', comment('a', 10), null);
    expect(bodyOf(root, 't1')!.comments.map((c) => c.id)).toEqual(['c1', 'a', 'b']);
  });

  it('reads no body for a thread without comments, and fills what a stray comment lacks', () => {
    const root = rootOf();
    root.set('empty', new Y.Map());
    expect(bodyOf(root, 'empty')).toBeNull();
    const thread = new Y.Map<unknown>();
    const comments = new Y.Map<Y.Map<unknown>>();
    const stray = new Y.Map<unknown>();
    const reactions = new Y.Map<boolean>();
    comments.set('x', stray);
    thread.set('comments', comments);
    root.set('stray', thread);
    stray.set('reactions', reactions);
    reactions.set('no-key', true);
    expect(bodyOf(root, 'stray')).toEqual({
      resolved: false,
      comments: [{ id: 'x', text: '', at: 0, author: { name: '', colour: '' } }],
    });
  });

  it('replies only to a thread that is there', () => {
    const root = rootOf();
    expect(CommentThreads.reply(root, 'none', comment('c1', 1), null)).toBe(false);
  });

  it('edits a comment, noting the time and keeping, setting or clearing its mentions', () => {
    const root = rootOf();
    const mention = { userId: 'u', name: 'Bo', handle: 'bo' };
    CommentThreads.begin(root, 't1', {}, comment('c1', 1, { mentions: [mention] }), null);
    expect(CommentThreads.edit(root, 't1', 'c1', { text: 'new', at: 9 }, null)).toBe(true);
    expect(bodyOf(root, 't1')!.comments[0]).toMatchObject({
      text: 'new',
      at: 1,
      edited: 9,
      mentions: [mention],
    });
    CommentThreads.edit(root, 't1', 'c1', { text: 'none', at: 10, mentions: [] }, null);
    expect(bodyOf(root, 't1')!.comments[0]!.mentions).toBeUndefined();
    CommentThreads.edit(root, 't1', 'c1', { text: '@bo', at: 11, mentions: [mention] }, null);
    expect(bodyOf(root, 't1')!.comments[0]!.mentions).toEqual([mention]);
    expect(CommentThreads.edit(root, 't1', 'gone', { text: 'x', at: 1 }, null)).toBe(false);
    expect(CommentThreads.edit(root, 'none', 'c1', { text: 'x', at: 1 }, null)).toBe(false);
  });

  it('removes a reply alone, and the whole thread with its first comment', () => {
    const root = rootOf();
    CommentThreads.begin(root, 't1', {}, comment('c1', 1), null);
    CommentThreads.reply(root, 't1', comment('c2', 2), null);
    expect(CommentThreads.remove(root, 't1', 'c2', null)).toBe(true);
    expect(bodyOf(root, 't1')!.comments.map((c) => c.id)).toEqual(['c1']);
    expect(CommentThreads.remove(root, 't1', 'gone', null)).toBe(false);
    expect(CommentThreads.remove(root, 't1', 'c1', null)).toBe(true);
    expect(root.has('t1')).toBe(false);
    expect(CommentThreads.remove(root, 't1', 'c1', null)).toBe(false);
  });

  it('resolves and reopens a thread that is there', () => {
    const root = rootOf();
    CommentThreads.begin(root, 't1', {}, comment('c1', 1), null);
    expect(CommentThreads.resolve(root, 't1', true, null)).toBe(true);
    expect(bodyOf(root, 't1')!.resolved).toBe(true);
    CommentThreads.resolve(root, 't1', false, null);
    expect(bodyOf(root, 't1')!.resolved).toBe(false);
    expect(CommentThreads.resolve(root, 'none', true, null)).toBe(false);
  });

  it('adds and takes back one reactor’s emoji, each reactor an entry of its own', () => {
    const root = rootOf();
    CommentThreads.begin(root, 't1', {}, comment('c1', 1), null);
    expect(CommentThreads.react(root, 't1', 'c1', { emoji: '👍', key: 'k2', on: true }, null)).toBe(
      true,
    );
    CommentThreads.react(root, 't1', 'c1', { emoji: '👍', key: 'k1', on: true }, null);
    expect(bodyOf(root, 't1')!.comments[0]!.reactions).toEqual({ '👍': ['k1', 'k2'] });
    CommentThreads.react(root, 't1', 'c1', { emoji: '👍', key: 'k2', on: false }, null);
    expect(bodyOf(root, 't1')!.comments[0]!.reactions).toEqual({ '👍': ['k1'] });
  });

  it('makes a comment’s reactions map where it has none', () => {
    const root = rootOf();
    CommentThreads.begin(root, 't1', {}, comment('c1', 1), null);
    const map = (root.get('t1')!.get('comments') as Y.Map<Y.Map<unknown>>).get('c1')!;
    map.delete('reactions');
    CommentThreads.react(root, 't1', 'c1', { emoji: '🎉', key: 'k1', on: true }, null);
    expect(bodyOf(root, 't1')!.comments[0]!.reactions).toEqual({ '🎉': ['k1'] });
  });

  it('refuses a reaction on no comment, an empty, long or broken emoji, or one emoji too many', () => {
    const root = rootOf();
    CommentThreads.begin(root, 't1', {}, comment('c1', 1), null);
    const react = (emoji: string, on = true, id = 'c1') =>
      CommentThreads.react(root, 't1', id, { emoji, key: 'k1', on }, null);
    expect(react('👍', true, 'gone')).toBe(false);
    expect(react('')).toBe(false);
    expect(react('x'.repeat(REACTION_EMOJI_MAX + 1))).toBe(false);
    expect(react('a\nb')).toBe(false);
    for (let i = 0; i < REACTIONS_MAX; i += 1) expect(react(`e${i}`)).toBe(true);
    expect(react('one-more')).toBe(false);
    expect(react('e0')).toBe(true);
    expect(react('e0', false)).toBe(true);
  });
});

describe('a thread holding what no page of ours writes', () => {
  /** A thread of one honest comment, and what is put beside it or into it. */
  const withOdd = (put: (thread: LiveThread, comments: Y.Map<unknown>) => void) => {
    const root = rootOf();
    CommentThreads.begin(root, 't', {}, comment('c1', 5), null);
    const thread = root.get('t')!;
    put(thread, thread.get('comments') as Y.Map<unknown>);
    return bodyOf(root, 't');
  };

  it('reads no thread in what is no map, and passes over a comment that is none', () => {
    for (const odd of [5, null, 'x', { comments: {} }, [1]]) {
      expect(CommentThreads.body(odd as unknown as LiveThread)).toBeNull();
      expect(withOdd((_, comments) => comments.set('c0', odd))?.comments.map((c) => c.id)).toEqual([
        'c1',
      ]);
    }
    expect(withOdd((_, comments) => (comments.delete('c1'), comments.set('c0', 5)))).toBeNull();
  });

  it('reads a time no date can say as none, so every card and file has a date to write', () => {
    for (const at of [1e300, -9e15, Number.NaN, Number.POSITIVE_INFINITY, 'now']) {
      const read = withOdd((_, comments) => {
        (comments.get('c1') as Y.Map<unknown>).set('at', at);
        (comments.get('c1') as Y.Map<unknown>).set('edited', at);
      })!.comments[0]!;
      expect(read.at).toBe(0);
      expect(read).not.toHaveProperty('edited');
      expect(() => new Date(read.at).toISOString()).not.toThrow();
    }
  });

  it('reads an author as words alone', () => {
    const authorOf = (author: unknown) =>
      withOdd((_, comments) => (comments.get('c1') as Y.Map<unknown>).set('author', author))!
        .comments[0]!.author;
    expect(authorOf({ key: 5, name: {}, initials: [], colour: null, fromFile: 'yes' })).toEqual({
      name: '',
      colour: '',
    });
    for (const odd of [null, 5, 'Ada', new Y.Map([['name', 'Ada']])])
      expect(authorOf(odd)).toEqual({ name: '', colour: '' });
    const whole = { key: 'k', name: 'A', initials: 'A', colour: '#1', fromFile: true } as const;
    expect(authorOf(whole)).toEqual(whole);
    expect(authorOf({ name: 'A', colour: '', fromComparison: true })).toEqual({
      name: 'A',
      colour: '',
      fromComparison: true,
    });
  });
});

describe('byFirstComment', () => {
  it('orders threads by their first comment’s time, then id', () => {
    const thread = (id: string, at: number) => ({ id, comments: [comment('c', at)] });
    const sorted = [thread('b', 2), thread('c', 1), thread('a', 2)].sort(byFirstComment);
    expect(sorted.map((t) => t.id)).toEqual(['c', 'a', 'b']);
    expect([thread('a', 2), thread('b', 2)].sort(byFirstComment).map((t) => t.id)).toEqual([
      'a',
      'b',
    ]);
  });
});
