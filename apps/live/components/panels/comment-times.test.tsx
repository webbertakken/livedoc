// @vitest-environment jsdom
// docs/specs/035-pdf-documents/comments.md "In the file": a comment with neither `CreationDate` nor `M` has no time, so
// its card and its panel row show none, never "20788d ago".
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Comment } from '@livedoc/document';
import { CommentSummary } from './CommentSummary';
import { CommentThreadList } from './comment-thread-parts';

afterEach(cleanup);

const comment = (createdAt: number): Comment => ({
  id: 'c',
  text: 'A loose note',
  createdAt,
  authorName: 'Kim',
  authorColor: '#6b7280',
});

const list = (c: Comment) =>
  render(
    <CommentThreadList
      thread={{ resolved: false, comments: [c] }}
      readOnly
      selfId=""
      onDeleteComment={vi.fn()}
    />,
  );

describe('a comment with no time', () => {
  it('shows none in the panel row', () => {
    const { container } = render(<CommentSummary comment={comment(0)} note={null} />);
    expect(container.querySelector('time')).toBeNull();
    expect(container.textContent).toContain('A loose note');
  });

  it('shows none in its thread', () => {
    const { container } = list(comment(0));
    expect(container.querySelector('time')).toBeNull();
  });

  it('shows a known time in both', () => {
    const at = Date.now() - 60_000;
    expect(
      render(<CommentSummary comment={comment(at)} note={null} />).container.querySelector('time'),
    ).not.toBeNull();
    cleanup();
    expect(list(comment(at)).container.querySelector('time')).not.toBeNull();
  });
});
