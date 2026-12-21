// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PdfPageSplits, PdfSplitAsking } from '@/lib/pdf-document/usePdfPageSplits';
import { PdfPageSplitDialogs } from './PdfPageSplitDialogs';

// docs/specs/035-pdf-documents/organising-pages.md "Splitting"; "Errors".

function splitsOf(
  asking: Partial<PdfSplitAsking> = {},
  { busy = false, answer = null as string | null } = {},
): PdfPageSplits {
  return {
    actions: {},
    asking: {
      count: 5,
      after: '',
      bookmarks: [
        { page: 0, title: 'One' },
        { page: 3, title: 'Two' },
      ],
      ...asking,
    },
    busy,
    said: '3 PDF documents made, beside this one.',
    ask: vi.fn(async () => {}),
    split: vi.fn(async () => answer),
    cancel: vi.fn(),
  };
}

const field = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name });

describe('Split pages', () => {
  it('opens on number of pages, two a document, saying how many it makes and that this PDF stays', () => {
    const splits = splitsOf();
    render(<PdfPageSplitDialogs splits={splits} />);
    expect(screen.getByRole('dialog', { name: 'Split pages' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Number of pages' })).toHaveProperty('checked', true);
    expect(field('Pages a document').value).toBe('2');
    expect(field('Split after pages').disabled).toBe(true);
    expect(screen.getByText('Makes 3 PDF documents.')).toBeTruthy();
    expect(screen.getByText('This PDF stays as it is.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Split' }));
    expect(splits.split).toHaveBeenCalledWith({ by: 'pages', typed: '2' });
    expect(screen.getByText('3 PDF documents made, beside this one.')).toBeTruthy();
  });

  it('splits by top-level bookmarks, or after pages typed, its count following', () => {
    const splits = splitsOf();
    render(<PdfPageSplitDialogs splits={splits} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Top-level bookmarks' }));
    expect(screen.getByText('Makes 2 PDF documents.')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'After pages' }));
    fireEvent.change(field('Split after pages'), { target: { value: '1, 2' } });
    expect(screen.getByText('Makes 3 PDF documents.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Split' }));
    expect(splits.split).toHaveBeenCalledWith({ by: 'after', typed: '1, 2' });
  });

  it('splits by file size, its count known once made', () => {
    const splits = splitsOf();
    render(<PdfPageSplitDialogs splits={splits} />);
    fireEvent.click(screen.getByRole('radio', { name: 'File size' }));
    expect(field('Most MB a document').value).toBe('10');
    expect(screen.getByText('How many it makes is known once they are made.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Split' }));
    expect(splits.split).toHaveBeenCalledWith({ by: 'size', typed: '10' });
  });

  it('opens on After pages, filled with the pages selected in the organise view', () => {
    render(<PdfPageSplitDialogs splits={splitsOf({ after: '2-3' })} />);
    expect(screen.getByRole('radio', { name: 'After pages' })).toHaveProperty('checked', true);
    expect(field('Split after pages').value).toBe('2-3');
    expect(screen.getByText('Makes 3 PDF documents.')).toBeTruthy();
  });

  it('dims Top-level bookmarks where there are none, saying why', () => {
    render(<PdfPageSplitDialogs splits={splitsOf({ bookmarks: [] })} />);
    const radio = screen.getByRole<HTMLInputElement>('radio', { name: 'Top-level bookmarks' });
    expect(radio.disabled).toBe(true);
    expect(radio.getAttribute('aria-describedby')).toBeTruthy();
    expect(screen.getByText('This PDF has no bookmarks.')).toBeTruthy();
  });

  it('says what refuses the field under it, and leaves the count out while it takes none', async () => {
    render(<PdfPageSplitDialogs splits={splitsOf({}, { answer: 'Not that.' })} />);
    fireEvent.change(field('Pages a document'), { target: { value: 'x' } });
    expect(document.querySelector('[data-pdf-split-makes]')!.textContent).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Split' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Not that.'));
    expect(field('Pages a document').getAttribute('aria-invalid')).toBe('true');
  });

  it('reads Splitting… and waits while the documents are made', () => {
    render(<PdfPageSplitDialogs splits={splitsOf({}, { busy: true })} />);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Splitting…' }).disabled).toBe(
      true,
    );
  });
});
