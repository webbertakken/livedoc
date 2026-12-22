// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NO_FILE_STORAGE_COPY } from '@/lib/blob-store/no-file-storage';
import { expectedSaveLocation, useNewDocumentStepRefusals } from './useNewDocumentStepRefusals';

const host = vi.hoisted(() => ({
  filesEnabled: false as boolean | null,
  signIn: 'off' as 'on' | 'off' | 'unknown',
}));
vi.mock('@/hooks/persistence/useFilesEnabled', () => ({
  useFilesEnabled: () => host.filesEnabled,
}));
vi.mock('@/lib/auth-config', () => ({ useSignInMode: () => host.signIn }));

// docs/specs/007-editor/new-document-route.md "Choosing a mode"; new-document-menu.md (D852).
describe('expectedSaveLocation', () => {
  it('is LiveDoc in a folder or a team, whoever is making it', () => {
    expect(expectedSaveLocation({ placed: true, signIn: 'unknown', signedIn: null })).toBe(
      'livedoc',
    );
  });

  it('is LiveDoc on a host without sign-in', () => {
    expect(expectedSaveLocation({ placed: false, signIn: 'off', signedIn: null })).toBe('livedoc');
  });

  it('is not known until the host says whether it offers sign-in', () => {
    expect(expectedSaveLocation({ placed: false, signIn: 'unknown', signedIn: false })).toBeNull();
  });

  it('is not known until identity settles', () => {
    expect(expectedSaveLocation({ placed: false, signIn: 'on', signedIn: null })).toBeNull();
  });

  it('is This Browser for a guest, LiveDoc for someone signed in', () => {
    expect(expectedSaveLocation({ placed: false, signIn: 'on', signedIn: false })).toBe('browser');
    expect(expectedSaveLocation({ placed: false, signIn: 'on', signedIn: true })).toBe('livedoc');
  });
});

describe('useNewDocumentStepRefusals', () => {
  afterEach(() => {
    host.filesEnabled = false;
    host.signIn = 'off';
    window.history.replaceState(null, '', '/');
  });

  it('dims PDF document on a host without file storage or sign-in', () => {
    const { result } = renderHook(() =>
      useNewDocumentStepRefusals({ authLoaded: true, accountId: null }),
    );
    expect(result.current).toEqual({ 'pdf-document': NO_FILE_STORAGE_COPY });
  });

  it('offers it to a guest kept in This Browser', () => {
    host.signIn = 'on';
    const { result } = renderHook(() =>
      useNewDocumentStepRefusals({ authLoaded: true, accountId: null }),
    );
    expect(result.current).toEqual({});
  });

  it('dims it for a guest asked to make it in a folder', () => {
    host.signIn = 'on';
    window.history.replaceState(null, '', '/new?folder=f1');
    const { result } = renderHook(() =>
      useNewDocumentStepRefusals({ authLoaded: true, accountId: null }),
    );
    expect(result.current).toEqual({ 'pdf-document': NO_FILE_STORAGE_COPY });
  });

  it('offers it where the host stores files', () => {
    host.filesEnabled = true;
    const { result } = renderHook(() =>
      useNewDocumentStepRefusals({ authLoaded: true, accountId: 'acct' }),
    );
    expect(result.current).toEqual({});
  });
});
