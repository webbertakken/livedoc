// @vitest-environment jsdom
// building-fields.md "Arranging fields": The copies' grid: the dialog asks Across, Down and the gaps, Make copies is
// dimmed for one cell, and a refusal is said under the field it is about.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PdfFieldGridCopy, type PdfFieldGrid } from '@/lib/pdf-document/usePdfFieldCopies';
import { PdfFieldGridDialog } from './PdfFieldGridDialog';

function draw(make: PdfFieldGrid['make'] = vi.fn(() => null)) {
  const grid: PdfFieldGrid = { asking: true, cancel: vi.fn(), make };
  render(<PdfFieldGridDialog grid={grid} />);
  return grid;
}

describe('the copies’ grid dialog', () => {
  it('asks each count and gap, with its first values, and makes the copies asked', () => {
    const grid = draw();
    expect(screen.getByLabelText(PdfFieldGridCopy.across)).toHaveProperty('value', '1');
    expect(screen.getByLabelText(PdfFieldGridCopy.down)).toHaveProperty('value', '2');
    fireEvent.change(screen.getByLabelText(PdfFieldGridCopy.across), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: PdfFieldGridCopy.action }));
    expect(grid.make).toHaveBeenCalledWith({
      across: '3',
      down: '2',
      gapAcross: '2',
      gapDown: '2',
    });
  });

  it('dims Make copies for one cell', () => {
    draw();
    fireEvent.change(screen.getByLabelText(PdfFieldGridCopy.down), { target: { value: '1' } });
    expect(screen.getByRole('button', { name: PdfFieldGridCopy.action })).toHaveProperty(
      'disabled',
      true,
    );
  });

  it('says a refusal under the field it is about, gone once it is changed', () => {
    draw(() => ({ field: 'down', words: PdfFieldGridCopy.count }));
    fireEvent.click(screen.getByRole('button', { name: PdfFieldGridCopy.action }));
    const down = screen.getByLabelText(PdfFieldGridCopy.down);
    expect(screen.getByRole('alert').textContent).toBe(PdfFieldGridCopy.count);
    expect(down.getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(down, { target: { value: '4' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows nothing while not asking', () => {
    render(<PdfFieldGridDialog grid={{ asking: false, cancel: vi.fn(), make: vi.fn() }} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
