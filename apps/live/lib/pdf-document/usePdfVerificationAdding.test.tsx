// @vitest-environment jsdom
// docs/specs/035-pdf-documents/signing.md "Its button": offered for an Editor and a Participant where the host names an
// authority, on a row intact while no DSS names it; it appends the chosen signature's verification information to the
// bake through the revocation relay and replaces the stored file, counted; one at a time; where the issuer gave
// nothing, or another refusal, it is said under that row.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FileSignature } from '@livedoc/pdf-documents';
import { addVerificationInformation } from '@livedoc/pdf-documents/signing';
import { track } from '@/lib/telemetry';
import { SIGN_REFUSED_COPY } from './certificate-signing-copy';
import { signStoredFile, type PdfSigningDeps } from './pdf-certificate-sign';
import { usePdfVerificationAdding } from './usePdfVerificationAdding';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@livedoc/pdf-documents/signing', () => ({ addVerificationInformation: vi.fn() }));
vi.mock('./pdf-certificate-sign', () => ({ signStoredFile: vi.fn() }));
vi.mock('./pdf-time-stamp-relay', () => ({
  pdfRevocationRelay: () => ({ url: '/api/pdf/revocation' }),
}));

const DEPS = { tabId: 't1' } as unknown as PdfSigningDeps;
const row = (over: Partial<FileSignature> = {}): FileSignature => ({
  encoding: 'ETSI.CAdES.detached',
  time: '',
  reason: '',
  covers: 'whole-file',
  signedBytes: 1000,
  certifies: null,
  signer: null,
  check: 'intact',
  timeStamp: null,
  verificationInformation: false,
  field: null,
  ...over,
});
const adding = (deps: PdfSigningDeps | null = DEPS, authority: string | null = 'DigiCert') =>
  renderHook(() => usePdfVerificationAdding({ deps, timeStampAuthority: authority }));

beforeEach(() => vi.clearAllMocks());

describe('usePdfVerificationAdding', () => {
  it('offers it on an intact row no DSS names, where an authority is named and signing is offered', () => {
    const { result } = adding();
    expect(result.current.offers(row())).toBe(true);
    for (const over of [
      { check: 'changed' },
      { check: 'not-yet' },
      { signedBytes: null },
      { verificationInformation: true },
    ] as const)
      expect(result.current.offers(row(over))).toBe(false);
    expect(adding(null).result.current.offers(row())).toBe(false);
    expect(adding(DEPS, null).result.current.offers(row())).toBe(false);
  });

  it('adds the chosen signature’s verification information to the bake, counted', async () => {
    vi.mocked(signStoredFile).mockImplementation(async (_deps, sign) => {
      const made = await sign(new Uint8Array([1]));
      return made.ok ? 'signed' : made.reason;
    });
    vi.mocked(addVerificationInformation).mockResolvedValue({
      ok: true,
      bytes: new Uint8Array([2]),
      level: 'verification',
    });
    const { result } = adding();
    await act(async () => result.current.add(row({ signedBytes: 640 })));
    expect(addVerificationInformation).toHaveBeenCalledWith(new Uint8Array([1]), 640, {
      url: '/api/pdf/revocation',
    });
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'VerificationInformation');
    expect(result.current).toMatchObject({ adding: null, problem: null });
  });

  it('says where the issuer gave nothing, or another refusal, by its row; one at a time', async () => {
    const { result } = adding();
    vi.mocked(signStoredFile).mockResolvedValue('no_revocation');
    await act(async () => result.current.add(row()));
    expect(result.current.problem).toEqual({
      signedBytes: 1000,
      text: 'The issuer gave no revocation data.',
    });
    vi.mocked(signStoredFile).mockRejectedValue(new Error('gone'));
    await act(async () => result.current.add(row()));
    expect(result.current.problem?.text).toBe(SIGN_REFUSED_COPY.failed);
    let finish: (outcome: 'signed') => void = () => {};
    vi.mocked(signStoredFile).mockImplementation(
      () => new Promise((resolve) => (finish = resolve)),
    );
    act(() => result.current.add(row()));
    expect(result.current.adding).toBe(1000);
    act(() => result.current.add(row({ signedBytes: 9 })));
    expect(signStoredFile).toHaveBeenCalledTimes(3);
    await act(async () => finish('signed'));
    expect(result.current.adding).toBeNull();
    expect(track).toHaveBeenCalledTimes(1);
  });
});
