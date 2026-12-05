// @vitest-environment jsdom
// docs/specs/035-pdf-documents/signing.md "The time stamp authority", "The relay": the name the host's capabilities
// give, none where they give none; the relay asked through the api client.
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiGetCapabilities } from '@/lib/api/capabilities';
import { apiFetch } from '@/lib/api/core';
import { pdfTimeStampRelay, usePdfTimeStampAuthority } from './pdf-time-stamp-relay';

vi.mock('@/lib/api/capabilities', () => ({ apiGetCapabilities: vi.fn() }));
vi.mock('@/lib/api/core', () => ({ API_BASE: '/api', apiFetch: vi.fn() }));

beforeEach(() => vi.clearAllMocks());

describe('the time stamp authority', () => {
  it('is named as the host names it, and none where it names none', async () => {
    vi.mocked(apiGetCapabilities).mockResolvedValue({
      aiEnabled: false,
      emailEnabled: false,
      pdfTimeStampAuthority: ' DigiCert ',
    });
    const named = renderHook(() => usePdfTimeStampAuthority());
    expect(named.result.current).toBeNull();
    await waitFor(() => expect(named.result.current).toBe('DigiCert'));
    vi.mocked(apiGetCapabilities).mockResolvedValue({ aiEnabled: false, emailEnabled: false });
    const none = renderHook(() => usePdfTimeStampAuthority());
    await waitFor(() => expect(apiGetCapabilities).toHaveBeenCalledTimes(2));
    expect(none.result.current).toBeNull();
  });

  it('is reached through the api client at the relay', async () => {
    const relay = pdfTimeStampRelay();
    expect(relay.url).toBe('/api/pdf/time-stamp');
    const init = { method: 'POST' };
    await relay.fetch!(relay.url, init);
    expect(apiFetch).toHaveBeenCalledWith('/api/pdf/time-stamp', init);
  });
});
