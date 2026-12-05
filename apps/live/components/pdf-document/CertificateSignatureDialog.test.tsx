// @vitest-environment jsdom
// docs/specs/035-pdf-documents/signing.md "Certificate signatures": "Sign with a certificate" in two steps; first the
// certificate file and its password, Continue once a file is chosen; then whom it names, Reason, Place and Contact
// details held to their limit, this computer's time, Sign and Back; while it signs nothing can be changed; a
// refusal is said as an alert. "Visible or not": Show it on a page, ticked as handed; Lock the fields after signing only
// where the file has fields; the dialog steps aside while the place is chosen. What it covers, line by line; Its
// graphic, offered while Show it on a page is ticked: None, each kept signature by its picture, Choose a picture….
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PDF_SIGNATURE_FIELD_MAX_CHARS, type CustomStampRecord } from '@livedoc/pdf-documents';
import {
  GRAPHIC_REFUSED_COPY,
  VERIFICATION_MISSING_SIGNED,
} from '@/lib/pdf-document/certificate-signing-copy';
import type { CertificateSigning } from '@/lib/pdf-document/certificate-signing-dialog';
import { CertificateSignatureDialog, SIGNING_COPY } from './CertificateSignatureDialog';

afterEach(cleanup);

const graphicDefaults = (): CertificateSigning['graphic'] => ({
  choice: { kind: 'none' },
  kept: [],
  pictures: new Map(),
  problem: null,
  choose: vi.fn(),
  pick: vi.fn(),
});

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
    certify: null,
    certifiable: false,
    setCertify: vi.fn(),
    timeStampAuthority: null,
    timeStamp: true,
    setTimeStamp: vi.fn(),
    verification: false,
    setVerification: vi.fn(),
    notice: null,
    unanswered: false,
    signWithout: vi.fn(),
    placing: false,
    cover: null,
    graphic: graphicDefaults(),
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

  // signing.md "Certified files": Certify, Don't certify at first, offered where an Editor signs an unsigned file.
  it('offers Certify only where the file may be certified, each choice handed on', () => {
    shown({ step: 'details' });
    expect(screen.queryByRole('combobox', { name: 'Certify' })).toBeNull();
    cleanup();
    const signing = shown({ step: 'details', certifiable: true });
    const certify = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Certify' });
    expect(certify.value).toBe('none');
    expect([...certify.options].map((option) => option.textContent)).toEqual([
      'Don’t certify',
      'No changes allowed',
      'Filling in and signing allowed',
      'Filling in, signing and marks allowed',
    ]);
    fireEvent.change(certify, { target: { value: 'fields' } });
    expect(signing.setCertify).toHaveBeenCalledWith('fields');
    fireEvent.change(certify, { target: { value: 'none' } });
    expect(signing.setCertify).toHaveBeenLastCalledWith(null);
  });

  it('steps aside while the place is chosen', () => {
    shown({ step: 'details', placing: true });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  describe('what it covers, and the graphic', () => {
    const DETAILS = { step: 'details', certificate: null } as const;
    const SIGNATURE = {
      id: 's1',
      signing: 'signature',
      name: 'Signature',
      picture: { key: 'k'.repeat(64), type: 'png', width: 9, height: 3 },
    } as unknown as CustomStampRecord;

    it('lists what the signature will cover', () => {
      shown({
        ...DETAILS,
        cover: {
          pages: 2,
          marks: 1,
          fieldValues: 0,
          comments: 0,
          removals: 0,
          turns: 0,
          names: ['Ada Lovelace'],
        },
      });
      const list = screen.getByRole('list', { name: 'What it covers' });
      expect([...list.querySelectorAll('li')].map((item) => item.textContent)).toEqual([
        'All 2 pages, as they show now.',
        'Written in as it is signed: 1 mark.',
        'By Ada Lovelace.',
      ]);
    });

    it('offers None, each kept signature by its picture, and a picture, while shown on a page', () => {
      const signing = shown({
        ...DETAILS,
        graphic: {
          ...graphicDefaults(),
          kept: [SIGNATURE],
          pictures: new Map([[SIGNATURE.picture.key, 'blob:signature']]),
        },
      });
      const group = screen.getByRole('radiogroup', { name: 'Graphic' });
      expect(screen.getByRole<HTMLInputElement>('radio', { name: 'None' }).checked).toBe(true);
      const kept = screen.getByRole<HTMLInputElement>('radio', { name: 'Signature' });
      expect(group.querySelector('img')?.getAttribute('src')).toBe('blob:signature');
      fireEvent.click(kept);
      expect(signing.graphic.choose).toHaveBeenCalledWith({ kind: 'kept', id: 's1' });
      const file = new File([new Uint8Array(1)], 'me.png');
      fireEvent.change(screen.getByLabelText('Choose a picture…'), { target: { files: [file] } });
      expect(signing.graphic.pick).toHaveBeenCalledWith(file);
      cleanup();
      shown({ ...DETAILS, visible: false });
      expect(screen.queryByRole('radiogroup', { name: 'Graphic' })).toBeNull();
    });

    it('shows a picture chosen as checked, and says a refused one by the group', () => {
      shown({
        ...DETAILS,
        graphic: {
          ...graphicDefaults(),
          choice: { kind: 'picture', name: 'me.png', type: 'png', bytes: new Uint8Array(8) },
          problem: GRAPHIC_REFUSED_COPY,
        },
      });
      expect(screen.getByRole<HTMLInputElement>('radio', { name: 'me.png' }).checked).toBe(true);
      const problem = screen.getByText(GRAPHIC_REFUSED_COPY);
      expect(
        screen.getByRole('radiogroup', { name: 'Graphic' }).getAttribute('aria-describedby'),
      ).toBe(problem.id);
    });
  });

  // signing.md "A trusted time stamp": offered where the host names an authority, ticked as handed; the time line says
  // whose time it is; an authority that did not answer offers Sign without it.
  describe('a trusted time stamp', () => {
    const DETAILS = { step: 'details', now: new Date(2026, 11, 4, 17, 20) } as const;

    it('is not offered where no authority is named', () => {
      shown(DETAILS);
      expect(screen.queryByRole('checkbox', { name: /trusted time stamp/ })).toBeNull();
      expect(screen.getByText('Time from this computer: 4 December 2026, 17:20')).toBeTruthy();
    });

    it('is offered by the authority’s name, and the time line says whose time it is', () => {
      const signing = shown({ ...DETAILS, timeStampAuthority: 'DigiCert' });
      const tick = screen.getByRole<HTMLInputElement>('checkbox', {
        name: 'Add a trusted time stamp from DigiCert',
      });
      expect(tick.checked).toBe(true);
      expect(screen.getByText('Time from DigiCert’s time stamp, added as you sign')).toBeTruthy();
      fireEvent.click(tick);
      expect(signing.setTimeStamp).toHaveBeenCalledWith(false);
      cleanup();
      shown({ ...DETAILS, timeStampAuthority: 'DigiCert', timeStamp: false });
      expect(screen.getByText('Time from this computer: 4 December 2026, 17:20')).toBeTruthy();
    });

    it('offers Sign without it once the authority did not answer', () => {
      const signing = shown({ ...DETAILS, timeStampAuthority: 'DigiCert', unanswered: true });
      fireEvent.click(button('Sign without it'));
      expect(signing.signWithout).toHaveBeenCalled();
      cleanup();
      shown({ ...DETAILS, timeStampAuthority: 'DigiCert' });
      expect(screen.queryByRole('button', { name: 'Sign without it' })).toBeNull();
    });
  });

  // signing.md "Verification information when signing": Add verification information, unticked, offered while the
  // time stamp is ticked; signed with none come, the dialog says so, with Done.
  describe('verification information', () => {
    const DETAILS = { step: 'details', timeStampAuthority: 'DigiCert' } as const;
    const tick = () =>
      screen.queryByRole<HTMLInputElement>('checkbox', { name: 'Add verification information' });

    it('is offered unticked while the time stamp is ticked, and not without it', () => {
      const signing = shown(DETAILS);
      expect(tick()?.checked).toBe(false);
      fireEvent.click(tick()!);
      expect(signing.setVerification).toHaveBeenCalledWith(true);
      cleanup();
      shown({ ...DETAILS, timeStamp: false });
      expect(tick()).toBeNull();
      cleanup();
      shown({ step: 'details' });
      expect(tick()).toBeNull();
    });

    it('says none was added once signed, with Done', () => {
      const notice = VERIFICATION_MISSING_SIGNED;
      const signing = shown({ step: 'signed', notice });
      expect(screen.getByRole('status').textContent).toBe(notice);
      expect(screen.queryByRole('button', { name: 'Sign' })).toBeNull();
      fireEvent.click(button('Done'));
      expect(signing.cancel).toHaveBeenCalled();
    });
  });
});
