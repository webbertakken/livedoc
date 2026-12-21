// @vitest-environment jsdom
// docs/specs/035-pdf-documents/scans.md "Writing it into the file": the dialog says what Include does and that Undo
// can't take it back; its primary says "Including…" while it runs; a signed file's question comes first.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { INCLUDE_RECOGNISED_COPY, INCLUDING_COPY } from '@/lib/pdf-document/pdf-include-recognised';
import type { PdfIncludingRecognised } from '@/lib/pdf-document/usePdfIncludeRecognised';
import { PdfIncludeRecognisedDialog } from './PdfIncludeRecognisedDialog';

const including = (over: Partial<PdfIncludingRecognised> = {}): PdfIncludingRecognised => ({
  phase: 'asking',
  invalidating: null,
  editAnyway: vi.fn(),
  keepSigned: vi.fn(),
  include: vi.fn(),
  cancel: vi.fn(),
  ...over,
});

describe('PdfIncludeRecognisedDialog', () => {
  it('draws nothing while closed', () => {
    const { container } = render(
      <PdfIncludeRecognisedDialog including={including({ phase: null })} />,
    );
    expect(container.innerHTML).toBe('');
  });

  it('asks, Include including and Cancel cancelling', () => {
    const asked = including();
    render(<PdfIncludeRecognisedDialog including={asked} />);
    expect(screen.getByRole('dialog', { name: 'Include recognised text' })).toBeTruthy();
    expect(screen.getByText(INCLUDE_RECOGNISED_COPY)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Include' }));
    expect(asked.include).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(asked.cancel).toHaveBeenCalled();
  });

  it('says Including… while it runs, its primary dimmed', () => {
    render(<PdfIncludeRecognisedDialog including={including({ phase: 'including' })} />);
    expect(
      (screen.getByRole('button', { name: INCLUDING_COPY }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('asks a signed file’s question first', () => {
    const asked = including({ phase: null, invalidating: 'Editing will invalidate 1 signature.' });
    render(<PdfIncludeRecognisedDialog including={asked} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit anyway' }));
    expect(asked.editAnyway).toHaveBeenCalled();
  });
});
