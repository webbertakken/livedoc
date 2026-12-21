// @vitest-environment jsdom
// docs/specs/035-pdf-documents/files-print-and-sync.md "From an open PDF document": the dialog is named for the PDF
// dropped, with Open as a new document chosen as it opens, and Insert its pages here only where pages may be inserted.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PdfPagesDrop } from '@/lib/pdf-document/usePdfPagesDrop';
import { PdfPagesDropDialog, PdfPagesDropCopy } from './PdfPagesDropDialog';

const FILE = new File(['%PDF'], 'Scan.pdf', { type: 'application/pdf' });

function asked(mayInsert: boolean, dropped: PdfPagesDrop['dropped'] = { file: FILE, page: 0 }) {
  const drop = {
    dropped,
    mayInsert,
    openAsDocument: vi.fn(),
    insertHere: vi.fn(),
    cancel: vi.fn(),
  };
  render(<PdfPagesDropDialog drop={drop} />);
  return drop;
}

describe('PdfPagesDropDialog', () => {
  it('opens the PDF as a new document unless told otherwise', () => {
    const drop = asked(true);
    expect(screen.getByRole('dialog', { name: 'Open “Scan.pdf”' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: PdfPagesDropCopy.open })).toHaveProperty(
      'checked',
      true,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(drop.openAsDocument).toHaveBeenCalled();
    expect(drop.insertHere).not.toHaveBeenCalled();
  });

  it('inserts its pages here where chosen', () => {
    const drop = asked(true);
    fireEvent.click(screen.getByRole('radio', { name: PdfPagesDropCopy.insert }));
    fireEvent.click(screen.getByRole('button', { name: 'Insert' }));
    expect(drop.insertHere).toHaveBeenCalled();
  });

  it('offers only opening where pages may not be inserted', () => {
    const drop = asked(false);
    expect(screen.queryByRole('radio')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(drop.openAsDocument).toHaveBeenCalled();
  });

  it('draws nothing while no PDF is dropped', () => {
    asked(true, null);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
