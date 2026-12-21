// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { InsertFile } from '@/lib/pdf-document/pdf-insert-from-pdf';
import type { PdfInsertFromPdf } from '@/lib/pdf-document/usePdfInsertFromPdf';
import { PdfInsertFromPdfDialog } from './PdfInsertFromPdfDialog';

// docs/specs/035-pdf-documents/organising-pages.md "Inserting", "Errors", "Keyboard and accessibility".

const FILE: InsertFile = {
  name: 'Scan.pdf',
  bytes: new Uint8Array(1),
  pages: 14,
  password: null,
  lock: null,
};

function fromPdfOf(over: Partial<PdfInsertFromPdf> = {}): PdfInsertFromPdf {
  return {
    actions: {},
    asking: { page: 2, from: 'pdf' },
    choosingDocument: false,
    place: { ownerId: 'owner', documentId: 'this' },
    documentTabs: vi.fn(async () => []),
    addDocument: vi.fn(async () => {}),
    chooseDocument: vi.fn(),
    file: null,
    range: '',
    includeBookmarks: true,
    setIncludeBookmarks: vi.fn(),
    reading: false,
    busy: false,
    problem: null,
    choose: vi.fn(async () => {}),
    offered: true,
    insertDropped: vi.fn(),
    unlock: vi.fn(async () => {}),
    setRange: vi.fn(),
    insert: vi.fn(async () => {}),
    cancel: vi.fn(),
    ...over,
  };
}

const insertButton = () => screen.getByRole('button', { name: 'Insert' });

describe('PdfInsertFromPdfDialog', () => {
  it('asks for a file first, Insert dimmed, after the page in view chosen', () => {
    render(<PdfInsertFromPdfDialog fromPdf={fromPdfOf()} />);
    expect(screen.getByRole('dialog', { name: 'Insert pages from a PDF' })).toBeTruthy();
    expect(screen.getByText('Choose a PDF…')).toBeTruthy();
    expect(screen.getByText('Or drop a PDF here.')).toBeTruthy();
    expect(insertButton().hasAttribute('disabled')).toBe(true);
    expect(screen.getByRole('radio', { name: 'After page 3' })).toHaveProperty('checked', true);
  });

  it('shows the file read, its pages and its range, and inserts where chosen', () => {
    const fromPdf = fromPdfOf({ file: FILE });
    render(<PdfInsertFromPdfDialog fromPdf={fromPdf} />);
    expect(screen.getByText('Scan.pdf, 14 pages')).toBeTruthy();
    expect(screen.getByText('Choose another PDF…')).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: 'Pages' }), { target: { value: '2-4' } });
    expect(fromPdf.setRange).toHaveBeenCalledWith('2-4');
    fireEvent.click(screen.getByRole('radio', { name: 'At the end' }));
    fireEvent.click(insertButton());
    expect(fromPdf.insert).toHaveBeenCalledWith('end');
  });

  // organising-pages.md "Inserting": Include bookmarks, ticked as the dialog opens.
  it('offers Include bookmarks, ticked, and passes on a change to it', () => {
    const fromPdf = fromPdfOf({ file: FILE });
    render(<PdfInsertFromPdfDialog fromPdf={fromPdf} />);
    const box = screen.getByRole('checkbox', { name: 'Include bookmarks' });
    expect(box).toHaveProperty('checked', true);
    fireEvent.click(box);
    expect(fromPdf.setIncludeBookmarks).toHaveBeenCalledWith(false);
  });

  it('says a range that is none under its field, Insert dimmed', () => {
    render(<PdfInsertFromPdfDialog fromPdf={fromPdfOf({ file: FILE, range: '40' })} />);
    expect(screen.getByRole('alert').textContent).toBe('Pages like 1-3, 8, from 1 to 14.');
    expect(insertButton().hasAttribute('disabled')).toBe(true);
  });

  it('asks a protected file’s password, and says a wrong one', () => {
    const fromPdf = fromPdfOf({
      file: { ...FILE, pages: null, lock: { asks: 'open', wrong: true } },
    });
    render(<PdfInsertFromPdfDialog fromPdf={fromPdf} />);
    expect(screen.getByText('Protected. Enter its password to insert it.')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe("That password didn't open Scan.pdf.");
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'open' } });
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }));
    expect(fromPdf.unlock).toHaveBeenCalledWith('open');
    expect(insertButton().hasAttribute('disabled')).toBe(true);
  });

  it('reads Inserting… while the file is kept, and says what stopped it', () => {
    render(
      <PdfInsertFromPdfDialog
        fromPdf={fromPdfOf({
          file: FILE,
          busy: true,
          problem: "The PDF couldn't be kept. Try again.",
        })}
      />,
    );
    expect(screen.getByRole('button', { name: 'Inserting…' })).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe("The PDF couldn't be kept. Try again.");
  });

  it('takes a PDF dropped on it as one chosen', () => {
    const fromPdf = fromPdfOf();
    const { container } = render(<PdfInsertFromPdfDialog fromPdf={fromPdf} />);
    const file = new File(['%PDF'], 'Drop.pdf', { type: 'application/pdf' });
    const zone = document.querySelector('[data-pdf-insert-pdf-drop]') ?? container;
    fireEvent.drop(zone, { dataTransfer: { files: [file] } });
    expect(fromPdf.choose).toHaveBeenCalledWith([file]);
  });
});
