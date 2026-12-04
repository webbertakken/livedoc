// @vitest-environment jsdom
// docs/specs/035-pdf-documents/signing.md "Certificate signatures" and "Errors": Certificate signature opens the
// dialog where signing is offered; Continue reads the file with its password and empties it; a refusal is said in
// words; Sign signs the bake with what was given and closes, counted; a refusal keeps the dialog and what was given;
// Back and closing drop the certificate read.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PDF_CERTIFICATE_FILE_MAX_BYTES, type SignerCertificate } from '@livedoc/pdf-documents';
import { readCertificateFile, signWithCertificate } from '@livedoc/pdf-documents/signing';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { CHOOSE_CERTIFICATE_FILE, SIGN_REFUSED_COPY } from './certificate-signing-copy';
import { signStoredFile, type PdfSigningDeps } from './pdf-certificate-sign';
import { SIGN_CERTIFICATE_SIGNATURE } from './pdf-menus';
import { usePdfCertificateSigning } from './usePdfCertificateSigning';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@livedoc/pdf-documents/signing', () => ({
  readCertificateFile: vi.fn(),
  signWithCertificate: vi.fn(),
}));
vi.mock('./pdf-certificate-sign', () => ({ signStoredFile: vi.fn() }));

const DEPS = { tabId: 't1' } as unknown as PdfSigningDeps;
const ADA: SignerCertificate = {
  name: 'Ada Lovelace',
  organisation: 'Analytical Engines',
  issuer: 'Analytical Engines CA',
  validFrom: Date.UTC(2026, 0, 1),
  validTo: Date.UTC(2076, 0, 1),
  serial: '1000',
};
const SIGNER = { sign: 'the key' };
const file = (size = 3) => new File([new Uint8Array(size)], 'ada.p12');

function signing(deps: PdfSigningDeps | null = DEPS) {
  return renderHook(({ given }) => usePdfCertificateSigning({ deps: given }), {
    initialProps: { given: deps },
  });
}

type Hook = ReturnType<typeof signing>['result'];

async function readAda(result: Hook) {
  vi.mocked(readCertificateFile).mockResolvedValue({
    ok: true,
    certificate: ADA,
    signer: SIGNER as never,
  });
  act(() => result.current.actions[SIGN_CERTIFICATE_SIGNATURE]!.run());
  act(() => result.current.signing.choose(file()));
  act(() => result.current.signing.setPassword('livedoc'));
  await act(async () => result.current.signing.proceed());
}

beforeEach(() => vi.clearAllMocks());

describe('usePdfCertificateSigning', () => {
  it('offers Certificate signature only where signing is offered', () => {
    expect(Object.keys(signing().result.current.actions)).toEqual([SIGN_CERTIFICATE_SIGNATURE]);
    expect(signing(null).result.current.actions).toEqual({});
  });

  it('opens on the certificate step, counted', () => {
    const { result } = signing();
    act(() => result.current.actions[SIGN_CERTIFICATE_SIGNATURE]!.run());
    expect(result.current.signing).toMatchObject({ step: 'certificate', fileName: null });
    expect(track).toHaveBeenCalledWith('UI', 'Opened', 'PdfDocumentCertificateSignatureDialog');
  });

  it('reads the file with its password, empties the password and names the certificate', async () => {
    const { result } = signing();
    await readAda(result);
    expect(readCertificateFile).toHaveBeenCalledWith(
      expect.any(Uint8Array),
      'livedoc',
      expect.any(Date),
    );
    expect(result.current.signing).toMatchObject({
      step: 'details',
      busy: false,
      password: '',
      certificate: ADA,
      problem: null,
    });
    expect(result.current.signing.now).toBeInstanceOf(Date);
  });

  it('continues only with a file chosen', async () => {
    const { result } = signing();
    act(() => result.current.actions[SIGN_CERTIFICATE_SIGNATURE]!.run());
    await act(async () => result.current.signing.proceed());
    expect(readCertificateFile).not.toHaveBeenCalled();
  });

  it('says a refused file in words, logs its reason, and stays on the certificate step', async () => {
    vi.mocked(readCertificateFile).mockResolvedValue({ ok: false, reason: 'wrong_password' });
    const { result } = signing();
    act(() => result.current.actions[SIGN_CERTIFICATE_SIGNATURE]!.run());
    act(() => result.current.signing.choose(file()));
    act(() => result.current.signing.setPassword('wrong'));
    await act(async () => result.current.signing.proceed());
    expect(result.current.signing).toMatchObject({
      step: 'certificate',
      password: '',
      problem: "That password didn't open this certificate file.",
    });
    expect(debugLog).toHaveBeenCalledWith('[pdf] sign-refused reason=wrong_password');
    // Choosing again clears what was said.
    act(() => result.current.signing.choose(file()));
    expect(result.current.signing.problem).toBeNull();
  });

  it('refuses a file larger than a certificate file without reading it', async () => {
    const { result } = signing();
    act(() => result.current.actions[SIGN_CERTIFICATE_SIGNATURE]!.run());
    act(() => result.current.signing.choose(file(PDF_CERTIFICATE_FILE_MAX_BYTES + 1)));
    await act(async () => result.current.signing.proceed());
    expect(readCertificateFile).not.toHaveBeenCalled();
    expect(result.current.signing.problem).toBe(CHOOSE_CERTIFICATE_FILE);
  });

  it('says a file that could not be read at all as a failed signing', async () => {
    vi.mocked(readCertificateFile).mockRejectedValue(new TypeError('no'));
    const { result } = signing();
    act(() => result.current.actions[SIGN_CERTIFICATE_SIGNATURE]!.run());
    act(() => result.current.signing.choose(file()));
    await act(async () => result.current.signing.proceed());
    expect(result.current.signing.problem).toBe(SIGN_REFUSED_COPY.failed);
    expect(debugLog).toHaveBeenCalledWith('[pdf] sign-refused reason=failed', 'TypeError');
  });

  it('signs the bake with the key and the details given, then closes, counted', async () => {
    vi.mocked(signStoredFile).mockImplementation(async (_deps, sign) => {
      await sign(new Uint8Array([1]));
      return 'signed';
    });
    vi.mocked(signWithCertificate).mockResolvedValue({ ok: true, bytes: new Uint8Array([2]) });
    const { result } = signing();
    await readAda(result);
    act(() => result.current.signing.setDetail('reason', 'I approve'));
    act(() => result.current.signing.setDetail('place', 'London'));
    await act(async () => result.current.signing.sign());
    expect(signStoredFile).toHaveBeenCalledWith(DEPS, expect.any(Function));
    expect(signWithCertificate).toHaveBeenCalledWith(new Uint8Array([1]), SIGNER, {
      reason: 'I approve',
      place: 'London',
      contact: '',
      now: expect.any(Date),
    });
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'CertificateSignature.BB');
    expect(result.current.signing).toMatchObject({
      step: null,
      busy: false,
      certificate: null,
      details: { reason: '', place: '', contact: '' },
    });
  });

  it.each([
    'damaged',
    'changed',
    'not_an_addition',
    'not_the_bake',
    'not_a_signature',
    'cannot_check_size',
    'cannot_check_protected',
    'cannot_check_calculated',
    'failed',
  ] as const)(
    'says a signing that ended %s in the dialog, keeping what was given',
    async (outcome) => {
      vi.mocked(signStoredFile).mockResolvedValue(outcome);
      const { result } = signing();
      await readAda(result);
      act(() => result.current.signing.setDetail('contact', 'ada@example.com'));
      await act(async () => result.current.signing.sign());
      expect(result.current.signing).toMatchObject({
        step: 'details',
        busy: false,
        certificate: ADA,
        details: { contact: 'ada@example.com' },
        problem: SIGN_REFUSED_COPY[outcome],
      });
      expect(track).not.toHaveBeenCalledWith('Pdf', 'Added', 'CertificateSignature.BB');
    },
  );

  it('says a signing that threw as failed', async () => {
    vi.mocked(signStoredFile).mockRejectedValue(new Error('gone'));
    const { result } = signing();
    await readAda(result);
    await act(async () => result.current.signing.sign());
    expect(result.current.signing.problem).toBe(SIGN_REFUSED_COPY.failed);
    expect(debugLog).toHaveBeenCalledWith('[pdf] sign-refused reason=failed', 'Error');
  });

  it('signs once at a time, and nothing changes or closes meanwhile', async () => {
    let finish: (outcome: 'signed') => void = () => {};
    vi.mocked(signStoredFile).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { result } = signing();
    await readAda(result);
    act(() => result.current.signing.sign());
    expect(result.current.signing.busy).toBe(true);
    act(() => result.current.signing.sign());
    act(() => result.current.signing.setDetail('reason', 'late'));
    act(() => result.current.signing.setPassword('late'));
    act(() => result.current.signing.choose(file()));
    act(() => result.current.signing.back());
    act(() => result.current.signing.cancel());
    expect(result.current.signing).toMatchObject({ step: 'details', details: { reason: '' } });
    expect(signStoredFile).toHaveBeenCalledTimes(1);
    await act(async () => finish('signed'));
    expect(result.current.signing.step).toBeNull();
  });

  it('goes Back to choose another file, the certificate read dropped', async () => {
    const { result } = signing();
    await readAda(result);
    act(() => result.current.signing.back());
    expect(result.current.signing).toMatchObject({
      step: 'certificate',
      fileName: null,
      certificate: null,
    });
    await act(async () => result.current.signing.sign());
    expect(signStoredFile).not.toHaveBeenCalled();
  });

  it('closes on Cancel, and when signing is withdrawn, dropping what it held', async () => {
    const { result, rerender } = signing();
    await readAda(result);
    act(() => result.current.signing.cancel());
    expect(result.current.signing).toMatchObject({ step: null, certificate: null, fileName: null });
    await readAda(result);
    rerender({ given: null });
    expect(result.current.signing).toMatchObject({ step: null, certificate: null });
  });
});
