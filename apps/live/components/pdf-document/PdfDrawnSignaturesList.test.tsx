// @vitest-environment jsdom
// docs/specs/035-pdf-documents/signing.md "The signatures panel": drawn signatures under their own heading, each a
// button to its page, the line that it proves nothing said once; nothing where there are none.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Mark, PageName, type PageInfo } from '@livedoc/pdf-documents';
import { PDF_SIGNATURES_COPY } from '@/lib/pdf-document/pdf-signatures';
import { PdfDrawnSignaturesList } from './PdfDrawnSignaturesList';

const PAGE = PageName.ofObject(3);
const signature = Mark.stamp({
  id: 's1',
  page: PAGE,
  rect: [10, 10, 100, 40],
  stamp: 'custom-0b7c3c2e-5a8f-4f21-9a43-1f2d3e4c5b6a',
  lines: ['Signature'],
  picture: { key: 'b'.repeat(64), type: 'png', width: 4, height: 4 },
  signing: 'signature',
  colour: '#000000',
  opacity: 1,
  author: 'Ada',
  createdAt: 1,
} as never)!;
const store = (marks: Mark[]) => {
  const byPage = new Map([[PAGE, marks]]);
  return { get: () => byPage, subscribe: () => () => {} };
};
const pages = [{ name: PAGE }, { name: PageName.ofObject(4) }] as PageInfo[];

describe('the drawn signatures in the Signatures panel', () => {
  it('lists each as a button to its page, then the line once', () => {
    const onGoTo = vi.fn();
    render(<PdfDrawnSignaturesList marks={store([signature])} pages={pages} onGoTo={onGoTo} />);
    expect(screen.getByRole('region', { name: 'Drawn signatures' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'A drawn signature by Ada, page 1' }));
    expect(onGoTo).toHaveBeenCalledWith(0);
    expect(screen.getAllByText(PDF_SIGNATURES_COPY.provesNothing)).toHaveLength(1);
  });

  it('shows nothing where none is drawn', () => {
    const { container } = render(
      <PdfDrawnSignaturesList marks={store([])} pages={pages} onGoTo={vi.fn()} />,
    );
    expect(container.textContent).toBe('');
  });
});
