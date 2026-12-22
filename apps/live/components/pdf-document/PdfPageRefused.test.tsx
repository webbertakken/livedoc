// @vitest-environment jsdom
// docs/specs/035-pdf-documents/opening.md "Refusals": one page that cannot be drawn shows "This page couldn't be
// drawn." in its own frame, with Try again; the glyph is never the only thing that says it, and a press there is the
// frame's alone.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PDF_PAGE_REFUSED_COPY, PdfPageRefused } from './PdfPageRefused';

describe('PdfPageRefused', () => {
  it('says the page could not be drawn, and draws it again on Try again', () => {
    const onTryAgain = vi.fn();
    const onPage = vi.fn();
    render(
      <div onPointerDown={onPage} onClick={onPage}>
        <PdfPageRefused onTryAgain={onTryAgain} />
      </div>,
    );
    expect(screen.getByText(PDF_PAGE_REFUSED_COPY)).toBeTruthy();
    expect(PDF_PAGE_REFUSED_COPY).toBe('This page couldn’t be drawn.');
    const again = screen.getByRole('button', { name: 'Try again' });
    fireEvent.pointerDown(again);
    fireEvent.click(again);
    expect(onTryAgain).toHaveBeenCalledTimes(1);
    expect(onPage).not.toHaveBeenCalled();
  });
});
