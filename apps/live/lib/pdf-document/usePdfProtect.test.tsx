// @vitest-environment jsdom
// docs/specs/035-pdf-documents/redaction-and-protection.md "Protection": Set passwords and permissions reads the file's
// protection and opens the dialog on it; Remove protection is dimmed on a file with none and asks first; a person who
// may not change the protection gives the permissions password first; a protection kept is counted as set, changed
// or removed; a failure is said by what it means; Cancel changes nothing, never while the rewrite is under way.
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PdfLiveChanges,
  type PdfProtectionRead,
  type ProtectionSettings,
} from '@livedoc/pdf-documents';
import { track } from '@/lib/telemetry';
import { BAKE_FAILED_COPY } from './download-pdf';
import { PROTECT_REMOVE_PROTECTION, PROTECT_SET_PASSWORDS } from './pdf-menus';
import {
  PROTECT_CHANGED,
  PROTECT_OWNER,
  protectStoredFile,
  REMOVE_PROTECTION_COPY,
  type PdfProtectDeps,
} from './pdf-protect';
import { usePdfProtect } from './usePdfProtect';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('./pdf-protect', async (actual) => ({
  ...(await actual<typeof import('./pdf-protect')>()),
  protectStoredFile: vi.fn(),
}));

const PLAIN: PdfProtectionRead = { protected: false };
const GUARDED: PdfProtectionRead = {
  protected: true,
  open: true,
  limits: true,
  choices: { printing: 'low', changes: 'none', copying: false },
  encrypts: 'everything',
  mayChange: true,
};
const SETTINGS: ProtectionSettings = {
  open: 'sesame',
  permissions: null,
  choices: { printing: 'allowed', changes: 'any', copying: true },
  encrypts: 'everything',
};

function protecting(read: PdfProtectionRead | null, isProtected = read?.protected ?? false) {
  const engine = { protection: vi.fn(async () => read) };
  const deps = { tabId: 't1', doc: PdfLiveChanges.load(), engine } as unknown as PdfProtectDeps;
  const onProblem = vi.fn();
  const { result } = renderHook(() => usePdfProtect({ deps, isProtected, onProblem }));
  const run = (id: string) => act(() => result.current.actions[id]!.run());
  return { result, onProblem, engine, run };
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

describe('usePdfProtect', () => {
  it('offers Protect only where it may, Remove protection dimmed on a file with none', () => {
    const plain = protecting(PLAIN);
    expect(Object.keys(plain.result.current.actions)).toEqual([
      PROTECT_SET_PASSWORDS,
      PROTECT_REMOVE_PROTECTION,
    ]);
    expect(plain.result.current.actions[PROTECT_REMOVE_PROTECTION]).toMatchObject({
      disabled: true,
      note: REMOVE_PROTECTION_COPY.notProtected,
    });
    expect(protecting(GUARDED).result.current.actions[PROTECT_REMOVE_PROTECTION]!.disabled).toBe(
      false,
    );
    const { result } = renderHook(() =>
      usePdfProtect({ deps: null, isProtected: false, onProblem: vi.fn() }),
    );
    expect(result.current.actions).toEqual({});
  });

  it('opens the dialog on the file it read, and counts a first protection as set', async () => {
    const p = protecting(PLAIN);
    vi.mocked(protectStoredFile).mockResolvedValueOnce('stored');
    p.run(PROTECT_SET_PASSWORDS);
    await waitFor(() => expect(p.result.current.protecting.phase).toBe('setting'));
    expect(p.result.current.protecting.read).toEqual(PLAIN);
    act(() => p.result.current.protecting.protect(SETTINGS));
    expect(p.result.current.protecting.phase).toBe('protecting');
    // Nothing closes the dialog while the rewrite is under way.
    act(() => p.result.current.protecting.cancel());
    expect(p.result.current.protecting.phase).toBe('protecting');
    await waitFor(() => expect(p.result.current.protecting.phase).toBeNull());
    expect(protectStoredFile).toHaveBeenCalledWith(expect.anything(), SETTINGS);
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Protection.Set');
  });

  it('counts a protected file saved again as changed', async () => {
    const p = protecting(GUARDED);
    vi.mocked(protectStoredFile).mockResolvedValueOnce('stored');
    p.run(PROTECT_SET_PASSWORDS);
    await waitFor(() => expect(p.result.current.protecting.phase).toBe('setting'));
    act(() => p.result.current.protecting.protect(SETTINGS));
    await waitFor(() => expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Protection.Changed'));
  });

  it('asks before removing, removes as both passwords off, and counts it', async () => {
    const p = protecting(GUARDED);
    vi.mocked(protectStoredFile).mockResolvedValueOnce('stored');
    p.run(PROTECT_REMOVE_PROTECTION);
    await waitFor(() => expect(p.result.current.protecting.phase).toBe('removing'));
    expect(p.result.current.protecting.intent).toBe('remove');
    act(() => p.result.current.protecting.remove());
    await waitFor(() => expect(p.result.current.protecting.phase).toBeNull());
    expect(vi.mocked(protectStoredFile).mock.calls[0]![1]).toMatchObject({
      open: null,
      permissions: null,
    });
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Protection.Removed');
  });

  it('asks the permissions password first where this person may not change the protection', async () => {
    const p = protecting({ ...GUARDED, mayChange: false });
    p.run(PROTECT_SET_PASSWORDS);
    await waitFor(() => expect(p.result.current.protecting.phase).toBe('permissions'));
    p.engine.protection.mockResolvedValueOnce(GUARDED);
    act(() => p.result.current.protecting.lifted());
    await waitFor(() => expect(p.result.current.protecting.phase).toBe('setting'));
  });

  it.each([
    ['owner', PROTECT_OWNER],
    ['changed', PROTECT_CHANGED],
    ['failed', BAKE_FAILED_COPY],
  ] as const)('says an outcome %s, counting nothing', async (outcome, said) => {
    const p = protecting(PLAIN);
    vi.mocked(protectStoredFile).mockResolvedValueOnce(outcome);
    p.run(PROTECT_SET_PASSWORDS);
    await waitFor(() => expect(p.result.current.protecting.phase).toBe('setting'));
    act(() => p.result.current.protecting.protect(SETTINGS));
    await waitFor(() => expect(p.onProblem).toHaveBeenCalledWith(said));
    expect(track).not.toHaveBeenCalled();
  });

  it('says a protection it cannot read, and closes', async () => {
    const p = protecting(null);
    p.run(PROTECT_SET_PASSWORDS);
    await waitFor(() => expect(p.onProblem).toHaveBeenCalledWith(BAKE_FAILED_COPY));
    expect(p.result.current.protecting.phase).toBeNull();
  });

  it('closes on Cancel, changing nothing', async () => {
    const p = protecting(PLAIN);
    p.run(PROTECT_SET_PASSWORDS);
    await waitFor(() => expect(p.result.current.protecting.phase).toBe('setting'));
    act(() => p.result.current.protecting.cancel());
    expect(p.result.current.protecting.phase).toBeNull();
    expect(protectStoredFile).not.toHaveBeenCalled();
  });
});
