// @vitest-environment jsdom
// docs/specs/012-collaboration/review-surfaces.md "Comment threads": sending a comment from the Comment button keeps
// the keys in the composer's field, emptied, so the next key is the person's and the surface's shortcuts still hear it.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CommentComposer } from './comment-thread-parts';

afterEach(cleanup);

describe('CommentComposer, after sending', () => {
  it('gives the keys back to its emptied field once Comment is pressed', () => {
    const onAddComment = vi.fn();
    render(<CommentComposer onAddComment={onAddComment} />);
    const field = screen.getByRole('textbox', { name: 'Add a comment' });
    fireEvent.change(field, { target: { value: 'Looks right' } });
    const button = screen.getByRole('button', { name: 'Comment' });
    button.focus();
    fireEvent.click(button);
    expect(onAddComment).toHaveBeenCalledWith('Looks right', [], undefined);
    expect((field as HTMLTextAreaElement).value).toBe('');
    expect(document.activeElement).toBe(field);
  });
});
