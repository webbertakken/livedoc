// @vitest-environment jsdom
// docs/specs/035-pdf-documents/redaction-and-protection.md "A redaction mark": the Redactions list heads the comments
// panel while there is a redaction mark, folded with its count; a row pressed goes to its mark.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Mark, PageName, RedactionLook, type PageInfo } from '@livedoc/pdf-documents';
import { PdfRedactionsList } from './PdfRedactionsList';

afterEach(cleanup);

const PAGES: PageInfo[] = [
  { name: PageName.ofObject(3), width: 612, height: 792, rotation: 0, label: null },
];
const mark = (id: string, text: string) =>
  Mark.redaction({
    id,
    page: PAGES[0]!.name,
    quads: [Mark.quadOf([72, 700, 200, 720])],
    text,
    colour: '#c0392b',
    opacity: 1,
    ...RedactionLook.first(),
    author: 'Ada',
    createdAt: 1,
  })!;

describe('PdfRedactionsList', () => {
  it('is nothing without a redaction mark', () => {
    const { container } = render(
      <PdfRedactionsList marks={new Map()} pages={PAGES} onGo={vi.fn()} />,
    );
    expect(container.innerHTML).toBe('');
  });

  it('is folded with its count, and a row pressed goes to its mark', () => {
    const onGo = vi.fn();
    const marks = new Map([mark('a', 'Ada Lovelace'), mark('b', '')].map((m) => [m.id, m]));
    const { container } = render(<PdfRedactionsList marks={marks} pages={PAGES} onGo={onGo} />);
    const details = container.querySelector('details')!;
    expect(details.open).toBe(false);
    expect(details.querySelector('summary')!.textContent).toBe('Redactions2');
    fireEvent.click(screen.getByRole('button', { name: 'Page 1: ‘Ada Lovelace’', hidden: true }));
    expect(onGo).toHaveBeenCalledWith(expect.objectContaining({ id: 'a', index: 0 }));
    expect(screen.getByRole('button', { name: 'Page 1: An area', hidden: true })).toBeTruthy();
  });
});
