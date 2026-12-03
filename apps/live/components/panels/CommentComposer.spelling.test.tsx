// @vitest-environment jsdom
// docs/specs/035-pdf-documents/parity-matrix.md "Manage reviews" (Spell-check comments): the composer's field is checked
// by the browser's own spelling, never turned off.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CommentComposer } from './comment-thread-parts';

afterEach(cleanup);

describe('CommentComposer, spelling', () => {
  it('asks the browser to check the spelling of what is typed', () => {
    render(<CommentComposer onAddComment={vi.fn()} />);
    expect(screen.getByRole('textbox', { name: 'Add a comment' }).getAttribute('spellcheck')).toBe(
      'true',
    );
  });
});
