// @vitest-environment jsdom
// building-fields.md "Arranging fields": Across pages: the dialog asks Pages, All or a range, and Same field on every
// page, ticked; a range that is none is said and asks nothing, a refusal of the copies is said under the tick.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { pageRangeProblem } from '@/lib/pdf-document/pdf-page-range';
import {
  PdfFieldsAcrossCopy,
  type PdfFieldsAcross,
} from '@/lib/pdf-document/usePdfFieldsAcrossPages';
import { PdfFieldsAcrossDialog } from './PdfFieldsAcrossDialog';

function draw(make: PdfFieldsAcross['make'] = vi.fn(() => null)) {
  const across: PdfFieldsAcross = {
    asking: true,
    count: 12,
    current: 0,
    labels: [],
    cancel: vi.fn(),
    make,
  };
  render(<PdfFieldsAcrossDialog across={across} />);
  return across;
}
const duplicate = () =>
  fireEvent.click(screen.getByRole('button', { name: PdfFieldsAcrossCopy.action }));

describe('the Duplicate across pages dialog', () => {
  it('copies onto all pages, the same field, at first; no Current page is offered', () => {
    const across = draw();
    expect(screen.getByRole('radio', { name: 'All' })).toHaveProperty('checked', true);
    expect(screen.queryByRole('radio', { name: 'Current page' })).toBeNull();
    expect(screen.getByRole('checkbox', { name: PdfFieldsAcrossCopy.joined })).toHaveProperty(
      'checked',
      true,
    );
    duplicate();
    expect(across.make).toHaveBeenCalledWith({ pages: null, joined: true });
  });

  it('copies onto a range typed, each its own field once unticked', () => {
    const across = draw();
    const range = screen.getByLabelText(PdfFieldsAcrossCopy.pages);
    fireEvent.focus(range);
    fireEvent.change(range, {
      target: { value: '2-3, 8' },
    });
    fireEvent.click(screen.getByRole('checkbox', { name: PdfFieldsAcrossCopy.joined }));
    duplicate();
    expect(across.make).toHaveBeenCalledWith({ pages: [1, 2, 7], joined: false });
  });

  it('says a range that is none, asking nothing', () => {
    const across = draw();
    const range = screen.getByLabelText(PdfFieldsAcrossCopy.pages);
    fireEvent.focus(range);
    fireEvent.change(range, {
      target: { value: '14' },
    });
    duplicate();
    expect(across.make).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe(pageRangeProblem(12));
  });

  it('says a refusal of the copies, gone once the tick changes', () => {
    draw(() => PdfFieldsAcrossCopy.refused['own-page']);
    duplicate();
    expect(screen.getByRole('alert').textContent).toBe(PdfFieldsAcrossCopy.refused['own-page']);
    fireEvent.click(screen.getByRole('checkbox', { name: PdfFieldsAcrossCopy.joined }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows nothing while not asking', () => {
    render(
      <PdfFieldsAcrossDialog
        across={{ asking: false, count: 2, current: 0, labels: [], cancel: vi.fn(), make: vi.fn() }}
      />,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
