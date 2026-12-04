// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "Flattening": asked first, titled by what is flattened; pages as Print
// asks them, "Only what prints" off; Flatten hands both over, and waits while it flattens.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FlattenTarget } from '@livedoc/pdf-documents';
import { FLATTEN_WARNING } from '@/lib/pdf-document/pdf-flatten';
import { PdfFlattenDialog } from './PdfFlattenDialog';

afterEach(cleanup);

function asking(target: FlattenTarget | null, busy = false) {
  const flatten = vi.fn();
  const cancel = vi.fn();
  render(
    <PdfFlattenDialog
      flattening={{ asking: target, busy, flatten, cancel }}
      count={5}
      current={2}
    />,
  );
  return { flatten, cancel };
}

describe('PdfFlattenDialog', () => {
  it('is titled by what is flattened, says what follows, and flattens every page by default', () => {
    const { flatten } = asking('both');
    expect(screen.getByRole('dialog', { name: 'Flatten marks and fields' })).toBeTruthy();
    expect(screen.getByText(FLATTEN_WARNING)).toBeTruthy();
    expect(
      screen.getByRole<HTMLInputElement>('checkbox', { name: 'Only what prints' }).checked,
    ).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Flatten' }));
    expect(flatten).toHaveBeenCalledWith({ onlyPrinting: false });
  });

  it('hands over the current page, or a range, and only what prints', () => {
    const { flatten } = asking('marks');
    fireEvent.click(screen.getByRole('radio', { name: 'Current page' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Only what prints' }));
    fireEvent.click(screen.getByRole('button', { name: 'Flatten' }));
    expect(flatten).toHaveBeenLastCalledWith({ pages: [2], onlyPrinting: true });
    const range = screen.getByRole('textbox', { name: 'Pages to flatten' });
    fireEvent.focus(range);
    fireEvent.change(range, {
      target: { value: '1-2, 5' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Flatten' }));
    expect(flatten).toHaveBeenLastCalledWith({ pages: [0, 1, 4], onlyPrinting: true });
  });

  it('flattens nothing for a range that is none, and says what one looks like', () => {
    const { flatten } = asking('fields');
    const range = screen.getByRole('textbox', { name: 'Pages to flatten' });
    fireEvent.focus(range);
    fireEvent.change(range, {
      target: { value: '9' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Flatten' }));
    expect(flatten).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe('Pages like 1-3, 8, from 1 to 5.');
  });

  it('waits while it flattens, and is closed when nothing is asked', () => {
    asking('fields', true);
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Flattening…' });
    expect(button.disabled).toBe(true);
    cleanup();
    asking(null);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
