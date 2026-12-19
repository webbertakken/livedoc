// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PdfPageCrops } from '@/lib/pdf-document/usePdfPageCrops';
import { PdfPageCropDialogs } from './PdfPageCropDialogs';

// docs/specs/035-pdf-documents/organising-pages.md "Rotating, cropping and resizing", "Errors".

const FILL = { top: 20, bottom: 0, left: 10.5, right: 0 };

function cropsOf(chosen: readonly number[] = [], answer: string | null = null): PdfPageCrops {
  return {
    actions: {},
    cropping: null,
    toolSaid: 'Drag a box on a page to crop it.',
    onKey: () => false,
    asking: {
      page: 0,
      chosen,
      fills: { crop: FILL, trim: { top: 1, bottom: 2, left: 3, right: 4 }, bleed: FILL, art: FILL },
    },
    invalidating: null,
    said: 'Page 1 cropped.',
    ask: vi.fn(),
    crop: vi.fn(async () => answer),
    reset: vi.fn(),
    editAnyway: vi.fn(),
    cancel: vi.fn(),
  };
}

const field = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name });

describe('Crop pages', () => {
  it('shows the first page’s margins, which pages it applies to, and that what is cropped is hidden', () => {
    render(<PdfPageCropDialogs crops={cropsOf()} />);
    expect(screen.getByRole('dialog', { name: 'Crop pages' })).toBeTruthy();
    expect(field('Top').value).toBe('20');
    expect(field('Left').value).toBe('10.5');
    expect(screen.getByRole('radio', { name: 'This page' })).toHaveProperty('checked', true);
    expect(screen.getAllByRole('radio').map((radio) => radio.getAttribute('value'))).toEqual([
      'page',
      'all',
      'odd',
      'even',
    ]);
    expect(screen.getByText('What is cropped off is hidden, not removed.')).toBeTruthy();
    expect(screen.getByText('Page 1 cropped.')).toBeTruthy();
    expect(screen.getByText('Drag a box on a page to crop it.')).toBeTruthy();
  });

  it('crops by the margins typed, a comma read as a point, for the pages chosen', async () => {
    const crops = cropsOf([2, 1]);
    render(<PdfPageCropDialogs crops={crops} />);
    expect(screen.getByRole('radio', { name: 'Selected pages' })).toHaveProperty('checked', true);
    fireEvent.change(field('Bottom'), { target: { value: '5,5' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Odd pages' }));
    fireEvent.click(screen.getByRole('button', { name: 'Crop' }));
    await waitFor(() =>
      expect(crops.crop).toHaveBeenCalledWith({
        margins: { top: 20, bottom: 5.5, left: 10.5, right: 0 },
        white: false,
        kind: 'crop',
        scope: 'odd',
      }),
    );
  });

  it('says a margin that is no number, and crops nothing', () => {
    const crops = cropsOf();
    render(<PdfPageCropDialogs crops={crops} />);
    fireEvent.change(field('Right'), { target: { value: '-2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crop' }));
    expect(screen.getByRole('alert').textContent).toBe(
      'Margins are numbers of millimetres, 0 or more.',
    );
    expect(field('Right').getAttribute('aria-invalid')).toBe('true');
    expect(crops.crop).not.toHaveBeenCalled();
    fireEvent.change(field('Right'), { target: { value: '' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says what refused the crop', async () => {
    render(<PdfPageCropDialogs crops={cropsOf([], 'These margins leave too little of page 1.')} />);
    fireEvent.click(screen.getByRole('button', { name: 'Crop' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'These margins leave too little of page 1.',
    );
  });

  it('greys the margins while Remove white margins is ticked, and crops by it', async () => {
    const crops = cropsOf();
    render(<PdfPageCropDialogs crops={crops} />);
    fireEvent.change(field('Top'), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Remove white margins' }));
    expect(field('Top').disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Crop' }));
    await waitFor(() =>
      expect(crops.crop).toHaveBeenCalledWith(
        expect.objectContaining({ white: true, kind: 'crop' }),
      ),
    );
  });

  it('sets another box under Advanced, its margins its own', async () => {
    const crops = cropsOf();
    render(<PdfPageCropDialogs crops={crops} />);
    fireEvent.change(screen.getByRole('combobox', { name: 'Box' }), { target: { value: 'trim' } });
    expect(field('Top').value).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: 'Set box' }));
    await waitFor(() =>
      expect(crops.crop).toHaveBeenCalledWith({
        margins: { top: 1, bottom: 2, left: 3, right: 4 },
        white: false,
        kind: 'trim',
        scope: 'page',
      }),
    );
  });

  it('resets the pages chosen, and closes by Cancel', () => {
    const crops = cropsOf();
    render(<PdfPageCropDialogs crops={crops} />);
    fireEvent.click(screen.getByRole('radio', { name: 'All pages' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(crops.reset).toHaveBeenCalledWith('all');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(crops.cancel).toHaveBeenCalled();
  });
});
