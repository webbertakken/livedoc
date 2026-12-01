// Whose change to a thread it is (review.md "How a comment is kept"; comments.md "How a thread is kept"): a
// Participant's own comments, any thread resolved, their own key on a reaction; nothing of anyone else's.
import { describe, expect, it } from 'vitest';
import type { OfficeComment } from '@livedoc/document';
import { ownComment, ownThreadChange, ownThreadStart } from './comment-thread-owners';
import { COMMENT_TEXT_MAX, REACTIONS_MAX, THREAD_COMMENTS_MAX } from './comment-threads';

const BO = { userId: 'u', name: 'Bo', handle: 'bo' };

const comment = (id: string, key: string, extra: Partial<OfficeComment> = {}): OfficeComment => ({
  id,
  text: `words ${id}`,
  at: 1,
  author: { key, name: key, colour: '#112233' },
  ...extra,
});

const thread = (comments: OfficeComment[], resolved = false) => ({ resolved, comments });

describe('ownComment', () => {
  it('takes the sender’s own comment within its length, mentions and assignee', () => {
    expect(ownComment(comment('c', 'me'), 'me')).toBe(true);
    expect(ownComment(comment('c', 'me', { mentions: [], assignee: undefined }), 'me')).toBe(true);
    expect(ownComment(comment('c', 'me', { mentions: [BO], assignee: { ...BO } }), 'me')).toBe(
      true,
    );
    expect(
      ownComment(
        comment('c', 'me', { mentions: [BO], assignee: { handle: 'bo', name: 'Bo', userId: 'u' } }),
        'me',
      ),
    ).toBe(true);
  });

  it('refuses another’s, a long one, a malformed mention and an assignee not mentioned', () => {
    expect(ownComment(comment('c', 'you'), 'me')).toBe(false);
    expect(ownComment(comment('c', 'me', { text: 'x'.repeat(COMMENT_TEXT_MAX + 1) }), 'me')).toBe(
      false,
    );
    expect(ownComment(comment('c', 'me', { mentions: [{ ...BO, extra: 1 }] }), 'me')).toBe(false);
    expect(ownComment(comment('c', 'me', { mentions: [{ name: 'Bo' }] }), 'me')).toBe(false);
    expect(ownComment(comment('c', 'me', { mentions: [BO], assignee: { name: 'Cy' } }), 'me')).toBe(
      false,
    );
    expect(ownComment(comment('c', 'me', { assignee: 'Bo' }), 'me')).toBe(false);
    expect(ownComment(comment('c', 'me', { assignee: null }), 'me')).toBe(false);
    expect(ownComment(comment('c', 'me', { assignee: BO }), 'me')).toBe(false);
    expect(ownComment(comment('c', 'me', { mentions: [null], assignee: BO }), 'me')).toBe(false);
  });
});

describe('ownThreadChange', () => {
  const first = comment('c1', 'you');

  it('takes the sender’s reply, their edit and delete, and anyone’s resolving', () => {
    const before = thread([first, comment('c2', 'me')]);
    expect(
      ownThreadChange(before, thread([first, comment('c2', 'me'), comment('c3', 'me')]), 'me'),
    ).toBe(true);
    expect(
      ownThreadChange(
        before,
        thread([first, comment('c2', 'me', { text: 'new', edited: 2 })]),
        'me',
      ),
    ).toBe(true);
    expect(ownThreadChange(before, thread([first]), 'me')).toBe(true);
    expect(ownThreadChange(before, thread([first, comment('c2', 'me')], true), 'me')).toBe(true);
  });

  it('takes the sender’s own key on another’s reaction, and nobody else’s', () => {
    const before = thread([comment('c1', 'you', { reactions: { '👍': ['you'] } })]);
    const mine = thread([comment('c1', 'you', { reactions: { '👍': ['me', 'you'] } })]);
    expect(ownThreadChange(before, mine, 'me')).toBe(true);
    expect(ownThreadChange(mine, before, 'me')).toBe(true);
    const bare = thread([comment('c1', 'you')]);
    expect(
      ownThreadChange(bare, thread([comment('c1', 'you', { reactions: { '🎉': ['me'] } })]), 'me'),
    ).toBe(true);
    expect(ownThreadChange(before, thread([comment('c1', 'you')]), 'me')).toBe(false);
    const many = Object.fromEntries(
      Array.from({ length: REACTIONS_MAX + 1 }, (_, i) => [`e${i}`, ['me']]),
    );
    expect(
      ownThreadChange(
        before,
        thread([comment('c1', 'you', { reactions: { ...many, '👍': ['you'] } })]),
        'me',
      ),
    ).toBe(false);
    const long = thread([
      comment('c1', 'you', { reactions: { '👍': ['you'], ['x'.repeat(17)]: ['me'] } }),
    ]);
    expect(ownThreadChange(before, long, 'me')).toBe(false);
  });

  it('refuses another’s comment edited or deleted, a first comment changed, and a thread too long', () => {
    const before = thread([first, comment('c2', 'you')]);
    expect(
      ownThreadChange(before, thread([first, comment('c2', 'you', { text: 'x' })]), 'me'),
    ).toBe(false);
    expect(ownThreadChange(before, thread([first]), 'me')).toBe(false);
    expect(ownThreadChange(before, thread([comment('c0', 'me'), first]), 'me')).toBe(false);
    const long = Array.from({ length: THREAD_COMMENTS_MAX }, (_, i) => comment(`r${i}`, 'me'));
    expect(ownThreadChange(before, thread([first, comment('c2', 'you'), ...long]), 'me')).toBe(
      false,
    );
  });

  it('refuses an own comment edited past the limits, or its author or time changed', () => {
    const mine = comment('c2', 'me');
    const before = thread([first, mine]);
    expect(
      ownThreadChange(
        before,
        thread([first, { ...mine, text: 'x'.repeat(COMMENT_TEXT_MAX + 1) }]),
        'me',
      ),
    ).toBe(false);
    expect(
      ownThreadChange(
        before,
        thread([first, { ...mine, text: 'y', author: { ...mine.author, name: 'Z' } }]),
        'me',
      ),
    ).toBe(false);
    expect(ownThreadChange(before, thread([first, { ...mine, text: 'y', at: 9 }]), 'me')).toBe(
      false,
    );
  });

  it('refuses a reply in another’s name, or one that arrives reacted', () => {
    const before = thread([first]);
    expect(ownThreadChange(before, thread([first, comment('c2', 'you')]), 'me')).toBe(false);
    expect(
      ownThreadChange(
        before,
        thread([first, comment('c2', 'me', { reactions: { '👍': ['me'] } })]),
        'me',
      ),
    ).toBe(false);
  });
});

describe('ownThreadStart', () => {
  it('takes an open thread of the sender’s own unreacted comments within its length', () => {
    expect(ownThreadStart(thread([comment('c1', 'me')]), 'me')).toBe(true);
  });

  it('refuses a resolved one, another’s comment, a reacted one, and one too long', () => {
    expect(ownThreadStart(thread([comment('c1', 'me')], true), 'me')).toBe(false);
    expect(ownThreadStart(thread([comment('c1', 'you')]), 'me')).toBe(false);
    expect(
      ownThreadStart(thread([comment('c1', 'me', { reactions: { '👍': ['me'] } })]), 'me'),
    ).toBe(false);
    const long = Array.from({ length: THREAD_COMMENTS_MAX + 1 }, (_, i) => comment(`c${i}`, 'me'));
    expect(ownThreadStart(thread(long), 'me')).toBe(false);
  });
});
