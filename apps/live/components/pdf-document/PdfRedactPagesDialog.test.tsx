// @vitest-environment jsdom
// docs/specs/035-pdf-documents/redaction-and-protection.md "A redaction mark": Mark pages' dialog, "Mark pages for
// redaction", the pages as Print asks them starting at Current page, and Mark, which waits while it marks.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PdfRedactPagesDialog } from './PdfRedactPagesDialog';

afterEach(cleanup);

function asking({ open = true, busy = false } = {}) {
  const mark = vi.fn();
  const cancel = vi.fn();
  render(
    <PdfRedactPagesDialog
      redacting={{ asking: open, busy, mark, cancel }}
      count={5}
      current={2}
      labels={[null, null, null, null, null]}
    />,
  );
  return { mark, cancel };
}

describe('PdfRedactPagesDialog', () => {
  it('is nothing while closed', () => {
    asking({ open: false });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('starts at Current page and marks it', () => {
    const { mark } = asking();
    expect(screen.getByRole('dialog', { name: 'Mark pages for redaction' })).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Current page' }).checked).toBe(
      true,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Mark' }));
    expect(mark).toHaveBeenCalledWith([2]);
  });

  it('marks every page for All, and a range typed', () => {
    const { mark } = asking();
    fireEvent.click(screen.getByRole('radio', { name: 'All' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mark' }));
    expect(mark).toHaveBeenLastCalledWith(null);
    fireEvent.focus(screen.getByRole('textbox', { name: 'Pages to mark' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Pages to mark' }), {
      target: { value: '1-2, 5' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Mark' }));
    expect(mark).toHaveBeenLastCalledWith([0, 1, 4]);
  });

  it('says a range that is none under its field, and marks nothing', () => {
    const { mark } = asking();
    fireEvent.focus(screen.getByRole('textbox', { name: 'Pages to mark' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Pages to mark' }), {
      target: { value: '9' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Mark' }));
    expect(screen.getByRole('alert').textContent).toBe('Pages like 1-3, 8, from 1 to 5.');
    expect(mark).not.toHaveBeenCalled();
  });

  it('waits while it marks', () => {
    asking({ busy: true });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Marking…' }).disabled).toBe(true);
  });
});
