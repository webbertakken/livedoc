// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "The compare view": a modal over the window naming the two, with the
// summary; the list names every difference; Next and Previous step through it, wrapping round, unpressable where
// nothing differs; Close and Escape close it; its keys never reach the surface behind it.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CompareDifference } from '@livedoc/pdf-documents';
import { PDF_COMPARE_COPY } from '@/lib/pdf-document/pdf-compare';
import type { PdfCompareShown, PdfComparing } from '@/lib/pdf-document/usePdfCompare';
import { PdfCompareView } from './PdfCompareView';

// No page is in view, and the scroller has no width: the list and the bar are what is tested here.
class NoneInView {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('IntersectionObserver', NoneInView);
vi.stubGlobal('ResizeObserver', NoneInView);

const engine = { drawPage: vi.fn(), drawTile: vi.fn() };
const side = (name: string) =>
  ({ name, engine, pages: [{ width: 612, height: 792 }], texts: [null] }) as never;

const REPLACED: CompareDifference = {
  kind: 'replaced',
  left: 0,
  right: 0,
  leftSpan: [0, 6],
  rightSpan: [0, 5],
  leftWords: 'thirty',
  rightWords: 'sixty',
};

function opened(differences: readonly CompareDifference[]) {
  const shown: PdfCompareShown = {
    left: side('Contract v1.pdf'),
    right: side('this PDF now'),
    rows: [{ kind: 'matched', left: 0, right: 0 }],
    differences,
    line: 'Contract v1.pdf with this PDF now',
    summary: '1 replaced · 1 page added',
    cut: false,
    textOnly: false,
    documentName: 'Contract',
  };
  const comparing = { shown, close: vi.fn() } as unknown as PdfComparing;
  const behind = vi.fn();
  render(
    <div onKeyDown={behind}>
      <PdfCompareView comparing={comparing} />
    </div>,
  );
  return { comparing, behind };
}

describe('the compare view', () => {
  it('is a modal naming the two, with the summary and every difference listed', () => {
    opened([REPLACED, { kind: 'added', right: 1 }]);
    const dialog = screen.getByRole('dialog', { name: 'Compare' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.textContent).toContain('Contract v1.pdf with this PDF now');
    expect(dialog.textContent).toContain('1 replaced · 1 page added');
    const list = screen.getByRole('navigation', { name: PDF_COMPARE_COPY.differences });
    expect([...list.querySelectorAll('button')].map((button) => button.textContent)).toEqual([
      'Page 1: ‘thirty’ replaced by ‘sixty’',
      'Page 2 added',
    ]);
  });

  it('steps through the differences with Next and Previous, wrapping round', () => {
    opened([REPLACED, { kind: 'added', right: 1 }]);
    const current = () =>
      document.querySelector('[aria-current="true"]')?.getAttribute('data-pdf-compare-difference');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(current()).toBe('replaced');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(current()).toBe('added');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(current()).toBe('replaced');
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
    expect(current()).toBe('added');
    fireEvent.click(screen.getByRole('button', { name: 'Page 1: ‘thirty’ replaced by ‘sixty’' }));
    expect(current()).toBe('replaced');
  });

  it('offers Download report in its bar, before Close', () => {
    opened([REPLACED]);
    const buttons = [...screen.getByRole('dialog').querySelectorAll('button')].map(
      (button) => button.textContent,
    );
    expect(buttons.slice(buttons.indexOf('Next') + 1, buttons.indexOf('Close') + 1)).toEqual([
      'Download report',
      'Close',
    ]);
  });

  it('says nothing differs, with Next and Previous unpressable', () => {
    opened([]);
    expect(screen.getByRole('navigation').textContent).toBe(PDF_COMPARE_COPY.none);
    expect(screen.getByRole('button', { name: 'Next' })).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: 'Previous' })).toHaveProperty('disabled', true);
  });

  it('starts focus on Close; Close and Escape close it, and its keys stay inside', () => {
    const { comparing, behind } = opened([REPLACED]);
    const close = screen.getByRole('button', { name: 'Close' });
    expect(document.activeElement).toBe(close);
    fireEvent.click(close);
    fireEvent.keyDown(close, { key: 'Escape' });
    expect(comparing.close).toHaveBeenCalledTimes(2);
    expect(behind).not.toHaveBeenCalled();
  });
});
