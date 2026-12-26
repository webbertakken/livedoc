// The maps a root's threads stand in (review.md "How a comment is kept"; comments.md "How a thread is kept"): a thread
// written again with the same words is another one, and what its writer types into the old one is lost.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import type { OfficeComment } from '@livedoc/document';
import { CommentThreads, type CommentThreadsRoot, type LiveThread } from './comment-threads';
import { ThreadPlaces } from './thread-places';

const said = (id: string, key: string): OfficeComment => ({
  id,
  text: `words ${id}`,
  at: 1,
  author: { key, name: key, colour: '#112233' },
});

/** A thread Ada began and Bo answered, and one Bo began. */
function threads(): CommentThreadsRoot {
  const root = new Y.Doc().getMap<LiveThread>('threads');
  CommentThreads.begin(root, 'hers', {}, said('h1', 'ada'), null);
  CommentThreads.reply(root, 'hers', said('h2', 'bo'), null);
  CommentThreads.begin(root, 'his', {}, said('b1', 'bo'), null);
  return root;
}

const again = (value: unknown): unknown => {
  if (!(value instanceof Y.Map)) return value;
  const copy = new Y.Map<unknown>();
  for (const [key, held] of value.entries()) copy.set(key, again(held));
  return copy;
};
const commentsOf = (root: CommentThreadsRoot, id: string) =>
  root.get(id)!.get('comments') as Y.Map<unknown>;

/** Whether Bo's change leaves what is not his in its place. */
const kept = (change: (root: CommentThreadsRoot) => void, key = 'bo'): boolean => {
  const root = threads();
  const before = ThreadPlaces.of(root);
  change(root);
  return ThreadPlaces.kept(before, root, key);
};

describe('ThreadPlaces', () => {
  it('keeps what a reply, an edit, a reaction, a resolved and a deleted comment leave where it was', () => {
    expect(kept(() => undefined)).toBe(true);
    expect(kept((root) => CommentThreads.reply(root, 'hers', said('h3', 'bo'), null))).toBe(true);
    expect(kept((root) => CommentThreads.resolve(root, 'hers', true, null))).toBe(true);
    expect(
      kept((root) =>
        CommentThreads.react(root, 'hers', 'h1', { emoji: '👍', key: 'bo', on: true }, null),
      ),
    ).toBe(true);
    expect(kept((root) => CommentThreads.remove(root, 'hers', 'h2', null))).toBe(true);
    expect(kept((root) => CommentThreads.begin(root, 'new', {}, said('n1', 'bo'), null))).toBe(
      true,
    );
  });

  it("holds a comment that names no author as nobody's", () => {
    const root = threads();
    const nameless = commentsOf(root, 'hers').get('h1') as Y.Map<unknown>;
    nameless.delete('author');
    const before = ThreadPlaces.of(root);
    expect(before.threads.get('hers')?.beganBy).toBeUndefined();
    commentsOf(root, 'hers').set('h1', again(nameless));
    expect(ThreadPlaces.kept(before, root, 'bo')).toBe(false);
  });

  it('knows a thread, its comments and a comment written again, though each reads the same', () => {
    expect(kept((root) => root.set('hers', again(root.get('hers')) as LiveThread))).toBe(false);
    expect(
      kept((root) => root.get('hers')!.set('comments', again(root.get('hers')!.get('comments')))),
    ).toBe(false);
    expect(
      kept((root) => {
        const comments = commentsOf(root, 'hers');
        comments.set('h1', again(comments.get('h1')));
      }),
    ).toBe(false);
    expect(
      kept((root) => {
        const comment = commentsOf(root, 'hers').get('h1') as Y.Map<unknown>;
        comment.set('reactions', again(comment.get('reactions')));
      }),
    ).toBe(false);
  });

  it('leaves the sender what is theirs to delete: their comment, and the thread they began', () => {
    expect(
      kept((root) => {
        const comments = commentsOf(root, 'hers');
        comments.set('h2', again(comments.get('h2')));
      }),
    ).toBe(true);
    expect(kept((root) => root.set('his', again(root.get('his')) as LiveThread))).toBe(true);
    expect(kept((root) => root.set('his', again(root.get('his')) as LiveThread), 'ada')).toBe(
      false,
    );
  });

  it('gives a comment that held no reactions a map for them', () => {
    const root = threads();
    (commentsOf(root, 'hers').get('h1') as Y.Map<unknown>).delete('reactions');
    const before = ThreadPlaces.of(root);
    CommentThreads.react(root, 'hers', 'h1', { emoji: '👍', key: 'bo', on: true }, null);
    expect(ThreadPlaces.kept(before, root, 'bo')).toBe(true);
  });

  it('refuses an entry more that nobody reads, and lets one that stands there be', () => {
    expect(kept((root) => root.set('odd', 5 as unknown as LiveThread))).toBe(false);
    expect(kept((root) => root.set('hollow', new Y.Map()))).toBe(false);
    expect(kept((root) => commentsOf(root, 'hers').set('h9', { text: 'x' }))).toBe(false);
    const root = threads();
    root.set('odd', null as unknown as LiveThread);
    commentsOf(root, 'hers').set('h9', 'x');
    const before = ThreadPlaces.of(root);
    CommentThreads.reply(root, 'hers', said('h3', 'bo'), null);
    expect(ThreadPlaces.kept(before, root, 'bo')).toBe(true);
  });
});
