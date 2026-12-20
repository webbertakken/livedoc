// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "Choosing what to compare": "Compare this PDF with", A PDF document…
// where documents are offered and A PDF file…; "Comparing…" while it waits; a protected side's password in its row;
// what stopped the last try as an alert.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PDF_COMPARE_COPY } from '@/lib/pdf-document/pdf-compare';
import type { CompareAsking, PdfComparing } from '@/lib/pdf-document/usePdfCompare';
import { PdfCompareDialog } from './PdfCompareDialog';

function shown(asking: CompareAsking, choosingDocument: boolean | null = false) {
  const comparing = {
    asking,
    choosingDocument,
    chooseDocument: vi.fn(),
    chooseFile: vi.fn(),
    options: { ignoreMarks: false, ignoreHeaders: true },
    setOptions: vi.fn(),
    unlock: vi.fn(),
    cancel: vi.fn(),
    documents: {
      place: { ownerId: 'o', documentId: 'd' },
      documentTabs: vi.fn(),
      addDocument: vi.fn(),
    },
  } as unknown as PdfComparing;
  render(<PdfCompareDialog comparing={comparing} />);
  return comparing;
}

describe('the compare dialog', () => {
  it('offers a PDF document and a PDF file', () => {
    const comparing = shown({ step: 'choosing', problem: null });
    expect(screen.getByRole('dialog', { name: 'Compare' }).textContent).toContain(
      PDF_COMPARE_COPY.with,
    );
    fireEvent.click(screen.getByRole('button', { name: 'A PDF document…' }));
    expect(comparing.chooseDocument).toHaveBeenCalledWith(true);
    const file = new File([new Uint8Array([1])], 'v1.pdf');
    fireEvent.change(screen.getByLabelText('A PDF file…'), { target: { files: [file] } });
    expect(comparing.chooseFile).toHaveBeenCalledWith([file]);
  });

  it('ticks the Options remembered, and remembers a change', () => {
    const comparing = shown({ step: 'choosing', problem: null });
    expect(screen.getByRole('checkbox', { name: 'Ignore headers and footers' })).toHaveProperty(
      'checked',
      true,
    );
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ignore marks' }));
    expect(comparing.setOptions).toHaveBeenCalledWith({ ignoreMarks: true, ignoreHeaders: true });
  });

  it('offers no PDF document where none are offered', () => {
    shown({ step: 'choosing', problem: null }, null);
    expect(screen.queryByRole('button', { name: 'A PDF document…' })).toBeNull();
  });

  it('says what stopped the last try', () => {
    shown({ step: 'choosing', problem: PDF_COMPARE_COPY.tooDifferent });
    expect(screen.getByRole('alert').textContent).toBe(PDF_COMPARE_COPY.tooDifferent);
  });

  it('says it is comparing, and asks a protected side’s password', () => {
    shown({ step: 'comparing' });
    expect(screen.getByRole('status').textContent).toBe(PDF_COMPARE_COPY.comparing);
    expect(screen.getByRole('button', { name: 'A PDF document…' })).toHaveProperty(
      'disabled',
      true,
    );
  });

  it('asks a protected side’s password, saying a wrong one by its name', () => {
    const comparing = shown({ step: 'password', side: 'left', name: 'v1.pdf', wrong: true });
    expect(screen.getByRole('alert').textContent).toBe("That password didn't open v1.pdf.");
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret' } });
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }));
    expect(comparing.unlock).toHaveBeenCalledWith('secret');
  });

  it('lists the documents to choose from', () => {
    shown({ step: 'choosing', problem: null }, true);
    expect(screen.getByRole('dialog', { name: PDF_COMPARE_COPY.documentTitle })).toBeTruthy();
  });
});
