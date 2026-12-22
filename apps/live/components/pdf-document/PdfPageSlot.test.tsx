// @vitest-environment jsdom
// reading-surface.md "The pages", accessibility.md "The accessible tree": a page held near view is the page itself; a
// page far from view is a named, empty region the size of the page, and what was waiting to draw it is let go.
import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PageInfo } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { withinStore } from '@/lib/pdf-document/useWithin';
import type { PdfPageProps } from './PdfPage';
import { PdfPageSlot } from './PdfPageSlot';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('./PdfPage', () => ({
  PdfHeldPage: ({ index }: { index: number }) => <div data-testid={`held-${index}`} />,
}));

const PAGE: PageInfo = { name: 'p:4', width: 612, height: 792, rotation: 0, label: 'iv' };

describe('PdfPageSlot', () => {
  it('is a named region far from view, the page itself once held, and lets its drawing go as it leaves', () => {
    const holding = withinStore();
    const forget = vi.fn();
    const register = vi.fn();
    const props = {
      index: 3,
      count: 9,
      page: PAGE,
      cssPerPoint: 2,
      left: 10,
      top: 20,
      turns: 1,
      register,
      holding,
      near: holding,
      drawer: { forget },
    } as unknown as PdfPageProps;
    render(<PdfPageSlot {...props} />);

    const region = screen.getByRole('region', { name: 'Page 4 of 9 (iv)' });
    expect(region.dataset.pdfPage).toBe('4');
    expect(region.dataset.pdfPageDrawn).toBe('false');
    // Turned a quarter, it stands on its side.
    expect(region.style.width).toBe('1584px');
    expect(region.style.height).toBe('1224px');
    expect(register).toHaveBeenCalledWith(3, region);
    expect(forget).not.toHaveBeenCalled();

    act(() => holding.set(3, true));
    expect(screen.getByTestId('held-3')).toBeTruthy();
    expect(screen.queryByRole('region')).toBeNull();

    act(() => holding.set(3, false));
    expect(screen.getByRole('region', { name: 'Page 4 of 9 (iv)' })).toBeTruthy();
    expect(forget).toHaveBeenCalledWith(3);
    expect(debugLog).toHaveBeenCalledWith('[pdf] page-let-go page=4');
  });
});
