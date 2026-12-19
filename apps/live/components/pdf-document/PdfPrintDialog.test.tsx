// @vitest-environment jsdom
// docs/specs/035-pdf-documents/files-print-and-sync.md "Printing": the dialog asks Pages (all, the current page, a
// range) and Marks (document and marks, document only, with a comments summary); a range that is none says so under its field and prints
// nothing; Enter prints.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PdfPrintDialog } from './PdfPrintDialog';

function dialog(blankOffered = false, labels: readonly (string | null)[] = []) {
  const onPrint = vi.fn();
  render(
    <PdfPrintDialog
      open
      count={10}
      current={4}
      onClose={vi.fn()}
      onPrint={onPrint}
      blankOffered={blankOffered}
      labels={labels}
    />,
  );
  const print = () => fireEvent.click(screen.getByRole('button', { name: 'Print' }));
  return { onPrint, print };
}

describe('PdfPrintDialog', () => {
  it('prints every page with the marks unless told otherwise', () => {
    const { onPrint, print } = dialog();
    expect(screen.getByRole('dialog', { name: 'Print' })).toBeTruthy();
    print();
    expect(onPrint).toHaveBeenCalledWith({ pages: null, marks: true });
  });

  // files-print-and-sync.md "Printing": Fields, with their values (default) or Blank, where the PDF has fields.
  it('asks Fields where offered, with their values unless Blank is chosen', () => {
    const { onPrint, print } = dialog(true);
    expect(screen.getByRole('radio', { name: 'With their values' })).toHaveProperty(
      'checked',
      true,
    );
    fireEvent.click(screen.getByRole('radio', { name: 'Blank' }));
    print();
    expect(onPrint).toHaveBeenCalledWith({ pages: null, marks: true, blank: true });
  });

  it('asks no Fields where none is offered', () => {
    dialog();
    expect(screen.queryByRole('radio', { name: 'Blank' })).toBeNull();
  });

  it('prints the current page, the document only', () => {
    const { onPrint, print } = dialog();
    fireEvent.click(screen.getByRole('radio', { name: 'Current page' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Document only' }));
    print();
    expect(onPrint).toHaveBeenCalledWith({ pages: [4], marks: false });
    fireEvent.click(screen.getByRole('radio', { name: 'All' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Document and marks' }));
    print();
    expect(onPrint).toHaveBeenLastCalledWith({ pages: null, marks: true });
  });

  it('prints a range typed, choosing Pages as it is typed', () => {
    const { onPrint, print } = dialog();
    const field = screen.getByRole('textbox', { name: 'Pages to print' });
    fireEvent.focus(field);
    expect(screen.getByRole('radio', { name: 'Pages' })).toHaveProperty('checked', true);
    fireEvent.change(field, { target: { value: '8, 1-3' } });
    print();
    expect(onPrint).toHaveBeenCalledWith({ pages: [0, 1, 2, 7], marks: true });
  });

  // organising-pages.md "Page labels": Pages takes a page's label, or a run of two.
  it('prints the pages a range of labels names', () => {
    const labels = ['i', 'ii', 'iii', ...Array.from({ length: 7 }, (_, at) => String(at + 1))];
    const { onPrint, print } = dialog(false, labels);
    fireEvent.click(screen.getByRole('radio', { name: 'Pages' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Pages to print' }), {
      target: { value: 'ii-iii, 10' },
    });
    print();
    expect(onPrint).toHaveBeenCalledWith({ pages: [1, 2, 9], marks: true });
  });

  it('says what a range looks like for one that is none, and prints nothing until it is mended', () => {
    const { onPrint, print } = dialog();
    fireEvent.click(screen.getByRole('radio', { name: 'Pages' }));
    const field = screen.getByRole('textbox', { name: 'Pages to print' });
    fireEvent.change(field, { target: { value: '12' } });
    print();
    expect(onPrint).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe('Pages like 1-3, 8, from 1 to 10.');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(field, { target: { value: '2' } });
    expect(screen.queryByRole('alert')).toBeNull();
    print();
    expect(onPrint).toHaveBeenCalledWith({ pages: [1], marks: true });
  });

  // "Printing": the comments summary is offered where the PDF holds a thread; Print with comments chooses it.
  describe('the comments summary', () => {
    const SUMMARY = 'Document, marks and a comments summary';

    it('is not offered where the PDF holds no thread', () => {
      dialog();
      expect(screen.queryByRole('radio', { name: SUMMARY })).toBeNull();
    });

    it('prints the summary after the pages where it is chosen', () => {
      const onPrint = vi.fn();
      render(
        <PdfPrintDialog
          open
          count={10}
          current={4}
          onClose={vi.fn()}
          onPrint={onPrint}
          summaryOffered
        />,
      );
      fireEvent.click(screen.getByRole('radio', { name: SUMMARY }));
      fireEvent.click(screen.getByRole('button', { name: 'Print' }));
      expect(onPrint).toHaveBeenCalledWith({ pages: null, marks: true, summary: true });
    });

    it('is chosen each time Print with comments opens the dialog, and never once it is not offered', () => {
      const onPrint = vi.fn();
      const props = { count: 10, current: 4, onClose: vi.fn(), onPrint, summaryOffered: true };
      const { rerender } = render(<PdfPrintDialog {...props} open={false} summaryChosen />);
      rerender(<PdfPrintDialog {...props} open summaryChosen />);
      expect(screen.getByRole<HTMLInputElement>('radio', { name: SUMMARY }).checked).toBe(true);
      fireEvent.click(screen.getByRole('radio', { name: 'Document only' }));
      rerender(<PdfPrintDialog {...props} open={false} summaryChosen />);
      rerender(<PdfPrintDialog {...props} open summaryChosen />);
      expect(screen.getByRole<HTMLInputElement>('radio', { name: SUMMARY }).checked).toBe(true);
      rerender(<PdfPrintDialog {...props} open summaryChosen summaryOffered={false} />);
      fireEvent.click(screen.getByRole('button', { name: 'Print' }));
      expect(onPrint).toHaveBeenCalledWith({ pages: null, marks: true });
    });
  });
});
