// @vitest-environment jsdom
// docs/specs/035-pdf-documents/fields.md "Exporting field data": the dialog asks the format, XFDF chosen first.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PdfFieldDataDialog } from './PdfFieldDataDialog';

const exporting = () => ({ asking: true, exportAs: vi.fn(), cancel: vi.fn() });

describe('PdfFieldDataDialog', () => {
  it('exports as XFDF unless FDF is chosen', () => {
    const asked = exporting();
    const { unmount } = render(<PdfFieldDataDialog exporting={asked} />);
    expect(screen.getByRole('dialog', { name: 'Export field data' })).toBeTruthy();
    expect((screen.getByRole('radio', { name: 'XFDF' }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    expect(asked.exportAs).toHaveBeenCalledWith('xfdf');
    unmount();

    const again = exporting();
    render(<PdfFieldDataDialog exporting={again} />);
    fireEvent.click(screen.getByRole('radio', { name: 'FDF' }));
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    expect(again.exportAs).toHaveBeenCalledWith('fdf');
  });

  it('is gone while nothing is asked, and Cancel says so', () => {
    const { rerender } = render(
      <PdfFieldDataDialog exporting={{ ...exporting(), asking: false }} />,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    const asked = exporting();
    rerender(<PdfFieldDataDialog exporting={asked} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(asked.cancel).toHaveBeenCalled();
  });
});
