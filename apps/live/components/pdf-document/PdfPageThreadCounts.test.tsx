// @vitest-environment jsdom
// docs/specs/035-pdf-documents/comments.md "Anchors": a small count beside each mark with an open thread, at its top
// right; the selected thread's mark drawn stronger; both hidden from screen readers, the card carrying the words.
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Mark, PageName, type PageMatrix } from '@livedoc/pdf-documents';
import { PdfPageThreadCounts } from './PdfPageThreadCounts';

const PAGE = PageName.ofObject(3);
// Page space as view space, flipped: a 100 by 100 page, y down.
const MATRIX: PageMatrix = [1, 0, 0, -1, 0, 100];
const shape = (id: string) =>
  Mark.shape('rectangle', {
    id,
    page: PAGE,
    rect: [10, 60, 30, 80],
    width: 2,
    colour: '#123456',
    opacity: 1,
    author: 'Ada',
    createdAt: 1,
  })!;

describe('PdfPageThreadCounts', () => {
  it('counts each mark with a thread at its top right, and rings the selected one', () => {
    const { container } = render(
      <PdfPageThreadCounts
        matrix={MATRIX}
        width={100}
        height={100}
        marks={[shape('a'), shape('b')]}
        counts={new Map([['a', 3]])}
        selected="a"
      />,
    );
    const chip = container.querySelector<HTMLElement>('[data-pdf-thread-count="a"]')!;
    expect(chip.textContent).toBe('3');
    expect(chip.getAttribute('aria-hidden')).toBe('true');
    expect(chip.style.left).toBe('30%');
    expect(chip.style.top).toBe('20%');
    expect(container.querySelector('[data-pdf-thread-count="b"]')).toBeNull();
    expect(container.querySelector('[data-pdf-thread-selected="a"]')).not.toBeNull();
  });

  it('rings nothing with no thread selected', () => {
    const { container } = render(
      <PdfPageThreadCounts
        matrix={MATRIX}
        width={100}
        height={100}
        marks={[shape('a')]}
        counts={new Map([['a', 1]])}
        selected={null}
      />,
    );
    expect(container.querySelector('[data-pdf-thread-selected]')).toBeNull();
  });
});
