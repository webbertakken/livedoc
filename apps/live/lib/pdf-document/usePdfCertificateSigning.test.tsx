// @vitest-environment jsdom
// docs/specs/035-pdf-documents/signing.md "Certificate signatures" and "Errors": Certificate signature opens the
// dialog where signing is offered; Continue reads the file with its password and empties it; a refusal is said in
// words; Sign signs the bake with what was given and closes, counted; a refusal keeps the dialog and what was given;
// Back and closing drop the certificate read. "Visible or not", "Choosing the place": shown on a page (ticked at
// first), Sign first asks where and signs once the place is chosen, the appearance's lines given; Escape lets the place
// go; "Lock after signing" is passed only where the file has fields.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PDF_CERTIFICATE_FILE_MAX_BYTES,
  PdfCertifiedChanges,
  PdfLiveChanges,
  type CustomStampRecord,
  type SignerCertificate,
} from '@livedoc/pdf-documents';
import { readCertificateFile, signWithCertificate } from '@livedoc/pdf-documents/signing';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import {
  CHOOSE_CERTIFICATE_FILE,
  SIGN_REFUSED_COPY,
  VERIFICATION_MISSING_SIGNED,
} from './certificate-signing-copy';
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
vi.mock('@livedoc/pdf-documents/mark-face-files', () => ({ fetchMarkFace: vi.fn() }));
vi.mock('./pdf-time-stamp-relay', () => ({
  pdfTimeStampRelay: () => ({ url: '/api/pdf/time-stamp' }),
  pdfRevocationRelay: () => ({ url: '/api/pdf/revocation' }),
}));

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

function signing(deps: PdfSigningDeps | null = DEPS, lockable = false) {
  return renderHook(({ given }) => usePdfCertificateSigning({ deps: given, lockable }), {
    initialProps: { given: deps },
  });
}

type Hook = ReturnType<typeof signing>['result'];

/** The certificate read, signing not visible unless `visible`. */
async function readAda(result: Hook, visible = false) {
  vi.mocked(readCertificateFile).mockResolvedValue({
    ok: true,
    certificate: ADA,
    signer: SIGNER as never,
  });
  act(() => result.current.actions[SIGN_CERTIFICATE_SIGNATURE]!.run());
  act(() => result.current.signing.choose(file()));
  act(() => result.current.signing.setPassword('livedoc'));
  await act(async () => result.current.signing.proceed());
  if (!visible) act(() => result.current.signing.setVisible(false));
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

  // signing.md "Certified files": Sign with a certificate is refused before its dialog opens where no changes are
  // allowed; the surface is told why.
  it('refuses to open on a file certified for no changes, and opens where filling in and signing are allowed', () => {
    const doc = PdfLiveChanges.load();
    const told = vi.fn();
    PdfCertifiedChanges.on(doc, told);
    PdfCertifiedChanges.hold(doc, 'no-changes');
    const { result } = signing({ tabId: 't1', doc } as unknown as PdfSigningDeps);
    act(() => result.current.actions[SIGN_CERTIFICATE_SIGNATURE]!.run());
    expect(result.current.signing.step).toBeNull();
    expect(told).toHaveBeenCalledWith('no-changes');
    expect(debugLog).toHaveBeenCalledWith('[pdf] sign-refused reason=certified');
    expect(track).not.toHaveBeenCalled();
    PdfCertifiedChanges.hold(doc, 'fields');
    act(() => result.current.actions[SIGN_CERTIFICATE_SIGNATURE]!.run());
    expect(result.current.signing.step).toBe('certificate');
  });

  // signing.md "Certified files": an Editor certifies a file with no signature yet; the choice goes with the signature,
  // counted; a Participant, or a file signed already, is offered no Certify.
  it('certifies where an Editor signs a file with no signature, the choice written and counted', async () => {
    const doc = PdfLiveChanges.load();
    PdfCertifiedChanges.hold(doc, null, 0);
    vi.mocked(signStoredFile).mockImplementation(async (_deps, sign) => {
      await sign(new Uint8Array(1));
      return 'signed';
    });
    vi.mocked(signWithCertificate).mockResolvedValue({
      ok: true,
      bytes: new Uint8Array(1),
      level: 'B-B',
    } as never);
    const { result } = signing({
      tabId: 't1',
      doc,
      participant: false,
    } as unknown as PdfSigningDeps);
    await readAda(result);
    expect(result.current.signing.certifiable).toBe(true);
    expect(result.current.signing.certify).toBeNull();
    act(() => result.current.signing.setCertify('fields'));
    await act(async () => result.current.signing.sign());
    expect(vi.mocked(signWithCertificate).mock.calls[0]![2]).toMatchObject({ certify: 'fields' });
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'Certification.FillAndSign');
  });

  it('offers no Certify to a Participant, nor on a file signed already', async () => {
    const doc = PdfLiveChanges.load();
    PdfCertifiedChanges.hold(doc, null, 0);
    const participant = signing({
      tabId: 't1',
      doc,
      participant: true,
    } as unknown as PdfSigningDeps);
    expect(participant.result.current.signing.certifiable).toBe(false);
    PdfCertifiedChanges.hold(doc, null, 1);
    const editor = signing({ tabId: 't1', doc, participant: false } as unknown as PdfSigningDeps);
    expect(editor.result.current.signing.certifiable).toBe(false);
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
    vi.mocked(signWithCertificate).mockResolvedValue({
      ok: true,
      bytes: new Uint8Array([2]),
      level: 'B-B',
    });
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
      faces: expect.any(Function),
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

  describe('signing visibly', () => {
    const signedThrough = () =>
      vi.mocked(signStoredFile).mockImplementation(async (_deps, sign) => {
        await sign(new Uint8Array([1]));
        return 'signed';
      });
    const PLACE = { kind: 'box', page: 1, rect: [72, 72, 252, 126] } as const;

    it('is ticked at first; Sign asks where, the dialog aside, and signs once the place is chosen', async () => {
      signedThrough();
      vi.mocked(signWithCertificate).mockResolvedValue({
        ok: true,
        bytes: new Uint8Array([2]),
        level: 'B-B',
      });
      const { result } = signing();
      await readAda(result, true);
      expect(result.current.signing).toMatchObject({ visible: true, lock: false, placing: false });
      act(() => result.current.signing.setDetail('reason', 'I approve'));
      await act(async () => result.current.signing.sign());
      expect(signStoredFile).not.toHaveBeenCalled();
      expect(result.current.signing).toMatchObject({ step: 'details', placing: true });
      await act(async () => result.current.signing.choosePlace(PLACE, 'drag'));
      expect(debugLog).toHaveBeenCalledWith('[pdf] sign-place-chosen way=drag');
      expect(signWithCertificate).toHaveBeenCalledWith(
        new Uint8Array([1]),
        SIGNER,
        expect.objectContaining({
          visible: {
            place: PLACE,
            lines: [
              'Signed by Ada Lovelace',
              expect.stringMatching(/, \d\d:\d\d/),
              'Reason: I approve',
            ],
          },
        }),
      );
      expect(signWithCertificate).not.toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.objectContaining({ lock: true }),
      );
      expect(result.current.signing).toMatchObject({ step: null, placing: false });
    });

    it('lets the place go on Escape, the dialog back with nothing signed', async () => {
      const { result } = signing();
      await readAda(result, true);
      act(() => result.current.signing.sign());
      act(() => result.current.signing.letPlaceGo());
      expect(debugLog).toHaveBeenCalledWith('[pdf] sign-place-let-go');
      expect(result.current.signing).toMatchObject({ step: 'details', placing: false });
      act(() => result.current.signing.choosePlace(PLACE, 'press'));
      expect(signStoredFile).not.toHaveBeenCalled();
    });

    it('locks the fields only where the file has them and the tick is given', async () => {
      signedThrough();
      vi.mocked(signWithCertificate).mockResolvedValue({
        ok: true,
        bytes: new Uint8Array([2]),
        level: 'B-B',
      });
      const { result } = signing(DEPS, true);
      await readAda(result);
      expect(result.current.signing.lockable).toBe(true);
      act(() => result.current.signing.setLock(true));
      await act(async () => result.current.signing.sign());
      expect(signWithCertificate).toHaveBeenCalledWith(
        expect.anything(),
        SIGNER,
        expect.objectContaining({ lock: true }),
      );
      const unlockable = signing(DEPS, false);
      await readAda(unlockable.result);
      act(() => unlockable.result.current.signing.setLock(true));
      vi.mocked(signWithCertificate).mockClear();
      await act(async () => unlockable.result.current.signing.sign());
      expect(signWithCertificate).toHaveBeenCalledWith(
        expect.anything(),
        SIGNER,
        expect.not.objectContaining({ lock: true }),
      );
    });

    // "The visible appearance": Its graphic, handed to the signing with the place; one unread fails it.
    it('signs with the graphic chosen, and not at all where a kept one cannot be read', async () => {
      signedThrough();
      vi.mocked(signWithCertificate).mockResolvedValue({
        ok: true,
        bytes: new Uint8Array([2]),
        level: 'B-B',
      });
      const png = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
      const stamp = {
        id: 's1',
        signing: 'signature',
        picture: { key: 'k'.repeat(64), type: 'png', width: 9, height: 3 },
      } as unknown as CustomStampRecord;
      const read = vi.fn(async () => png.slice());
      const { result } = renderHook(() =>
        usePdfCertificateSigning({
          deps: DEPS,
          kept: { stamps: [stamp], pictures: new Map(), read },
        }),
      );
      await readAda(result, true);
      act(() => result.current.signing.graphic.choose({ kind: 'kept', id: 's1' }));
      act(() => result.current.signing.sign());
      await act(async () => result.current.signing.choosePlace(PLACE, 'press'));
      expect(signWithCertificate).toHaveBeenCalledWith(
        expect.anything(),
        SIGNER,
        expect.objectContaining({
          visible: expect.objectContaining({ graphic: { type: 'png', bytes: png } }),
        }),
      );
      expect(result.current.signing.graphic.choice).toEqual({ kind: 'none' });

      read.mockRejectedValue(new Error('offline'));
      vi.mocked(signStoredFile).mockClear();
      await readAda(result, true);
      act(() => result.current.signing.graphic.choose({ kind: 'kept', id: 's1' }));
      act(() => result.current.signing.sign());
      await act(async () => result.current.signing.choosePlace(PLACE, 'press'));
      expect(signStoredFile).not.toHaveBeenCalled();
      expect(result.current.signing).toMatchObject({
        step: 'details',
        problem: SIGN_REFUSED_COPY.failed,
      });
      expect(debugLog).toHaveBeenCalledWith('[pdf] sign-refused reason=failed', 'Error');
    });
  });

  // signing.md "A trusted time stamp": ticked at first where the host names an authority; the authority not answering
  // leaves Sign (asked again, at the same place) and Sign without it (this computer's time).
  describe('a trusted time stamp', () => {
    const PLACE = { kind: 'box', page: 0, rect: [72, 72, 252, 126] } as const;
    const stamped = () =>
      renderHook(() => usePdfCertificateSigning({ deps: DEPS, timeStampAuthority: 'DigiCert' }));
    const relayed = expect.objectContaining({ timeStamp: { url: '/api/pdf/time-stamp' } });
    const through = () =>
      vi.mocked(signStoredFile).mockImplementation(async (_deps, sign) => {
        const made = await sign(new Uint8Array([1]));
        return made.ok ? 'signed' : made.reason;
      });

    it('signs with the time stamp where an authority is named, counted as B-T', async () => {
      through();
      vi.mocked(signWithCertificate).mockResolvedValue({
        ok: true,
        bytes: new Uint8Array([2]),
        level: 'B-T',
      });
      const { result } = stamped();
      await readAda(result);
      expect(result.current.signing).toMatchObject({
        timeStampAuthority: 'DigiCert',
        timeStamp: true,
      });
      await act(async () => result.current.signing.sign());
      expect(signWithCertificate).toHaveBeenCalledWith(expect.anything(), SIGNER, relayed);
      expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'CertificateSignature.BT');
    });

    // signing.md "Verification information when signing": asked for only with the time stamp, counted as B-LT where it
    // came; where none came, the dialog stays signed to say so, the key dropped.
    it('asks for verification information with the time stamp, counted as B-LT', async () => {
      through();
      vi.mocked(signWithCertificate).mockResolvedValue({
        ok: true,
        bytes: new Uint8Array([2]),
        level: 'B-LT',
        verification: { ocsp: 2, crls: 0, missing: 0 },
      });
      const { result } = stamped();
      await readAda(result);
      expect(result.current.signing.verification).toBe(false);
      act(() => result.current.signing.setVerification(true));
      await act(async () => result.current.signing.sign());
      expect(signWithCertificate).toHaveBeenCalledWith(
        expect.anything(),
        SIGNER,
        expect.objectContaining({ verification: { url: '/api/pdf/revocation' } }),
      );
      expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'CertificateSignature.BLT');
      expect(result.current.signing.step).toBeNull();
    });

    it('stays to say none was added, the key dropped, and never asks without the time stamp', async () => {
      through();
      vi.mocked(signWithCertificate).mockResolvedValue({
        ok: true,
        bytes: new Uint8Array([2]),
        level: 'B-T',
        verification: { ocsp: 0, crls: 0, missing: 1 },
      });
      const { result } = stamped();
      await readAda(result);
      act(() => result.current.signing.setVerification(true));
      await act(async () => result.current.signing.sign());
      expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'CertificateSignature.BT');
      expect(result.current.signing).toMatchObject({
        step: 'signed',
        notice: VERIFICATION_MISSING_SIGNED,
        certificate: null,
        fileName: null,
      });
      act(() => result.current.signing.cancel());
      expect(result.current.signing).toMatchObject({
        step: null,
        notice: null,
        verification: false,
      });
      await readAda(result);
      act(() => result.current.signing.setVerification(true));
      act(() => result.current.signing.setTimeStamp(false));
      await act(async () => result.current.signing.sign());
      expect(vi.mocked(signWithCertificate).mock.calls.at(-1)![2]).not.toHaveProperty(
        'verification',
      );
    });

    it('signs without it where none is named or the tick is cleared', async () => {
      through();
      vi.mocked(signWithCertificate).mockResolvedValue({
        ok: true,
        bytes: new Uint8Array([2]),
        level: 'B-B',
      });
      const { result } = signing();
      await readAda(result);
      expect(result.current.signing.timeStampAuthority).toBeNull();
      await act(async () => result.current.signing.sign());
      const cleared = stamped();
      await readAda(cleared.result);
      act(() => cleared.result.current.signing.setTimeStamp(false));
      await act(async () => cleared.result.current.signing.sign());
      for (const call of vi.mocked(signWithCertificate).mock.calls)
        expect(call[2]).not.toHaveProperty('timeStamp');
      expect(track).not.toHaveBeenCalledWith('Pdf', 'Added', 'CertificateSignature.BT');
    });

    it('says an authority that did not answer, then asks again or signs without it, at the same place', async () => {
      through();
      vi.mocked(signWithCertificate).mockResolvedValue({ ok: false, reason: 'no_answer' });
      const { result } = stamped();
      await readAda(result, true);
      act(() => result.current.signing.sign());
      await act(async () => result.current.signing.choosePlace(PLACE, 'press'));
      expect(result.current.signing).toMatchObject({
        step: 'details',
        unanswered: true,
        problem: SIGN_REFUSED_COPY.no_answer,
      });

      // Sign asks it again where the box was chosen, with no new place asked for.
      await act(async () => result.current.signing.sign());
      expect(result.current.signing.placing).toBe(false);
      expect(signWithCertificate).toHaveBeenCalledTimes(2);
      expect(vi.mocked(signWithCertificate).mock.calls[1]![2]).toMatchObject({
        visible: { place: PLACE },
        timeStamp: { url: '/api/pdf/time-stamp' },
      });

      vi.mocked(signWithCertificate).mockResolvedValue({
        ok: true,
        bytes: new Uint8Array([2]),
        level: 'B-B',
      });
      await act(async () => result.current.signing.signWithout());
      const last = vi.mocked(signWithCertificate).mock.calls[2]![2];
      expect(last).toMatchObject({ visible: { place: PLACE } });
      expect(last).not.toHaveProperty('timeStamp');
      expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'CertificateSignature.BB');
      expect(result.current.signing.step).toBeNull();
    });
  });
});
