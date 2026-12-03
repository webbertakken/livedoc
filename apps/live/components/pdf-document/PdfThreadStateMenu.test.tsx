// @vitest-environment jsdom
// docs/specs/035-pdf-documents/comments.md "Threads" (Review state): the chip names the latest state where it is not
// None; State, beside Resolve for whoever comments, offers the five states, the latest checked.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { PdfReviewState, PdfThreadState } from '@livedoc/pdf-documents';
import { PdfThreadStateMenu } from './PdfThreadStateMenu';

afterEach(cleanup);

const given = (state: PdfReviewState, id = state): PdfThreadState => ({
  id,
  state,
  at: 1,
  by: { name: 'Ada', key: 'k' },
});

describe('PdfThreadStateMenu', () => {
  it('names the latest state in a chip, and none where it is None or there is none', () => {
    const { rerender } = render(
      <PdfThreadStateMenu states={[given('Accepted'), given('Rejected')]} />,
    );
    expect(screen.getByText('Rejected').closest('[data-pdf-thread-state]')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'State' })).toBeNull();
    rerender(<PdfThreadStateMenu states={[given('Rejected'), given('None')]} />);
    expect(document.querySelector('[data-pdf-thread-state]')).toBeNull();
    rerender(<PdfThreadStateMenu states={[]} />);
    expect(document.querySelector('[data-pdf-thread-state]')).toBeNull();
  });

  it('offers the five states, the latest checked, giving the one chosen and closing', () => {
    const onGive = vi.fn<(state: PdfReviewState) => void>();
    const onCard = vi.fn<() => void>();
    render(
      // A press on the menu never selects the card under it.
      <div onClick={onCard}>
        <PdfThreadStateMenu states={[given('Cancelled')]} onGive={onGive} />
      </div>,
    );
    const button = screen.getByRole('button', { name: 'State' });
    expect(button.getAttribute('aria-haspopup')).toBe('menu');
    fireEvent.click(button);
    const items = screen.getAllByRole('menuitemradio');
    expect(items.map((item) => item.textContent)).toEqual([
      'Accepted',
      'Rejected',
      'Cancelled',
      'Completed',
      'None',
    ]);
    expect(items.map((item) => item.getAttribute('aria-checked'))).toEqual([
      'false',
      'false',
      'true',
      'false',
      'false',
    ]);
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Accepted' }));
    expect(onGive).toHaveBeenCalledWith('Accepted');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(onCard).not.toHaveBeenCalled();
  });
});
