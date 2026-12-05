// @vitest-environment jsdom
// docs/specs/035-pdf-documents/signing.md "A time stamp alone", "Its dialog": offered where the host names an authority
// and signing is; Add time stamp time-stamps the bake through the relay and makes it the stored file, counted; the
// authority not answering, or another refusal, is said in the dialog, which stays; one at a time; Cancel closes.
// Add verification information asks the revocation relay too; where none comes, the dialog stays to say so.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { timeStampDocument } from '@livedoc/pdf-documents/signing';
import { track } from '@/lib/telemetry';
import {
  SIGN_REFUSED_COPY,
  TIME_STAMP_NO_ANSWER,
  VERIFICATION_MISSING_TIME_STAMPED,
} from './certificate-signing-copy';
import { signStoredFile, type PdfSigningDeps } from './pdf-certificate-sign';
import { SIGN_TIME_STAMP } from './pdf-menus';
import { usePdfTimeStamping } from './usePdfTimeStamping';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@livedoc/pdf-documents/signing', () => ({ timeStampDocument: vi.fn() }));
vi.mock('./pdf-certificate-sign', () => ({ signStoredFile: vi.fn() }));
vi.mock('./pdf-time-stamp-relay', () => ({
  pdfTimeStampRelay: () => ({ url: '/api/pdf/time-stamp' }),
  pdfRevocationRelay: () => ({ url: '/api/pdf/revocation' }),
}));

const DEPS = { tabId: 't1' } as unknown as PdfSigningDeps;
const stamping = (deps: PdfSigningDeps | null = DEPS, authority: string | null = 'DigiCert') =>
  renderHook(() => usePdfTimeStamping({ deps, timeStampAuthority: authority }));
const through = () =>
  vi.mocked(signStoredFile).mockImplementation(async (_deps, sign) => {
    const made = await sign(new Uint8Array([1]));
    return made.ok ? 'signed' : made.reason;
  });

beforeEach(() => vi.clearAllMocks());

describe('usePdfTimeStamping', () => {
  it('offers Time stamp only where an authority is named and signing is offered', () => {
    expect(Object.keys(stamping().result.current.actions)).toEqual([SIGN_TIME_STAMP]);
    expect(stamping(null).result.current.actions).toEqual({});
    expect(stamping(DEPS, null).result.current.actions).toEqual({});
  });

  it('time-stamps the bake through the relay, then closes, counted', async () => {
    through();
    vi.mocked(timeStampDocument).mockResolvedValue({
      ok: true,
      bytes: new Uint8Array([2]),
      level: 'time-stamp',
    });
    const { result } = stamping();
    act(() => result.current.actions[SIGN_TIME_STAMP]!.run());
    expect(result.current.stamping).toMatchObject({ open: true, authority: 'DigiCert' });
    await act(async () => result.current.stamping.add());
    expect(timeStampDocument).toHaveBeenCalledWith(
      new Uint8Array([1]),
      { url: '/api/pdf/time-stamp' },
      {},
    );
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'TimeStamp');
    expect(result.current.stamping).toMatchObject({ open: false, busy: false, problem: null });
  });

  it('asks for verification information where ticked, and says where none came', async () => {
    through();
    const gathered = (ocsp: number) => ({
      ok: true as const,
      bytes: new Uint8Array([2]),
      level: 'time-stamp' as const,
      verification: { ocsp, crls: 0, missing: 1 - ocsp },
    });
    vi.mocked(timeStampDocument).mockResolvedValue(gathered(0));
    const { result } = stamping();
    act(() => result.current.actions[SIGN_TIME_STAMP]!.run());
    act(() => result.current.stamping.setVerification(true));
    await act(async () => result.current.stamping.add());
    expect(vi.mocked(timeStampDocument).mock.calls[0]![2]).toEqual({
      verification: { url: '/api/pdf/revocation' },
    });
    expect(result.current.stamping).toMatchObject({
      open: true,
      notice: VERIFICATION_MISSING_TIME_STAMPED,
    });
    act(() => result.current.stamping.cancel());
    act(() => result.current.actions[SIGN_TIME_STAMP]!.run());
    expect(result.current.stamping).toMatchObject({ notice: null, verification: false });
    act(() => result.current.stamping.setVerification(true));
    vi.mocked(timeStampDocument).mockResolvedValue(gathered(1));
    await act(async () => result.current.stamping.add());
    expect(result.current.stamping.open).toBe(false);
  });

  it('says an authority that did not answer, and any other refusal, keeping the dialog', async () => {
    const { result } = stamping();
    act(() => result.current.actions[SIGN_TIME_STAMP]!.run());
    vi.mocked(signStoredFile).mockResolvedValue('no_answer');
    await act(async () => result.current.stamping.add());
    expect(result.current.stamping).toMatchObject({ open: true, problem: TIME_STAMP_NO_ANSWER });
    vi.mocked(signStoredFile).mockRejectedValue(new Error('gone'));
    await act(async () => result.current.stamping.add());
    expect(result.current.stamping.problem).toBe(SIGN_REFUSED_COPY.failed);
    vi.mocked(signStoredFile).mockResolvedValue('changed');
    await act(async () => result.current.stamping.add());
    expect(result.current.stamping.problem).toBe(SIGN_REFUSED_COPY.changed);
    expect(track).not.toHaveBeenCalledWith('Pdf', 'Added', 'TimeStamp');
  });

  it('adds one at a time, and closes on Cancel only while not adding', async () => {
    let finish: (outcome: 'signed') => void = () => {};
    vi.mocked(signStoredFile).mockImplementation(
      () => new Promise((resolve) => (finish = resolve)),
    );
    const { result } = stamping();
    act(() => result.current.actions[SIGN_TIME_STAMP]!.run());
    act(() => result.current.stamping.add());
    act(() => result.current.stamping.add());
    expect(signStoredFile).toHaveBeenCalledTimes(1);
    act(() => result.current.stamping.cancel());
    expect(result.current.stamping).toMatchObject({ open: true, busy: true });
    await act(async () => finish('signed'));
    act(() => result.current.actions[SIGN_TIME_STAMP]!.run());
    act(() => result.current.stamping.cancel());
    expect(result.current.stamping.open).toBe(false);
  });
});
