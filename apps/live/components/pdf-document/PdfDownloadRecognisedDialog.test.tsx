// @vitest-environment jsdom
// docs/specs/035-pdf-documents/scans.md "Writing it into the file": "Download PDF" says the recognised text is in
// LiveDoc only, with Include recognised text unticked; Download answers with the tick, Cancel downloads nothing.
import { fireEvent, render, screen } from '@testing-library/react';

import { describe, expect, it, vi } from 'vitest';
import type { PdfDownloadRecognised } from '@/lib/pdf-document/usePdfDownloadRecognised';
import {
  INCLUDE_RECOGNISED_TEXT,
  PdfDownloadRecognisedDialog,
  RECOGNISED_IN_LIVEDOC_ONLY,
} from './PdfDownloadRecognisedDialog';

const asked = (asking: PdfDownloadRecognised['asking']): PdfDownloadRecognised => ({
  asking,
  download: vi.fn(),
  answer: vi.fn(),
  cancel: vi.fn(),
});

describe('PdfDownloadRecognisedDialog', () => {
  it('draws nothing while nothing is asked', () => {
    const { container } = render(<PdfDownloadRecognisedDialog asked={asked(null)} />);
    expect(container.innerHTML).toBe('');
  });

  it('asks with the box unticked, and answers with the tick', () => {
    const asking = asked('pdf');
    render(<PdfDownloadRecognisedDialog asked={asking} />);
    expect(screen.getByRole('dialog', { name: 'Download PDF' })).toBeTruthy();
    expect(screen.getByText(RECOGNISED_IN_LIVEDOC_ONLY)).toBeTruthy();
    const box = screen.getByRole('checkbox', { name: INCLUDE_RECOGNISED_TEXT });
    expect((box as HTMLInputElement).checked).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Download' }));
    expect(asking.answer).toHaveBeenLastCalledWith(false);
    fireEvent.click(box);
    fireEvent.click(screen.getByRole('button', { name: 'Download' }));
    expect(asking.answer).toHaveBeenLastCalledWith(true);
  });

  it('cancels, downloading nothing', () => {
    const asking = asked('flattened');
    render(<PdfDownloadRecognisedDialog asked={asking} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(asking.cancel).toHaveBeenCalled();
    expect(asking.answer).not.toHaveBeenCalled();
  });
});
