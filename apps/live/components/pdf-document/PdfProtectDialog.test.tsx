// @vitest-environment jsdom
// docs/specs/035-pdf-documents/redaction-and-protection.md "The dialog", "Passwords": two ticks, each showing its
// password, Confirm and strength meter; the permissions under the second; what is encrypted once either is on; Protect
// dimmed until every password shown is typed and confirmed; a mismatch, a repeat and a password too long said under
// their fields; Change opening on the file's protection; Remove's question starting on Cancel.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PDF_PASSWORD_MAX_BYTES, type PdfProtectionRead } from '@livedoc/pdf-documents';
import { PROTECT_COPY, REMOVE_PROTECTION_COPY } from '@/lib/pdf-document/pdf-protect';
import type { PdfProtecting } from '@/lib/pdf-document/usePdfProtect';
import { PdfProtectDialog } from './PdfProtectDialog';
import { PdfProtectDialogs } from './PdfProtectDialogs';

afterEach(cleanup);

const PLAIN: PdfProtectionRead = { protected: false };

function shown(read: PdfProtectionRead = PLAIN) {
  const onProtect = vi.fn();
  render(<PdfProtectDialog read={read} busy={false} onProtect={onProtect} onCancel={vi.fn()} />);
  return onProtect;
}

const type = (label: string, value: string, at = 0) =>
  fireEvent.change(screen.getAllByLabelText(label)[at]!, { target: { value } });
const protectButton = () =>
  screen.getByRole<HTMLButtonElement>('button', { name: PROTECT_COPY.protect });

describe('PdfProtectDialog', () => {
  it('starts with both ticks off on a plain file, Protect dimmed', () => {
    shown();
    expect(
      screen.getByRole<HTMLInputElement>('checkbox', { name: PROTECT_COPY.openTick }).checked,
    ).toBe(false);
    expect(screen.queryByLabelText(PROTECT_COPY.openPassword)).toBeNull();
    expect(screen.queryByText(PROTECT_COPY.encrypts)).toBeNull();
    expect(protectButton().disabled).toBe(true);
  });

  it('protects with an open password once typed and confirmed, saying the cost of forgetting it', () => {
    const onProtect = shown();
    fireEvent.click(screen.getByRole('checkbox', { name: PROTECT_COPY.openTick }));
    expect(screen.getByText(PROTECT_COPY.forget)).toBeTruthy();
    expect(screen.getByText(PROTECT_COPY.purge)).toBeTruthy();
    type(PROTECT_COPY.openPassword, 'Abcdefgh12!?xyz');
    expect(screen.getByText('Strength: Strong')).toBeTruthy();
    expect(protectButton().disabled).toBe(true);
    type(PROTECT_COPY.confirm, 'Abcdefgh12!?xy');
    expect(screen.getByRole('alert').textContent).toBe("The passwords don't match.");
    type(PROTECT_COPY.confirm, 'Abcdefgh12!?xyz');
    fireEvent.click(protectButton());
    expect(onProtect).toHaveBeenCalledWith({
      open: 'Abcdefgh12!?xyz',
      permissions: null,
      choices: { printing: 'allowed', changes: 'any', copying: true },
      encrypts: 'everything',
    });
  });

  it('limits what can be done with a permissions password apart from the open one', () => {
    const onProtect = shown();
    fireEvent.click(screen.getByRole('checkbox', { name: PROTECT_COPY.openTick }));
    fireEvent.click(screen.getByRole('checkbox', { name: PROTECT_COPY.limitTick }));
    expect(screen.getByText(PROTECT_COPY.request)).toBeTruthy();
    type(PROTECT_COPY.openPassword, 'same');
    type(PROTECT_COPY.confirm, 'same', 0);
    type(PROTECT_COPY.permissionsPassword, 'same');
    type(PROTECT_COPY.confirm, 'same', 1);
    expect(screen.getByRole('alert').textContent).toBe('Use a different password for permissions.');
    type(PROTECT_COPY.permissionsPassword, 'other');
    type(PROTECT_COPY.confirm, 'other', 1);
    fireEvent.change(screen.getByLabelText(PROTECT_COPY.printing), { target: { value: 'low' } });
    fireEvent.change(screen.getByLabelText(PROTECT_COPY.changes), { target: { value: 'filling' } });
    fireEvent.change(screen.getByLabelText(PROTECT_COPY.copying), { target: { value: 'none' } });
    fireEvent.click(screen.getByRole('radio', { name: /^Everything but the metadata/ }));
    fireEvent.click(protectButton());
    expect(onProtect).toHaveBeenCalledWith({
      open: 'same',
      permissions: 'other',
      choices: { printing: 'low', changes: 'filling', copying: false },
      encrypts: 'not-metadata',
    });
  });

  it('says a password longer than the standard allows', () => {
    shown();
    fireEvent.click(screen.getByRole('checkbox', { name: PROTECT_COPY.openTick }));
    type(PROTECT_COPY.openPassword, 'a'.repeat(PDF_PASSWORD_MAX_BYTES + 1));
    expect(screen.getByRole('alert').textContent).toBe('This password is too long.');
  });

  it('opens Change on the file’s protection, every password asked again, saved by Save', () => {
    shown({
      protected: true,
      open: true,
      limits: true,
      choices: { printing: 'none', changes: 'marks', copying: false },
      encrypts: 'not-metadata',
      mayChange: true,
    });
    expect(
      screen.getByRole<HTMLInputElement>('checkbox', { name: PROTECT_COPY.openTick }).checked,
    ).toBe(true);
    expect(screen.getByLabelText<HTMLSelectElement>(PROTECT_COPY.printing).value).toBe('none');
    expect(screen.getByLabelText<HTMLSelectElement>(PROTECT_COPY.changes).value).toBe('marks');
    expect(screen.getByLabelText<HTMLInputElement>(PROTECT_COPY.openPassword).value).toBe('');
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: PROTECT_COPY.save }).disabled,
    ).toBe(true);
  });
});

describe('PdfProtectDialogs', () => {
  it('asks before removing protection, starting on Cancel', () => {
    const protecting: PdfProtecting = {
      phase: 'removing',
      intent: 'remove',
      read: {
        protected: true,
        open: true,
        limits: false,
        choices: { printing: 'allowed', changes: 'any', copying: true },
        encrypts: 'everything',
        mayChange: true,
      },
      invalidating: null,
      editAnyway: vi.fn(),
      keepSigned: vi.fn(),
      lifted: vi.fn(),
      protect: vi.fn(),
      remove: vi.fn(),
      cancel: vi.fn(),
    };
    render(<PdfProtectDialogs protecting={protecting} liftLimits={vi.fn()} />);
    expect(screen.getByText(REMOVE_PROTECTION_COPY.question)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: REMOVE_PROTECTION_COPY.remove }));
    expect(protecting.remove).toHaveBeenCalled();
  });

  it('asks the permissions password first, going on once it lifts the limits', async () => {
    const protecting = {
      phase: 'permissions',
      intent: 'set',
      read: null,
      invalidating: null,
      editAnyway: vi.fn(),
      keepSigned: vi.fn(),
      lifted: vi.fn(),
      protect: vi.fn(),
      remove: vi.fn(),
      cancel: vi.fn(),
    } satisfies PdfProtecting;
    render(<PdfProtectDialogs protecting={protecting} liftLimits={async () => true} />);
    fireEvent.change(screen.getByLabelText('Permissions password', { selector: 'input' }), {
      target: { value: 'owner' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enter' }));
    await vi.waitFor(() => expect(protecting.lifted).toHaveBeenCalled());
    expect(protecting.cancel).not.toHaveBeenCalled();
  });
});
