// @vitest-environment jsdom
// docs/specs/035-pdf-documents/signing.md "Certificate signatures": "Sign with a certificate" in two steps; first the
// certificate file and its password, Continue once a file is chosen; then whom it names, Reason, Place and Contact
// details held to their limit, this computer's time, Sign and Back; while it signs nothing can be changed; a
// refusal is said as an alert. "Visible or not": Show it on a page, ticked as handed; Lock the fields after signing only
// where the file has fields; the dialog steps aside while the place is chosen.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PDF_SIGNATURE_FIELD_MAX_CHARS } from '@livedoc/pdf-documents';
import type { CertificateSigning } from '@/lib/pdf-document/usePdfCertificateSigning';
import { CertificateSignatureDialog, SIGNING_COPY } from './CertificateSignatureDialog';

afterEach(cleanup);

function shown(given: Partial<CertificateSigning> = {}) {
  const signing: CertificateSigning = {
    step: 'certificate',
    busy: false,
    fileName: null,
    password: '',
    certificate: null,
    details: { reason: '', place: '', contact: '' },
    now: null,
    problem: null,
    visible: true,
    lock: false,
    lockable: false,
    placing: false,
    setVisible: vi.fn(),
    setLock: vi.fn(),
    choosePlace: vi.fn(),
    letPlaceGo: vi.fn(),
    choose: vi.fn(),
    setPassword: vi.fn(),
    setDetail: vi.fn(),
    proceed: vi.fn(),
    sign: vi.fn(),
    back: vi.fn(),
    cancel: vi.fn(),
    ...given,
  };
  render(<CertificateSignatureDialog signing={signing} />);
  return signing;
}

const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });

describe('CertificateSignatureDialog', () => {
  it('is not drawn while closed', () => {
    shown({ step: null });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('asks for the certificate file and its password, continuing once a file is chosen', () => {
    const signing = shown();
    expect(screen.getByRole('dialog', { name: 'Sign with a certificate' })).toBeTruthy();
    expect(screen.getByText('No file chosen')).toBeTruthy();
    expect(button('Continue').disabled).toBe(true);
    const input = screen.getByLabelText<HTMLInputElement>('Certificate file');
    expect(input.getAttribute('accept')).toBe('.p12,.pfx,application/x-pkcs12');
    const chosen = new File([new Uint8Array(1)], 'ada.p12');
    fireEvent.change(input, { target: { files: [chosen] } });
    expect(signing.choose).toHaveBeenCalledWith(chosen);
    const password = screen.getByLabelText<HTMLInputElement>('Password');
    expect(password.type).toBe('password');
    fireEvent.change(password, { target: { value: 'livedoc' } });
    expect(signing.setPassword).toHaveBeenCalledWith('livedoc');
  });

  it('continues with a file chosen, and says a refusal as an alert', () => {
    const signing = shown({ fileName: 'ada.p12', problem: 'Choose a .p12 or .pfx file.' });
    expect(screen.getByText('ada.p12')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe('Choose a .p12 or .pfx file.');
    fireEvent.click(button('Continue'));
    expect(signing.proceed).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
  });

  it('names the certificate, takes the details to their limit, says the time and signs', () => {
    const signing = shown({
      step: 'details',
      certificate: {
        name: 'Ada Lovelace',
        organisation: 'Analytical Engines',
        issuer: 'Analytical Engines CA',
        validFrom: new Date(2026, 0, 1, 12).getTime(),
        validTo: new Date(2036, 0, 1, 12).getTime(),
        serial: '1000',
      },
      now: new Date(2026, 11, 4, 17, 20),
    });
    expect(
      screen.getByText('Ada Lovelace, issued by Analytical Engines CA, expires 1 January 2036'),
    ).toBeTruthy();
    expect(screen.getByText('Time from this computer: 4 December 2026, 17:20')).toBeTruthy();
    for (const [label, detail] of [
      ['Reason', 'reason'],
      ['Place', 'place'],
      ['Contact details', 'contact'],
    ] as const) {
      const field = screen.getByLabelText<HTMLInputElement>(label);
      expect(field.maxLength).toBe(PDF_SIGNATURE_FIELD_MAX_CHARS);
      fireEvent.change(field, { target: { value: 'given' } });
      expect(signing.setDetail).toHaveBeenLastCalledWith(detail, 'given');
    }
    fireEvent.click(button('Sign'));
    expect(signing.sign).toHaveBeenCalled();
    fireEvent.click(button('Back'));
    expect(signing.back).toHaveBeenCalled();
    fireEvent.click(button('Cancel'));
    expect(signing.cancel).toHaveBeenCalled();
  });

  it('changes nothing while it signs', () => {
    shown({ step: 'details', busy: true });
    expect(button(SIGNING_COPY).disabled).toBe(true);
    expect(button('Back').disabled).toBe(true);
    expect(screen.getByLabelText<HTMLInputElement>('Reason').closest('fieldset')?.disabled).toBe(
      true,
    );
  });

  it('offers Show it on a page, and Lock the fields after signing only where the file has fields', () => {
    const signing = shown({ step: 'details' });
    const visible = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Show it on a page' });
    expect(visible.checked).toBe(true);
    fireEvent.click(visible);
    expect(signing.setVisible).toHaveBeenCalledWith(false);
    expect(screen.queryByRole('checkbox', { name: 'Lock the fields after signing' })).toBeNull();
    cleanup();
    const lockable = shown({ step: 'details', lockable: true });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Lock the fields after signing' }));
    expect(lockable.setLock).toHaveBeenCalledWith(true);
  });

  it('steps aside while the place is chosen', () => {
    shown({ step: 'details', placing: true });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
