// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PdfPageResizes } from '@/lib/pdf-document/usePdfPageResizes';
import { PdfPageResizeDialogs } from './PdfPageResizeDialogs';

// docs/specs/035-pdf-documents/organising-pages.md "Rotating, cropping and resizing": Resize; "Errors".

function resizesOf(
  size: readonly [number, number],
  chosen: readonly number[] = [],
  answer: string | null = null,
): PdfPageResizes {
  return {
    actions: {},
    asking: { page: 0, chosen, size },
    invalidating: null,
    said: 'Page 1 resized.',
    ask: vi.fn(),
    resize: vi.fn(async () => answer),
    editAnyway: vi.fn(),
    cancel: vi.fn(),
  };
}

const field = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name });
const sizeSelect = () => screen.getByRole<HTMLSelectElement>('combobox', { name: 'Size' });

describe('Resize pages', () => {
  it('opens on the page’s standard size and orientation, its sides shown, and says the content keeps its size', () => {
    render(<PdfPageResizeDialogs resizes={resizesOf([792, 612])} />);
    expect(screen.getByRole('dialog', { name: 'Resize pages' })).toBeTruthy();
    expect(sizeSelect().value).toBe('Letter');
    expect(screen.getByRole('radio', { name: 'Landscape' })).toHaveProperty('checked', true);
    expect(field('Width').value).toBe('279.4');
    expect(field('Width').disabled).toBe(true);
    expect(screen.getByText('The content keeps its size, centred on the page.')).toBeTruthy();
    expect(screen.getByText('Page 1 resized.')).toBeTruthy();
  });

  it('resizes to a standard size chosen, turned by Portrait and Landscape, for the pages chosen', async () => {
    const resizes = resizesOf([500, 500], [1, 2]);
    render(<PdfPageResizeDialogs resizes={resizes} />);
    expect(sizeSelect().value).toBe('Custom');
    expect(screen.getByRole('radio', { name: 'Selected pages' })).toHaveProperty('checked', true);
    fireEvent.change(sizeSelect(), { target: { value: 'A4' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Landscape' }));
    expect(field('Width').value).toBe('297');
    fireEvent.click(screen.getByRole('radio', { name: 'All pages' }));
    fireEvent.click(screen.getByRole('button', { name: 'Resize' }));
    await waitFor(() => expect(resizes.resize).toHaveBeenCalledWith([297, 210], 'all'));
  });

  it('takes a custom size typed, a comma read as a point, its sides swapped by Landscape', async () => {
    const resizes = resizesOf([500, 600]);
    render(<PdfPageResizeDialogs resizes={resizes} />);
    fireEvent.change(field('Width'), { target: { value: '100,5' } });
    fireEvent.change(field('Height'), { target: { value: '150' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Landscape' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Landscape' }));
    expect(field('Width').value).toBe('150');
    fireEvent.click(screen.getByRole('button', { name: 'Resize' }));
    await waitFor(() => expect(resizes.resize).toHaveBeenCalledWith([150, 100.5], 'page'));
  });

  it('keeps a standard size’s sides as Custom’s first, and says a size refused', async () => {
    const resizes = resizesOf([595.28, 841.89], [], "A page's sides are 1.1 to 5,080 mm.");
    render(<PdfPageResizeDialogs resizes={resizes} />);
    fireEvent.change(sizeSelect(), { target: { value: 'Custom' } });
    expect(field('Height').value).toBe('297');
    fireEvent.change(field('Height'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Portrait' }));
    fireEvent.click(screen.getByRole('button', { name: 'Resize' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      "A page's sides are 1.1 to 5,080 mm.",
    );
    expect(field('Height').getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(field('Height'), { target: { value: '9' } });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(resizes.cancel).toHaveBeenCalled();
  });
});
