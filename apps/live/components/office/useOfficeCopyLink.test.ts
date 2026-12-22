// @vitest-environment jsdom
// docs/specs/035-pdf-documents/reading-surface.md "File": Share > Copy link puts the document's own address on the
// clipboard, never the session's share code; says "Link copied", or that it couldn't; drawn for who may share.
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { track } from '@/lib/telemetry';
import {
  COPY_LINK,
  LINK_COPIED,
  LINK_NOT_COPIED,
  documentAddress,
  useOfficeCopyLink,
} from './useOfficeCopyLink';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('@/hooks/ui/useToast', () => ({ useToast: () => toast }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('documentAddress', () => {
  it('is the page’s address without its query', () => {
    expect(documentAddress({ origin: 'https://docs.nu', pathname: '/document/abc' })).toBe(
      'https://docs.nu/document/abc',
    );
  });
});

describe('useOfficeCopyLink', () => {
  it('is offered only to who may share', () => {
    expect(renderHook(() => useOfficeCopyLink(false)).result.current).toEqual({});
  });

  it('copies the document’s address and says so', async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const { result } = renderHook(() => useOfficeCopyLink(true));
    result.current[COPY_LINK]!.run();
    await vi.waitFor(() => expect(toast.success).toHaveBeenCalledWith(LINK_COPIED));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}${window.location.pathname}`);
    expect(track).toHaveBeenCalledWith('UI', 'Copied', 'DocumentLink');
  });

  it('says so when the browser refuses', async () => {
    vi.stubGlobal('navigator', {
      clipboard: { writeText: async () => Promise.reject(new Error('no')) },
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { result } = renderHook(() => useOfficeCopyLink(true));
    result.current[COPY_LINK]!.run();
    await vi.waitFor(() => expect(toast.error).toHaveBeenCalledWith(LINK_NOT_COPIED));
    expect(warn).toHaveBeenCalledWith('[office] link-copy-failed', 'Error: no');
    expect(track).not.toHaveBeenCalled();
  });
});
