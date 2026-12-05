// @vitest-environment jsdom
// docs/specs/035-pdf-documents/signing.md "A time stamp alone": "Add a time stamp", what it proves by the authority's
// name, what it will cover, Add time stamp ("Adding…" meanwhile, disabled), a refusal as an alert, Cancel. "Its
// dialog": Add verification information, unticked; added with none come, it says so, with Done.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VERIFICATION_MISSING_TIME_STAMPED } from '@/lib/pdf-document/certificate-signing-copy';
import type { PdfTimeStamping } from '@/lib/pdf-document/usePdfTimeStamping';
import { ADDING_COPY, TimeStampDialog } from './TimeStampDialog';

afterEach(cleanup);

function shown(given: Partial<PdfTimeStamping> = {}) {
  const stamping: PdfTimeStamping = {
    open: true,
    busy: false,
    authority: 'DigiCert',
    cover: null,
    problem: null,
    verification: false,
    setVerification: vi.fn(),
    notice: null,
    add: vi.fn(),
    cancel: vi.fn(),
    ...given,
  };
  render(<TimeStampDialog stamping={stamping} />);
  return stamping;
}

describe('TimeStampDialog', () => {
  it('is not drawn while closed', () => {
    shown({ open: false });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says what the time stamp proves and covers, and adds it', () => {
    const stamping = shown({
      cover: { pages: 1, marks: 0, fieldValues: 0, comments: 0, removals: 0, turns: 0, names: [] },
    });
    expect(screen.getByRole('dialog', { name: 'Add a time stamp' })).toBeTruthy();
    expect(
      screen.getByText(
        'A time stamp from DigiCert proves this PDF existed as it is now. It replaces the stored file, as signing does.',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('list', { name: 'What it covers' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add time stamp' }));
    expect(stamping.add).toHaveBeenCalled();
  });

  it('reads Adding… meanwhile, and says a refusal', () => {
    shown({ busy: true, problem: 'The time stamp service didn’t answer. Try again later.' });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: ADDING_COPY }).disabled).toBe(
      true,
    );
    expect(screen.getByRole('alert').textContent).toContain('Try again later.');
  });

  it('offers Add verification information, unticked', () => {
    const stamping = shown();
    const tick = screen.getByRole<HTMLInputElement>('checkbox', {
      name: 'Add verification information',
    });
    expect(tick.checked).toBe(false);
    fireEvent.click(tick);
    expect(stamping.setVerification).toHaveBeenCalledWith(true);
  });

  it('says no verification information was added, with Done', () => {
    const stamping = shown({ notice: VERIFICATION_MISSING_TIME_STAMPED });
    expect(screen.getByRole('status').textContent).toBe(VERIFICATION_MISSING_TIME_STAMPED);
    expect(screen.queryByRole('button', { name: 'Add time stamp' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(stamping.cancel).toHaveBeenCalled();
  });
});
